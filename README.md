# MMM-ControlCenter

MMM-ControlCenter is a companion module for [MagicMirror²](https://docs.magicmirror.builders/) that adds a full browser-based dashboard for managing layouts, module settings, and catalog installs without manually editing `config.js`. The UI runs at `http://<mirror-ip>:<port>/MMM-ControlCenter` and talks to a lightweight API that lives in the module’s Node helper.

## Highlights

- **Preview-first editing** – Drag module badges directly on top of a live MagicMirror preview. Zones map 1‑to‑1 with MagicMirror positions (Top Left, Lower Third, Fullscreen Above, etc.).
- **Temporary layout sandbox** – Move things around freely; nothing touches disk until you click **Save & Restart Later**. Restart MagicMirror when you are happy to apply the new config.
- **Inspector with smart fields** – The Module Inspector parses primitive JSON fields into simple text inputs. Complex/nested configs automatically fall back to RAW JSON editing.
- **Module drawer & catalog** – Keep modules in an “Unassigned” drawer, spawn new instances from the catalog, or clone Git repos/scaffold from MMM-Template directly from the browser.
- **One-click restart** – Configure an optional `restartCommand` (pm2/systemd/etc.) and use the “Save & Restart Now” button to apply changes immediately.
- **No core patches** – Everything ships as a standalone module that you can drop into any MagicMirror installation or push to GitHub as its own project.

## Installation

1. Copy this folder into your `modules` directory (e.g. `~/MagicMirror/modules/MMM-ControlCenter`), or clone it into its own repository and use `git clone` to pull it into `modules/`.

```sh
cd ~/MagicMirror/modules
git clone git clone https://github.com/qfixit/MMM-ControlCenter
cd MMM-ControlCenter
npm ci --omit=dev
```

2. Add the module to your `config.js`. Hiding it from the mirror UI is recommended:

```js
    {
      	module: "MMM-ControlCenter",
      	position: "bottom_bar", // or any position
      	hidden: true,
	config: {
		// optional overrides:
		// modulesDir: "modules",
		// templateDir: "/home/pi/MMM-Template",
		// configPath: "/home/pi/MagicMirror/config/config.js",
		// restartCommand: "pm2 restart mm",
		// showIndicator: false
  	}
    }
```

3. Restart MagicMirror. Visit `http://<mirror-ip>:<port>/MMM-ControlCenter` from a laptop/tablet on the same network.

## Usage Guide

### Drag & Drop Preview

- The preview loads the normal MagicMirror client in an `<iframe>` and overlays interactive zones.
- Drag module chips between zones to change their `position`. Drag within a zone to reorder modules relative to one another.
- The “Drawer” under the preview mirrors the special `unassigned` holding area—you can park modules there temporarily without deleting them.

### Module Inspector

- Click any chip to populate the inspector.
- Simple config properties (strings, numbers, booleans) appear as key/value rows. Use **Add Field** to append new entries.
- If a module uses nested objects or arrays, the inspector automatically shows a RAW JSON editor and disables the simple editor. Click **View Raw JSON** manually if you prefer that workflow.
- The inspector always keeps a synchronized copy in a hidden “temp” config; the real `config.js` is untouched until you click **Save & Restart Later**.

### Installing Modules

- **Catalog:** All folders from `modules/default` and your custom modules directory are listed. Click one to spawn an instance in the drawer.
- **Install from Git:** Runs `git clone --depth 1 <repo>` directly into your modules directory. You’ll need network access and `git` on the host.
- **MMM-Template:** Copies the template bundle (auto-discovered from the repo root, siblings like `../MMM-Template-main`, or `MM_TEMPLATE_DIR`). File names and `package.json` entries are patched with your module name.

### Saving / Restarting

- **Save & Restart Later** writes the JSON representation of your layout + general settings back to `config.js` with a short banner explaining that MMM-ControlCenter touched it.
- **Save & Restart Now** performs the same save operation and then runs the command specified by `config.restartCommand` (e.g. `pm2 restart mm` or `systemctl restart magicmirror`). If you don’t set `restartCommand`, the button will return an error reminding you to configure it.
- MagicMirror automatically reloads when the config timestamp changes, so even the “Later” button usually triggers a refresh if you’re running under pm2/systemd.
- **Reset Changes** reloads the last-saved `config.js` from disk and discards your local edits.

## API Endpoints

All endpoints are namespaced under `/MMM-ControlCenter/api`:

| Method | Path | Description |
| --- | --- | --- |
| GET | `/config` | Reads `config.js`, returns module list + general settings and metadata. |
| PUT | `/config/modules` | Persists the provided module array/general settings back to `config.js`. |
| GET | `/modules/available` | Lists modules in `modules/default` and your custom modules directory. |
| POST | `/modules/install` | `{ repoUrl, folderName? }` → clones via `git`. |
| POST | `/modules/scaffold` | `{ moduleName, templatePath? }` → copies MMM-Template and renames files. |
| GET | `/health` | Simple heartbeat used by monitoring tools. |

## Development Notes

- Built against MagicMirror 2.33+ (Node 22). No extra npm install is required—the UI is plain ES Modules and CSS.
- `lib/service.js` encapsulates everything related to reading/writing `config.js`, so you can reuse it in CLI tools or unit tests.
- The UI lives entirely in `public/`. Feel free to run a static server during development (e.g. `npx serve modules/MMM-ControlCenter/public`) and use a proxy for `api/` calls.
- When publishing to GitHub, include this entire folder as the repository root so users can `git clone` it into their `modules` directory.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for release history.
