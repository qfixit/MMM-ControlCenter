Module.register("MMM-ControlCenter", {
	defaults: {
		modulesDir: null,
		templateDir: null,
		configPath: null,
		restartCommand: null,
		showIndicator: true
	},

	start () {
		this.sendSocketNotification("MMM_CONTROL_CENTER_CONFIG", {
			modulesDir: this.config.modulesDir,
			templateDir: this.config.templateDir,
			configPath: this.config.configPath,
			restartCommand: this.config.restartCommand
		});
	},

	getStyles () {
		return ["MMM-ControlCenter.css"];
	},

	getDom () {
		const wrapper = document.createElement("div");
		wrapper.className = "mmm-controlcenter-indicator";
		if (this.config.showIndicator === false) {
			wrapper.classList.add("mmm-controlcenter-hidden");
			return wrapper;
		}

		const link = document.createElement("a");
		link.href = "/MMM-ControlCenter";
		link.textContent = "Open Control Center";
		link.target = "_blank";
		wrapper.append("Control Center:", " ", link);
		return wrapper;
	}
});
