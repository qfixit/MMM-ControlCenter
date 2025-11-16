const state = {
	modules: [],
	availableModules: [],
	general: {},
	meta: { positions: [] },
	selectedModuleId: null,
	showRawConfig: false,
	forceRawConfig: false
};

const overlayPositions = [
	{ key: "fullscreen_above", label: "Fullscreen Above" },
	{ key: "top_bar", label: "Top Bar" },
	{ key: "top_left", label: "Top Left" },
	{ key: "top_center", label: "Top Center" },
	{ key: "top_right", label: "Top Right" },
	{ key: "upper_third", label: "Upper Third" },
	{ key: "middle_center", label: "Middle Center" },
	{ key: "lower_third", label: "Lower Third" },
	{ key: "bottom_left", label: "Bottom Left" },
	{ key: "bottom_center", label: "Bottom Center" },
	{ key: "bottom_right", label: "Bottom Right" },
	{ key: "bottom_bar", label: "Bottom Bar" },
	{ key: "fullscreen_below", label: "Fullscreen Below" },
	{ key: "unassigned", label: "Drawer" }
];

const stagePositions = overlayPositions.filter((entry) => entry.key !== "unassigned");
const iframe = document.getElementById("mirror-frame");
const previewStage = document.getElementById("preview-stage");
const overlayZones = new Map();
const regionSelectorMap = {
	fullscreen_above: ".region.fullscreen.above",
	fullscreen_below: ".region.fullscreen.below",
	top_bar: ".region.top.bar",
	top_left: ".region.top.left",
	top_center: ".region.top.center",
	top_right: ".region.top.right",
	upper_third: ".region.upper.third",
	middle_center: ".region.middle.center",
	lower_third: ".region.lower.third",
	bottom_left: ".region.bottom.left",
	bottom_center: ".region.bottom.center",
	bottom_right: ".region.bottom.right",
	bottom_bar: ".region.bottom.bar"
};
let mirrorResizeObserver = null;
let overlaySyncInterval = null;

const elements = {
	banner: document.getElementById("banner"),
	saveButton: document.getElementById("save-layout"),
	saveRestartButton: document.getElementById("save-restart"),
	refreshButton: document.getElementById("refresh-state"),
	openMirrorButton: document.getElementById("open-mirror"),
	addModuleButton: document.getElementById("add-module"),
	overlay: document.getElementById("preview-overlay"),
	drawer: document.getElementById("drawer"),
	moduleForm: document.getElementById("module-form"),
	moduleName: document.getElementById("module-name"),
	moduleHeader: document.getElementById("module-header"),
	moduleClasses: document.getElementById("module-classes"),
	modulePosition: document.getElementById("module-position"),
	moduleDisabled: document.getElementById("module-disabled"),
	configHint: document.getElementById("config-hint"),
	configFields: document.getElementById("config-fields"),
	addConfigField: document.getElementById("add-config-field"),
	toggleRaw: document.getElementById("toggle-raw"),
	rawConfigContainer: document.getElementById("raw-config"),
	rawConfigTextarea: document.getElementById("module-config"),
	deleteModule: document.getElementById("delete-module"),
	moduleCatalog: document.getElementById("module-catalog"),
	generalForm: document.getElementById("general-form"),
	generalLanguage: document.getElementById("general-language"),
	generalLocale: document.getElementById("general-locale"),
	generalUnits: document.getElementById("general-units"),
	generalTimeFormat: document.getElementById("general-timeformat"),
	generalZoom: document.getElementById("general-zoom"),
	installForm: document.getElementById("install-form"),
	repoUrl: document.getElementById("repo-url"),
	repoFolder: document.getElementById("repo-folder"),
	scaffoldForm: document.getElementById("scaffold-form"),
	scaffoldName: document.getElementById("scaffold-name"),
	scaffoldPath: document.getElementById("scaffold-path"),
	configEditor: document.getElementById("config-editor")
};

let dragModuleId = null;

init().catch((error) => showBanner(error.message, "error"));

async function init () {
	await Promise.all([hydrateState(), loadAvailableModules()]);
	renderAll();
	wireEvents();
	setupMirrorTracking();
}

async function hydrateState () {
	const response = await fetch("api/config");
	if (!response.ok) throw new Error("Unable to load config from Control Center API.");
	const payload = await response.json();
	state.modules = (payload.modules || []).map(decorateModule);
	state.general = payload.general || {};
	state.meta = payload.meta || state.meta;
}

async function loadAvailableModules () {
	const response = await fetch("api/modules/available");
	if (!response.ok) throw new Error("Unable to load module catalog.");
	const payload = await response.json();
	state.availableModules = payload.modules || [];
}

function renderAll () {
	renderOverlay();
	renderDrawer();
	renderInspector();
	renderCatalog();
	populateGeneralForm();
	populatePositionOptions();
}

function renderOverlay () {
	elements.overlay.innerHTML = "";
	overlayZones.clear();
	for (const zoneInfo of stagePositions) {
		const zone = document.createElement("div");
		zone.className = `zone zone-${zoneInfo.key}`;
		zone.dataset.position = zoneInfo.key;
		zone.addEventListener("dragover", handleZoneDragOver);
		zone.addEventListener("dragleave", handleZoneDragLeave);
		zone.addEventListener("drop", handleZoneDrop);

		const label = document.createElement("div");
		label.className = "zone-label";
		label.textContent = zoneInfo.label;
		zone.appendChild(label);

		const list = document.createElement("div");
		list.className = "zone-modules";
		getModulesByPosition(zoneInfo.key).forEach((module) => list.appendChild(renderModuleChip(module)));
		zone.appendChild(list);

		elements.overlay.appendChild(zone);
		overlayZones.set(zoneInfo.key, zone);
	}
	syncOverlayGeometry();
}

function renderDrawer () {
	elements.drawer.innerHTML = "";
	elements.drawer.dataset.position = "unassigned";
	if (!elements.drawer.dataset.bound) {
		elements.drawer.addEventListener("dragover", handleZoneDragOver);
		elements.drawer.addEventListener("dragleave", handleZoneDragLeave);
		elements.drawer.addEventListener("drop", handleZoneDrop);
		elements.drawer.dataset.bound = "true";
	}
	getModulesByPosition("unassigned").forEach((module) => elements.drawer.appendChild(renderModuleChip(module)));
}

function renderModuleChip (module) {
	const chip = document.createElement("button");
	chip.type = "button";
	chip.className = ["module-chip", module.disabled ? "disabled" : "", module.uiId === state.selectedModuleId ? "selected" : ""].filter(Boolean).join(" ");
	chip.textContent = module.header || module.module;
	chip.dataset.moduleId = module.uiId;
	chip.draggable = true;
	chip.addEventListener("dragstart", handleChipDragStart);
	chip.addEventListener("dragend", handleChipDragEnd);
	chip.addEventListener("dragenter", handleChipDragEnter);
	chip.addEventListener("click", () => selectModule(module.uiId));
	return chip;
}

function renderInspector () {
	const selected = state.modules.find((module) => module.uiId === state.selectedModuleId);
	const fields = elements.moduleForm.querySelectorAll("input, select, textarea, button");
	fields.forEach((field) => {
		field.disabled = !selected;
	});

	if (!selected) {
		elements.moduleForm.dataset.moduleId = "";
		elements.moduleForm.reset();
		resetConfigEditor();
		return;
	}

	elements.moduleForm.dataset.moduleId = selected.uiId;
	populateModuleNameOptions(selected.module);
	elements.moduleHeader.value = selected.header || "";
	elements.moduleClasses.value = selected.classes || "";
	elements.modulePosition.value = selected.position || "unassigned";
	elements.moduleDisabled.checked = Boolean(selected.disabled);
	setConfigEditorEnabled(true);
	populateConfigFields(selected);
}

function resetConfigEditor () {
	setConfigEditorEnabled(false);
	state.showRawConfig = false;
	state.forceRawConfig = false;
	elements.configFields.innerHTML = "";
	elements.rawConfigTextarea.value = "";
	elements.configHint.textContent = "";
	updateRawConfigVisibility();
}

function setConfigEditorEnabled (enabled) {
	if (!elements.configEditor) return;
	elements.configEditor.classList.toggle("disabled", !enabled);
	refreshConfigControlsState();
}

function refreshConfigControlsState () {
	if (!elements.configEditor) return;
	const enabled = !elements.configEditor.classList.contains("disabled");
	elements.addConfigField.disabled = !enabled;
	elements.toggleRaw.disabled = !enabled || state.forceRawConfig;
	elements.rawConfigTextarea.disabled = !enabled;
	elements.configFields.querySelectorAll("input, button").forEach((node) => {
		node.disabled = !enabled;
	});
}

function populateConfigFields (module) {
	state.showRawConfig = false;
	const config = module.config || {};
	const hasComplex = Object.values(config).some((value) => value && typeof value === "object");
	state.forceRawConfig = hasComplex;
	elements.toggleRaw.disabled = hasComplex;
	elements.configHint.textContent = hasComplex
		? "This module uses nested config. Edit it in raw JSON mode."
		: "Add simple key-value pairs or open raw JSON mode for full control.";

	if (state.forceRawConfig) {
		state.showRawConfig = true;
	} else if (!state.showRawConfig) {
		state.showRawConfig = false;
	}

	updateRawConfigVisibility();

	if (!state.showRawConfig) {
		elements.configFields.innerHTML = "";
		const entries = Object.entries(config);
		if (entries.length === 0) {
			addConfigRow();
		} else {
			for (const [key, value] of entries) {
				if (value !== null && typeof value === "object") {
					state.showRawConfig = true;
					updateRawConfigVisibility();
					break;
				} else {
					addConfigRow(key, value);
				}
			}
		}
	}

	elements.rawConfigTextarea.value = JSON.stringify(config, null, 2);
	refreshConfigControlsState();
}

function addConfigRow (key = "", value = "") {
	const row = document.createElement("div");
	row.className = "config-row";
	row.innerHTML = `
		<input class="config-key" type="text" placeholder="key" value="${key}">
		<input class="config-value" type="text" placeholder="value" value="${value}">
		<button type="button" class="ghost" aria-label="Remove field">✕</button>
	`;
	row.querySelector("button").addEventListener("click", () => {
		row.remove();
		if (elements.configFields.children.length === 0) addConfigRow();
	});
	elements.configFields.appendChild(row);
}

function renderCatalog () {
	const catalogEntries = state.availableModules.length > 0
		? state.availableModules
		: Array.from(new Set(state.modules.map((module) => module.module))).map((name) => ({
			name,
			origin: "detected",
			description: ""
		}));

	const unique = new Map();
	for (const entry of catalogEntries) {
		if (!unique.has(entry.name)) unique.set(entry.name, entry);
	}

	elements.moduleCatalog.innerHTML = "";
	for (const entry of Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name))) {
		const item = document.createElement("li");
		const title = document.createElement("strong");
		title.textContent = entry.name;
		item.appendChild(title);

		const origin = document.createElement("small");
		origin.textContent = entry.origin;
		item.appendChild(origin);

		if (entry.description) {
			const desc = document.createElement("small");
			desc.textContent = entry.description;
			item.appendChild(desc);
		}

		item.tabIndex = 0;
		item.addEventListener("click", () => {
			const module = addModule(entry.name);
			selectModule(module.uiId);
			showBanner(`Added ${entry.name}. Drag it from the drawer onto the preview.`, "info");
		});
		item.addEventListener("keypress", (event) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				const module = addModule(entry.name);
				selectModule(module.uiId);
			}
		});
		elements.moduleCatalog.appendChild(item);
	}
}

function populateModuleNameOptions (currentValue) {
	const names = new Set(state.availableModules.map((module) => module.name));
	state.modules.forEach((module) => names.add(module.module));
	elements.moduleName.innerHTML = "";
	for (const name of Array.from(names).sort()) {
		const option = document.createElement("option");
		option.value = name;
		option.textContent = name;
		elements.moduleName.appendChild(option);
	}
	if (currentValue) elements.moduleName.value = currentValue;
}

function populatePositionOptions () {
	elements.modulePosition.innerHTML = "";
	const positions = getPositions();
	for (const position of positions) {
		const option = document.createElement("option");
		option.value = position.key;
		option.textContent = position.label;
		elements.modulePosition.appendChild(option);
	}
}

function populateGeneralForm () {
	elements.generalLanguage.value = state.general.language || "";
	elements.generalLocale.value = state.general.locale || "";
	if (state.general.units) elements.generalUnits.value = state.general.units;
	if (state.general.timeFormat) elements.generalTimeFormat.value = String(state.general.timeFormat);
	if (state.general.zoom !== undefined) elements.generalZoom.value = state.general.zoom;
}

function wireEvents () {
	elements.moduleForm.addEventListener("submit", (event) => {
		event.preventDefault();
		const moduleId = elements.moduleForm.dataset.moduleId;
		if (!moduleId) return;
		const module = state.modules.find((entry) => entry.uiId === moduleId);
		if (!module) return;
		try {
			module.module = elements.moduleName.value;
			module.header = elements.moduleHeader.value || undefined;
			module.classes = elements.moduleClasses.value || undefined;
			module.position = elements.modulePosition.value;
			module.disabled = elements.moduleDisabled.checked;
			module.config = state.showRawConfig || state.forceRawConfig
				? parseRawConfig(elements.rawConfigTextarea.value)
				: readConfigFields();
			showBanner(`Updated ${module.module}.`, "success");
			renderOverlay();
			renderDrawer();
		} catch (error) {
			showBanner(error.message, "error");
		}
	});

	elements.addConfigField.addEventListener("click", () => addConfigRow());
	elements.toggleRaw.addEventListener("click", () => {
		if (state.forceRawConfig) return;
		state.showRawConfig = !state.showRawConfig;
		updateRawConfigVisibility();
	});

	elements.deleteModule.addEventListener("click", () => {
		const moduleId = elements.moduleForm.dataset.moduleId;
		if (!moduleId) return;
		state.modules = state.modules.filter((module) => module.uiId !== moduleId);
		state.selectedModuleId = null;
		renderOverlay();
		renderDrawer();
		renderInspector();
	});

	elements.saveButton.addEventListener("click", () => saveState());
	elements.saveRestartButton.addEventListener("click", () => saveState({ restart: true }));
	elements.refreshButton.addEventListener("click", () => reloadState());
	elements.openMirrorButton.addEventListener("click", () => window.open("/", "_blank"));
	elements.addModuleButton.addEventListener("click", () => {
		elements.moduleCatalog.scrollIntoView({ behavior: "smooth", block: "center" });
		showBanner("Use the catalog below to spawn a module instance.", "info");
	});

	elements.generalForm.addEventListener("submit", (event) => {
		event.preventDefault();
		state.general.language = elements.generalLanguage.value || undefined;
		state.general.locale = elements.generalLocale.value || undefined;
		state.general.units = elements.generalUnits.value;
		state.general.timeFormat = Number(elements.generalTimeFormat.value);
		const zoom = elements.generalZoom.value;
		state.general.zoom = zoom ? Number(zoom) : undefined;
		showBanner("General settings updated. Save layout to persist.", "success");
	});

	elements.installForm.addEventListener("submit", async (event) => {
		event.preventDefault();
		try {
			showBanner("Installing module...", "info");
			const response = await fetch("api/modules/install", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ repoUrl: elements.repoUrl.value.trim(), folderName: elements.repoFolder.value.trim() || undefined })
			});
			const payload = await response.json();
			if (!response.ok) throw new Error(payload.error || "Install failed.");
			await loadAvailableModules();
			renderCatalog();
			elements.installForm.reset();
			showBanner("Module installed. Add it from the catalog.", "success");
		} catch (error) {
			showBanner(error.message, "error");
		}
	});

	elements.scaffoldForm.addEventListener("submit", async (event) => {
		event.preventDefault();
		try {
			showBanner("Scaffolding module...", "info");
			const response = await fetch("api/modules/scaffold", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ moduleName: elements.scaffoldName.value.trim(), templatePath: elements.scaffoldPath.value.trim() || undefined })
			});
			const payload = await response.json();
			if (!response.ok) throw new Error(payload.error || "Scaffold failed.");
			await loadAvailableModules();
			renderCatalog();
			elements.scaffoldForm.reset();
			showBanner("Module created. Customize it under the modules folder.", "success");
		} catch (error) {
			showBanner(error.message, "error");
		}
	});
}

function handleChipDragStart (event) {
	dragModuleId = event.currentTarget.dataset.moduleId;
	event.dataTransfer.setData("text/plain", dragModuleId);
	event.dataTransfer.effectAllowed = "move";
}

function handleChipDragEnd () {
	dragModuleId = null;
}

function handleChipDragEnter (event) {
	event.preventDefault();
	const targetId = event.currentTarget.dataset.moduleId;
	if (!dragModuleId || dragModuleId === targetId) return;
	reorderModules(dragModuleId, targetId);
}

function handleZoneDragOver (event) {
	event.preventDefault();
	event.currentTarget.classList.add("active");
}

function handleZoneDragLeave (event) {
	event.preventDefault();
	event.currentTarget.classList.remove("active");
}

function handleZoneDrop (event) {
	event.preventDefault();
	const zoneKey = event.currentTarget.dataset.position || "unassigned";
	event.currentTarget.classList.remove("active");
	const moduleId = dragModuleId || event.dataTransfer.getData("text/plain");
	dragModuleId = null;
	if (!moduleId) return;
	const sourceIndex = state.modules.findIndex((module) => module.uiId === moduleId);
	if (sourceIndex === -1) return;
	const [entry] = state.modules.splice(sourceIndex, 1);
	entry.position = zoneKey;
	state.modules.push(entry);
	renderOverlay();
	renderDrawer();
}

function reorderModules (fromId, toId) {
	const fromIndex = state.modules.findIndex((module) => module.uiId === fromId);
	const toIndex = state.modules.findIndex((module) => module.uiId === toId);
	if (fromIndex === -1 || toIndex === -1) return;
	const [entry] = state.modules.splice(fromIndex, 1);
	const target = state.modules[toIndex];
	entry.position = target.position || "unassigned";
	state.modules.splice(toIndex, 0, entry);
	renderOverlay();
	renderDrawer();
}

function addModule (moduleName) {
	const module = {
		module: moduleName,
		position: "unassigned",
		header: undefined,
		classes: undefined,
		config: {},
		uiId: generateId()
	};
	state.modules.push(module);
	renderOverlay();
	renderDrawer();
	return module;
}

function selectModule (moduleId) {
	state.selectedModuleId = moduleId;
	renderOverlay();
	renderDrawer();
	renderInspector();
}

function getModulesByPosition (position) {
	return state.modules.filter((module) => (module.position || "unassigned") === position);
}

function getPositions () {
	return state.meta.positions && state.meta.positions.length > 0 ? state.meta.positions : overlayPositions;
}

function decorateModule (module) {
	return {
		...module,
		position: module.position || "unassigned",
		uiId: generateId()
	};
}

function generateId () {
	return typeof crypto !== "undefined" && crypto.randomUUID
		? crypto.randomUUID()
		: `module-${Math.random().toString(36).slice(2, 10)}`;
}

async function saveState () {
async function saveState (options = {}) {
	const restart = Boolean(options.restart);
	try {
		showBanner(restart ? "Saving configuration and requesting restart..." : "Saving configuration...", "info");
		const payload = {
			modules: state.modules.map(stripUiFields),
			general: state.general,
			restart
		};
		const response = await fetch("api/config/modules", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload)
		});
		const body = await response.json();
		if (!response.ok) throw new Error(body.error || "Unable to save configuration.");
		if (restart) {
			const restartMsg = body.restartLog ? ` Restart output: ${body.restartLog.trim()}` : "";
			showBanner(`Saved configuration and triggered restart.${restartMsg}`, "success");
		} else {
			showBanner("Configuration saved. When MagicMirror restarts it will load these changes.", "success");
		}
	} catch (error) {
		showBanner(error.message, "error");
	}
}

async function reloadState () {
	try {
		showBanner("Discarding local changes...", "info");
		await hydrateState();
		state.selectedModuleId = null;
		renderAll();
		showBanner("Reloaded configuration from disk.", "success");
	} catch (error) {
		showBanner(error.message, "error");
	}
}

function readConfigFields () {
	const config = {};
	const rows = elements.configFields.querySelectorAll(".config-row");
	rows.forEach((row) => {
		const key = row.querySelector(".config-key").value.trim();
		const value = row.querySelector(".config-value").value.trim();
		if (!key) return;
		config[key] = parseValue(value);
	});
	return config;
}

function parseValue (value) {
	if (value === "") return "";
	if (value === "true") return true;
	if (value === "false") return false;
	const num = Number(value);
	if (!Number.isNaN(num)) return num;
	return value;
}

function parseRawConfig (text) {
	if (!text.trim()) return {};
	return JSON.parse(text);
}

function updateRawConfigVisibility () {
	if (state.showRawConfig || state.forceRawConfig) {
		elements.rawConfigContainer.classList.remove("hidden");
		elements.configFields.style.display = "none";
		elements.toggleRaw.textContent = state.forceRawConfig ? "Raw JSON Only" : "Hide Raw JSON";
	} else {
		elements.rawConfigContainer.classList.add("hidden");
		elements.configFields.style.display = "flex";
		elements.toggleRaw.textContent = "View Raw JSON";
		if (elements.configFields.children.length === 0) addConfigRow();
	}
	refreshConfigControlsState();
}

function stripUiFields (module) {
	const copy = { ...module };
	delete copy.uiId;
	delete copy.__uiOrder;
	return copy;
}

function showBanner (message, tone = "") {
	elements.banner.textContent = message;
	elements.banner.className = tone ? tone : "";
}

function setupMirrorTracking () {
	if (!iframe) return;
	const handleReady = () => {
		syncPreviewAspect();
		syncOverlayGeometry();
		attachMirrorResizeObserver();
	};
	iframe.addEventListener("load", handleReady);
	if (iframe.contentDocument && iframe.contentDocument.readyState === "complete") {
		handleReady();
	}
	window.addEventListener("resize", () => {
		syncPreviewAspect();
		syncOverlayGeometry();
	});
	if (overlaySyncInterval) {
		clearInterval(overlaySyncInterval);
	}
	overlaySyncInterval = window.setInterval(syncOverlayGeometry, 5000);
}

function attachMirrorResizeObserver () {
	if (!iframe.contentWindow || !iframe.contentDocument) return;
	if (mirrorResizeObserver && mirrorResizeObserver.disconnect) {
		mirrorResizeObserver.disconnect();
	}
	const ResizeObserverCtor = iframe.contentWindow.ResizeObserver;
	if (!ResizeObserverCtor) return;
	mirrorResizeObserver = new ResizeObserverCtor(() => {
		syncPreviewAspect();
		syncOverlayGeometry();
	});
	mirrorResizeObserver.observe(iframe.contentDocument.documentElement);
}

function syncOverlayGeometry () {
	if (!iframe) return;
	const doc = iframe.contentDocument;
	if (!doc) return;
	const iframeRect = iframe.getBoundingClientRect();
	stagePositions.forEach((zoneInfo) => {
		const zone = overlayZones.get(zoneInfo.key);
		if (!zone) return;
		const selector = regionSelectorMap[zoneInfo.key];
		const target = selector ? doc.querySelector(selector) : null;
		if (!target) {
			zone.style.display = "none";
			return;
		}
		const rect = target.getBoundingClientRect();
		zone.style.display = "flex";
		zone.style.top = `${rect.top - iframeRect.top}px`;
		zone.style.left = `${rect.left - iframeRect.left}px`;
		zone.style.width = `${rect.width}px`;
		zone.style.height = `${Math.max(rect.height, 60)}px`;
	});
}

function syncPreviewAspect () {
	if (!iframe || !previewStage || !iframe.contentWindow) return;
	const doc = iframe.contentDocument;
	if (!doc) return;
	const width = doc.documentElement.scrollWidth || iframe.contentWindow.innerWidth;
	const height = doc.documentElement.scrollHeight || iframe.contentWindow.innerHeight;
	if (!width || !height) return;
	const ratio = (height / width) * 100;
	previewStage.style.paddingTop = `${ratio}%`;
}
