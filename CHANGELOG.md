# MMM-ControlCenter Changelog

## 0.3.0 - 2025-11-16

- Added “Save & Restart Now” workflow with optional `restartCommand` so the UI can trigger pm2/systemd restarts after persisting `config.js`.
- Reworked the preview overlay to read the actual `.region` positions from the iframe so outlines match the live mirror layout and scale to the mirror’s native aspect ratio.
- Moved the key/value config editor below the General Settings block, added default-dark dropdown menus, and disabled editors while no module is selected.
- Added optional alignment helpers (ResizeObserver + periodic sync) so drag targets stay glued to the preview even after the iframe resizes or reloads.

## 0.2.0 - 2025-11-16

- Rebuilt the project as a standalone MagicMirror module (no core patches required).
- Added live-preview overlay so modules can be dragged directly on top of the mirror view.
- Added drawer/unassigned workflow and module catalog integration.
- Improved inspector with smart key/value fields and optional raw JSON view.
- Added general settings form, Git installer, and MMM-Template scaffolding endpoints.
