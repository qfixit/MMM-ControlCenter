const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const COMMENT_BANNER = [
	"/*",
	" * This file is managed by MMM-ControlCenter.",
	" * Manual edits are still possible but may be overwritten.",
	" */"
].join("\n");

class ControlCenterService {
	/**
	 * @param {object} options optional overrides
	 */
	constructor (options = {}) {
		this.positions = [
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
			{ key: "unassigned", label: "Unassigned" }
		];
		this.setOptions(options);
	}

	/**
	 * Update runtime options (config path, modules directory, template path).
	 * @param {object} options overrides
	 */
	setOptions (options = {}) {
		this.options = options;
		const configPath = options.configPath || global.configuration_file || `${global.root_path}/config/config.js`;
		this.configPath = path.resolve(configPath);

		const envModulesDir = process.env.MM_MODULES_DIR
			? process.env.MM_MODULES_DIR.replace(`${global.root_path}/`, "")
			: null;
		const modulesDir = options.modulesDir || envModulesDir || "modules";
		this.modulesDir = path.resolve(global.root_path, modulesDir);
		this.defaultModulesDir = path.resolve(global.root_path, "modules/default");
	}

	/**
	 * Returns payload used by the admin UI.
	 * @returns {object} config payload
	 */
	getUiState () {
		const config = this.readConfig();
		return {
			general: {
				language: config.language,
				locale: config.locale,
				units: config.units,
				timeFormat: config.timeFormat,
				zoom: config.zoom
			},
			modules: (config.modules || []).map((module, index) => ({
				...module,
				__uiOrder: index
			})),
			meta: {
				configPath: this.configPath,
				positions: this.positions
			}
		};
	}

	/**
	 * Lists installed modules from default and custom directories.
	 * @returns {object[]} modules list
	 */
	getAvailableModules () {
		const defaults = this.listModuleDir(this.defaultModulesDir, "default");
		const custom = this.listModuleDir(this.modulesDir, "custom").filter((entry) => entry.name !== "default");
		return [...defaults, ...custom];
	}

	/**
	 * Writes updated modules/general settings to config.js.
	 * @param {object[]} modules module definitions
	 * @param {object} general general settings overrides
	 */
	updateModules (modules = [], general = {}) {
		if (!Array.isArray(modules)) {
			throw new Error("Modules payload must be an array.");
		}

		const sanitizedModules = modules.map((module) => this.sanitizeModule(module));
		this.writeConfig((config) => {
			config.modules = sanitizedModules;
			if (general.language !== undefined) config.language = general.language;
			if (general.locale !== undefined) config.locale = general.locale;
			if (general.units !== undefined) config.units = general.units;
			if (general.timeFormat !== undefined) config.timeFormat = general.timeFormat;
			if (general.zoom !== undefined) config.zoom = general.zoom;
			return config;
		});
	}

	/**
	 * Clone a repository into the modules directory.
	 * @param {string} repoUrl git url
	 * @param {string} folderName optional destination folder name
	 * @returns {Promise<object>} result
	 */
	async installFromGit (repoUrl, folderName) {
		if (!repoUrl) {
			throw new Error("Repository URL is required.");
		}
		const sanitizedFolder = folderName && folderName.trim().length > 0
			? folderName.trim()
			: path.basename(repoUrl).replace(/\.git$/, "");

		const destination = path.join(this.modulesDir, sanitizedFolder);
		await fs.promises.mkdir(this.modulesDir, { recursive: true });
		if (fs.existsSync(destination)) {
			throw new Error(`Module folder ${sanitizedFolder} already exists.`);
		}

		const log = await this.spawnPromise("git", ["clone", "--depth", "1", repoUrl, destination], {
			cwd: this.modulesDir
		});
		return { target: sanitizedFolder, log };
	}

	/**
	 * Copy MMM-Template into a new module directory.
	 * @param {string} moduleName module name (MMM- prefix)
	 * @param {string} templateOverride optional template directory
	 * @returns {Promise<object>} copy info
	 */
	async scaffoldModule (moduleName, templateOverride) {
		if (!moduleName || !/^MMM-[\w-]+$/.test(moduleName)) {
			throw new Error("Provide a module name like MMM-WeatherBoard.");
		}

		const destination = path.join(this.modulesDir, moduleName);
		await fs.promises.mkdir(this.modulesDir, { recursive: true });
		if (fs.existsSync(destination)) {
			throw new Error(`Module ${moduleName} already exists.`);
		}

		const templateRoot = this.resolveTemplatePath(templateOverride);
		if (!templateRoot) {
			throw new Error("MMM-Template directory not found. Set MM_TEMPLATE_DIR or provide a path.");
		}

		fs.cpSync(templateRoot, destination, { recursive: true, errorOnExist: false });
		this.cleanTemplateArtifacts(destination, moduleName);
		return { destination };
	}

	/**
	 * Executes a system command and returns combined output.
	 * @param {string} command command
	 * @param {string[]} args args
	 * @param {object} options spawn options
	 * @returns {Promise<string>} output
	 */
	spawnPromise (command, args, options = {}) {
		return new Promise((resolve, reject) => {
			let stdout = "";
			let stderr = "";
			const child = spawn(command, args, options);
			child.stdout.on("data", (data) => {
				stdout += data.toString();
			});
			child.stderr.on("data", (data) => {
				stderr += data.toString();
			});
			child.on("error", (error) => reject(error));
			child.on("close", (code) => {
				if (code !== 0) {
					return reject(new Error(stderr || `Command ${command} exited with ${code}`));
				}
				resolve(stdout || stderr);
			});
		});
	}

	/**
	 * Load config.js from disk.
	 * @returns {object} config object
	 */
	readConfig () {
		this.ensureConfigExists();
		delete require.cache[this.configPath];
		const userConfig = require(this.configPath);
		try {
			return typeof structuredClone === "function"
				? structuredClone(userConfig)
				: JSON.parse(JSON.stringify(userConfig));
		} catch {
			return userConfig;
		}
	}

	/**
	 * Write config.js to disk using provided mutator.
	 * @param {Function} mutator function editing config object
	 */
	writeConfig (mutator) {
		const config = this.readConfig();
		const updated = mutator ? mutator(config) || config : config;
		this.persistConfig(updated);
	}

	/**
	 * Persist config data.
	 * @param {object} config config object
	 */
	persistConfig (config) {
		const body = `${COMMENT_BANNER}
let config = ${JSON.stringify(config, null, 2)};

if (typeof module !== "undefined") { module.exports = config; }
`;
		fs.writeFileSync(this.configPath, body, "utf8");
	}

	/**
	 * Ensure config.js exists by copying the sample file.
	 */
	ensureConfigExists () {
		if (fs.existsSync(this.configPath)) {
			return;
		}
		const sample = path.resolve(global.root_path, "config/config.js.sample");
		fs.copyFileSync(sample, this.configPath);
	}

	/**
	 * Prepare modules before saving.
	 * @param {object} module module definition
	 * @returns {object} sanitized module
	 */
	sanitizeModule (module = {}) {
		if (!module.module) {
			throw new Error("Every module requires the `module` property.");
		}

		const copy = { ...module };
		delete copy.__uiOrder;
		delete copy.uiId;
		delete copy.tempId;

		if (typeof copy.config === "string") {
			try {
				copy.config = JSON.parse(copy.config);
			} catch (error) {
				throw new Error(`Invalid JSON for module ${copy.module}: ${error.message}`);
			}
		}

		if (copy.config === undefined || copy.config === null) {
			copy.config = {};
		}

		if (copy.position === "unassigned") {
			delete copy.position;
		}

		return copy;
	}

	/**
	 * Find MMM-Template path.
	 * @param {string} templateOverride optional override
	 * @returns {string|undefined} template directory
	 */
	resolveTemplatePath (templateOverride) {
		const candidatePaths = [
			templateOverride,
			this.options.templateDir,
			process.env.MM_TEMPLATE_DIR,
			path.resolve(global.root_path, "../MMM-Template"),
			path.resolve(global.root_path, "../MMM-Template-main"),
			path.resolve(global.root_path, "../MMM-Template-main/MMM-Template-main"),
			path.resolve(global.root_path, "MMM-Template"),
			path.resolve(global.root_path, "MMM-Template-main"),
			path.resolve(global.root_path, "MMM-Template-main/MMM-Template-main")
		].filter(Boolean);

		for (const candidate of candidatePaths) {
			const resolved = path.resolve(candidate);
			if (fs.existsSync(path.join(resolved, "MMM-Template.js"))) {
				return resolved;
			}
		}

		return undefined;
	}

	/**
	 * Replace template placeholders with the target module name.
	 * @param {string} destination copy destination
	 * @param {string} moduleName module name
	 */
	cleanTemplateArtifacts (destination, moduleName) {
		const renamePairs = [
			["MMM-Template.js", `${moduleName}.js`],
			["template.css", `${moduleName}.css`]
		];

		for (const [from, to] of renamePairs) {
			const fromPath = path.join(destination, from);
			if (fs.existsSync(fromPath)) {
				fs.renameSync(fromPath, path.join(destination, to));
			}
		}

		const packageJson = path.join(destination, "package.json");
		if (fs.existsSync(packageJson)) {
			try {
				const pkg = JSON.parse(fs.readFileSync(packageJson, "utf8"));
				pkg.name = moduleName.toLowerCase();
				pkg.main = `${moduleName}.js`;
				if (pkg.description === "[Module description]") {
					pkg.description = `Custom MagicMirror module ${moduleName}`;
				}
				fs.writeFileSync(packageJson, JSON.stringify(pkg, null, 2));
			} catch (error) {
				// noop – leave package.json as-is on parse errors
			}
		}

		const gitFolder = path.join(destination, ".git");
		if (fs.existsSync(gitFolder)) {
			fs.rmSync(gitFolder, { recursive: true, force: true });
		}
	}

	/**
	 * List module directories in a path.
	 * @param {string} directory directory path
	 * @param {string} origin descriptor
	 * @returns {object[]} module entries
	 */
	listModuleDir (directory, origin) {
		try {
			return fs
				.readdirSync(directory, { withFileTypes: true })
				.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
				.map((entry) => {
					const modulePath = path.join(directory, entry.name);
					const packageJson = path.join(modulePath, "package.json");
					let description = "";
					if (fs.existsSync(packageJson)) {
						try {
							const pkg = JSON.parse(fs.readFileSync(packageJson, "utf8"));
							description = pkg.description || "";
						} catch {
							description = "";
						}
					}
					return {
						name: entry.name,
						origin,
						path: modulePath.replace(`${global.root_path}/`, ""),
						description
					};
				});
		} catch {
			return [];
		}
	}
}

module.exports = ControlCenterService;
