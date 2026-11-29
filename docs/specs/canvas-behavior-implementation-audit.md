# Canvas verification and known limits

## Verified workflows

CI Chromium verifies clean project creation, section sheet selection, canvas editing, and Save As/reopen. A separate browser test opens a 100-sheet example as an A1–A4 native copy and verifies source isolation and resolvable cross-sheet wire endpoints. The native file picker is mocked in CI.

Save As uses the browser file picker when available. Save writes to the selected file handle during the current page session. A supported browser can also download project JSON. Use **Recover browser draft** to restore the latest browser-local native draft.

- Model space opens with numbered rulers and an optional print frame. Guide, grid, snap, units, paper, margin, and view settings persist with the sheet.
- Native components open Properties when selected. The editor supports catalog placement, project symbols, terminal attachment, manual bends, junctions, reconnecting endpoints, and attached wire updates when components move.
- Chromium checks full-viewport Compact Canvas with at least 90% open space at six desktop and portrait viewport sizes. The dense-drawing fixture exercises 250 components and 1,200 wire segments on one sheet.
- The example workflow verifies native save and reopen, report output, and browser PDF generation. Native data retains electrical part identities, terminals, and cross-sheet links.

## Open verification

- Broader command, touch, and viewport coverage remains open.
- SVG import opens an image preview. DXF supports a documented subset of native geometry.
- Physical print output, title-block legibility across all paper settings, and benchmarks for the complete 50-project catalog remain to verify.
- Electrical checks describe the saved model. Engineering review and installation-specific verification remain required.

See the [editor guide](../../README.md) and [product requirements](../../adigunaiautocad%20pursuing%20goal.md).
