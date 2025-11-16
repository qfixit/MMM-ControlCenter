const path = require("node:path");
const { exec } = require("node:child_process");
const express = require("express");
const NodeHelper = require("node_helper");
const ControlCenterService = require("./lib/service");

module.exports = NodeHelper.create({
	service: null,
	routesRegistered: false,
	moduleConfig: {},

	start () {
		this.service = new ControlCenterService();
		this.registerRoutes();
	},

	registerRoutes () {
		if (this.routesRegistered) return;
		this.routesRegistered = true;

		const router = express.Router();
		router.use(express.json({ limit: "5mb" }));

		router.get("/config", (_req, res) => {
			try {
				res.json(this.service.getUiState());
			} catch (error) {
				res.status(500).json({ error: error.message });
			}
		});

		router.put("/config/modules", async (req, res) => {
			try {
				this.service.updateModules(req.body.modules, req.body.general || {});
				let restartLog = null;
				if (req.body.restart) {
					restartLog = await this.restartMagicMirror();
				}
				res.json({ ok: true, state: this.service.getUiState(), restartLog });
			} catch (error) {
				res.status(400).json({ error: error.message });
			}
		});

		router.get("/modules/available", (_req, res) => {
			try {
				res.json({ modules: this.service.getAvailableModules() });
			} catch (error) {
				res.status(500).json({ error: error.message });
			}
		});

		router.post("/modules/install", async (req, res) => {
			try {
				const result = await this.service.installFromGit(req.body.repoUrl, req.body.folderName);
				res.json({ ok: true, result });
			} catch (error) {
				res.status(400).json({ error: error.message });
			}
		});

		router.post("/modules/scaffold", async (req, res) => {
			try {
				const result = await this.service.scaffoldModule(req.body.moduleName, req.body.templatePath);
				res.json({ ok: true, result });
			} catch (error) {
				res.status(400).json({ error: error.message });
			}
		});

		router.get("/health", (_req, res) => {
			res.json({ ok: true, updated: new Date().toISOString() });
		});

		this.expressApp.use("/MMM-ControlCenter/api", router);
		this.expressApp.use("/MMM-ControlCenter", express.static(path.join(__dirname, "public")));
	},

	restartMagicMirror () {
		return new Promise((resolve, reject) => {
			const command = this.moduleConfig && this.moduleConfig.restartCommand;
			if (!command) {
				return reject(new Error("restartCommand is not configured for MMM-ControlCenter."));
			}
			exec(command, { cwd: global.root_path }, (error, stdout, stderr) => {
				if (error) {
					return reject(new Error(stderr || error.message));
				}
				resolve(stdout || "Restart command executed.");
			});
		});
	},

	socketNotificationReceived (notification, payload) {
		if (notification === "MMM_CONTROL_CENTER_CONFIG") {
			this.moduleConfig = payload || {};
			if (!this.service) {
				this.service = new ControlCenterService(this.moduleConfig);
			} else {
				this.service.setOptions(this.moduleConfig);
			}
		}
	}
});
