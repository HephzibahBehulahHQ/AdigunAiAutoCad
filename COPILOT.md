# AutoCAD local product tools

Adigun BOT can read native sheet/component/wire/history counts, open native Electrical checks and source-backed symbol picker, undo/redo actual drawing commands, adjust drafting views and select visible objects. `new project` opens the native form for the user to complete; it does not invent a finished project. The tool registry and runtime live in this repository.

Local drawing tasks never enter hosted chat history. Hosted general help retains its existing safety and access checks and cannot inspect the drawing. Local tools refuse while the workspace is inert. Commands currently use English. No tool certifies code compliance or operates physical equipment.

Validation: existing product-bot Worker tests pass; Chromium/WebKit at 1440px/390px verify actual summaries, diagnostics, view and project-form actions, gate refusal and zero local /api/bot calls. The browser test serves the source and injects the same bot UI assets normally injected by the product Worker. Run `node scripts/copilot-browser.cjs` with Playwright engines and the product on port4192; COPILOT_BASE_URL, CHROMIUM_PATH and WEBKIT_PATH are optional overrides. Live deployment still requires production verification.
