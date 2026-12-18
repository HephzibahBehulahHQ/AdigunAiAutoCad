# AdigunAiAutoCad

Browser-based electrical CAD for drafting, wiring, and documenting native multi-sheet projects. The on-demand learning view renders the actual native S7-1200 loopback drawing and its model-derived I/O connections.

[Open Studio](https://adigunaiautocad.hephzibahbehulah.com/#studio) · [Example library](examples/real-projects/README.md) · [Workspace help](docs/HELP.md)

Studio opens in Compact Canvas at `/#studio`. The overview at `/` and Studio switch in the same tab. The bottom dock places four common symbols. Open the full workspace for Project Explorer, Symbols / Macros, and the complete Properties panel. Both layouts use readable sizing for newly placed symbols at 100% zoom. Double-click a part for contextual instance properties.

## Cinematic entrance

The product opens on a locally bundled electrical-cabinet inspection movie, with minimal title/entry, functional brand links, an icon dock and a slim footer. Settings switches to the preserved own S7-1200 workflow film, changes the native language/theme and controls motion. Explicit scene and pause choices stay in this browser. Search opens actual local example projects.

The book icon opens the actual CadEngine-derived S7-1200 drawing: trace the real DQ a.0 net, zoom/reset its viewport and export the native model-derived PLC I/O JSON. Detailed lesson steps are expandable in English, German, Yoruba and Nigerian Pidgin. Open the editable drawing for the real native placement/wiring tools; the bounded lesson does not modify your Studio document or simulate physical PLC execution.

See [cinematic scope and media](docs/CINEMATIC_LANDING.md). The private static review has no optional account/BOT service or streamed inventory-report endpoint; the original canonical Worker, server trial, account/BOT restrictions and full-report streaming remain unchanged. The strict client-library-scale release is still open.

## Production baseline

| Metric | Current value |
| --- | ---: |
| Published native projects | 14 |
| Published editable sheets | 754 |
| Sheets with connected electrical schematics | 285 |
| Distinct topologies with at least 100 authored sheets | 6 |
| Source-backed manufacturer order codes | 10,016 |
| Schematic symbol families | 40 |
| Order codes with terminal maps | 10,016 |
| Order codes with documented physical representations | 10,012 |
| Entries in the Common parts tab | 100 |
| Projects qualifying for the formal client library | 1 of 50 |
| Sheets in qualifying projects | 100 of 5,000 |

The inventory counts order codes, including variants that share a schematic family. Project Explorer opens independent editable copies. The pneumatic project is revision 1.45, with 124 sheets and 63 electrically connected schematics. Water-treatment dosing qualifies under brief 12. The strict release gate remains open.

## Edit a circuit

Open the [pressure-sensor drawing](https://adigunaiautocad.hephzibahbehulah.com/?example=terminal-marshalling&sheet=marshalling-analog-pressure) directly as an editable copy. Example links use the catalog ID in `example` and optionally the stable drawing ID in `sheet`. Save the copy locally to keep your edits.

Use **Automation → Browse PLC Components** to filter the PLC library by manufacturer, series, and module type. Open the [Siemens S7-1200 digital I/O loopback](https://adigunaiautocad.hephzibahbehulah.com/?example=s7-1200-io-loopback&sheet=plc-loopback) to trace one SM 1222 output to an SM 1221 input and a CPU input. **Automation → Export PLC I/O List** exports the exact module terminals and connected pin references.

While editing a published example, use **Copy source example sheet link** in the command palette to share the original drawing. Share the saved project file to send your edits.

Click a wire to open **Properties** for its color, line weight, and line type. Right-click a wire and choose **Select wires on this net** to select its visible segments on the current sheet. A palette stroke color change applies to the selection as one undoable edit.

The drafting viewport fills the workspace. Model coordinates use positive X to the right and positive Y downward, with negative coordinates available. New sheets start with the print frame hidden. Use **Toggle print frame**, **Fit print frame**, **Fit selection**, or **Go to origin** in the command palette. **Fit drawing to view** includes visible off-frame objects. Pan with middle-button drag or Space + drag, and use the wheel to zoom around the pointer.

**Create Project** opens model space with numbered rulers. Add a sheet in Project Explorer and select it to draft on its numbered tab. You can draw beyond the configured paper margins and turn the paper frame on when checking printed output. Older projects without a saved frame preference also open in model space.

In **Drafting settings**, change the display grid and snap intervals independently. Select inches or millimetres for the ruler and cursor readout. Drag from the top ruler for a horizontal guide or from the left ruler for a vertical guide. The Guides controls let you enter exact positions, lock, hide, or delete guides. Guides save with the sheet and stay out of drawing exports.

Drag a guide’s marker along its ruler to reposition it. Locked guides keep their position.

Use **Draw distance dimension** and drag between two drawing points to add a measured annotation. Edit the endpoints in Properties. The label follows the sheet’s display units while the endpoints remain in millimetres. The dimension measures its own endpoints and can be repositioned independently.

Use **Export full drawing as SVG** for all visible geometry, including off-frame objects. **Export print frame as SVG** and **Print drawing** use the configured paper size and warn before clipping off-frame geometry.

Select one or more drawing objects and use **Export selection as SVG** to export just those objects, cropped to their bounds.

Use **Export region as SVG** and drag a rectangle to crop the drawing view, including at negative coordinates. The SVG retains geometry outside the rectangle and clips it from view. Use selection export when the file should contain only specific objects.

Set each paper margin independently in Properties. Margins position the print frame and its title block, and are saved with the sheet without moving drawing objects.

For a custom sheet, choose **Custom** in the **Paper size** field in Properties, then set the width and height in millimetres. Print and frame SVG export use the saved dimensions.

Open **Symbol Library**, pick a component to see its terminals in **Properties**, then click its position on the sheet. The placed component is selected and its instance properties are ready to edit. A click on a placed component opens its properties as well. In the full workspace, turn off **Snap** for unrestricted movement. Compact Canvas uses its engineering grid. Click a pin marker to attach a wire exactly there, or enable **Object Snap** to attach when clicking near a pin.

Click **Project Explorer** or **Symbol Library** on the left rail to open or close that panel. The double-chevron button collapses the whole sidebar and restores the previous panel selection when reopened. In the library, filter **All parts** by category or type, browse **Common parts** for 100 representative manufacturer parts, or open **Project symbols** for definitions saved in your project.

The sidebar keeps the collection tabs and page buttons below its scrolling list. Each catalog row shows the model and order code, with the full name available on hover. Collapse the sidebar to expand the drawing area on a narrow screen.

The top **Documentation** menu opens the bill of materials, exports the wire list, and prints the project set. **Drawing Setup** opens the sheet’s drafting settings and controls its print frame. Open any top menu with a click or the Down Arrow key, then use the arrow keys and Enter to run a command.

The icon rows include grid and terminal snap, Ortho, view and selection tools, horizontal and vertical lines, dimensioning, junctions, alignment, and symbol transforms. Hover over an icon for its full name. **More drawing and editing tools** lists the actions that fit outside the visible row.

Use **Trim line** or **Extend line** to pick a straight drafting boundary and then the end of another straight line. **Offset line** copies the selected drafting line at a signed distance in millimetres. **Join wire crossing** creates an electrical junction at a crossing and draws a junction dot. **Mirror horizontally** and **Rotate 90° clockwise** preserve native component terminal attachments.

Shift-click a sidebar symbol to quick-insert it at a clear location in the visible drawing. If no candidate fits, the editor opens the placement preview so you can choose a spot.

The component bank inventory is available in [JSON](docs/reports/component-bank.json) and [CSV](docs/reports/component-bank.csv). It is generated from the same native definitions the editor uses. Physical dimensions in the inventory describe the manufacturer part. The schematic dimensions and terminal coordinates describe the editable symbol.

For components with a physical view, pick the part and check **Place panel outline** in Properties before clicking the sheet. The outline uses the manufacturer width and height in millimetres. Consult the manufacturer documentation for installation clearance and mounting locations.

With a sheet open, you can also drag a symbol from the sidebar and drop it on the drawing. The preview marks overlaps, and a successful drop opens Properties.

To author a reusable symbol, select unrotated lines, rectangles, or circles and run **Create project symbol from selection**. Enter a name and terminal coordinates in millimetres relative to the selection center. The symbol appears under **Project symbols** and stays with the drawing after Save and Open.

Use **Wire** to click two pin anchors for an automatic orthogonal route. To draw your own route, click the first pin, click the sheet to place bends, then click the destination pin. Press **Space** while routing to switch the preview elbow. Each click keeps the elbow you see. Press **Enter** to finish at the last placed bend with an open end, or **Esc** to cancel. In **Select** mode, select a wire to change its color or use **Reconnect start** / **Reconnect end** to attach to a terminal, join another wire, or leave an open endpoint. Moving either component keeps its wire endpoint attached and leaves the manual bends in place.

New catalog symbols use an ergonomic drawing size in both layouts. Existing drawings use the symbol scale saved in each instance. Drag a selected symbol's corner handle or edit **Symbol scale** in Properties to resize it proportionally. Attached wires follow the pins, and the editor rejects edits that introduce a component overlap. The manufacturer's dimensions remain available separately in Properties.

To redraw a wire between its existing terminals, select the wire and choose **Reroute wire** in Properties. Click the drawing to set replacement bends, then press **Enter** or choose **Apply wire route**. Applying without bends restores the automatic route. Press **Esc** to cancel.

Click the handle above a selected symbol to rotate it one quarter turn, or set **Rotation** in Properties. Attached wires follow the rotated pins.

To join circuits across sheets, draw a wire with one free end on each sheet. Open **Electrical checks** on either sheet, select both ends under **Connect wire ends across sheets**, and name the connection. The resulting arrows open the corresponding sheets. Use **Remove link** under **Cross-sheet links on this sheet** to free the endpoints for reconnecting. Undo restores the link.

Drawing Undo and Redo follow edit order across sheet navigation and reopen the sheet containing the affected edit. Deleting a sheet clears drawing history.

In **Electrical checks**, use **Export device index CSV** for component references and part numbers across the project, or **Export sheet index CSV** for sheet order, titles, paper formats, scales, and revisions.

Use **Find wires** in the current sheet's Wire List to search by wire ID, net, cable and core, or terminal reference. **Locate wire** zooms to the segment and opens its Properties.

Electrical checks flags wired protective-earth terminals when their connected net has no explicit **PE** potential designation. The finding links to the affected terminals for review.

**Open** accepts ASCII DXF model-space lines, circles, and straight polylines as editable drawing geometry in a new project. The import converts supported drawing units to millimetres, treats unitless coordinates as millimetres, and preserves the original layer name on each imported entity. Blocks, arcs, bulged polylines, and other unsupported entities are listed when skipped. Use native project JSON to save the imported drawing. DXF geometry has no electrical part or net identities.

The browser bundles [dxf-parser 1.1.2](https://github.com/gdsestimating/dxf-parser) from its pinned npm tarball. The [parser license](vendor/dxf-parser-LICENSE.txt) and [bundled loglevel license](vendor/loglevel-LICENSE.txt) are included.

In the command palette, **Export current sheet as DXF** writes visible lines, circles, and line segments from wires, rectangles and freehand paths in millimetres. The PT 2,5-MT disconnect exports as line and circle geometry matching its saved knife position. Project symbols export their line, rectangle, and circle geometry with terminal marks. The command reports other skipped component symbols, text and unsupported shapes. Use native project JSON for electrical connectivity, sheet structure and drawing styles. The export uses [DXF Writer 2.8.9](https://github.com/dxfjs/writer) under its [MIT license](vendor/dxf-writer-LICENSE.txt).

Use **Print project set** in the command palette to print every sheet in project order. Choose **Save as PDF** in the browser print dialog for a single project PDF.

## Repository and verification

- `index.html`, `cad-engine.js`, `terminal-catalog.js`, `cad-dxf.js`, and `service-worker.js` provide the static editor and offline support.
- `examples/real-projects/` contains the native example projects and their release brief manifest. `scripts/` includes deterministic authoring, report generation, validation, and deployment staging.
- `cloudflare/` and `supabase/migrations/` provide the optional account and Adigun BOT deployment. The static editor can run without those services.
- `docs/reports/` contains generated component and project validation data. `docs/specs/` records the workspace requirements and verified behavior.

Serve the repository root over HTTP with a static server for local browsing. Cloudflare Workers serves the production editor and its account and BOT endpoints. The static Pages workflow runs while the repository is public. The public build file set and validation commands are in [the Pages workflow](.github/workflows/deploy-pages.yml).

Run these checks with Node.js 24.

```sh
node --test cad-engine.test.js cad-engine-project.test.js tests/*.test.mjs
node scripts/export-component-bank.js
node scripts/project-library-validation.js --check
```

[CAD CI](.github/workflows/cad-engine-tests.yml) installs pinned Playwright and Chromium and runs the browser workflow. Regenerate changed reports with the corresponding script's `--write` option.

## Client release gate

Run [Verify client release](.github/workflows/verify-client-release.yml) on the release candidate. Its library gate requires 50 distinct mapped projects, each with at least 100 meaningfully authored sheets and 70 electrically connected sheets. The equivalent library check is:

```sh
node scripts/project-library-validation.js --check --require-release-scale
```

The ordinary project report validates the published examples. The strict gate currently reports 1 qualifying project and 100 qualifying sheets. Six further briefs have published projects and 43 have no mapped example. The [acceptance specification](adigunaiautocad%20pursuing%20goal.md) defines the broader client verification and engineering review requirements.
