'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
require('./cad-engine.js');

const engine = globalThis.AdigunCADEngine;
const { electricalStructureHash, summarizeSheetContent } = require('./scripts/project-library-validation.js');

test('library sheet audit finds copied content and hidden-only sheets', () => {
  const note = (sheetId, text, extra) => ({ kind: 'text', id: sheetId + text, sheetId, x: 10, y: 20, text, ...extra });
  const result = summarizeSheetContent({
    sheets: ['original', 'copy', 'distinct', 'hidden'].map(id => ({ id })),
    objects: [note('original', 'Supply sizing'), note('original', 'Terminal map'),
      note('copy', 'Terminal map', { groupId: 'copy-group' }), note('copy', 'Supply sizing'),
      note('distinct', 'Supply sizing'), note('distinct', 'Installation clearances'),
      note('hidden', 'Supply sizing', { hidden: true })]
  });
  assert.equal(result.authoredSheetCount, 3);
  assert.equal(result.contentObjectCount, 6);
  assert.deepEqual(result.emptyContentSheetIds, ['hidden']);
  assert.deepEqual(result.repeatedContentSheets, [{ id: 'copy', matches: 'original' }]);
});

test('library structure fingerprint distinguishes terminal changes from renamed copies', () => {
  const project = { objects: [
    { kind: 'component-instance', componentId: 'relay', sheetId: 'control', ref: 'K1' },
    { kind: 'component-instance', componentId: 'terminal', sheetId: 'field', ref: 'X1' }
  ] };
  const nets = [{ wireIds: ['wire-a'], pins: [
    { sheetId: 'control', ref: 'K1', number: '14' }, { sheetId: 'field', ref: 'X1', number: '1' }
  ] }];
  const renamedProject = { objects: project.objects.map(device => ({ ...device, ref: device.ref + '0', sheetId: 'renamed-' + device.sheetId })).reverse() };
  const routedNets = [{ wireIds: ['new-segment-1', 'new-segment-2'], pins: nets[0].pins
    .map(pin => ({ ...pin, ref: pin.ref + '0', sheetId: 'renamed-' + pin.sheetId })).reverse() }];
  const fingerprint = electricalStructureHash(project, nets);
  assert.equal(electricalStructureHash(renamedProject, routedNets), fingerprint);
  routedNets[0].pins.find(pin => pin.ref === 'K10').number = '12';
  assert.notEqual(electricalStructureHash(renamedProject, routedNets), fingerprint);
});
test('DXF preserves disconnect knife position and symbol transform as geometry', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const disconnect = engine.createInstance('phoenix-contact-3210156', 100, 200, 'X1');
  disconnect.rotation = 90;
  disconnect.symbolScale = 2;
  for (const [position, expected] of [['open', 122], ['closed', 100]]) {
    disconnect.properties.knifePosition = position;
    const exported = await globalThis.AdigunDXF.exportDrawing([disconnect]);
    assert.deepEqual(exported.unsupported, []);
    const { project } = globalThis.AdigunDXF.importDrawing(exported.text, 'Disconnect geometry', 'disconnect-dxf');
    const lines = project.objects.filter(object => object.kind === 'line');
    assert.equal(lines.length, 3);
    assert.ok(lines.some(line => Math.abs(line.x1 - 100) < 1e-7 && Math.abs(line.y1 - 176) < 1e-7
      && Math.abs(line.x2 - expected) < 1e-7 && Math.abs(line.y2 - 224) < 1e-7));
    assert.equal(project.objects.filter(object => object.kind === 'circle').length, 4);
  }
});

test('DXF exports the selected Finder relay step as editable contact geometry', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const relay = engine.createInstance('finder-202882300000', 100, 200, 'K1');
  const initial = await globalThis.AdigunDXF.exportDrawing([relay]);
  relay.properties.switchingStep = '4';
  const selected = await globalThis.AdigunDXF.exportDrawing([relay]);
  assert.deepEqual(initial.unsupported, []);
  assert.deepEqual(selected.unsupported, []);
  const imported = globalThis.AdigunDXF.importDrawing(selected.text, 'Relay geometry', 'relay-dxf');
  const segments = imported.project.objects.filter(object => object.kind === 'line');
  assert.equal(segments.length, engine.coilAndContactGeometry(relay).segments.length);
  assert.ok(segments.some(line => line.x1 === 132 && line.y1 === 191 && line.x2 === 137 && line.y2 === 191));
});

test('Festo solenoid exposes separate winding and earth anchors in CAD and DXF', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const coil = engine.createInstance('festo-4527', 100, 200, 'Y1');
  coil.rotation = 90;
  assert.equal(engine.validateInstance(coil).valid, true);
  assert.deepEqual(engine.worldPins(coil).map(pin => pin.number), ['1', '2', 'PE']);
  assert.equal(engine.billOfMaterials([coil]).rows[0].partNumber, '4527');
  const exported = await globalThis.AdigunDXF.exportDrawing([coil]);
  assert.deepEqual(exported.unsupported, []);
  const parsed = globalThis.AdigunDXF.importDrawing(exported.text, 'Solenoid', 'solenoid-dxf');
  assert.equal(parsed.project.objects.filter(object => object.kind === 'circle').length, 3);
});

test('Vishay rectifier polarity survives rotation and editable DXF export', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const diode = engine.createInstance('vishay-1n4007-e3-54', 100, 200, 'V1');
  diode.rotation = 180;
  assert.deepEqual(engine.worldPins(diode).map(pin => [pin.number, pin.x]), [['A', 150], ['K', 50]]);
  const exported = await globalThis.AdigunDXF.exportDrawing([diode]);
  assert.deepEqual(exported.unsupported, []);
  const parsed = globalThis.AdigunDXF.importDrawing(exported.text, 'Rectifier', 'rectifier-dxf');
  assert.equal(parsed.project.objects.filter(object => object.kind === 'circle').length, 2);
});

test('DXF exports Ultra Quick, miniature and NH fuse symbols with editable terminal marks', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  for (const code of ['eti-004110550', 'eti-006710319', 'eti-004116400']) {
    const fuse = engine.createInstance(code, 100, 200, 'F1');
    fuse.rotation = 90;
    const exported = await globalThis.AdigunDXF.exportDrawing([fuse]);
    assert.deepEqual(exported.unsupported, []);
    const { project } = globalThis.AdigunDXF.importDrawing(exported.text, 'Fuse geometry', 'fuse-dxf');
    const contacts = project.objects.filter(object => object.kind === 'circle');
    assert.deepEqual(contacts.map(pin => [pin.x,pin.y]), [[100,164],[100,236]]);
    assert.equal(project.objects.filter(object => object.kind === 'line').length, 5);
  }
});

test('DXF retains every EB2 pole terminal when exporting rotated breaker geometry', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const breaker = engine.createInstance('eti-004671027', 100, 200, 'Q1');
  breaker.rotation = 90;
  const exported = await globalThis.AdigunDXF.exportDrawing([breaker]);
  assert.deepEqual(exported.unsupported, []);
  const { project } = globalThis.AdigunDXF.importDrawing(exported.text, 'Breaker geometry', 'eb2-dxf');
  const terminals = project.objects.filter(object => object.kind === 'circle' && Math.abs(object.x2 - object.x - 2.6) < 1e-6);
  assert.deepEqual(terminals.map(pin => [pin.x, pin.y]), [
    [142, 146], [58, 146], [142, 182], [58, 182], [142, 218], [58, 218], [142, 254], [58, 254]
  ]);
});

test('DXF exports the ETITEC A MOV, local disconnector and attachment marks', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const arrester = engine.createInstance('eti-002442830', 100, 200, 'FV1');
  const exported = await globalThis.AdigunDXF.exportDrawing([arrester]);
  assert.deepEqual(exported.unsupported, []);
  const { project } = globalThis.AdigunDXF.importDrawing(exported.text, 'Overhead surge arrester', 'etitec-a-dxf');
  const pins = project.objects.filter(object => object.kind === 'circle');
  assert.deepEqual(pins.map(pin => [pin.x, pin.y]), [[100, 158], [100, 242]]);
  assert.equal(project.objects.filter(object => object.kind === 'line').length, 11);
});

test('DXF exports duplicate terminal marks for the modular ETITEC SM power buses', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const device = engine.createInstance('eti-002440563', 200, 200, 'FV1');
  const exported = await globalThis.AdigunDXF.exportDrawing([device]);
  assert.deepEqual(exported.unsupported, []);
  const { project } = globalThis.AdigunDXF.importDrawing(exported.text, 'Twin terminal protection', 'etitec-sm-dxf');
  const marks = project.objects.filter(object => object.kind === 'circle' && Math.abs(object.x2 - object.x - 2.6) < 1e-6);
  assert.equal(marks.length, 13);
  assert.deepEqual(marks.filter(pin => pin.y === 256).map(pin => pin.x), [192, 208]);
});

test('DXF round-trips all five primary taps and four independent secondary terminal marks', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const transformer = engine.createInstance('eti-003801812', 100, 200, 'T1');
  const exported = await globalThis.AdigunDXF.exportDrawing([transformer]);
  assert.deepEqual(exported.unsupported, []);
  const { project } = globalThis.AdigunDXF.importDrawing(exported.text, 'ETITRAFO winding layout', 'etitrafo-dxf');
  const marks = project.objects.filter(object => object.kind === 'circle');
  assert.deepEqual(marks.filter(pin => pin.y === 154).map(pin => pin.x), [36, 68, 100, 132, 164]);
  assert.deepEqual(marks.filter(pin => pin.y === 246).map(pin => pin.x), [52, 84, 116, 148]);
});

test('DXF exports editable custom symbol shapes and transformed terminal marks', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const symbol = {
    id: 'user-symbol-test', name: 'Test fixture',
    geometry: [
      { kind: 'rect', x: -10, y: -8, x2: 10, y2: 8 },
      { kind: 'line', x: -18, y: 0, x2: -10, y2: 0 },
      { kind: 'circle', x: 0, y: 0, x2: 4, y2: 0 }
    ],
    pins: [{ number: '1', x: -18, y: 0 }]
  };
  const instance = engine.createInstance(symbol.id, 100, 200, 'X1', symbol);
  instance.rotation = 180;
  instance.symbolScale = 2;
  const exported = await globalThis.AdigunDXF.exportDrawing([instance]);
  assert.deepEqual(exported.unsupported, []);
  const { project } = globalThis.AdigunDXF.importDrawing(exported.text, 'Custom geometry', 'custom-dxf');
  assert.equal(project.objects.filter(object => object.kind === 'line').length, 5);
  const circles = project.objects.filter(object => object.kind === 'circle');
  assert.equal(circles.length, 2);
  assert.ok(circles.some(circle => Math.abs(circle.x - 136) < 1e-7 && Math.abs(circle.y - 200) < 1e-7
    && Math.abs(circle.x2 - circle.x - 6) < 1e-7 && circle.dxfLayer === 'devices'));
});

const sampleDxf = [
  '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '1', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', 'OUTLINE', '10', '1', '20', '2', '11', '3', '21', '4',
  '0', 'CIRCLE', '8', 'CUTOUTS', '10', '6', '20', '4', '40', '1',
  '0', 'ARC', '8', '0', '10', '10', '20', '2', '40', '1', '50', '0', '51', '90',
  '0', 'ENDSEC', '0', 'EOF', ''
].join('\n');

test('DXF imports and exports supported planar geometry and reports skipped entities', async () => {
  globalThis.DxfParser = require('./vendor/dxf-parser-1.1.2');
  require('./cad-dxf');
  const { project, unsupported } = globalThis.AdigunDXF.importDrawing(sampleDxf, 'Drawing outline', 'dxf-regression');
  assert.deepEqual(unsupported, ['ARC × 1']);
  const [line, circle] = project.objects;
  assert.equal(project.objects.length, 2);
  assert.deepEqual([line.kind, line.dxfLayer, line.x1, line.y1, line.x2, line.y2], ['line', 'OUTLINE', 25.4, -50.8, 3 * 25.4, -101.6]);
  assert.equal(circle.kind, 'circle');
  assert.ok(Math.abs(circle.x2 - circle.x - 25.4) < 1e-9);
  assert.deepEqual(engine.parseProject(engine.serializeProject(project)).project.objects, project.objects);
  const exported = await globalThis.AdigunDXF.exportDrawing([line, { ...circle, lineType: 'dotted' },
    { kind: 'wire', x1: 0, y1: 0, x2: 50, y2: 30, stroke: '#164eac', lineType: 'dashed' }, { kind: 'component-instance' }]);
  assert.deepEqual(exported.unsupported, ['component-instance × 1']);
  assert.equal(new globalThis.DxfParser().parseSync(exported.text).header.$INSUNITS, 4);
  const reopened = globalThis.AdigunDXF.importDrawing(exported.text, 'Round trip', 'dxf-round-trip');
  const [restoredLine, restoredCircle, horizontal, vertical] = reopened.project.objects;
  assert.deepEqual([restoredLine.lineType, restoredCircle.lineType, horizontal.lineType, vertical.lineType],
    [undefined, 'dotted', 'dashed', 'dashed']);
  assert.deepEqual(restoredLine, line);
  assert.deepEqual(restoredCircle, { ...circle, lineType: 'dotted' });
  assert.deepEqual([horizontal.x1, horizontal.y1, horizontal.x2, horizontal.y2, vertical.x1, vertical.y1, vertical.x2, vertical.y2],
    [0, 0, 50, 0, 50, 0, 50, 30]);
});

function makeLargeDrawingFixture(pageCount = 10, rowsPerSheet = 5) {
  const sheets = [];
  const objects = [];
  const crossSheetConnections = [];
  for (let page = 0; page < pageCount; page += 1) {
    const sheetId = 'scale-' + page;
    sheets.push({ id: sheetId, number: 'A2/' + String(page + 1).padStart(3, '0'), name: 'Terminal routes ' + (page + 1), projectSectionId: 'A2' });
    for (let row = 0; row < rowsPerSheet; row += 1) {
      const y = 150 + row * 100;
      const addWire = (id, x1, x2) => objects.push({ id, kind: 'wire', sheetId, x1, y1: y, x2, y2: y });
      for (let column = 0; column < 5; column += 1) {
        const x = 180 + column * 180;
        const position = page * rowsPerSheet * 5 + row * 5 + column + 1;
        objects.push({ id: 'scale-terminal-' + position, kind: 'component-instance', schemaVersion: 1,
          ref: 'X' + position, componentId: 'phoenix-contact-3212144', sheetId, x, y, rotation: 0,
          properties: { terminalStrip: 'XT1', position: String(position), marking: '', comment: '' } });
        if (column === 4) continue;
        for (let segment = 0; segment < 6; segment += 1) {
          const from = x + 35 + segment * 18;
          addWire('scale-wire-' + position + '-' + segment, from, segment === 5 ? x + 145 : from + 18);
        }
      }
      if (page > 0) addWire(sheetId + '-receive-' + row, 80, 145);
      if (page === pageCount - 1) continue;
      const send = sheetId + '-send-' + row;
      const nextSheet = 'scale-' + (page + 1);
      addWire(send, 935, 1020);
      crossSheetConnections.push({ id: send, name: 'Route ' + (row + 1), endpoints: [
        { sheetId, wireId: send, point: { x: 1020, y } },
        { sheetId: nextSheet, wireId: nextSheet + '-receive-' + row, point: { x: 80, y } }
      ] });
    }
  }
  const project = 'Large drawing regression';
  return engine.copyExampleProject({ format: engine.projectFormat, version: engine.projectVersion,
    componentSchemaVersion: engine.componentSchemaVersion, netSchemaVersion: engine.netSchemaVersion,
    project, activeSheet: sheets[0].id, sheets, objects, crossSheetConnections }, 'large-drawing-regression', project);
}

test('workspace boot always starts with no active project, drawing tab, or automatic example', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].find(match => !/\bsrc\s*=/.test(match[1]))[2];
  assert.match(inline, /state\.projectModel=null;state\.projectName='';state\.sheet=null;/);
  assert.match(inline, /projectTree'\)\.replaceChildren\(emptyProject\)/);
  assert.match(inline, /sheetTabs \.document-tab\[data-sheet\].*?tab\.remove\(\)/);
  assert.match(inline, /\$\$\('#sheetTabs \.document-tab\[data-sheet\]'\)\.forEach/);
  assert.match(inline, /\$\('#newSheet'\)\.hidden=true/);
  assert.match(inline, /window\.addEventListener\('beforeunload'/);
  assert.match(inline, /setProjectSheetDrawingScale\(sheet,input\.value\)/);
  assert.doesNotMatch(inline.slice(inline.lastIndexOf('state.projectModel=null;')), /copyExampleProject\(/);
});

test('Save As uses a local project file picker and subsequent Save writes to that chosen file', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].find(match => !/\bsrc\s*=/.test(match[1]))[2];
  assert.match(inline, /\['Save project as…','save-as','Ctrl Shift S'\]/);
  assert.match(inline, /window\.showSaveFilePicker/);
  assert.match(inline, /const handle=projectSaveHandle;[\s\S]*?handle\.createWritable\(\);assertNativeIdentity\(owner\)/);
  assert.match(inline, /if\(e\.ctrlKey&&e\.shiftKey&&e\.key\.toLowerCase\(\)==='s'\)\{e\.preventDefault\(\);saveProjectAs\(\);return;\}/);
  assert.match(inline, /openNativeProject\(parsed\.project,f\.name\)/);
  assert.match(inline, /function openNativeProject[\s\S]*?projectSaveHandle=null;state\.projectName/);
});

test('canvas audit reflects the current local Save As and reopen limits', () => {
  const audit = fs.readFileSync(path.join(__dirname, 'docs/specs/canvas-behavior-implementation-audit.md'), 'utf8');
  assert.match(audit, /Save As uses the browser file picker when available/);
  assert.match(audit, /Save writes to the selected file handle during the current page session/);
  assert.match(audit, /Recover browser draft/);
  assert.match(audit, /CI Chromium verifies clean project creation, section sheet selection, canvas editing, and Save As\/reopen/);
  assert.match(audit, /opens a 100-sheet example as an A1–A4 native copy/);
  assert.match(audit, /source isolation and resolvable cross-sheet wire endpoints/);
  assert.match(audit, /native file picker is mocked/);
});

async function verifySidebarLayout(page, address) {
  await page.goto(address+'?layout=full#studio');
  await page.locator('#editableExampleProjects [data-example-project]').first().waitFor();
  for (const [width, height] of [[1440, 900], [850, 620], [641, 560], [430, 730]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(mobile => document.querySelector('#workspace').classList.contains('mobile-tools') === mobile, width <= 640);
    const layout = await page.locator('#sidepanel').evaluate(sidebar => {
      const [canvas, common, catalog, projects, pagination] = [
        '#canvasStage', '[data-symbol-view="common"]', '#symbolList', '#editableExampleProjects', '#catalogPages'
      ].map(selector => document.querySelector(selector));
      const side = sidebar.getBoundingClientRect();
      const tab = common.getBoundingClientRect();
      const pages = pagination.getBoundingClientRect();
      return {
        sideWidth: side.width,
        canvasLeft: canvas.getBoundingClientRect().left,
        sideRight: side.right,
        commonVisible: tab.width > 0 && tab.left >= side.left && tab.right <= side.right && tab.bottom <= side.bottom,
        paginationVisible: pages.height > 0 && pages.bottom <= tab.top,
        catalogOverflow: catalog.scrollWidth - catalog.clientWidth,
        projectOverflow: projects.scrollWidth - projects.clientWidth
      };
    });
    assert.ok(layout.sideWidth > 0 && layout.sideWidth <= 232, JSON.stringify(layout));
    assert.ok(layout.canvasLeft >= layout.sideRight - 1, 'the sidebar and canvas are docked side by side');
    assert.ok(layout.commonVisible && layout.paginationVisible, JSON.stringify(layout));
    assert.ok(layout.catalogOverflow <= 1 && layout.projectOverflow <= 1, JSON.stringify(layout));
  }
  const canvas=page.locator('#canvasStage');
  const openWidth=(await canvas.boundingBox()).width;
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  assert.ok((await canvas.boundingBox()).width > openWidth + 100, 'collapsing the sidebar gives the grid its space back');
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  await page.locator('#symbolSearch').fill('6ES7212-1AE40-0XB0');
  const longPart=page.locator('#symbolList [data-insert="siemens-6es7212-1ae40-0xb0"]');
  assert.equal(await longPart.locator('.symbol-order-code').textContent(), '6ES7212-1AE40-0XB0');
  assert.match(await longPart.getAttribute('title'), /SIMATIC S7-1200 CPU 1212C/);
  await page.close();
}

async function verifyDraftShortcuts(page,address){
  await page.setViewportSize({width:1920,height:950});
  await page.goto(address+'?layout=full#studio');
  page.setDefaultTimeout(8000);
  const model=engine.createProjectModel('shortcut-project','Drafting shortcuts');
  const sheet=engine.addProjectSheet(model,'A2','Drafting checks','shortcut-sheet');
  model.activeSheetId=sheet.id;
  const part={...engine.createInstance('phoenix-contact-3212144',115,210,'X1'),id:'shortcut-terminal'};
  const pin=engine.worldPins(part)[0];
  const segment=(id,kind,x1,y1,x2,y2)=>({id,kind,x:x1,y:y1,x1,y1,x2,y2,sheetId:sheet.id});
  const objects=[
    {...part,sheetId:sheet.id},
    segment('boundary','line',230,50,230,150),
    segment('trim-target','line',170,80,290,80),
    segment('extend-target','line',240,110,300,110),
    segment('cross-h','wire',270,200,370,200),
    segment('cross-v','wire',320,160,320,245),
    segment('arrange-1','line',60,260,80,260),
    segment('arrange-2','line',140,280,160,280),
    segment('arrange-3','line',270,266,290,266),
    {...segment('attached','wire',pin.x,pin.y,pin.x-40,pin.y),
      pinAttachments:{start:{instanceId:part.id,pinId:pin.id},end:null}}
  ];
  const initial=engine.serializeProject({
    project:model.name,projectModel:model,sheets:[sheet],activeSheet:sheet.id,objects,
    view:{x:0,y:0,w:420,h:297}
  });
  await page.locator('#openFile').setInputFiles({name:'Shortcuts.adigun.json',mimeType:'application/json',buffer:Buffer.from(initial)});
  await page.locator('#sheetTabs .document-tab[data-sheet]').first().waitFor();
  const drawing=page.locator('#userDrawings');
  const object=id=>drawing.locator('[data-object="'+id+'"]');
  const button=name=>page.getByRole('button',{name,exact:true});
  for(const name of ['Snap to grid','Snap to terminals','Ortho lock']){
    const tool=button(name);
    const before=await tool.getAttribute('aria-pressed');
    await tool.click();
    assert.notEqual(await tool.getAttribute('aria-pressed'),before);
    await tool.click();
    assert.equal(await tool.getAttribute('aria-pressed'),before);
  }
  const screen=(x,y)=>drawing.evaluate((node,xy)=>{
    const result=new DOMPoint(...xy).matrixTransform(node.getScreenCTM());
    return [result.x,result.y];
  },[x,y]);
  const click=async(x,y)=>page.mouse.click(...await screen(x,y));
  const drag=async(x1,y1,x2,y2)=>{
    await page.mouse.move(...await screen(x1,y1));await page.mouse.down();
    await page.mouse.move(...await screen(x2,y2),{steps:5});await page.mouse.up();
  };
  const save=async count=>{
    await page.keyboard.press('Control+Shift+S');
    await page.waitForFunction(expected=>window.__savedProjectWrites.length===expected,count);
    const text=await page.evaluate(()=>window.__savedProjectWrites.at(-1));
    const parsed=engine.parseProject(text);
    assert.equal(parsed.valid,true,parsed.errors.join(' '));
    return parsed.project;
  };
  const boundaryAction=async name=>{
    await page.mouse.click(...await screen(230,60),{button:'right'});
    await page.getByRole('menuitem',{name,exact:true}).click();
  };
  await boundaryAction('Lock object');
  await boundaryAction('Move to point…');
  assert.match(await page.locator('#toast').textContent(),/Unlock the object before moving/);
  await boundaryAction('Flip horizontal');
  assert.match(await page.locator('#toast').textContent(),/Unlock the object before flipping/);
  assert.equal(await object('boundary').getAttribute('transform'),null);
  assert.equal(await object('boundary').getAttribute('d'),'M230 50L230 150');
  await boundaryAction('Unlock object');
  await boundaryAction('Move to point…');
  await click(260,55);
  assert.equal(await object('boundary').getAttribute('d'),'M260 55L260 155');
  await button('Undo').click();
  assert.equal(await object('boundary').getAttribute('d'),'M230 50L230 150');

  await button('Horizontal line').click();
  await drag(100,50,150,65);
  await button('Vertical line').click();
  await drag(100,75,120,120);
  await button('Draw distance dimension').click();
  await drag(120,135,150,150);
  await button('Trim line').click();
  await click(230,55);
  await click(276,80);
  assert.match(await object('trim-target').getAttribute('d'), /L230 80$/);
  await button('Extend line').click();
  await click(230,55);
  await click(248,110);
  assert.match(await object('extend-target').getAttribute('d'), /^M230 110/);
  await button('Select and move').click();
  await click(280,110);
  page.once('dialog',dialog=>dialog.accept('12'));
  await button('Offset line').click();
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('12 mm'));
  await button('Join wire crossing').click();
  await click(320,200);
  assert.equal(await drawing.locator('[data-wire-junction]').count(),1);
  await click(320,200);
  assert.equal(await drawing.locator('[data-wire-junction]').count(),1);
  await button('Select and move').click();
  await click(115,210);
  await button('Mirror horizontally').click();
  assert.ok((await object(part.id).getAttribute('transform')).includes('scale(-1 1)'));
  await button('Rotate 90° clockwise').click();
  const saved=await save(1);
  const finalPart=saved.objects.find(item=>item.id===part.id);
  const finalPin=engine.worldPins(finalPart).find(item=>item.id===pin.id);
  const attached=saved.objects.find(item=>item.id==='attached');
  assert.equal(finalPart.mirrorX,true);
  assert.equal(finalPart.rotation,90);
  assert.deepEqual([attached.x1,attached.y1],[finalPin.x,finalPin.y]);
  assert.equal(attached.pinAttachments.start.pinId,pin.id);
  const crossed=engine.analyzeProject(saved).globalNets.find(net=>net.wireIds.includes(sheet.id+':cross-h'));
  assert.ok(crossed.wireIds.includes(sheet.id+':cross-v'));
  const lines=saved.objects.filter(item=>!objects.some(original=>original.id===item.id)&&item.kind==='line');
  assert.ok(lines.some(line=>line.x1===100&&line.x2===150&&line.y1===line.y2));
  assert.ok(lines.some(line=>line.y1===75&&line.y2===120&&line.x1===line.x2));
  assert.ok(lines.some(line=>line.y1===122&&line.y2===122));
  assert.equal(saved.objects.filter(item=>item.kind==='dimension').length,1);
  await click(70,260);
  await page.keyboard.down('Control');
  await click(150,280);
  await click(280,266);
  await page.keyboard.up('Control');
  await page.waitForFunction(()=>JSON.stringify([...document.querySelectorAll('#userDrawings .selected-object')].map(node=>node.dataset.object).sort())===JSON.stringify(['arrange-1','arrange-2','arrange-3'])).catch(async error=>{console.error('Native alignment selection',await page.evaluate(()=>({selected:[...document.querySelectorAll('#userDrawings .selected-object')].map(n=>n.dataset.object),classes:document.body.className,overviewHidden:document.querySelector('#overview').hidden,view:document.querySelector('#drawing').getAttribute('viewBox')})));await page.screenshot({path:require('node:os').tmpdir()+'/aiautocad-native-align-failure.png'});throw error;});
  await button('Align top edges').click();
  assert.match(await object('arrange-2').getAttribute('d'),/^M140 266/);
  await button('Distribute horizontally').click();
  assert.match(await object('arrange-2').getAttribute('d'),/^M165 266/);
  await button('Undo').click();
  await button('Undo').click();
  await button('Clear selection').click();
  await click(70,260);
  await page.keyboard.down('Control');
  await click(150,280);
  await click(280,266);
  await page.keyboard.up('Control');
  await button('Align left edges').click();
  assert.match(await object('arrange-1').getAttribute('d'),/^M270 260/);
  await button('Distribute vertically').click();
  assert.match(await object('arrange-3').getAttribute('d'),/^M270 270/);
  await button('Select visible objects').click();
  assert.ok(await drawing.locator('.selected-object').count()>1);
  await button('Clear selection').click();
  assert.equal(await drawing.locator('.selected-object').count(),0);
  await page.setViewportSize({width:500,height:650});
  await button('More drawing and editing tools').click();
  assert.equal(await page.locator('#draftToolsDock').isVisible(),true);
  await page.getByRole('dialog',{name:'More drawing and editing tools'}).waitFor();
  await page.getByRole('dialog').getByRole('button',{name:'Horizontal line',exact:true}).click();
  assert.match(await page.locator('#toast').textContent(),/Horizontal line/);
  await page.close({runBeforeUnload:false});
}

async function verifyPlcLoopback(page,address){
  await page.goto(address);
  await page.locator('.cinema-dock button').first().click();
  const previewWire=page.locator('#overviewSchematic [data-preview-wire="loopback-di"]');
  await previewWire.waitFor();
  const previewRoute=await previewWire.getAttribute('d');
  await page.getByRole('link',{name:'Open editable drawing'}).click();
  await page.waitForURL(address+'?example=s7-1200-io-loopback&sheet=plc-loopback#studio');
  await page.getByRole('button',{name:'Open full workspace'}).click();
  const module=page.locator('#userDrawings [data-object="s7-1200-io-loopback-a2"]');
  const wire=page.locator('#userDrawings [data-object="loopback-di"]');
  await module.waitFor();
  const before=await wire.getAttribute('d');
  assert.equal(before,previewRoute,'the overview and editable schematic share the same routed wire');
  await module.locator('text').filter({hasText:/^A2$/}).click();
  assert.match(await page.locator('#selectionDetails').innerText(),/8 DI/);
  await page.keyboard.press('ArrowDown');
  assert.notEqual(await wire.getAttribute('d'),before,'the wire follows the moved expansion input');
  const savedPath=await wire.getAttribute('d');
  await page.getByRole('link',{name:'Back to Overview'}).click();
  await page.waitForURL(address);
  if(await page.locator('#cinemaLesson').evaluate(n=>n.open))await page.locator('#cinemaLesson .cinema-dialog-head button').click();
  await page.locator('.cinema-enter').click();
  await page.waitForURL(address+'#studio');
  assert.equal(await wire.getAttribute('d'),savedPath,'switching views preserves the unsaved route');
  await page.keyboard.press('Control+Shift+S');
  await page.waitForFunction(()=>window.__savedProjectWrites.length===1);
  const saved=await page.evaluate(()=>window.__savedProjectWrites[0]);
  const parsed=engine.parseProject(saved);
  assert.equal(parsed.valid,true,parsed.errors.join(' '));
  const moved=parsed.project.objects.find(object=>object.id==='s7-1200-io-loopback-a2');
  assert.ok(moved.y>335);
  const attached=parsed.project.objects.find(object=>object.id==='loopback-di');
  const pin=engine.worldPins(moved).find(item=>item.id==='x10-4');
  assert.deepEqual([attached.x2,attached.y2],[pin.x,pin.y]);
  assert.deepEqual(attached.pinAttachments.end,{instanceId:moved.id,pinId:pin.id});
  await page.locator('#openFile').setInputFiles({name:'Loopback.adigun.json',mimeType:'application/json',buffer:Buffer.from(saved)});
  await page.getByRole('button',{name:'Automation',exact:true}).click();
  const download=page.waitForEvent('download');
  await page.getByRole('menuitem',{name:'Export PLC I/O List',exact:true}).click();
  const path=await (await download).path();
  const csv=fs.readFileSync(path,'utf8');
  assert.equal(csv,engine.plcIoListCsv(parsed.project));
  assert.equal(await wire.getAttribute('d'),savedPath);
  const report=engine.plcIoList(parsed.project);
  const rows=report.rows.filter(row=>row.connectedPins.length);
  assert.deepEqual(rows.map(row=>[row.ref,row.terminal,row.type]),[
    ['A1','X10:7','DI'],['A2','X10:4','DI'],['A3','X10:4','DQ']
  ]);
  assert.equal(new Set(rows.map(row=>row.netId)).size,1);

  const stripFixture=[
    ['X70','XT1','1',330],['X71','xt1','2',390],['X72','XT1-COPY-1','1',450]
  ].map(([ref,terminalStrip,position,y])=>{
    const terminal=engine.createInstance('phoenix-contact-3212144',1080,y,ref);
    return {...terminal,sheetId:'plc-loopback',properties:{...terminal.properties,terminalStrip,position}};
  });
  parsed.project.objects.push(...stripFixture);
  const cableAssignments=[
    ['loopback-di','CAB1','1','W1'],['loopback-cpu','cab1','1','w1'],
    ['supply-dq','CAB1','2','W1-COPY-1'],['return-dq','cab1-copy-1','1','W2']
  ];
  for(const [id,cableId,coreId,wireNumber] of cableAssignments){
    Object.assign(parsed.project.objects.find(object=>object.id===id),{cableId,coreId,wireNumber});
  }
  await page.locator('#openFile').setInputFiles({name:'Loopback-wired.adigun.json',mimeType:'application/json',
    buffer:Buffer.from(engine.serializeProject(parsed.project))});
  await page.locator('#userDrawings [data-object="'+stripFixture[0].id+'"]').waitFor();
  await page.locator('#projectTree [data-sheet="plc-loopback"]').click({button:'right'});
  await page.getByRole('menuitem',{name:'Duplicate sheet',exact:true}).click();
  await page.keyboard.press('Control+Shift+S');
  await page.waitForFunction(()=>window.__savedProjectWrites.length===2);
  const withDuplicate=engine.parseProject(await page.evaluate(()=>window.__savedProjectWrites.at(-1)));
  assert.equal(withDuplicate.valid,true,withDuplicate.errors.join(' '));
  const duplicate=withDuplicate.project.sheets.find(sheet=>sheet.id!=='plc-loopback');
  assert.deepEqual([duplicate.sectionId,duplicate.number,duplicate.paperSize],['A2','A2/0002','A0']);
  const original=withDuplicate.project.objects.filter(object=>object.sheetId==='plc-loopback');
  const copy=withDuplicate.project.objects.filter(object=>object.sheetId===duplicate.id);
  assert.equal(copy.length,original.length);
  assert.ok(copy.every(object=>!original.some(source=>source.id===object.id)));
  const devices=new Map(copy.filter(object=>object.kind==='component-instance').map(object=>[object.id,object]));
  const attachments=copy.flatMap(object=>Object.values(object.pinAttachments||{}).filter(Boolean));
  assert.ok(attachments.length>0);
  for(const pin of attachments)assert.ok(engine.worldPins(devices.get(pin.instanceId)).some(item=>item.id===pin.pinId));
  const analysis=engine.analyzeProject(withDuplicate.project);
  assert.equal(analysis.valid,true,analysis.errors.join(' '));
  assert.equal(analysis.openEndpointCount,0);
  assert.equal(analysis.findings.some(item=>item.ruleId==='ERC-TERMINAL-POSITION-CONFLICT'),false);
  assert.equal(analysis.findings.some(item=>item.ruleId==='ERC-CABLE-CORE-DISCONNECTED'),false);
  assert.equal(analysis.findings.some(item=>item.ruleId==='ERC-WIRE-NUMBER-DISCONNECTED'),false);
  for(const [id,cableId,coreId,wireNumber] of cableAssignments){
    const wire=original.find(object=>object.id===id);
    assert.deepEqual([wire.cableId,wire.coreId,wire.wireNumber],[cableId,coreId,wireNumber]);
  }
  assert.deepEqual(copy.filter(object=>object.wireNumber).map(object=>object.wireNumber).sort(),
    ['W1-COPY-1-COPY-1','W1-COPY-2','W1-COPY-2','W2-COPY-1']);
  assert.deepEqual(copy.filter(object=>object.cableId==='CAB1-COPY-2').map(object=>object.coreId).sort(),
    ['1','1','2']);
  assert.equal(copy.filter(object=>object.cableId?.toUpperCase()==='CAB1-COPY-1-COPY-1').length,1);
  const terminals=copy.filter(object=>object.componentId==='phoenix-contact-3212144');
  assert.deepEqual(terminals.slice(0,2).map(object=>[object.properties.terminalStrip,object.properties.position]),
    [['XT1-COPY-2','1'],['XT1-COPY-2','2']]);
  assert.deepEqual(original.filter(object=>object.ref==='X70'||object.ref==='X71').map(object=>object.properties.terminalStrip),['XT1','xt1']);
  await page.close({runBeforeUnload:false});
}

async function assertNativeCompanyFrame(page) {
  const geometry=await page.evaluate(()=>{
    const pick=selector=>{const n=document.querySelector(selector),r=n.getBoundingClientRect(),c=getComputedStyle(n);return{x:r.x,y:r.y,width:r.width,height:r.height,visible:r.width>0&&r.height>0&&c.visibility!=='hidden'&&c.display!=='none'};};
    return{header:pick('#hb-company-header'),app:pick('#app'),footer:pick('#hb-company-footer'),viewport:{width:innerWidth,height:innerHeight}};
  });
  const{header,app,footer,viewport}=geometry;
  assert(header.visible&&footer.visible&&app.visible,'Existing company chrome and native frame must all be visible');
  assert(header.height>=30&&footer.height>=28&&app.height>=viewport.height*.6,'Native frame may not shrink to a token area');
  assert(Math.abs(header.x)<=1&&Math.abs(header.y)<=1&&Math.abs(header.width-viewport.width)<=1,JSON.stringify(geometry));
  assert(Math.abs(app.x)<=1&&Math.abs(app.width-viewport.width)<=1&&Math.abs(app.y-header.y-header.height)<=1,JSON.stringify(geometry));
  assert(Math.abs(footer.x)<=1&&Math.abs(footer.width-viewport.width)<=1&&Math.abs(footer.y-app.y-app.height)<=1&&Math.abs(footer.y+footer.height-viewport.height)<=1,JSON.stringify(geometry));
  return{x:app.x,y:app.y,width:app.width,height:app.height};
}

async function verifyFullWorkspacePlacement(page, address) {
  await page.goto(address+'#studio');
  const canvas = page.locator('#drawing');
  const initialBounds = await canvas.boundingBox();
  assert.deepEqual(initialBounds,await assertNativeCompanyFrame(page),'Native canvas fills the real frame between visible company bars');
  assert.equal(await page.getByRole('toolbar', { name: 'Drawing commands' }).isVisible(), true);
  assert.equal(await page.locator('#sidepanel').isVisible(), false);
  await page.getByRole('button', { name: 'Symbol library', exact: true }).click();
  assert.equal(await page.locator('#sidepanel').isVisible(), true);
  assert.deepEqual(await canvas.boundingBox(), initialBounds);
  const terminal = engine.catalogItem('phoenix-contact-3212144');
  const relay = engine.catalog().find(item => engine.component(item.id).manufacturerPartNumber === '20.21.9.024.4000');
  assert.ok(relay, 'the pictured Finder relay is in the catalog');
  const terminalPoints = [];
  for (const [part, column] of [[terminal, 0.28], [relay, 0.72]]) {
    await page.locator('#symbolSearch').fill(engine.component(part.id).manufacturerPartNumber);
    await page.locator('#symbolList [data-insert="' + part.id + '"]').click();
    await page.mouse.click(initialBounds.x+initialBounds.width * column, initialBounds.y+initialBounds.height * 0.45);
    const placed = page.locator('#userDrawings > .selected-object[data-object]');
    await placed.waitFor();
    const geometry = await placed.evaluate(node => {
      const transform = node.getScreenCTM();
      const pins = [...node.querySelectorAll('[data-component-pin]')].map(marker =>
        new DOMPoint(marker.cx.baseVal.value, marker.cy.baseVal.value).matrixTransform(transform));
      const distances = pins.flatMap((pin, index) => pins.slice(index + 1).map(other =>
        Math.hypot(other.x - pin.x, other.y - pin.y)));
      const labels = [...node.querySelectorAll('text')].map(label =>
        Number.parseFloat(getComputedStyle(label).fontSize) * Math.abs(transform.a));
      return { minPinSpan: Math.min(...distances), smallestLabel: Math.min(...labels), pins: pins.map(pin => pin.toJSON()) };
    });
    assert.equal(await page.locator('#zoomValue').textContent(), '100%');
    assert.ok(geometry.minPinSpan >= (part === terminal ? 96 : 20), JSON.stringify(geometry));
    assert.ok(geometry.smallestLabel >= 9, JSON.stringify(geometry));
    assert.equal(await page.locator('#rightPanel').isVisible(), true);
    assert.deepEqual(await canvas.boundingBox(), initialBounds);
    terminalPoints.push(geometry.pins);
  }
  await page.getByRole('button', { name: 'Draw wire', exact: true }).click();
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  await page.locator("#closeRightPanel").click();
  for (const pins of terminalPoints) {
    const target = pins.find(({ x, y }) => x > initialBounds.x+40 && x < initialBounds.x+initialBounds.width - 40 && y > initialBounds.y+180 && y < initialBounds.y+initialBounds.height - 80);
    assert.ok(target, "a real terminal is visible on the default canvas");
    await page.mouse.click(target.x, target.y);
  }
  assert.equal(await page.locator('#userDrawings path[data-layer="connections"]').count(), 1);
  await page.close({ runBeforeUnload: false });
}

async function verifyToolbar(toolbarPage, address) {
  toolbarPage.setDefaultTimeout(8000);
  await toolbarPage.goto(address+'#studio');
  const layoutToggle = toolbarPage.getByRole('button', { name: 'Open full workspace' });
  await layoutToggle.waitFor();
  assert.equal(await toolbarPage.locator('#sidepanel').isVisible(), false);
  const dockIcon = await toolbarPage.locator('#studioComponentDock svg').first().boundingBox();
  assert.ok(dockIcon.width >= 24 && dockIcon.height >= 24, 'quick dock glyph is readable');
  await layoutToggle.click();
  const top = toolbarPage.getByRole('toolbar', { name: 'Drawing commands' });
  const tool = name => top.getByRole('button', { name, exact: true });
  const moduleAction = async (module, action) => {
    await toolbarPage.getByRole('button', { name: module, exact: true }).click();
    await toolbarPage.getByRole('menuitem', { name: action, exact: true }).click();
    assert.equal(await toolbarPage.locator('#moduleMenu').isVisible(), false);
  };
  const assertInspector = async title => {
    assert.equal(await toolbarPage.locator('#rightPanelTitle').textContent(), title);
    await toolbarPage.locator('#closeRightPanel').click();
  };
  const downloadFrom = async (action, filename) => {
    const event = toolbarPage.waitForEvent('download');
    await action();
    const download = await event;
    assert.match(download.suggestedFilename(), filename);
    return fs.readFileSync(await download.path(), 'utf8');
  };
  const chooser = toolbarPage.waitForEvent('filechooser');
  await tool('Open project file').click();
  assert.ok(await chooser);
  await tool('New project').click();
  await toolbarPage.locator('#createProject').click();
  await moduleAction('Panel Design', 'Add Sheet');
  await toolbarPage.locator('#sheetDialog').waitFor();
  await toolbarPage.getByLabel('Project section', { exact: true }).selectOption('A2');
  await toolbarPage.locator('#sheetDialog [data-new-sheet="Control circuit"]').click();
  const addedSheet=toolbarPage.locator('#projectTree [data-sheet]').first();
  assert.match(await addedSheet.innerText(), /A2\/0001[\s\S]*Control circuit/);
  await addedSheet.click();
  await moduleAction('Panel Design', 'Properties');
  await assertInspector('Properties');
  await moduleAction('Panel Design', 'Layers and Visibility');
  await assertInspector('Layers and visibility');
  await moduleAction('Electrical', 'Electrical Checks');
  await assertInspector('Electrical checks');
  await moduleAction('Electrical', 'Project Explorer');
  assert.equal(await toolbarPage.locator('#projectPanel').isVisible(), true);
  await toolbarPage.getByRole('button', { name: 'Electrical', exact: true }).press('ArrowDown');
  await toolbarPage.keyboard.press('ArrowDown');
  await toolbarPage.keyboard.press('Enter');
  assert.equal(await toolbarPage.locator('#symbolSearch').evaluate(node => node === document.activeElement), true);
  await tool('Insert symbol').click();
  assert.equal(await toolbarPage.locator('#symbolsPanel').isVisible(), true);
  await toolbarPage.locator('#openCommands').click();
  await toolbarPage.locator('#commands').waitFor();
  await toolbarPage.keyboard.press('Escape');
  await toolbarPage.locator('#maximize').click();
  assert.equal(await toolbarPage.locator('#workspace').evaluate(node => node.classList.contains('maximized')), true);
  await toolbarPage.addStyleTag({ path: path.join(__dirname, 'cloudflare/product-bot-ui.css') });
  await toolbarPage.addScriptTag({ type: 'module', url: address + 'cloudflare/product-bot-ui.mjs' });
  const bot = toolbarPage.getByRole('button', { name: 'Open Adigun BOT' });
  const settingsIcon = toolbarPage.locator('#compactUtilities [data-action="settings"] svg');
  const glyphs = toolbarPage.locator('#studioComponentDock svg');
  assert.equal(await glyphs.count(), 4);
  for (const glyph of await glyphs.all()) {
    const style = await glyph.evaluate(svg => {
      const { fill, stroke, color } = getComputedStyle(svg);
      return { fill, stroke, color };
    });
    assert.equal(style.fill, 'none');
    assert.equal(style.stroke, style.color);
    assert.notEqual(style.stroke, 'rgb(0, 0, 0)');
  }
  const standardViewport = toolbarPage.viewportSize();
  for (const viewport of [
    { width: 1920, height: 1080 }, { width: 1400, height: 900 },
    { width: 1101, height: 768 }, { width: 1100, height: 768 },
    { width: 600, height: 800 }, { width: 390, height: 844 }
  ]) {
    await toolbarPage.setViewportSize(viewport);
    const dock = await toolbarPage.locator('#studioComponentDock').boundingBox();
    const simulation = await toolbarPage.locator('#studioContinuity').boundingBox();
    const launcher = await bot.boundingBox();
    const gear = await settingsIcon.boundingBox();
    assert.ok(dock && simulation && launcher && gear);
    for(const box of[dock,simulation,launcher,gear])assert.ok(box.width>0&&box.height>0&&box.x>=0&&box.y>=0&&box.x+box.width<=viewport.width+1&&box.y+box.height<=viewport.height+1,'Every native dock/control stays visible and reachable inside the viewport');
    assert.ok(gear.width <= 18 && gear.height <= 18 && gear.y >= 0,
      'Settings stays toolbar-sized at ' + viewport.width + 'px');
    assert.ok(simulation.x+simulation.width<=launcher.x || simulation.x>=launcher.x+launcher.width || simulation.y+simulation.height<=launcher.y || simulation.y>=launcher.y+launcher.height,
      'BOT and continuity controls have no two-dimensional overlap at ' + viewport.width + 'px');
    assert.ok(dock.height <= 76);
    assert.ok(dock.x + dock.width <= simulation.x || dock.y + dock.height <= simulation.y,
      'the component dock and simulation controls do not overlap at ' + viewport.width + 'px');
    await assertNativeCompanyFrame(toolbarPage);
    const layout = await toolbarPage.evaluate(() => {
      const drawing = document.querySelector('#drawing').getBoundingClientRect();
      const frame = document.querySelector('#app').getBoundingClientRect();
      const selectors = ['.topbar', '.editor-tabs', '#studioComponentDock', '#studioContinuity', '.adigun-bot-launch',
        '.canvas-status #coordinates', '.canvas-status .status-chip'];
      // Sum the clipped rectangles as a conservative upper bound, even if they overlap.
      const covered = [...document.querySelectorAll(selectors.join(','))].reduce((area, control) => {
        const box = control.getBoundingClientRect();
        const width = Math.max(0, Math.min(box.right, drawing.right) - Math.max(box.left, drawing.left));
        const height = Math.max(0, Math.min(box.bottom, drawing.bottom) - Math.max(box.top, drawing.top));
        return area + width * height;
      }, 0);
      return {
        fullViewport: drawing.left === frame.left && drawing.top === frame.top
          && drawing.width === frame.width && drawing.height === frame.height,
        openRatio: 1 - covered / (drawing.width * drawing.height)
      };
    });
    assert.ok(layout.fullViewport, 'drawing fills the native frame at ' + viewport.width + '×' + viewport.height);
    assert.ok(layout.openRatio >= 0.9,
      `${viewport.width}×${viewport.height} has ${(100 * layout.openRatio).toFixed(1)}% open canvas`);
  }
  await toolbarPage.setViewportSize(standardViewport);
  await toolbarPage.locator('#maximize').click();

  await moduleAction('Automation', 'Browse PLC Components');
  const plcPart=engine.catalogItem('siemens-6es7212-1ae40-0xb0');
  assert.equal(await toolbarPage.getByLabel('Component type').inputValue(), '');
  assert.equal(await toolbarPage.locator('#symbolList [data-insert]').count(), 12);
  assert.equal(await toolbarPage.locator('#symbolList [data-insert="' + plcPart.id + '"]').isVisible(), true);
  await toolbarPage.getByLabel('PLC manufacturer').selectOption('Siemens');
  await toolbarPage.getByLabel('PLC series').selectOption('S7-1200');
  await toolbarPage.getByLabel('Component type').selectOption('CPU');
  assert.equal(await toolbarPage.locator('#symbolList [data-insert]').count(), 6);
  await toolbarPage.getByLabel('Component type').selectOption('Digital input');
  assert.equal(await toolbarPage.locator('#symbolList [data-insert]').count(), 2);
  for (const [shortcut, part] of [
    ['terminal', /3212144/], ['plc', /6ES7212-1AE40-0XB0/], ['motor', /DRN63MS4/], ['ground', /3209536/]
  ]) {
    await top.locator('[data-insert-tool="' + shortcut + '"]').click();
    assert.match(await toolbarPage.locator('#selectionDetails').innerText(), part);
    await toolbarPage.keyboard.press('Escape');
  }
  await toolbarPage.locator('#closeRightPanel').click();
  await moduleAction('Drawing Setup', 'Drafting Settings');
  assert.equal(await toolbarPage.locator('[data-drafting-interval="gridIntervalMm"]').evaluate(node => node === document.activeElement), true);
  await assertInspector('Properties');
  await moduleAction('Drawing Setup', 'Toggle Print Frame');
  assert.match(await toolbarPage.locator('#toast').innerText(), /Print frame shown/);
  await moduleAction('Drawing Setup', 'Fit Print Frame');
  await tool('Fit drawing to view').click();
  const zoom = toolbarPage.locator('#zoomValue');
  const zoomBefore = Number.parseInt(await zoom.innerText(), 10);
  await tool('Zoom in').click();
  assert.equal(Number.parseInt(await zoom.innerText(), 10), zoomBefore + 10);
  await tool('Zoom out').click();
  assert.equal(Number.parseInt(await zoom.innerText(), 10), zoomBefore);
  const wasDark = await toolbarPage.locator('#drawingWrap').evaluate(node => node.classList.contains('dark-paper'));
  await tool('Toggle drawing paper theme').click();
  assert.equal(await toolbarPage.locator('#drawingWrap').evaluate(node => node.classList.contains('dark-paper')), !wasDark);
  await tool('Toggle drawing paper theme').click();
  await tool('Toggle drawing grid').click();
  assert.equal(await tool('Toggle drawing grid').getAttribute('aria-pressed'), 'false');
  await tool('Toggle drawing grid').click();
  await tool('Pan sheet').click();
  const transform = toolbarPage.locator('#userDrawings');
  const drawingPosition = () => transform.evaluate(node => {
    const { e, f } = node.getScreenCTM();
    return [e, f];
  });
  const drawingBefore = await drawingPosition();
  const box = await toolbarPage.locator('#drawing').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const drag = async (fromX, fromY, toX, toY) => {
    await toolbarPage.mouse.move(fromX, fromY);
    await toolbarPage.mouse.down();
    await toolbarPage.mouse.move(toX, toY, { steps: 5 });
    await toolbarPage.mouse.up();
  };
  await drag(x, y - 150, x + 25, y - 135);
  assert.notDeepEqual(await drawingPosition(), drawingBefore);
  const drawn = toolbarPage.locator('#userDrawings [data-object]');
  for (const [index, name] of [
    'Draw line', 'Draw rectangle', 'Draw circle', 'Freehand pencil', 'Draw ellipse',
    'Draw Bézier curve', 'Draw triangle', 'Draw arrow'
  ].entries()) {
    await tool(name).click();
    const startX=x-175+(index%4)*100;
    const startY=y-95+Math.floor(index/4)*100;
    await drag(startX,startY,startX+55,startY+36);
    assert.equal(await drawn.count(), index + 1, name);
  }
  await tool('Add text note').click();
  toolbarPage.once('dialog', dialog => dialog.accept('Toolbar wiring audit'));
  await toolbarPage.mouse.click(x + 175, y - 95);
  assert.equal(await drawn.count(), 9);
  await tool('Undo').click();
  assert.equal(await drawn.count(), 8);
  await tool('Redo').click();
  assert.equal(await drawn.count(), 9);

  await tool('Select and move').click();
  await toolbarPage.mouse.click(x - 75, y - 76);
  const rectangle = toolbarPage.locator('#userDrawings rect[data-object]').first();
  await rectangle.waitFor();
  await tool('Open color palette').click();
  await toolbarPage.getByRole('button', { name: 'Set stroke #ed3f38' }).click();
  assert.equal(await rectangle.getAttribute('stroke'), '#ed3f38');
  await tool('Toggle shape fill').click();
  assert.notEqual(await rectangle.getAttribute('fill'), 'none');
  await tool('Undo').click();
  assert.equal(await rectangle.getAttribute('fill'), 'none');
  await moduleAction('Documentation', 'Bill of Materials');
  await assertInspector('Bill of materials');
  assert.match(await downloadFrom(()=>moduleAction('Documentation', 'Export Wire List CSV'), /wire-list.*csv$/i), /wire/i);
  assert.match(await downloadFrom(()=>moduleAction('Automation', 'Export PLC I/O List'), /plc-io-list.*csv$/i), /sheet/i);
  assert.match(await downloadFrom(()=>tool('Export drawing as SVG').click(), /\.svg$/i), /Toolbar wiring audit/);
  const toolbarSave=await downloadFrom(()=>tool('Save project locally').click(), /\.json$/i);
  assert.equal(engine.parseProject(toolbarSave).valid,true);
  await toolbarPage.evaluate(()=>{
    window.__toolbarPrints=0;
    window.print=()=>{window.__toolbarPrints++;};
    window.confirm=()=>true;
  });
  await tool('Print drawing').click();
  await toolbarPage.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  await moduleAction('Documentation', 'Print Project Set');
  await toolbarPage.waitForFunction(()=>window.__toolbarPrints===2);
  await toolbarPage.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  await toolbarPage.locator('#maximize').click();
  await moduleAction('Panel Design', 'Add Sheet');
  await toolbarPage.locator('#sheetDialog [data-new-sheet="Control circuit"]').click();
  await toolbarPage.locator('#sheetTabs [aria-selected="true"]').filter({ hasText: 'Control circuit' }).waitFor();
  assert.equal(await toolbarPage.getByRole('button', { name: 'Open full workspace' }).isVisible(), true);
  await toolbarPage.close({ runBeforeUnload: false });
}

test('browser workflow creates, edits, saves, closes, and reopens a native project', {
  skip: process.env.CAD_BROWSER_WORKFLOW !== '1' ? 'Enable the pinned Chromium workflow in CI.' : false
}, async () => {
  const { chromium } = require('playwright');
  const root = path.resolve(__dirname);
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.webm': 'video/webm', '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg', '.vtt': 'text/vtt', '.txt': 'text/plain' };
  let shellOutage = false;
  const outageRequests = new Set();
  const server = http.createServer((request, response) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname); }
    catch { response.writeHead(400).end(); return; }
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (shellOutage && ['index.html', 'cad-engine.js', 'terminal-catalog.js'].includes(relative)) {
      outageRequests.add(relative);
      response.writeHead(503, { 'Cache-Control': 'no-store' }).end('Editor temporarily unavailable');
      return;
    }
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(data);
    });
  });
  let browser;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {}), args: ['--no-sandbox'] });
    const context = await browser.newContext();
    await context.addInitScript(() => {
      window.__savedProjectWrites = [];
      Object.defineProperty(window, 'showSaveFilePicker', {
        configurable: true,
        value: async options => ({
          name: options.suggestedName,
          createWritable: async () => ({
            write: async value => { window.__savedProjectWrites.push(typeof value === 'string' ? value : await value.text()); },
            close: async () => {}
          })
        })
      });
    });
    const address = 'http://127.0.0.1:' + server.address().port + '/';
    for(const asset of ['hb-shell.css','cinema.css']){
      const response=await fetch(new URL(asset,address));
      assert.equal(response.status,200,'Native browser test must serve its actual stylesheets');
      assert.match(response.headers.get('content-type')||'',/^text\/css(?:;|$)/,'Native browser styles must use the real hosting MIME type: '+asset);
    }
    const page = await context.newPage();
    await page.route('**/s7-1200-io-loopback.adigun.json', route => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(address);
    await page.getByRole('heading', {name:'AdigunAiAutoCad',exact:true}).waitFor();
    await page.locator('.cinema-dock button').first().click();
    const retryOverview = page.getByRole('button', { name: 'Retry preview' });
    await retryOverview.click();
    const overviewDrawing = page.locator('#overviewSchematic');
    await overviewDrawing.waitFor();
    assert.equal(await retryOverview.isVisible(), false);
    assert.deepEqual(await overviewDrawing.locator('[data-preview-device]').evaluateAll(nodes =>
      nodes.map(node => node.dataset.previewDevice)), ['A1', 'A2', 'A3', 'PS1']);
    assert.deepEqual(await overviewDrawing.locator('.preview-wire').evaluateAll(nodes =>
      nodes.map(node => node.dataset.previewWire)), ['loopback-di', 'loopback-cpu']);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.deepEqual(await overviewDrawing.locator('.preview-wire').first().evaluate(node => {
      const style = getComputedStyle(node);
      return [style.animationName, style.strokeDasharray, style.strokeWidth];
    }), ['none', 'none', '5px']);
    await page.emulateMedia({ reducedMotion: null });
    assert.match(await page.locator('#overviewNet').innerText(), /A3 · X10:4 · DQ a\.0 · 6ES7222-1BH32-0XB0/);
    const hiddenWiresPage = await browser.newPage();
    await hiddenWiresPage.route('**/s7-1200-io-loopback.adigun.json', async route => {
      const response = await route.fetch();
      const project = await response.json();
      project.layerVisibility = { ...project.layerVisibility, connections: false };
      await route.fulfill({ response, json: project });
    });
    await hiddenWiresPage.goto(address);
    await hiddenWiresPage.locator('.cinema-dock button').first().click();
    const hiddenWiresPreview = hiddenWiresPage.locator('#overviewSchematic');
    await hiddenWiresPreview.waitFor();
    assert.equal(await hiddenWiresPreview.locator('[data-preview-wire]').count(), 0);
    assert.equal(await hiddenWiresPreview.locator('[data-preview-device]').count(), 4);
    await hiddenWiresPage.close();
    assert.equal(await page.locator('#app').isVisible(), false);
    if(await page.locator('#cinemaLesson').evaluate(n=>n.open))await page.locator('#cinemaLesson .cinema-dialog-head button').click();
    await page.locator('.cinema-enter').click();
    await page.waitForURL(address+'#studio');
    assert.equal(context.pages().length, 1);
    await page.getByRole('link', { name: 'Back to Overview' }).click();
    await page.waitForURL(address);
    await page.goBack();
    await page.waitForURL(address+'#studio');
    await page.getByRole('button', { name: 'Open full workspace' }).click();
    assert.equal(await page.locator('#projectTree').isVisible(), false, 'the clean workspace shows the project catalogue view');
    assert.equal(await page.locator('#sheetTabs .document-tab[data-sheet]').count(), 0);
    await page.locator('#editableExampleProjects [data-example-project]').first().waitFor();
    assert.ok(await page.locator('#editableExampleProjects [data-example-project]').count() > 0, 'Project Explorer lists editable examples at startup');

    const projectPanel = page.locator('#projectPanel');
    const symbolPanel = page.locator('#symbolsPanel');
    await page.getByRole('button', { name: 'Project explorer', exact: true }).click();
    assert.equal(await projectPanel.isVisible(), false);
    assert.equal(await symbolPanel.isVisible(), true);
    await page.getByRole('button', { name: 'Symbol library', exact: true }).click();
    assert.equal(await page.locator('#sidepanel').isVisible(), false);
    await page.getByRole('button', { name: 'Project explorer', exact: true }).click();
    assert.equal(await projectPanel.isVisible(), true);
    await page.getByRole('button', { name: 'Symbol library', exact: true }).click();
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    assert.equal(await page.locator('#sidepanel').isVisible(), false);
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    assert.equal(await projectPanel.isVisible(), true);
    assert.equal(await symbolPanel.isVisible(), true);

    const count = page.locator('#symbolCount');
    assert.equal(await count.textContent(), engine.catalog().length.toLocaleString('en-US') + ' catalog parts');
    await page.getByRole('button', { name: 'Common parts', exact: true }).click();
    assert.equal(await count.textContent(), '100 common parts');
    const rows = page.locator('#symbolList [data-insert]');
    const commonIds = await rows.evaluateAll(elements => elements.map(element => element.dataset.insert));
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    commonIds.push(...await rows.evaluateAll(elements => elements.map(element => element.dataset.insert)));
    assert.equal(new Set(commonIds).size, 100);
    assert.ok(commonIds.every(id => engine.component(id)));
    await page.getByRole('button', { name: 'Project symbols', exact: true }).click();
    assert.equal(await rows.count(), 0);
    await page.getByRole('button', { name: 'All parts', exact: true }).click();
    const category = page.getByLabel('Component category');
    const type = page.getByLabel('Component type');
    const fuse = engine.catalogItem('eti-002625210');
    await category.selectOption(fuse.category);
    await type.selectOption(fuse.family);
    const search = page.getByRole('searchbox', { name: 'Search symbols' });
    await search.fill('002625210');
    assert.equal(await rows.count(), 1);
    assert.equal(await rows.first().getAttribute('data-insert'), fuse.id);
    await search.fill('');
    await category.selectOption('');
    await type.selectOption('');

    await verifySidebarLayout(await context.newPage(), address);
    await verifyDraftShortcuts(await context.newPage(), address);
    await verifyPlcLoopback(await context.newPage(), address);
    const continuationPage = await context.newPage();
    await continuationPage.goto(address+'?example=sitop-24v-dc-distribution&sheet=supply&layout=full');
    const supplyMarker = continuationPage.getByRole('link',{name:/ · 0 V DC$/}).first();
    await supplyMarker.focus();
    await continuationPage.keyboard.press('Enter');
    await continuationPage.locator('#sheetTabs [data-sheet="distribution"][aria-selected="true"]').waitFor();
    const continuedWire = continuationPage.locator('#userDrawings [data-object="return-trunk"].selected-object');
    await continuedWire.waitFor({state:'attached'});
    assert.equal(await continuedWire.evaluate(node=>getComputedStyle(node).display==='none'),false);
    await continuationPage.close({runBeforeUnload:false});
    await verifyFullWorkspacePlacement(await context.newPage(), address);
    await verifyToolbar(await context.newPage(), address);

    await page.getByRole('button', { name: 'New project' }).click();
    assert.equal(await page.locator('#newProjectDialog #editableExampleProjects').count(), 0, 'New Project does not show example projects');
    assert.match(await page.locator('#blankProjectTemplate').innerText(), /A1[\s\S]*A2[\s\S]*A3[\s\S]*A4/);
    await page.locator('#newProjectName').fill('Browser local save test');
    await page.locator('#createProject').click();
    await page.getByRole('link', { name: 'Back to Overview' }).click();
    if(await page.locator('#cinemaLesson').evaluate(n=>n.open))await page.locator('#cinemaLesson .cinema-dialog-head button').click();
    await page.locator('.cinema-enter').click();
    assert.match(await page.locator('#projectTree').innerText(), /Browser local save test/);
    assert.equal(await page.locator('#customSheetFrame').isVisible(), false, 'creating a project shows model space without a paper rectangle');
    assert.match(await page.locator('#draftingContext').innerText(), /Browser local save test · Add a sheet/);
    assert.equal(await page.locator('#draftingMode').textContent(), 'Model · mm');
    const draftingBounds = await page.locator('#drawing').evaluate(node => {
      const grid = node.querySelector('#viewportGrid').getBoundingClientRect();
      const viewport = node.getBoundingClientRect();
      return {
        widthDelta: Math.abs(grid.width - viewport.width),
        heightDelta: Math.abs(grid.height - viewport.height),
        rulerLabels: [...node.querySelectorAll('#draftingRulers text')].map(label => label.textContent)
      };
    });
    assert.ok(draftingBounds.widthDelta < 1 && draftingBounds.heightDelta < 1);
    assert.ok(draftingBounds.rulerLabels.filter(label => /^-?\d/.test(label)).length > 3);
    for (const section of ['A1', 'A2', 'A3', 'A4']) {
      assert.equal(await page.locator('#projectTree b').filter({ hasText: new RegExp('^' + section + '$') }).count(), 1);
    }
    assert.equal(await page.locator('#projectTree [data-sheet]').count(), 0);

    await page.getByRole('button', { name: 'Add sheet to A2' }).click();
    const sheetRow = page.locator('#projectTree [data-sheet]').first();
    await sheetRow.waitFor();
    const sheetId = await sheetRow.getAttribute('data-sheet');
    assert.equal(await page.locator('#sheetTabs .document-tab[data-sheet]').count(), 0, 'adding a sheet must not open it');
    await sheetRow.click();
    assert.equal(await page.locator('#sheetTabs .document-tab[data-sheet]').count(), 1, 'selecting a sheet opens its canvas tab');
    await sheetRow.locator('[data-sheet-name]').dblclick();
    const sheetNameInput = page.getByRole('textbox', { name: 'Rename sheet' });
    await sheetNameInput.fill('Incoming power');
    await sheetNameInput.press('Enter');
    assert.match(await sheetRow.getAttribute('aria-label'), /^A2\/0001 · Incoming power$/);
    assert.equal(await page.locator('#customSheetFrame').isVisible(), false, 'a new sheet starts in free drafting mode');
    assert.equal(await page.locator('#draftingContext').isVisible(), false);
    await page.locator('#openCommands').click();
    await page.getByRole('button', { name: 'Toggle print frame' }).click();
    const titleBlock = page.locator('#projectTitleBlockDynamic [data-title-block="frame"]');
    await titleBlock.waitFor();
    assert.equal(await page.locator('#draftingMode').textContent(), 'A3 frame · mm');
    const titleBlockRows = await page.locator('#projectTitleBlockDynamic [data-title-block-row]').evaluateAll(nodes => nodes.map(node => node.dataset.titleBlockRow));
    assert.deepEqual(titleBlockRows, ['branding', 'project', 'job-manager', 'customer-site', 'sheet', 'drawing', 'approvals', 'date-status', 'notes']);
    assert.match(await page.locator('#projectTitleBlockDynamic [data-title-block-row="branding"]').textContent(), /Hephzibah Behulah · AdigunAiAutoCad/);
    assert.match(await page.locator('#projectTitleBlockDynamic [data-title-block-row="project"]').textContent(), /Browser local save test/);
    const titleBlockBounds = await titleBlock.evaluate(node => ({ x: Number(node.getAttribute('x')), width: Number(node.getAttribute('width')), sheetWidth: Number(node.ownerSVGElement.querySelector('#sheetBackground').getAttribute('width')) }));
    assert.ok(titleBlockBounds.x > titleBlockBounds.sheetWidth * 0.5, 'title block stays in the lower-right portion of the drawing sheet: ' + JSON.stringify(titleBlockBounds));
    assert.ok(titleBlockBounds.width < titleBlockBounds.sheetWidth * 0.45, 'title block keeps a compact sheet footprint: ' + JSON.stringify(titleBlockBounds));
    await page.locator('[aria-label="Properties"]').click();
    const paperSize = page.getByLabel('Paper size', { exact: true });
    const orientation = page.getByLabel('Orientation', { exact: true });
    const leftMargin = page.getByLabel('Left margin (mm)');
    await leftMargin.fill('18');
    await leftMargin.press('Tab');
    assert.equal(await page.locator('#customSheetFrame > rect').getAttribute('x'), '18');
    for (const size of ['A4', 'A3', 'A2', 'A1', 'A0']) {
      for (const direction of ['landscape', 'portrait']) {
        await paperSize.selectOption(size);
        await orientation.selectOption(direction);
        const frameBounds = await titleBlock.evaluate(node => {
          const bounds = node.getBBox();
          const sheet = node.ownerSVGElement.querySelector('#sheetBackground');
          return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, sheetWidth: Number(sheet.getAttribute('width')), sheetHeight: Number(sheet.getAttribute('height')) };
        });
        assert.ok(frameBounds.x + frameBounds.width <= frameBounds.sheetWidth - 9, size + ' ' + direction + ' title block stays inside the right sheet margin: ' + JSON.stringify(frameBounds));
        assert.ok(frameBounds.y + frameBounds.height <= frameBounds.sheetHeight - 9, size + ' ' + direction + ' title block stays inside the bottom sheet margin: ' + JSON.stringify(frameBounds));
        const rowBounds = await page.locator('#projectTitleBlockDynamic [data-title-block-row]').evaluateAll(nodes => nodes.map(node => {
          const bounds = node.getBBox();
          return { key: node.dataset.titleBlockRow, x: bounds.x, y: bounds.y, right: bounds.x + bounds.width, bottom: bounds.y + bounds.height };
        }));
        assert.equal(rowBounds.length, 9, size + ' ' + direction + ' retains all title-block rows');
        assert.ok(rowBounds.every(row => row.x >= frameBounds.x && row.right <= frameBounds.x + frameBounds.width && row.y >= frameBounds.y && row.bottom <= frameBounds.y + frameBounds.height), size + ' ' + direction + ' keeps every title-block field inside the frame: ' + JSON.stringify({ frameBounds, rowBounds }));
      }
    }


    await page.locator('[aria-label="Properties"]').click();

    await page.locator('[aria-label="Draw rectangle"]').click();
    const canvas = await page.locator('#drawing').boundingBox();
    assert.ok(canvas && canvas.width > 100 && canvas.height > 100);
    await page.mouse.move(canvas.x + canvas.width * 0.30, canvas.y + canvas.height * 0.30);
    await page.mouse.down();
    await page.mouse.move(canvas.x + canvas.width * 0.40, canvas.y + canvas.height * 0.40, { steps: 3 });
    await page.mouse.up();
    assert.ok(await page.locator('#userDrawings > *').count() > 0, 'canvas edit should create native vector geometry');

    const nativeObjectCount = await page.locator('#userDrawings > *').count();
    await page.locator('#openFile').setInputFiles({
      name: 'read-only.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60" viewBox="0 0 100 60"><rect id="preview-only" width="100" height="60"/></svg>')
    });
    const preview = page.getByRole('dialog', { name: 'SVG preview' });
    const previewImage = preview.getByRole('img', { name: 'read-only.svg' });
    await previewImage.waitFor();
    assert.equal(await previewImage.evaluate(image => image.naturalWidth), 100);
    assert.equal(await page.locator('#preview-only').count(), 0);
    await preview.getByRole('button', { name: 'Close SVG preview' }).click();
    await preview.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#userDrawings > *').count(), nativeObjectCount);
    assert.equal(await page.locator('#sheetTabs .document-tab[aria-selected="true"]').getAttribute('data-sheet'), sheetId);

    await page.locator('[aria-label="Properties"]').click();
    const scale = page.getByLabel('Scale', { exact: true });
    await scale.fill('1:2');
    await scale.press('Tab');
    assert.equal(await page.locator('#userDrawings').getAttribute('transform'), 'scale(0.5)');
    await scale.fill('1:0');
    await scale.press('Tab');
    assert.equal(await scale.inputValue(), '1:2');
    assert.equal(await page.locator('#userDrawings').getAttribute('transform'), 'scale(0.5)');
    assert.match(await page.locator('[data-title-block-row="drawing"]').textContent(), /Scale: 1:2/);
    const description = page.getByLabel('Description', { exact: true });
    await description.fill('Saved through local file picker');
    await page.keyboard.press('Control+Shift+S');
    await page.waitForFunction(() => window.__savedProjectWrites.length === 1);
    await description.fill('Updated with repeat Save');
    await page.keyboard.press('Control+S');
    await page.waitForFunction(() => window.__savedProjectWrites.length === 2);
    const savedText = await page.evaluate(() => window.__savedProjectWrites[1]);
    const saved = JSON.parse(savedText);
    assert.equal(saved.projectModel.name, 'Browser local save test');
    assert.equal(saved.projectModel.sheets.find(sheet => sheet.id === sheetId).description, 'Updated with repeat Save');
    assert.equal(saved.projectModel.sheets.find(sheet => sheet.id === sheetId).scale, '1:2');
    assert.equal(saved.projectModel.sheets.find(sheet => sheet.id === sheetId).paperMargins.left, 18);
    assert.ok(saved.objects.length > 0);
    await page.close();

    const reopenedPage = await context.newPage();
    await reopenedPage.goto(address+'?layout=full#studio');
    assert.match(await reopenedPage.locator('#projectTree').innerText(), /No project open/);
    await reopenedPage.locator('#openFile').setInputFiles({
      name: 'Browser-local-save-test.adigun.json',
      mimeType: 'application/json',
      buffer: Buffer.from(savedText)
    });
    await reopenedPage.locator('#projectTree [data-sheet]').first().waitFor();
    assert.equal(await reopenedPage.locator('#sheetTabs .document-tab[data-sheet]').count(), 1);
    assert.equal(await reopenedPage.locator('#userDrawings').getAttribute('transform'), 'scale(0.5)');
    assert.equal(await reopenedPage.locator('#customSheetFrame > rect').getAttribute('x'), '18');
    await reopenedPage.locator('[aria-label="Properties"]').click();
    assert.equal(await reopenedPage.getByLabel('Description', { exact: true }).inputValue(), 'Updated with repeat Save');
    assert.ok(await reopenedPage.locator('#userDrawings > *').count() > 0, 'saved canvas geometry survives reopen');
    await reopenedPage.close({ runBeforeUnload: false });

    const wiringPage = await context.newPage();
    await wiringPage.goto(address+'?layout=full#studio');
    await wiringPage.getByRole('button', { name: 'New project' }).click();
    await wiringPage.locator('#newProjectName').fill('Component wiring workflow');
    await wiringPage.locator('#createProject').click();
    await wiringPage.getByRole('button', { name: 'Add sheet to A2' }).click();
    await wiringPage.locator('#projectTree [data-sheet]').click();
    const viewportSize = await wiringPage.locator('#drawing').evaluate(node => {
      const drawing = node.getBoundingClientRect(), wrapper = node.closest('#drawingWrap').getBoundingClientRect();
      return { width: drawing.width, height: drawing.height, wrapWidth: wrapper.width, wrapHeight: wrapper.height,
        cameraAspect: node.viewBox.baseVal.width / node.viewBox.baseVal.height };
    });
    assert.equal(viewportSize.width, viewportSize.wrapWidth);
    assert.equal(viewportSize.height, viewportSize.wrapHeight);
    assert.ok(Math.abs(viewportSize.cameraAspect - viewportSize.width / viewportSize.height) < 0.005);
    const drawingScreenPoint = (x, y) => wiringPage.locator('#userDrawings').evaluate((node, coordinates) => {
        const transformed = new DOMPoint(...coordinates).matrixTransform(node.getScreenCTM());
        return { x: transformed.x, y: transformed.y };
      }, [x, y]);
    const clickDrawingPoint = async (x, y) => {
      const point = await drawingScreenPoint(x, y);
      await wiringPage.mouse.click(point.x, point.y);
    };
    const symbol = wiringPage.locator('#symbolList [data-insert="phoenix-contact-3212144"]');
    await symbol.click();
    const pickup = wiringPage.locator('#rightPanel.open #selectionDetails');
    await pickup.getByText('Terminals', { exact: true }).waitFor();
    assert.equal(await wiringPage.locator('#userDrawings [data-object]').count(), 0);
    await wiringPage.keyboard.press('Escape');
    await pickup.getByText('Terminals', { exact: true }).waitFor({ state: 'detached' });
    await wiringPage.locator('#closeRightPanel').click();
    const terminalIds = [];
    let propertiesViewportWidth;
    for (const x of [85, 210, 335]) {
      if (x === 85) {
        await symbol.hover();
        const sourceBounds = await symbol.boundingBox();
        await wiringPage.mouse.down();
        await wiringPage.mouse.move(sourceBounds.x + sourceBounds.width / 2 + 12, sourceBounds.y + sourceBounds.height / 2);
        await pickup.getByText('Terminals', { exact: true }).waitFor();
        await wiringPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const { x, y } = await wiringPage.locator('#userDrawings').evaluate(node => {
          const point = new DOMPoint(85, 110).matrixTransform(node.getScreenCTM());
          return { x: point.x, y: point.y };
        });
        await wiringPage.mouse.move(x, y, { steps: 12 });
        await wiringPage.mouse.move(x + 1, y);
        await wiringPage.mouse.move(x, y);
        await wiringPage.mouse.up();
      } else {
        await symbol.click();
        await clickDrawingPoint(x, 110);
      }
      const selected = wiringPage.locator('#userDrawings [data-object].selected-object');
      await selected.waitFor({ timeout: 5000 }).catch(async () => {
        throw new Error('Terminal was not placed: ' + await wiringPage.locator('#toast').textContent());
      });
      const terminalId = await selected.getAttribute('data-object');
      terminalIds.push(terminalId);
      await wiringPage.locator('#rightPanel.open [data-symbol-scale="' + terminalId + '"]').waitFor();
      const width = (await wiringPage.locator('#drawing').boundingBox()).width;
      propertiesViewportWidth ??= width;
      assert.equal(width, propertiesViewportWidth, 'consecutive placements keep the Properties dock stable');
    }
    const desktopViewport = wiringPage.viewportSize();
    await wiringPage.setViewportSize({ width: 600, height: 800 });
    await wiringPage.locator('#rightPanel.open [data-symbol-scale="' + terminalIds.at(-1) + '"]').waitFor();
    const narrowCanvas = await wiringPage.locator('#drawing').boundingBox();
    const dock = await wiringPage.locator('#rightPanel').boundingBox();
    assert.ok(narrowCanvas.height > 100 && narrowCanvas.y + narrowCanvas.height <= dock.y + 1);
    await wiringPage.setViewportSize(desktopViewport);
    assert.equal(new Set(terminalIds).size, 3);
    const pin = (objectId, number) => wiringPage.locator('#userDrawings [data-object="' + objectId + '"] [data-component-pin="connection-' + number + '"]');
    const terminalClickPoint = async (objectId, number) => {
      const box = await pin(objectId, number).boundingBox();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 + 8 };
    };
    await wiringPage.getByRole('button', { name: 'Draw wire' }).click();
    const startClick = await terminalClickPoint(terminalIds[0], 2);
    const pinTarget = wiringPage.locator('[data-wire-pin-target]');
    await wiringPage.mouse.move(startClick.x, startClick.y + 8);
    assert.equal(await pinTarget.count(), 0, '16 px is outside the desktop terminal snap radius');
    await wiringPage.mouse.move(startClick.x, startClick.y + 5);
    assert.equal(await pinTarget.getAttribute('data-wire-pin-target'), 'connection-2');
    const snapRingRadius = await pinTarget.evaluate(node => node.r.baseVal.value * Math.abs(node.getScreenCTM().a));
    assert.ok(Math.abs(snapRingRadius - 9) < 0.1, 'the snap ring has a 9 px radius');
    await wiringPage.mouse.move(startClick.x, startClick.y);
    await wiringPage.mouse.down();
    await wiringPage.mouse.move(startClick.x, startClick.y + 4);
    await wiringPage.mouse.up();
    assert.equal(await wiringPage.locator('[data-wire-pin-target]').getAttribute('data-wire-pin-target'), 'connection-2');
    const endClick = await terminalClickPoint(terminalIds[1], 1);
    await wiringPage.mouse.click(endClick.x, endClick.y);
    assert.equal(await wiringPage.locator('#userDrawings path[data-object]').count(), 1);
    await wiringPage.getByRole('button', { name: 'Select and move', exact: true }).click();
    const wire = wiringPage.locator('#userDrawings path[data-object]');
    await wire.dispatchEvent('click', { bubbles: true });
    const wireId = await wire.getAttribute('data-object');
    await wiringPage.locator('[aria-label="Properties"]').click();
    await wiringPage.locator('[data-style-object="' + wireId + '"][data-drawing-style="stroke"]').evaluate(input => {
      input.value = '#4b367c';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await wiringPage.getByRole('button', { name: 'Reconnect end' }).click();
    await pin(terminalIds[2], 1).click();
    const terminal = wiringPage.locator('#userDrawings [data-object="' + terminalIds[0] + '"]');
    await pin(terminalIds[0], 1).click();
    assert.match(await terminal.getAttribute('class'), /selected-object/);
    await wiringPage.keyboard.press('ArrowDown');
    const symbolScale = wiringPage.locator('[data-symbol-scale="' + terminalIds[0] + '"]');
    const initialSymbolScale = await symbolScale.inputValue();
    await symbolScale.fill('4');
    await symbolScale.press('Tab');
    assert.equal(await symbolScale.inputValue(), initialSymbolScale, 'resize rejects overlap with the next terminal');
    await symbolScale.fill('1.25');
    await symbolScale.press('Tab');
    assert.match(await terminal.getAttribute('transform'), /scale\(1\.25\)/);
    const resizeHandle = wiringPage.locator('[data-resize-object="' + terminalIds[0] + '"][data-resize-handle="se"]');
    const handleBounds = await resizeHandle.boundingBox();
    assert.ok(handleBounds, 'the wired terminal displays a resize handle');
    const handleX = handleBounds.x + handleBounds.width / 2;
    const handleY = handleBounds.y + handleBounds.height / 2;
    await wiringPage.mouse.move(handleX, handleY);
    await wiringPage.mouse.down();
    await wiringPage.mouse.move(handleX + 12, handleY + 8, { steps: 4 });
    await wiringPage.mouse.up();
    const draggedScale = Number(await symbolScale.inputValue());
    assert.ok(draggedScale > 1.25);
    await wiringPage.locator('[data-action="undo"]').click();
    assert.equal(Number(await symbolScale.inputValue()), 1.25);
    await wiringPage.locator('[data-action="redo"]').click();
    assert.equal(Number(await symbolScale.inputValue()), draggedScale);
    const rotation = wiringPage.locator('[data-symbol-rotation="' + terminalIds[0] + '"]');
    await wiringPage.locator('[data-rotation-handle="' + terminalIds[0] + '"]').click();
    assert.equal(await rotation.inputValue(), '90');
    await rotation.selectOption('270');
    assert.match(await terminal.getAttribute('transform'), /rotate\(270\)/);
    await wiringPage.keyboard.press('Control+Shift+S');
    await wiringPage.waitForFunction(() => window.__savedProjectWrites.length === 1);
    const wiringSavedText = await wiringPage.evaluate(() => window.__savedProjectWrites[0]);
    const wiringSaved = engine.parseProject(wiringSavedText);
    assert.equal(wiringSaved.valid, true, wiringSaved.errors.join(' '));
    const savedWire = wiringSaved.project.objects.find(object => object.id === wireId);
    assert.equal(savedWire.stroke, '#4b367c');
    const [movedTerminal, unusedTerminal, newTarget] = terminalIds.map(id => wiringSaved.project.objects.find(object => object.id === id));
    const origin = engine.worldPins(movedTerminal).find(item => item.number === '2');
    const destination = engine.worldPins(newTarget).find(item => item.number === '1');
    assert.ok(movedTerminal.y > unusedTerminal.y, 'keyboard movement nudges the connected terminal');
    assert.equal(movedTerminal.symbolScale, draggedScale);
    assert.equal(movedTerminal.rotation, 270);
    assert.deepEqual([savedWire.x1, savedWire.y1, savedWire.x2, savedWire.y2], [origin.x, origin.y, destination.x, destination.y]);
    assert.deepEqual(savedWire.pinAttachments, {
      start: { instanceId: movedTerminal.id, pinId: origin.id },
      end: { instanceId: newTarget.id, pinId: destination.id }
    });
    const wiringAnalysis = engine.analyzeProject(wiringSaved.project);
    assert.equal(wiringAnalysis.openEndpointCount, 0);
    const savedNet = wiringAnalysis.globalNets.find(net => net.wireIds.includes(savedWire.sheetId + ':' + wireId));
    assert.deepEqual(savedNet.pins.map(item => item.ref + ':' + item.number).sort(),
      [movedTerminal.ref + ':1', movedTerminal.ref + ':2', newTarget.ref + ':1', newTarget.ref + ':2'].sort());
    await wiringPage.reload();
    await wiringPage.locator('#openFile').setInputFiles({
      name: 'Component-wiring.adigun.json', mimeType: 'application/json', buffer: Buffer.from(wiringSavedText)
    });
    const reopenedWire = wiringPage.locator('#userDrawings [data-object="' + wireId + '"]');
    await reopenedWire.waitFor();
    assert.equal(await reopenedWire.getAttribute('stroke'), '#4b367c');
    await wiringPage.getByRole('button', { name: 'Draw wire' }).click();
    await pin(terminalIds[1], 2).click();
    assert.equal(await wiringPage.evaluate(() => document.activeElement.id), 'drawing');
    const elbowTarget = await drawingScreenPoint(250, 165);
    await wiringPage.mouse.move(elbowTarget.x, elbowTarget.y);
    const elbowPreview = wiringPage.locator('[data-wire-preview]');
    const defaultRoute = await elbowPreview.getAttribute('d');
    await wiringPage.keyboard.press('Space');
    assert.notEqual(await elbowPreview.getAttribute('d'), defaultRoute, 'Space switches the preview elbow');
    await wiringPage.keyboard.press('Space');
    assert.equal(await elbowPreview.getAttribute('d'), defaultRoute);
    await wiringPage.keyboard.press('Space');
    const chosenRoute = await elbowPreview.getAttribute('d');
    await clickDrawingPoint(250, 165);
    assert.ok((await elbowPreview.getAttribute('d')).startsWith(chosenRoute), 'placing a bend preserves the visible elbow');
    await wiringPage.keyboard.press('Space');
    await clickDrawingPoint(380, 190);
    const manualEndClick = await terminalClickPoint(terminalIds[2], 2);
    await wiringPage.mouse.click(manualEndClick.x, manualEndClick.y);
    await wiringPage.getByRole('button', { name: 'Select and move', exact: true }).click();
    await pin(terminalIds[1], 1).click();
    await wiringPage.keyboard.press('ArrowDown');
    await wiringPage.locator('#userDrawings [data-object="' + terminalIds[2] + '"] text').filter({ hasText: 'PT 16 N OG' }).click();
    await wiringPage.keyboard.press('ArrowUp');
    await wiringPage.keyboard.press('Control+Shift+S');
    await wiringPage.waitForFunction(() => window.__savedProjectWrites.length === 1);
    const manualSaved = engine.parseProject(await wiringPage.evaluate(() => window.__savedProjectWrites[0]));
    assert.equal(manualSaved.valid, true, manualSaved.errors.join(' '));
    const manualWire = manualSaved.project.objects.find(object => object.kind === 'wire' && object.id !== wireId);
    const originalManualStart = engine.worldPins(unusedTerminal).find(item => item.number === '2');
    assert.deepEqual(manualWire.bends, [
      { x: originalManualStart.x, y: 165 }, { x: 250, y: 165 }, { x: 250, y: 190 }, { x: 380, y: 190 }
    ]);
    const [manualStart, manualEnd] = terminalIds.slice(1).map(id => {
      const component = manualSaved.project.objects.find(object => object.id === id);
      return engine.worldPins(component).find(item => item.number === '2');
    });
    assert.deepEqual([manualWire.x1, manualWire.y1, manualWire.x2, manualWire.y2], [manualStart.x, manualStart.y, manualEnd.x, manualEnd.y]);
    assert.deepEqual(manualWire.pinAttachments, {
      start: { instanceId: terminalIds[1], pinId: manualStart.id },
      end: { instanceId: terminalIds[2], pinId: manualEnd.id }
    });
    assert.equal(engine.analyzeProject(manualSaved.project).openEndpointCount, 0);
    const routedWire = wiringPage.locator('#userDrawings [data-object="' + manualWire.id + '"]');
    const originalRoute = await routedWire.getAttribute('d');
    await wiringPage.getByRole('button', { name: 'Properties', exact: true }).click();
    await routedWire.dispatchEvent('click', { bubbles: true });
    await wiringPage.getByRole('button', { name: 'Reroute wire', exact: true }).click();
    await clickDrawingPoint(280, 200);
    await wiringPage.keyboard.press('Escape');
    assert.equal(await routedWire.getAttribute('d'), originalRoute, 'cancelling leaves the wire intact');
    await routedWire.dispatchEvent('click', { bubbles: true });
    await wiringPage.getByRole('button', { name: 'Reroute wire', exact: true }).click();
    await clickDrawingPoint(280, 200);
    await clickDrawingPoint(375, 225);
    await wiringPage.getByRole('button', { name: 'Apply wire route' }).click();
    const changedRoute = await routedWire.getAttribute('d');
    assert.notEqual(changedRoute, originalRoute);
    await wiringPage.locator('[data-action="undo"]').click();
    assert.equal(await routedWire.getAttribute('d'), originalRoute);
    await wiringPage.locator('[data-action="redo"]').click();
    assert.equal(await routedWire.getAttribute('d'), changedRoute);
    await wiringPage.keyboard.press('Control+Shift+S');
    await wiringPage.waitForFunction(() => window.__savedProjectWrites.length === 2);
    const reroutedProject = engine.parseProject(await wiringPage.evaluate(() => window.__savedProjectWrites[1]));
    assert.equal(reroutedProject.valid, true, reroutedProject.errors.join(' '));
    const reroutedWire = reroutedProject.project.objects.find(object => object.id === manualWire.id);
    assert.deepEqual(reroutedWire.bends, [{ x: 280, y: 200 }, { x: 375, y: 225 }]);
    assert.deepEqual(reroutedWire.pinAttachments, manualWire.pinAttachments);
    assert.deepEqual(engine.analyzeProject(reroutedProject.project).globalNets, engine.analyzeProject(manualSaved.project).globalNets);
    if (process.env.CAD_SCREENSHOT_DIR) await wiringPage.screenshot({ path: path.join(process.env.CAD_SCREENSHOT_DIR, 'connected-terminals.png') });
    await wiringPage.getByRole('button', { name: 'Draw wire' }).click();
    const dragStart = await terminalClickPoint(terminalIds[1], 1);
    const dragEnd = await drawingScreenPoint(315, 200);
    await wiringPage.mouse.move(dragStart.x, dragStart.y);
    await wiringPage.mouse.down();
    await wiringPage.mouse.move(dragEnd.x, dragEnd.y, { steps: 8 });
    await wiringPage.mouse.up();
    assert.equal(await wiringPage.locator('#userDrawings [data-wire-junction]').count(), 1);
    await wiringPage.keyboard.press('Control+z');
    assert.equal(await wiringPage.locator('#userDrawings [data-wire-junction]').count(), 0);
    const bendStart = await terminalClickPoint(terminalIds[1], 1);
    await wiringPage.mouse.click(bendStart.x, bendStart.y);
    await clickDrawingPoint(280, 200);
    const bendJunction = wiringPage.locator('#userDrawings [data-wire-junction]');
    assert.equal(await bendJunction.count(), 1, 'wire can attach at an existing elbow');
    assert.ok(Number.isFinite(Number(await bendJunction.getAttribute('cx'))) && Math.abs(Number(await bendJunction.getAttribute('cx')) - 280) <= 0.001, 'elbow junction remains at drawing x280 within SVG float precision');
    assert.ok(Number.isFinite(Number(await bendJunction.getAttribute('cy'))) && Math.abs(Number(await bendJunction.getAttribute('cy')) - 200) <= 0.001, 'elbow junction remains at drawing y200 within SVG float precision');
    await wiringPage.keyboard.press('Control+z');
    await wiringPage.getByRole('button', { name: 'Select and move', exact: true }).click();
    await reopenedWire.dispatchEvent('click', { bubbles: true });
    await wiringPage.getByRole('button', { name: 'Reconnect end' }).click();
    await clickDrawingPoint(280, 200);
    assert.equal(await bendJunction.count(), 1, 'reconnecting an endpoint creates a junction');
    const reconnectEnd = (await reopenedWire.getAttribute('d')).match(/L([-+\d.eE]+) ([-+\d.eE]+)$/);
    assert.ok(reconnectEnd, 'reconnected wire retains a final line endpoint');
    assert.ok(Number.isFinite(Number(reconnectEnd[1])) && Math.abs(Number(reconnectEnd[1]) - 280) <= 0.001, 'reconnected endpoint remains at drawing x280 within SVG float precision');
    assert.ok(Number.isFinite(Number(reconnectEnd[2])) && Math.abs(Number(reconnectEnd[2]) - 200) <= 0.001, 'reconnected endpoint remains at drawing y200 within SVG float precision');
    assert.match(await wiringPage.locator('#toast').innerText(), /joined to the existing wire/);
    await wiringPage.keyboard.press('Control+Shift+S');
    await wiringPage.waitForFunction(() => window.__savedProjectWrites.length === 3);
    const junctionSave = await wiringPage.evaluate(() => window.__savedProjectWrites.at(-1));
    const junctionProject = engine.parseProject(junctionSave);
    assert.equal(junctionProject.valid, true, junctionProject.errors.join(' '));
    const reopenedAnalysis = engine.analyzeProject(junctionProject.project);
    const hostKey = reroutedWire.sheetId + ':' + reroutedWire.id;
    const branchKey = reroutedWire.sheetId + ':' + wireId;
    const junctionNet = reopenedAnalysis.globalNets.find(net => net.wireIds.includes(hostKey));
    assert.ok(junctionNet?.wireIds.includes(branchKey), 'both wires share a net after saving');
    await wiringPage.locator('#openFile').setInputFiles({
      name: 'Junction.adigun.json', mimeType: 'application/json', buffer: Buffer.from(junctionSave)
    });
    await wiringPage.waitForFunction(() => document.querySelector('#toast').textContent.includes('Project Junction.adigun.json opened.'));
    await bendJunction.waitFor();
    assert.ok(Number.isFinite(Number(await bendJunction.getAttribute('cx'))) && Math.abs(Number(await bendJunction.getAttribute('cx')) - 280) <= 0.001, 'elbow junction remains at drawing x280 within SVG float precision');
    assert.ok(Number.isFinite(Number(await bendJunction.getAttribute('cy'))) && Math.abs(Number(await bendJunction.getAttribute('cy')) - 200) <= 0.001, 'elbow junction remains at drawing y200 within SVG float precision');
    await wiringPage.locator('#maximize').click();
    await pin(terminalIds[0], 1).click();
    await wiringPage.locator('#drawing').focus();
    const compactZoom = Number.parseInt(await wiringPage.locator('#zoomValue').innerText(), 10);
    const position = () => terminal.evaluate(node => ({
      x: node.transform.baseVal.consolidate().matrix.e,
      scale: Math.abs(node.parentNode.getScreenCTM().a)
    }));
    await wiringPage.keyboard.press('ArrowLeft');
    const firstNudge = await position();
    await wiringPage.keyboard.press('ArrowLeft');
    const secondNudge = await position();
    const nominalScale = secondNudge.scale * 100 / compactZoom;
    assert.ok(Math.abs((firstNudge.x - secondNudge.x) * nominalScale - 20) < 0.01,
      JSON.stringify({ firstNudge, secondNudge, compactZoom, grid: await wiringPage.locator('#gridSpacing').textContent(),
        focus: await wiringPage.evaluate(() => document.activeElement.id), selected: await terminal.getAttribute('class'),
        toast: await wiringPage.locator('#toast').textContent() }));
    assert.ok(Math.abs(secondNudge.x * nominalScale / 20 - Math.round(secondNudge.x * nominalScale / 20)) < 0.001);
    await wiringPage.keyboard.press('Control+d');
    const duplicate = wiringPage.locator('#userDrawings [data-object^="obj-paste-"].selected-object');
    await duplicate.waitFor();
    const duplicatePosition = () => duplicate.evaluate(node => {
      const { e, f } = node.transform.baseVal.consolidate().matrix;
      return [e, f];
    });
    const duplicateOrigin = await duplicatePosition();
    for (const coordinate of duplicateOrigin) {
      const gridCoordinate = coordinate * nominalScale / 20;
      assert.ok(Math.abs(gridCoordinate - Math.round(gridCoordinate)) < 0.001);
    }
    const dragOrigin = await drawingScreenPoint(...duplicateOrigin);
    await wiringPage.mouse.move(dragOrigin.x, dragOrigin.y);
    await wiringPage.mouse.down();
    await wiringPage.mouse.move(dragOrigin.x + 36, dragOrigin.y + 57, { steps: 5 });
    await wiringPage.mouse.up();
    const draggedOrigin = await duplicatePosition();
    assert.notDeepEqual(draggedOrigin, duplicateOrigin);
    for (const coordinate of draggedOrigin) {
      const gridCoordinate = coordinate * nominalScale / 20;
      assert.ok(Math.abs(gridCoordinate - Math.round(gridCoordinate)) < 0.001);
    }
    await wiringPage.locator('#studioComponentDock button').first().click();
    await clickDrawingPoint(355, 220);
    assert.match(await wiringPage.locator('#toast').innerText(), /placed with verified pins/);
    const placedPins = await wiringPage.locator('#userDrawings .selected-object [data-component-pin]').evaluateAll(nodes => {
      const drawingSpace = document.querySelector('#userDrawings').getScreenCTM().inverse();
      return nodes.map(node => {
        const pin = new DOMPoint(node.cx.baseVal.value, node.cy.baseVal.value)
          .matrixTransform(node.getScreenCTM()).matrixTransform(drawingSpace);
        return [pin.x, pin.y];
      });
    });
    assert.equal(placedPins.length, 2);
    const spanAt100 = Math.hypot(placedPins[0][0] - placedPins[1][0], placedPins[0][1] - placedPins[1][1]) * nominalScale;
    assert.ok(spanAt100 >= 96, 'a newly placed two-terminal part spans at least 96 px at 100%');
    const hoverPin = await drawingScreenPoint(...placedPins[1]);
    await wiringPage.mouse.move(hoverPin.x, hoverPin.y + 12);
    const hoverRing = wiringPage.locator('[data-wire-pin-target="connection-2"]');
    await hoverRing.waitFor();
    const ringRadius = await hoverRing.evaluate(node => node.r.baseVal.value * Math.abs(node.getScreenCTM().a));
    assert.ok(Math.abs(ringRadius - 9) < 0.1, 'the snap ring remains 18 CSS pixels across');
    for (const coordinate of placedPins.flat()) {
      const gridCoordinate = coordinate * nominalScale / 20;
      assert.ok(Math.abs(gridCoordinate - Math.round(gridCoordinate)) < 0.001,
        JSON.stringify({ placedPins, nominalScale, gridCoordinate }));
    }
    await wiringPage.locator('#userDrawings .selected-object').dispatchEvent('dblclick', { bubbles: true });
    const xInput = wiringPage.locator('#rightPanel.context-inspector.open [data-object-coordinate="x"]');
    const oldX = Number(await xInput.inputValue());
    const interval = 20 / nominalScale;
    const enteredX = oldX + interval * 1.3;
    await xInput.fill(String(enteredX));
    await xInput.press('Tab');
    assert.ok(Math.abs(Number(await xInput.inputValue()) - (oldX + interval)) < 0.001);
    const savedCompactGrid = await wiringPage.locator('#gridSpacing').textContent();
    await wiringPage.keyboard.press('Control+Shift+s');
    await wiringPage.waitForFunction(() => window.__savedProjectWrites.length === 4);
    const compactSave = await wiringPage.evaluate(() => window.__savedProjectWrites.at(-1));
    const compactProject = engine.parseProject(compactSave);
    assert.equal(compactProject.valid, true, compactProject.errors.join(' '));
    assert.ok(Math.abs(compactProject.project.sheets.find(sheet => sheet.id === compactProject.project.activeSheet).compactSnapIntervalMm - interval) < 0.001);
    await wiringPage.setViewportSize({ width: 1000, height: 760 });
    await wiringPage.locator('#openFile').setInputFiles({
      name: 'Compact grid.adigun.json', mimeType: 'application/json', buffer: Buffer.from(compactSave)
    });
    await wiringPage.waitForFunction(() => document.querySelector('#toast').textContent.includes('Project Compact grid.adigun.json opened.'));
    assert.equal(await wiringPage.locator('#gridSpacing').textContent(), savedCompactGrid);
    const legacyWirePath = await reopenedWire.getAttribute('d');
    await pin(terminalIds[0], 1).click();
    await wiringPage.keyboard.press('Control+k');
    await wiringPage.getByRole('button', { name: 'Align component terminals to grid' }).click();
    assert.match(await wiringPage.locator('#toast').innerText(), /terminals aligned to the Compact Canvas grid/);
    const alignedStart = await pin(terminalIds[0], 2).evaluate(node => {
      const inverse = document.querySelector('#userDrawings').getScreenCTM().inverse();
      const position = new DOMPoint(node.cx.baseVal.value, node.cy.baseVal.value)
        .matrixTransform(node.getScreenCTM()).matrixTransform(inverse);
      return [position.x, position.y];
    });
    const wireStartCoords = (await reopenedWire.getAttribute('d')).match(/^M([^ ]+) ([^L]+)/).slice(1).map(Number);
    alignedStart.forEach((coordinate, axis) => {
      assert.ok(Math.abs(coordinate / interval - Math.round(coordinate / interval)) < 0.001);
      assert.ok(Math.abs(coordinate - wireStartCoords[axis]) < 0.001);
    });
    const alignedWirePath = await reopenedWire.getAttribute('d');
    assert.notEqual(alignedWirePath, legacyWirePath, 'alignment changes the legacy wire geometry');
    await wiringPage.keyboard.press('Control+z');
    assert.equal(await reopenedWire.getAttribute('d'), legacyWirePath);
    await wiringPage.keyboard.press('Control+y');
    assert.equal(await reopenedWire.getAttribute('d'), alignedWirePath);
    await wiringPage.keyboard.press('Control+Shift+s');
    await wiringPage.waitForFunction(() => window.__savedProjectWrites.length === 5);
    const alignedSave = await wiringPage.evaluate(() => window.__savedProjectWrites.at(-1));
    const alignedProject = engine.parseProject(alignedSave);
    assert.equal(alignedProject.valid, true, alignedProject.errors.join(' '));
    assert.deepEqual(engine.analyzeProject(alignedProject.project).globalNets,
      engine.analyzeProject(compactProject.project).globalNets,
      'terminal alignment preserves every net member');
    await wiringPage.locator('#openFile').setInputFiles({
      name: 'Aligned grid.adigun.json', mimeType: 'application/json', buffer: Buffer.from(alignedSave)
    });
    await wiringPage.waitForFunction(() => document.querySelector('#toast').textContent.includes('Project Aligned grid.adigun.json opened.'));
    assert.equal(await reopenedWire.getAttribute('d'), alignedWirePath);
    await wiringPage.close({ runBeforeUnload: false });

    const panelPage = await context.newPage();
    await panelPage.goto(address+'?layout=full#studio');
    await panelPage.getByRole('button', { name: 'New project' }).click();
    await panelPage.locator('#createProject').click();
    await panelPage.getByRole('button', { name: 'Add sheet to A2' }).click();
    await panelPage.locator('#projectTree [data-sheet]').click();
    const panelPart = panelPage.locator('#symbolList [data-insert="phoenix-contact-3210499"]');
    const clickPanel = async (x, y) => {
      const point = await panelPage.locator('#userDrawings').evaluate((node, coordinates) => {
        const transformed = new DOMPoint(...coordinates).matrixTransform(node.getScreenCTM());
        return { x: transformed.x, y: transformed.y };
      }, [x, y]);
      await panelPage.mouse.click(point.x, point.y);
    };
    await panelPart.click();
    await panelPage.getByRole('checkbox', { name: /Place panel outline/ }).check();
    await clickPanel(100, 70);
    const outline = panelPage.locator('#userDrawings rect[data-object]');
    await outline.waitFor();
    assert.ok(Math.abs(Number(await outline.getAttribute('width')) - 5.2) < 0.001);
    assert.ok(Math.abs(Number(await outline.getAttribute('height')) - 102.2) < 0.001);
    assert.match(await panelPage.locator('#selectionDetails').innerText(), /Order code\s+3210499/);
    await panelPart.click();
    await panelPage.getByRole('checkbox', { name: /Place panel outline/ }).check();
    await clickPanel(100, 70);
    assert.equal(await outline.count(), 1);
    assert.match(await panelPage.locator('#toast').innerText(), /Placement overlaps/);
    await panelPage.keyboard.press('Escape');
    await panelPart.click();
    assert.equal(await panelPage.getByRole('checkbox', { name: /Place panel outline/ }).isChecked(), false);
    await clickPanel(260, 100);
    assert.equal(await panelPage.locator('#userDrawings [data-component-pin]').count(), 6);
    await panelPage.close({ runBeforeUnload: false });

    const touchContext = await browser.newContext({ hasTouch: true, viewport: { width: 1024, height: 768 } });
    const touchPage = await touchContext.newPage();
    await touchPage.goto(address+'?layout=full#studio');
    await touchPage.getByRole('button', { name: 'New project' }).tap();
    await touchPage.locator('#createProject').tap();
    await touchPage.getByRole('button', { name: 'Add sheet to A2' }).tap();
    await touchPage.locator('#projectTree [data-sheet]').tap();
    const tapDrawingPoint = async (x, y) => {
      const point = await touchPage.locator('#userDrawings').evaluate((node, [x, y]) => {
        const screen = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
        return { x: screen.x, y: screen.y };
      }, [x, y]);
      await touchPage.touchscreen.tap(point.x, point.y);
    };
    for (const x of [85, 235, 385]) {
      await touchPage.locator('#symbolList [data-insert="phoenix-contact-3212144"]').tap();
      await tapDrawingPoint(x, 100);
    }
    const touchTerminals = touchPage.locator('#userDrawings [data-object]');
    const touchPin = (index, number) => touchTerminals.nth(index).locator('[data-component-pin="connection-' + number + '"]');
    await touchPage.getByRole('button', { name: 'Draw wire' }).tap();
    await touchPin(0, 2).tap();
    await touchPin(1, 1).tap();
    const touchWires = touchPage.locator('#userDrawings path[data-object]');
    assert.equal(await touchWires.count(), 1, 'touch taps connect two terminal anchors');
    await touchPin(1, 2).tap();
    await tapDrawingPoint(285, 165);
    await tapDrawingPoint(325, 185);
    await touchPin(2, 1).tap();
    assert.equal(await touchWires.count(), 2, 'touch taps finish a second wire with manual bends');
    const pinInDrawing = pin => pin.evaluate(marker => {
      const transform = marker.ownerSVGElement.querySelector('#userDrawings').getScreenCTM().inverse().multiply(marker.getScreenCTM());
      const point = new DOMPoint(marker.cx.baseVal.value, marker.cy.baseVal.value).matrixTransform(transform);
      return { x: point.x, y: point.y };
    });
    const route = await touchWires.nth(1).evaluate(wire => {
      const start = wire.getPointAtLength(0), end = wire.getPointAtLength(wire.getTotalLength());
      return { start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y }, path: wire.getAttribute('d') };
    });
    const expectedStart = await pinInDrawing(touchPin(1, 2));
    const expectedEnd = await pinInDrawing(touchPin(2, 1));
    assert.ok(Math.hypot(route.start.x - expectedStart.x, route.start.y - expectedStart.y) < 0.01);
    assert.ok(Math.hypot(route.end.x - expectedEnd.x, route.end.y - expectedEnd.y) < 0.01);
    assert.match(route.path, /L285 100L285 165L285 185L325 185L325 100/);
    await tapDrawingPoint(expectedStart.x, expectedStart.y + 5);
    await tapDrawingPoint(260, 245);
    const openPreview = await touchPage.locator('[data-wire-preview]').getAttribute('d');
    await touchPage.keyboard.press('Space');
    assert.equal(await touchPage.locator('[data-wire-preview]').getAttribute('d'), openPreview,
      'switching elbows before the next touch does not redraw the placed leg');
    await touchPage.keyboard.press('Enter');
    assert.equal(await touchWires.count(), 3);
    assert.equal((await touchWires.nth(2).getAttribute('d')).replace(/(L[^L]+)\1$/, '$1'),
      openPreview.replace(/(L[^L]+)\1$/, '$1'), 'Enter commits the previously placed open route');
    await touchPage.getByRole('button', { name: 'Insert Phoenix Contact PT 2,5-PE terminal' }).tap();
    await tapDrawingPoint(235, 245);
    const placedEarth = touchPage.locator('#userDrawings [data-object].selected-object');
    assert.match(await placedEarth.getAttribute('aria-label'), /3209536/);
    assert.equal(await placedEarth.locator('[data-component-pin]').count(), 2);
    await touchContext.close();

    const freeDraftingPage = await context.newPage();
    await freeDraftingPage.goto(address+'?layout=full#studio');
    await freeDraftingPage.getByRole('button', { name: 'New project' }).click();
    await freeDraftingPage.locator('#createProject').click();
    await freeDraftingPage.getByRole('button', { name: 'Add sheet to A2' }).click();
    await freeDraftingPage.locator('#projectTree [data-sheet]').click();
    await freeDraftingPage.locator('#openCommands').click();
    await freeDraftingPage.locator('#commands').getByRole('button', { name: 'Go to origin' }).click();
    const freePoint = (x, y) => freeDraftingPage.locator('#userDrawings').evaluate((node, coordinates) => {
      const screen = new DOMPoint(...coordinates).matrixTransform(node.getScreenCTM());
      return { x: screen.x, y: screen.y };
    }, [x, y]);
    for (const [label, x, y] of [['Insert SEW-EURODRIVE DRN63MS4 motor', -125, -35], ['Insert Siemens SIMATIC S7-1200 CPU 1212C', 175, -35]]) {
      await freeDraftingPage.getByRole('button', { name: label, exact: true }).click();
      if (x > 0) {
        const overlap = await freePoint(75, y);
        await freeDraftingPage.mouse.move(overlap.x, overlap.y);
        assert.equal(await freeDraftingPage.locator('[data-component-preview]').getAttribute('data-placement-blocked'), 'true');
        await freeDraftingPage.mouse.click(overlap.x, overlap.y);
        assert.equal(await freeDraftingPage.locator('#userDrawings > [data-object]').count(), 1);
      }
      const point = await freePoint(x, y);
      await freeDraftingPage.mouse.click(point.x, point.y);
    }
    await freeDraftingPage.locator('[data-action="fit"]').click();
    const zoomPoint = await freeDraftingPage.locator('#drawing').evaluate(node => {
      const bounds = node.getBoundingClientRect();
      return { x: Math.round(bounds.left + bounds.width * 0.28), y: Math.round(bounds.top + bounds.height * 0.4) };
    });
    const worldAtZoomPoint = () => freeDraftingPage.locator('#drawing').evaluate((node, point) => {
      const world = new DOMPoint(point.x, point.y).matrixTransform(node.getScreenCTM().inverse());
      return { x: world.x, y: world.y };
    }, zoomPoint);
    const beforeZoom = await worldAtZoomPoint();
    await freeDraftingPage.mouse.move(zoomPoint.x, zoomPoint.y);
    await freeDraftingPage.mouse.wheel(0, -120);
    await freeDraftingPage.waitForFunction(() => document.querySelector('#zoomValue').textContent !== '100%');
    const afterZoom = await worldAtZoomPoint();
    assert.ok(Math.hypot(afterZoom.x - beforeZoom.x, afterZoom.y - beforeZoom.y) < 0.01, JSON.stringify({ beforeZoom, afterZoom }));
    const ruler = await freeDraftingPage.locator('[data-guide-ruler="y"]').boundingBox();
    assert.ok(ruler);
    await freeDraftingPage.mouse.move(ruler.x + ruler.width * 0.35, ruler.y + ruler.height / 2);
    await freeDraftingPage.mouse.down();
    await freeDraftingPage.mouse.move(ruler.x + ruler.width * 0.35, ruler.y + 120);
    await freeDraftingPage.mouse.up();
    await freeDraftingPage.getByRole('button', { name: 'Properties', exact: true }).click();
    const guide = freeDraftingPage.getByLabel('Guide 1 position (mm)');
    const guideBeforeMove = await guide.inputValue();
    const guideHandle = await freeDraftingPage.locator('[data-guide-handle="0"]').boundingBox();
    assert.ok(guideHandle);
    const guideX = guideHandle.x + guideHandle.width / 2, guideY = guideHandle.y + guideHandle.height / 2;
    await freeDraftingPage.mouse.move(guideX, guideY);
    await freeDraftingPage.mouse.down();
    await freeDraftingPage.mouse.move(guideX, guideY + 24);
    await freeDraftingPage.mouse.up();
    assert.ok(Number(await guide.inputValue()) > Number(guideBeforeMove), 'the ruler handle moves the existing guide');
    assert.equal(await freeDraftingPage.locator('[data-guide-position]').count(), 1);
    await guide.fill('92.5');
    await guide.press('Tab');
    await freeDraftingPage.getByRole('button', { name: 'Lock', exact: true }).click();
    assert.equal(await guide.isDisabled(), true);
    await freeDraftingPage.getByLabel('Grid interval (mm)').fill('5');
    await freeDraftingPage.getByLabel('Grid interval (mm)').press('Tab');
    await freeDraftingPage.getByLabel('Snap interval (mm)').fill('0.5');
    await freeDraftingPage.getByLabel('Snap interval (mm)').press('Tab');
    await freeDraftingPage.getByLabel('Display units').selectOption('in');
    assert.match(await freeDraftingPage.locator('#gridSpacing').textContent(), /Grid: 5 mm.*Snap: 0.5 mm/);
    await freeDraftingPage.setViewportSize({ width: 1120, height: 720 });
    await freeDraftingPage.keyboard.press('Control+Shift+S');
    await freeDraftingPage.waitForFunction(() => window.__savedProjectWrites.length === 1);
    const freeText = await freeDraftingPage.evaluate(() => window.__savedProjectWrites[0]);
    const freeProject = engine.parseProject(freeText).project;
    assert.deepEqual(freeProject.objects.map(object => [object.x, object.y]), [[-125, -35], [175, -35]]);
    assert.equal(freeProject.projectModel.sheets[0].showPrintFrame, false);
    assert.deepEqual(freeProject.projectModel.sheets[0].guides, [{ axis: 'y', position: 92.5, locked: true }]);
    assert.equal(freeProject.projectModel.sheets[0].displayUnits, 'in');
    assert.equal(freeProject.projectModel.sheets[0].snapIntervalMm, 0.5);
    await freeDraftingPage.locator('#openCommands').click();
    const svgDownload = freeDraftingPage.waitForEvent('download');
    await freeDraftingPage.getByRole('button', { name: 'Export full drawing as SVG' }).click();
    const fullSvg = fs.readFileSync(await (await svgDownload).path(), 'utf8');
    const fullBounds = /viewBox="([^\"]+)"/.exec(fullSvg)[1].split(' ').map(Number);
    assert.ok(fullBounds[0] < -125 && fullBounds[1] < -35);
    for (const object of freeProject.objects) assert.ok(fullSvg.includes(object.id));
    assert.doesNotMatch(fullSvg, /draftingRulers|viewportGrid|resize-controls|customSheetFrame/);
    const selectedForExport = freeProject.objects.find(object => object.kind === 'component-instance' && object.x < 0);
    await freeDraftingPage.getByRole('button', { name: 'Select and move', exact: true }).click();
    await freeDraftingPage.keyboard.press('Escape');
    await freeDraftingPage.locator('#userDrawings [data-object="' + selectedForExport.id + '"]').dispatchEvent('click', { bubbles: true });
    await freeDraftingPage.locator('#openCommands').click();
    const selectionDownload = freeDraftingPage.waitForEvent('download');
    await freeDraftingPage.locator('#commands').getByRole('button', { name: 'Export selection as SVG' }).click();
    const selectionSvg = fs.readFileSync(await (await selectionDownload).path(), 'utf8');
    assert.ok(selectionSvg.includes(selectedForExport.id));
    for (const object of freeProject.objects.filter(object => object.id !== selectedForExport.id)) {
      assert.ok(!selectionSvg.includes(object.id));
    }
    const selectionBounds = /viewBox="([^"]+)"/.exec(selectionSvg)[1].split(' ').map(Number);
    assert.ok(selectionBounds[0] < selectedForExport.x && selectionBounds[2] < fullBounds[2]);
    assert.doesNotMatch(selectionSvg, /draftingRulers|viewportGrid|resize-controls|customSheetFrame|selected-object/);
    await freeDraftingPage.locator('#openCommands').click();
    await freeDraftingPage.locator('#commands').getByRole('button', { name: 'Export region as SVG' }).click();
    const regionFrom = await freePoint(-130, -55);
    const regionTo = await freePoint(40, 25);
    const regionDownload = freeDraftingPage.waitForEvent('download');
    await freeDraftingPage.mouse.move(regionFrom.x, regionFrom.y);
    await freeDraftingPage.mouse.down();
    await freeDraftingPage.mouse.move(regionTo.x, regionTo.y, { steps: 4 });
    await freeDraftingPage.mouse.up();
    const regionSvg = fs.readFileSync(await (await regionDownload).path(), 'utf8');
    const regionBounds = /viewBox="([^"]+)"/.exec(regionSvg)[1].split(' ').map(Number);
    for (const [actual, expected] of regionBounds.map((value, index) => [value, [-130, -55, 170, 80][index]])) {
      assert.ok(Math.abs(actual - expected) < 0.5, 'region crop is in sheet coordinates');
    }
    assert.match(regionSvg, /overflow="hidden"/);
    assert.doesNotMatch(regionSvg, /draftingRulers|viewportGrid|resize-controls|customSheetFrame|selection-window/);
    await freeDraftingPage.evaluate(() => {
      window.print = () => {};
      window.confirm = message => { window.__frameWarning = message; return true; };
    });
    await freeDraftingPage.locator('#openCommands').click();
    await freeDraftingPage.locator('#commands').getByRole('button', { name: 'Print drawing' }).click();
    assert.match(await freeDraftingPage.evaluate(() => window.__frameWarning), /outside the print frame/);
    const pdf = await freeDraftingPage.pdf({ preferCSSPageSize: true,
      ...(process.env.CAD_SCREENSHOT_DIR ? { path: path.join(process.env.CAD_SCREENSHOT_DIR, 'a3-print-frame.pdf') } : {}) });
    const media = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf.toString('latin1'));
    assert.ok(media, 'Chromium PDF contains the physical page dimensions');
    assert.ok(Math.abs(Number(media[1]) * 25.4 / 72 - 420) < 1);
    assert.ok(Math.abs(Number(media[2]) * 25.4 / 72 - 297) < 1);
    await freeDraftingPage.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    const freePaperSize = freeDraftingPage.getByLabel('Paper size', { exact: true });
    await freePaperSize.selectOption('Custom');
    const customWidth = freeDraftingPage.getByLabel('Paper width (mm)');
    const customHeight = freeDraftingPage.getByLabel('Paper height (mm)');
    await customWidth.fill('470');
    await customWidth.press('Tab');
    await customHeight.fill('315');
    await customHeight.press('Tab');
    await customWidth.fill('0');
    await customWidth.press('Tab');
    assert.equal(await customWidth.inputValue(), '470');
    assert.equal(await freeDraftingPage.locator('#sheetBackground').getAttribute('width'), '470');
    await freeDraftingPage.locator('#openCommands').click();
    await freeDraftingPage.locator('#commands').getByRole('button', { name: 'Print drawing' }).click();
    const customPdf = await freeDraftingPage.pdf({ preferCSSPageSize: true });
    const customMedia = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(customPdf.toString('latin1'));
    assert.ok(customMedia);
    assert.ok(Math.abs(Number(customMedia[1]) * 25.4 / 72 - 470) < 1);
    assert.ok(Math.abs(Number(customMedia[2]) * 25.4 / 72 - 315) < 1);
    await freeDraftingPage.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await freePaperSize.selectOption('A3');
    await freeDraftingPage.locator('[data-action="fit"]').click();
    assert.ok(await freeDraftingPage.locator('#draftingRulers text').count() > 3);
    if (process.env.CAD_SCREENSHOT_DIR) await freeDraftingPage.screenshot({ path: path.join(process.env.CAD_SCREENSHOT_DIR, 'free-drafting-canvas.png') });
    await freeDraftingPage.getByLabel('Display units').selectOption('mm');
    await freeDraftingPage.locator('#openCommands').click();
    await freeDraftingPage.locator('#commands').getByRole('button', { name: 'Draw distance dimension' }).click();
    const dimStart = await freePoint(0, 50), dimEnd = await freePoint(100, 50);
    await freeDraftingPage.mouse.move(dimStart.x, dimStart.y);
    await freeDraftingPage.mouse.down();
    await freeDraftingPage.mouse.move(dimEnd.x, dimEnd.y, { steps: 4 });
    await freeDraftingPage.mouse.up();
    const dimension = freeDraftingPage.locator('#userDrawings [data-object]').filter({ hasText: /^100 mm$/ });
    const dimensionId = await dimension.getAttribute('data-object');
    await freeDraftingPage.getByRole('button', { name: 'Select and move', exact: true }).click();
    await dimension.dispatchEvent('click', { bubbles: true });
    await freeDraftingPage.locator('[data-dimension-coordinate="x2"]').fill('125');
    await freeDraftingPage.locator('[data-dimension-coordinate="x2"]').press('Tab');
    assert.match(await freeDraftingPage.locator('#userDrawings [data-object="' + dimensionId + '"]').textContent(), /125 mm/);
    await freeDraftingPage.getByLabel('Display units').selectOption('in');
    assert.match(await freeDraftingPage.locator('#userDrawings [data-object="' + dimensionId + '"]').textContent(), /4\.921 in/);
    const writesBeforeDimension = await freeDraftingPage.evaluate(() => window.__savedProjectWrites.length);
    await freeDraftingPage.keyboard.press('Control+Shift+S');
    await freeDraftingPage.waitForFunction(count => window.__savedProjectWrites.length > count, writesBeforeDimension);
    const dimensionProject = engine.parseProject(await freeDraftingPage.evaluate(() => window.__savedProjectWrites.at(-1)));
    assert.equal(dimensionProject.valid, true, dimensionProject.errors.join(' '));
    const savedDimension = dimensionProject.project.objects.find(object => object.id === dimensionId);
    assert.deepEqual([savedDimension.x1, savedDimension.x2], [0, 125]);
    await freeDraftingPage.getByRole('button', { name: 'Drawing Setup', exact: true }).click();
    await freeDraftingPage.getByRole('menuitem', { name: 'Fit Print Frame', exact: true }).click();
    const quickInsert = freeDraftingPage.locator('#symbolList [data-insert="phoenix-contact-3212144"]');
    await quickInsert.click({ modifiers: ['Shift'] });
    await freeDraftingPage.locator('#rightPanel.open [data-symbol-scale]').waitFor();
    await quickInsert.click({ modifiers: ['Shift'] });
    const quickBounds = await freeDraftingPage.locator('#userDrawings > [data-object]').evaluateAll(nodes => nodes.slice(-2).map(node => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      return { left, right, top, bottom };
    }));
    assert.equal(await freeDraftingPage.locator('#userDrawings > [data-object]').count(), 5);
    const [firstQuick, secondQuick] = quickBounds;
    assert.ok(firstQuick.right <= secondQuick.left || secondQuick.right <= firstQuick.left
      || firstQuick.bottom <= secondQuick.top || secondQuick.bottom <= firstQuick.top);
    await freeDraftingPage.close({ runBeforeUnload: false });

    const symbolPage = await context.newPage();
    await symbolPage.goto(address+'?layout=full#studio');
    await symbolPage.getByRole('button', { name: 'New project' }).click();
    await symbolPage.locator('#createProject').click();
    await symbolPage.getByRole('button', { name: 'Add sheet to A2' }).click();
    await symbolPage.locator('#projectTree [data-sheet]').click();
    await symbolPage.getByRole('button', { name: 'Draw rectangle' }).click();
    const drag = await symbolPage.locator('#userDrawings').evaluate(node => [[80, 100], [125, 125]].map(([x, y]) => {
      const point = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
      return { x: point.x, y: point.y };
    }));
    await symbolPage.mouse.move(drag[0].x, drag[0].y);
    await symbolPage.mouse.down();
    await symbolPage.mouse.move(drag[1].x, drag[1].y, { steps: 3 });
    await symbolPage.mouse.up();
    await symbolPage.getByRole('button', { name: 'Select and move', exact: true }).click();
    await symbolPage.keyboard.press('Control+a');
    symbolPage.on('dialog', dialog => dialog.accept(dialog.message().includes('name') ? 'Field connector' : '1,-22.5,0;2,22.5,0'));
    await symbolPage.locator('#openCommands').click();
    await symbolPage.locator('#commands').getByRole('button', { name: 'Create project symbol from selection' }).click();
    const authoredSymbol = symbolPage.locator('#symbolList [data-insert]').filter({ hasText: 'Field connector' });
    await authoredSymbol.click({ modifiers: ['Shift'] });
    await authoredSymbol.click({ modifiers: ['Shift'] });
    const authoredPins = symbolPage.locator('#userDrawings [data-component-pin="terminal-2"]');
    assert.equal(await authoredPins.count(), 2);
    await symbolPage.getByRole('button', { name: 'Draw wire' }).click();
    await authoredPins.first().click();
    await symbolPage.locator('#userDrawings [data-component-pin="terminal-1"]').last().click();
    await symbolPage.keyboard.press('Control+Shift+S');
    await symbolPage.waitForFunction(() => window.__savedProjectWrites.length === 1);
    const authoredText = await symbolPage.evaluate(() => window.__savedProjectWrites[0]);
    const authoredProject = engine.parseProject(authoredText);
    assert.equal(authoredProject.valid, true, authoredProject.errors.join(' '));
    assert.equal(authoredProject.project.projectModel.userSymbols[0].name, 'Field connector');
    const authoredAnalysis = engine.analyzeProject(authoredProject.project);
    assert.equal(authoredAnalysis.wireCount, 1);
    assert.equal(authoredAnalysis.openEndpointCount, 0);
    await symbolPage.reload();
    await symbolPage.locator('#openFile').setInputFiles({ name: 'Project-symbol.adigun.json', mimeType: 'application/json', buffer: Buffer.from(authoredText) });
    await authoredSymbol.waitFor();
    assert.equal(await authoredPins.count(), 2);
    await symbolPage.close({ runBeforeUnload: false });

    const dxfPage = await context.newPage();
    await dxfPage.goto(address+'?layout=full#studio');
    await dxfPage.locator('#openFile').setInputFiles({
      name: 'Drawing-outline.dxf', mimeType: 'application/dxf', buffer: Buffer.from(sampleDxf)
    });
    await dxfPage.locator('#userDrawings [data-object="dxf-1"]').waitFor();
    assert.equal(await dxfPage.locator('#userDrawings circle[data-object="dxf-2"]').count(), 1);
    assert.match(await dxfPage.locator('#toast').textContent(), /Skipped: ARC/);
    await dxfPage.locator('#openCommands').click();
    const pendingDxf = dxfPage.waitForEvent('download');
    await dxfPage.getByRole('button', { name: 'Export current sheet as DXF' }).click();
    const dxfDownload = await pendingDxf;
    assert.match(dxfDownload.suggestedFilename(), /\.dxf$/);
    const roundTripDxf = fs.readFileSync(await dxfDownload.path(), 'utf8');
    await dxfPage.locator('#openFile').setInputFiles({
      name: 'Exported-outline.dxf', mimeType: 'application/dxf', buffer: Buffer.from(roundTripDxf)
    });
    await dxfPage.getByText('Exported-outline', { exact: true }).first().waitFor();
    assert.equal(await dxfPage.locator('#userDrawings circle[data-object="dxf-2"]').count(), 1);
    await dxfPage.close({ runBeforeUnload: false });

    const largeDrawing = makeLargeDrawingFixture();
    const beforeLargeEdit = engine.analyzeProject(largeDrawing);
    assert.equal(beforeLargeEdit.valid, true, beforeLargeEdit.errors.join(' '));
    assert.deepEqual([beforeLargeEdit.sheetCount, beforeLargeEdit.componentCount, beforeLargeEdit.wireCount,
      beforeLargeEdit.crossSheetConnectionCount, beforeLargeEdit.openEndpointCount], [10, 250, 1290, 45, 0]);
    const largePage = await context.newPage();
    await largePage.goto(address+'?layout=full#studio');
    const openLargeDrawing = text => largePage.locator('#openFile').setInputFiles({
      name: 'Large-drawing-regression.adigun.json', mimeType: 'application/json', buffer: Buffer.from(text)
    });
    await openLargeDrawing(engine.serializeProject(largeDrawing));
    await largePage.locator('#projectTree [data-sheet="scale-9"]').click();
    const lastTerminal = largePage.locator('#userDrawings [data-object="scale-terminal-250"]');
    const originalColor = await lastTerminal.getAttribute('stroke');
    await lastTerminal.dispatchEvent('click', { bubbles: true });
    await largePage.locator('[data-style-object="scale-terminal-250"][data-drawing-style="stroke"]').evaluate(input => {
      input.value = '#4b367c';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await lastTerminal.getAttribute('stroke'), '#4b367c');
    await largePage.locator('[data-action="undo"]').click();
    assert.equal(await lastTerminal.getAttribute('stroke'), originalColor);
    await largePage.locator('[data-action="redo"]').click();
    assert.equal(await lastTerminal.getAttribute('stroke'), '#4b367c');
    await largePage.getByRole('button', { name: 'Electrical checks', exact: true }).click();
    for (const [label, name, content] of [
      ['Export device index CSV', 'device-index', /"A2\/0010","X250","Phoenix Contact","3212144"/],
      ['Export sheet index CSV', 'sheet-index', /"A2\/0010","Terminal routes 10","Electrical design"/]
    ]) {
      const pending = largePage.waitForEvent('download');
      await largePage.getByRole('button', { name: label }).click();
      const download = await pending;
      assert.equal(download.suggestedFilename(), 'adigun-electrical-' + name + '.csv');
      assert.match(fs.readFileSync(await download.path(), 'utf8'), content);
    }
    await largePage.keyboard.press('Control+Shift+S');
    await largePage.waitForFunction(() => window.__savedProjectWrites.length === 1);
    const largeSavedText = await largePage.evaluate(() => window.__savedProjectWrites[0]);
    const largeSaved = engine.parseProject(largeSavedText);
    assert.equal(largeSaved.valid, true, largeSaved.errors.join(' '));
    assert.deepEqual(engine.analyzeProject(largeSaved.project).globalNets, beforeLargeEdit.globalNets);
    await largePage.reload();
    await openLargeDrawing(largeSavedText);
    await largePage.locator('#projectTree [data-sheet="scale-9"]').click();
    assert.equal(await lastTerminal.getAttribute('stroke'), '#4b367c');
    await largePage.close({ runBeforeUnload: false });

    const denseDrawing = makeLargeDrawingFixture(1, 50);
    const densePage = await context.newPage();
    await densePage.goto(address+'?layout=full#studio');
    const importStarted = performance.now();
    await densePage.locator('#openFile').setInputFiles({
      name: 'Dense-sheet.adigun.json', mimeType: 'application/json', buffer: Buffer.from(engine.serializeProject(denseDrawing))
    });
    await densePage.locator('#userDrawings [data-object="scale-terminal-250"]').waitFor();
    const openMs = Math.round(performance.now() - importStarted);
    const cameraStats = await densePage.locator('#drawing').evaluate(async svg => {
      const bounds = svg.getBoundingClientRect();
      const geometry = svg.querySelector('#userDrawings');
      const nativeObjects = [...geometry.querySelectorAll(':scope > [data-object]')];
      const intervals = [];
      for (let index = 0; index < 12; index += 1) {
        const start = performance.now();
        svg.dispatchEvent(new WheelEvent('wheel', {
          clientX: Math.round(bounds.left + bounds.width / 2), clientY: Math.round(bounds.top + bounds.height / 2),
          deltaX: index % 2 ? 12 : 0, deltaY: index % 2 ? 0 : (index % 4 ? 100 : -100), cancelable: true
        }));
        await new Promise(resolve => requestAnimationFrame(resolve));
        intervals.push(performance.now() - start);
      }
      return { nativeObjectCount: nativeObjects.length, nativeNodesPreserved: nativeObjects.every(node => node.isConnected),
        medianCameraFrameMs: Number(intervals.sort((a, b) => a - b)[6].toFixed(1)), slowestCameraFrameMs: Number(Math.max(...intervals).toFixed(1)) };
    });
    assert.equal(cameraStats.nativeObjectCount, 1450);
    assert.equal(cameraStats.nativeNodesPreserved, true, 'camera motion does not rebuild the dense drawing');
    const denseTerminal = densePage.locator('#userDrawings [data-object="scale-terminal-125"]');
    await denseTerminal.dispatchEvent('dblclick', { bubbles: true });
    await densePage.locator('#openCommands').click();
    await densePage.locator('#commands').getByRole('button', { name: /Fit selection/ }).click();
    await densePage.getByRole('button', { name: 'Draw wire', exact: true }).click();
    const densePin = denseTerminal.locator('[data-component-pin="connection-2"]');
    const anchor = await densePin.evaluate(marker => {
      const point = new DOMPoint(Number(marker.getAttribute('cx')), Number(marker.getAttribute('cy'))).matrixTransform(marker.getScreenCTM());
      return { x: point.x, y: point.y };
    });
    await densePage.mouse.move(anchor.x, anchor.y + 8);
    const target = densePage.locator('[data-wire-pin-target="connection-2"]');
    const resolved = await target.evaluate(marker => {
      const point = new DOMPoint(Number(marker.getAttribute('cx')), Number(marker.getAttribute('cy'))).matrixTransform(marker.getScreenCTM());
      return { x: point.x, y: point.y };
    });
    assert.ok(Math.hypot(resolved.x - anchor.x, resolved.y - anchor.y) < 0.1,
      'dense sheet resolves the correct nearby terminal after camera changes: ' + JSON.stringify({ anchor, resolved }));
    const denseStats = { sheets: 1, components: 250, wireSegments: 1200, openMs, ...cameraStats };
    console.info('Dense Chromium drawing timings:', JSON.stringify(denseStats));
    if (process.env.CAD_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.CAD_SCREENSHOT_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.CAD_SCREENSHOT_DIR, 'dense-drawing-timings.json'), JSON.stringify(denseStats, null, 2));
    }
    await densePage.close({ runBeforeUnload: false });

    const linkedExample = await context.newPage();
    const exampleLink = new URL(address);
    exampleLink.searchParams.set('example', 'terminal-marshalling');
    exampleLink.searchParams.set('sheet', 'marshalling-analog-pressure');
    await linkedExample.goto(exampleLink.href);
    await linkedExample.getByRole('button', { name: 'Open full workspace' }).click();
    await linkedExample.locator('#sheetTabs [data-sheet="marshalling-analog-pressure"][aria-selected="true"]').waitFor();
    await linkedExample.locator('#userDrawings [data-object="b2"]').waitFor();
    assert.match(await linkedExample.locator('#projectTree').innerText(), /Copy of Controller-to-field terminal marshalling/);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: exampleLink.origin });
    await linkedExample.locator('#openCommands').click();
    await linkedExample.locator('#commands').getByRole('button', { name: /Copy source example sheet link/ }).click();
    await linkedExample.getByText('Source example sheet link copied.', { exact: true }).first().waitFor();
    assert.equal(await linkedExample.evaluate(() => navigator.clipboard.readText()), exampleLink.href);
    await context.clearPermissions();
    exampleLink.searchParams.set('sheet', 'missing-sheet');
    await linkedExample.goto(exampleLink.href);
    await linkedExample.getByRole('button', { name: 'Open full workspace' }).click();
    await linkedExample.getByText(/Example link could not be opened: The linked sheet/).first().waitFor();
    assert.equal(await linkedExample.locator('#sheetTabs .document-tab[data-sheet]').count(), 0);
    exampleLink.searchParams.set('sheet', 'marshalling-analog-pressure');
    await linkedExample.goto(exampleLink.href);
    await linkedExample.getByRole('button', { name: 'Open full workspace' }).click();
    const feedSegment = linkedExample.locator('#userDrawings [data-object="transducer-feed-1"]');
    const returnSegment = linkedExample.locator('#userDrawings [data-object="transducer-return-1"]');
    await feedSegment.waitFor({ state: 'attached' });
    const originalFeedColor = await feedSegment.getAttribute('stroke');
    const originalReturnColor = await returnSegment.getAttribute('stroke');
    const feedPoint = await feedSegment.evaluate(path => {
      const center = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
      return { x: center.x, y: center.y };
    });
    await feedSegment.dispatchEvent('contextmenu', { bubbles: true, button: 2, clientX: feedPoint.x, clientY: feedPoint.y });
    await linkedExample.getByRole('menuitem', { name: 'Select wires on this net' }).dispatchEvent('click', { bubbles: true });
    const selectedWires = linkedExample.locator('#userDrawings path[data-object].selected-object');
    assert.equal(await selectedWires.count(), 6);
    await linkedExample.locator('[data-action="palette"]').click();
    await linkedExample.locator('#paletteSwatches [data-color="#ed3f38"]').click();
    assert.deepEqual(await selectedWires.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('stroke'))), Array(6).fill('#ed3f38'));
    assert.equal(await returnSegment.getAttribute('stroke'), originalReturnColor);
    await linkedExample.keyboard.press('Control+z');
    assert.equal(await feedSegment.getAttribute('stroke'), originalFeedColor);
    await linkedExample.keyboard.press('Escape');
    const nearFeed = await feedSegment.evaluate(path => {
      const center = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
      return { x: center.x, y: center.y + 3 };
    });
    await linkedExample.mouse.click(nearFeed.x, nearFeed.y);
    await linkedExample.locator('#rightPanel.open [data-style-object="transducer-feed-1"][data-drawing-style="stroke"]').waitFor({ timeout: 5000 });
    await linkedExample.getByRole('button', { name: 'Electrical checks', exact: true }).click();
    const wireSearch = linkedExample.getByRole('searchbox', { name: 'Find wires' });
    await wireSearch.fill('w-03:2 x23:1 sensor return');
    assert.equal(await linkedExample.locator('[data-wire-list-row]:visible').count(), 1);
    await linkedExample.getByRole('button', { name: 'Locate wire w03-core-2-target-1', exact: true }).waitFor();
    await wireSearch.fill('not-a-wire');
    await linkedExample.getByText('No wires match this search on the current sheet.').waitFor();
    await wireSearch.clear();
    await linkedExample.getByRole('button', { name: 'Locate wire transducer-return-1', exact: true }).click();
    assert.match(await returnSegment.getAttribute('class'), /selected-object/);
    await linkedExample.locator('#rightPanel.open [data-style-object="transducer-return-1"][data-drawing-style="stroke"]').waitFor();
    await linkedExample.close({ runBeforeUnload: false });

    const disconnectPage = await context.newPage();
    await disconnectPage.goto(new URL('?example=relay-test-bench', address).href);
    const disconnectGlyph = disconnectPage.locator('#userDrawings [data-object="x14"]');
    const drawingEdge = await disconnectPage.locator('#drawing').boundingBox();
    await disconnectGlyph.dispatchEvent('dblclick', {
      bubbles: true, clientX: drawingEdge.x + drawingEdge.width - 2, clientY: drawingEdge.y + drawingEdge.height - 2
    });
    const popup = disconnectPage.locator('#rightPanel.context-inspector.open');
    const popupBounds = await popup.boundingBox();
    assert.ok(popupBounds.x + popupBounds.width <= drawingEdge.x + drawingEdge.width);
    assert.ok(popupBounds.y + popupBounds.height <= drawingEdge.y + drawingEdge.height);
    assert.equal(await popup.locator('[data-component-property="ref"]').evaluate(node => node === document.activeElement), true);
    const knifePosition = disconnectPage.getByLabel('Knife position', { exact: true });
    assert.equal(await knifePosition.inputValue(), 'closed');
    const initialSymbolTransform = await disconnectGlyph.getAttribute('transform');
    await knifePosition.press('ArrowLeft');
    assert.equal(await disconnectGlyph.getAttribute('transform'), initialSymbolTransform,
      'arrow keys in the properties dropdown do not nudge the selected symbol');
    await knifePosition.selectOption('open');
    await disconnectGlyph.locator('path[d="M-12 0L12 -11"]').waitFor({ state: 'attached' });
    await disconnectPage.getByRole('button', { name: 'Electrical', exact: true }).click();
    await disconnectPage.getByRole('menuitem', { name: 'Electrical Checks', exact: true }).click();
    assert.equal(await disconnectPage.getByRole('button', { name: 'Open full workspace' }).isVisible(), true);
    await disconnectPage.getByText('INFO · ERC-OPEN-DISCONNECT · X14 is modeled with its knife open.', { exact: true }).click();
    await disconnectPage.locator('[data-finding-object="x14"]').click();
    assert.equal(await knifePosition.inputValue(), 'open');
    await disconnectPage.locator('[data-action="undo"]').click();
    await disconnectGlyph.locator('path[d="M-12 0L12 0"]').waitFor({ state: 'attached' });
    await disconnectGlyph.dispatchEvent('dblclick', { bubbles: true });
    await disconnectPage.keyboard.press('Escape');
    assert.equal(await popup.isVisible(), false);
    assert.match(await disconnectGlyph.getAttribute('class'), /selected-object/);
    assert.equal(await disconnectPage.evaluate(() => document.activeElement.id), 'drawing');
    await disconnectPage.close({ runBeforeUnload: false });

    const examplePage = await context.newPage();
    await examplePage.goto(address+'?layout=full#studio');
    const originalExample = await examplePage.evaluate(async () => fetch('examples/real-projects/siemens-sew-star-delta-reference.adigun.json').then(response => response.text()));
    await examplePage.locator('#editableExampleProjects [data-example-project]').first().waitFor({ timeout: 5000 }).catch(async () => {
      throw new Error('Project Explorer example catalog did not load: ' + await examplePage.locator('#editableExampleProjects').innerText());
    });
    const catalogProjects = JSON.parse(fs.readFileSync(path.join(__dirname, 'examples/real-projects/library.json'), 'utf8')).projects;
    const catalogRows = await examplePage.locator('#editableExampleProjects [data-example-project]').evaluateAll(nodes => nodes.map(node => ({ id: node.dataset.exampleProject, number: node.querySelector('b')?.textContent })));
    assert.deepEqual(catalogRows.map(row => row.id), catalogProjects.map(project => project.id), 'Project Explorer lists every catalog example in order');
    assert.deepEqual(catalogRows.map(row => row.number), catalogProjects.map((project, index) => String(index + 1).padStart(2, '0')));
    const validation = JSON.parse(fs.readFileSync(path.join(root, 'docs/reports/project-library-validation.json'), 'utf8'));
    const gate = validation.summary.releaseScaleGate;
    assert.equal(await examplePage.locator('[data-library-progress]').textContent(),
      `${gate.qualifiedDistinctProjects} of ${gate.requiredDistinctProjects} projects meet release targets`);
    await examplePage.locator('#projectSearch').fill('brief 34');
    const pneumaticRow = examplePage.locator('#editableExampleProjects [data-example-project="pneumatic-pick-place"]');
    await pneumaticRow.waitFor();
    assert.equal(await examplePage.locator('#editableExampleProjects [data-example-project]').count(), 1);
    assert.match(await pneumaticRow.getAttribute('aria-description'), /Brief 34/);
    await examplePage.locator('#projectSearch').fill('counts toward library release');
    const qualifiedRow = examplePage.locator('#editableExampleProjects [data-example-project="water-treatment-dosing"]');
    await qualifiedRow.waitFor();
    assert.equal(await examplePage.locator('#editableExampleProjects [data-example-project]').count(), gate.qualifiedDistinctProjects);
    const sitopValidation = validation.projects.find(project => project.id === 'sitop-24v-dc-distribution');
    const { sheetCount, connectedSheetCount, componentCount, wireCount } = sitopValidation.metrics;
    assert.equal(sitopValidation.releaseScale.qualified, true);
    await examplePage.locator('#projectSearch').fill(`DC distribution IEC-style ${sheetCount} sheets meets project sheet targets`);
    const distributionRow = examplePage.locator('#editableExampleProjects [data-example-project="sitop-24v-dc-distribution"]');
    await distributionRow.waitFor();
    assert.equal(await examplePage.locator('#editableExampleProjects [data-example-project]').count(), 1);
    assert.match(await distributionRow.getAttribute('aria-description'), new RegExp(
      `${connectedSheetCount} electrically connected sheets.*${componentCount} components.*${wireCount} wire segments.*Model checks passed.*Meets project sheet targets`
    ));
    assert.match(await distributionRow.locator('small').textContent(), /Release brief unassigned/);
    assert.equal(await distributionRow.locator('canvas').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return pixels.some((value, index) => index % 4 === 3 && value > 0);
    }), true, 'the catalog preview draws native wire geometry');
    await examplePage.locator('#projectSearch').clear();
    for (const entry of catalogProjects) {
      const sourceText = fs.readFileSync(path.join(root, entry.path), 'utf8');
      const source = engine.parseProject(sourceText).project;
      const before = engine.analyzeProject(source);
      const component = entry.id === 'sitop-24v-dc-distribution'
        ? source.objects.find(object => object.id === 'b2')
        : source.objects.find(object => object.kind === 'component-instance');
      const sheetId = component.sheetId || source.sheets[0].id;
      const copyPage = await context.newPage();
      await copyPage.goto(address+'?layout=full#studio');
      await copyPage.locator('[data-example-project="' + entry.id + '"]').click();
      await copyPage.locator('#projectTree [data-section-row]').first().waitFor({ timeout: 5000 });
      assert.equal(await copyPage.locator('#projectTree [data-section-row]').count(), 4, entry.title + ' opens with the A1–A4 project sections');
      await copyPage.locator('#projectTree [data-sheet="' + sheetId + '"]').click();
      assert.equal(await copyPage.locator('#customSheetFrame').isVisible(), false, 'sheets without an explicit frame setting open in model space');
      const drawn = copyPage.locator('#userDrawings [data-object="' + component.id + '"]');
      const inheritedGraphics = await copyPage.locator('#sheetDesign > :not(:first-child):not(#userDrawings):not(#customSheetFrame)')
        .evaluateAll(nodes => nodes.filter(node => getComputedStyle(node).display !== 'none').length);
      assert.equal(inheritedGraphics, 0, entry.title + ' shows only its native drawing content');
      await drawn.dispatchEvent('click', { bubbles: true });
      const originalStroke = await drawn.getAttribute('stroke');
      const color = component.stroke === '#4b367c' ? '#21645e' : '#4b367c';
      await copyPage.locator('[data-style-object="' + component.id + '"][data-drawing-style="stroke"]').evaluate((input, value) => {
        input.value = value;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, color);
      assert.equal(await drawn.getAttribute('stroke'), color, entry.title + ' renders the edited component');
      const otherSheet = source.sheets.find(sheet => sheet.id !== sheetId);
      if (otherSheet) await copyPage.locator('#projectTree [data-sheet="' + otherSheet.id + '"]').click();
      await copyPage.locator('[data-action="undo"]').click();
      assert.equal(await drawn.getAttribute('stroke'), originalStroke, entry.title + ' restores the original component color on undo');
      if (otherSheet) await copyPage.locator('#projectTree [data-sheet="' + otherSheet.id + '"]').click();
      await copyPage.locator('[data-action="redo"]').click();
      assert.equal(await drawn.getAttribute('stroke'), color, entry.title + ' restores the edited component color on redo');
      await copyPage.keyboard.press('Control+Shift+S');
      await copyPage.waitForFunction(() => window.__savedProjectWrites.length === 1);
      const savedText = await copyPage.evaluate(() => window.__savedProjectWrites[0]);
      const saved = engine.parseProject(savedText);
      assert.equal(saved.valid, true, saved.errors.join(' '));
      const after = engine.analyzeProject(saved.project);
      assert.equal(after.valid, true, after.errors.join(' '));
      assert.deepEqual(after.globalNets, before.globalNets, entry.title + ' preserves exact net members');
      assert.equal(after.openEndpointCount, before.openEndpointCount);
      assert.equal(after.wireCount, before.wireCount);
      assert.equal(after.sheetCount, before.sheetCount);
      const fileName = entry.id + '-edited.adigun.json';
      await copyPage.locator('#openFile').setInputFiles({ name: fileName, mimeType: 'application/json', buffer: Buffer.from(savedText) });
      await copyPage.waitForFunction(name => document.querySelector('#toast').textContent.includes(name + ' opened.'), fileName);
      assert.equal(await drawn.getAttribute('stroke'), color, entry.title + ' restores the saved component appearance');

      const reports = [
        ['Bill of materials', '[data-export-bom]', 'bom.csv', engine.billOfMaterialsCsv(saved.project.objects)],
        ['Electrical checks', '[data-export-wire-list]', 'wire-list.csv', engine.wireListCsv(saved.project)],
        [null, '[data-export-terminal-list]', 'terminal-list.csv', engine.terminalListCsv(saved.project)],
        [null, '[data-export-electrical-report]', 'electrical-checks.json', JSON.stringify(engine.projectElectricalReport(saved.project), null, 2)]
      ];
      for (const [inspector, selector, reportName, expected] of reports) {
        if (inspector) await copyPage.getByRole('button', { name: inspector, exact: true }).click();
        const pending = copyPage.waitForEvent('download', { timeout: 10000 });
        await copyPage.locator(selector).click();
        const download = await pending;
        const actual = fs.readFileSync(await download.path(), 'utf8');
        assert.equal(actual, expected, entry.title + ' downloads the same ' + reportName + ' computed from the saved project');
        if (process.env.CAD_SCREENSHOT_DIR) {
          await download.saveAs(path.join(process.env.CAD_SCREENSHOT_DIR, entry.id + '-' + reportName));
        }
      }

      await copyPage.evaluate(() => { window.print = () => {}; });
      await copyPage.keyboard.press('Control+k');
      await copyPage.getByRole('button', { name: /Print project set/ }).click();
      const printSheets = copyPage.locator('#projectPrintSet [data-print-sheet]');
      assert.deepEqual(await printSheets.evaluateAll(pages => pages.map(page => page.dataset.printSheet)),
        saved.project.sheets.map(sheet => sheet.id), entry.title + ' prints the saved project in sheet order');
      assert.equal(await printSheets.locator('[data-title-block-row="sheet"]').count(), source.sheets.length);
      const printedComponent = printSheets.locator('[data-object="' + component.id + '"]');
      assert.equal(await printedComponent.getAttribute('stroke'), color, entry.title + ' prints the edited native component');
      if (entry.id === 'dol-reference-opening') {
        const printedLayout = copyPage.locator('#projectPrintSet [data-print-sheet="dol-reference-panel-layout"]');
        assert.equal(await printedLayout.locator('[data-object="dol-layout-plate-width"] text').textContent(), '400 mm');
        assert.equal(await printedLayout.locator('[data-object="dol-layout-plate-height"] text').textContent(), '300 mm');
      }
      const projectPdf = await copyPage.pdf({ preferCSSPageSize: true,
        ...(process.env.CAD_SCREENSHOT_DIR ? { path: path.join(process.env.CAD_SCREENSHOT_DIR, entry.id + '-print-set.pdf') } : {}) });
      assert.equal(projectPdf.subarray(0, 5).toString(), '%PDF-');
      const pdfPages = projectPdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || [];
      assert.equal(pdfPages.length, source.sheets.length, entry.title + ' emits one PDF page per native sheet');
      await copyPage.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      assert.equal(await copyPage.locator('#projectPrintSet').count(), 0);
      assert.equal(fs.readFileSync(path.join(root, entry.path), 'utf8'), sourceText, entry.title + ' leaves the catalog source unchanged');
      if (entry.id === 'sitop-24v-dc-distribution') {
        await copyPage.locator('#projectTree [data-sheet="field-indicator"]').click();
        await copyPage.locator('#userDrawings [data-object="field-indicator-h1"]').dispatchEvent('click', { bubbles: true });
        assert.match(await copyPage.locator('#inspectorContent').innerText(), /XB5AVB3.*24 V AC\/DC/s);
      }
      if (entry.id === 'pneumatic-pick-place') {
        const traceIndicators = async () => {
          await copyPage.locator('#projectTree [data-sheet="pick-place-control-supply"]').click();
          await copyPage.locator('#userDrawings [data-object="ps1"]').dispatchEvent('click', { bubbles: true });
          const trace = copyPage.locator('[data-trace-supply="ps1"]');
          await trace.click();
          assert.equal(await trace.getAttribute('aria-pressed'), 'true');
          const result = await trace.locator('..').locator('output').textContent();
          return result.split('Indicators across supply: ')[1]?.split(', ').sort();
        };
        assert.deepEqual(await traceIndicators(), ['H3', 'H4', 'H5', 'H6']);
        await copyPage.locator('#projectTree [data-sheet="pick-place-sensor-test-access"]').click();
        await copyPage.locator('#userDrawings [data-object="x26"]').dispatchEvent('click', { bubbles: true });
        await copyPage.getByLabel('Knife position', { exact: true }).selectOption('open');
        assert.deepEqual(await traceIndicators(), ['H3', 'H4', 'H5']);
      }
      await copyPage.close({ runBeforeUnload: false });
    }
    await examplePage.getByRole('listitem', { name: 'Open Star-delta 102-sheet reference package as an editable copy' }).click();
    const componentId = 'cmp-6d8a901d-98ae-4054-88e1-06afaea9ffb0';
    await examplePage.locator('#projectTree [data-sheet="ref-006"]').waitFor();
    assert.equal(await examplePage.locator('#projectTree [data-section-row]').count(), 4, 'example copy keeps the A1–A4 section structure');
    await examplePage.locator('#projectTree [data-sheet="ref-101"]').click();
    await examplePage.locator('#userDrawings [data-object="m1-lead-w2"]').waitFor();
    assert.equal(await examplePage.locator('#userDrawings .cross-sheet-connector').count(), 6);
    await examplePage.locator('#projectTree [data-sheet="ref-102"]').click();
    await examplePage.locator('#userDrawings [data-object="m1-pe-terminal"]').waitFor();
    await examplePage.locator('#userDrawings .cross-sheet-connector path').first().click();
    await examplePage.locator('#userDrawings [data-object="cmp-7ca12a53-015f-42b0-9c52-0012b810dd21"].selected-object').waitFor();
    await examplePage.locator('#projectTree [data-sheet="ref-013"]').click();
    await examplePage.locator('#userDrawings [data-object="b1-i00-test"]').waitFor();
    await examplePage.locator('#userDrawings [data-object="s3-i02-test"]').waitFor();
    assert.equal(await examplePage.locator('#userDrawings .cross-sheet-connector').count(), 2);
    await examplePage.locator('#projectTree [data-sheet="ref-023"]').click();
    await examplePage.locator('#userDrawings [data-object="ai0-isolation-knife"]').waitFor();
    assert.equal(await examplePage.locator('#userDrawings .cross-sheet-connector').count(), 2);
    await examplePage.locator('#projectTree [data-sheet="ref-029"]').click();
    await examplePage.locator('#userDrawings [data-object="ai0-pair-2"]').waitFor();
    assert.equal(await examplePage.locator('#userDrawings .cross-sheet-connector').count(), 4);
    await examplePage.locator('#projectTree [data-sheet="ref-007"]').click();
    const offPageConnector = examplePage.locator('#userDrawings .cross-sheet-connector').first();
    await offPageConnector.waitFor();
    await examplePage.getByRole('button', { name: 'Draw wire' }).click();
    await offPageConnector.locator('path').first().click();
    assert.equal(await examplePage.locator('#sheetTabs [data-sheet="ref-007"][aria-selected="true"]').count(), 1,
      'an off-page connector does not navigate away during wiring');
    await offPageConnector.focus();
    await examplePage.keyboard.press('Enter');
    assert.equal(await examplePage.locator('#sheetTabs [data-sheet="ref-007"][aria-selected="true"]').count(), 1,
      'keyboard activation also keeps the current sheet during wiring');
    await examplePage.keyboard.press('Escape');
    await examplePage.getByRole('button', { name: 'Select and move', exact: true }).click();
    await offPageConnector.locator('path').first().click();
    await examplePage.locator('#sheetTabs .document-tab[data-sheet="ref-009"][aria-selected="true"]').waitFor({ timeout: 5000 }).catch(async () => {
      const diagnostics = await examplePage.evaluate(() => JSON.stringify({ activeTabs: [...document.querySelectorAll('#sheetTabs .document-tab[aria-selected="true"]')].map(tab => tab.dataset.sheet), connectors: [...document.querySelectorAll('#userDrawings .cross-sheet-connector')].map(node => node.getAttribute('aria-label')) }));
      throw new Error('Mouse activation did not open the connector target: ' + diagnostics);
    });
    let selectedTarget = examplePage.locator('#userDrawings [data-object].selected-object').first();
    await selectedTarget.waitFor({ timeout: 5000 });
    assert.equal(await selectedTarget.getAttribute('data-object'), 'distribution-x14', 'mouse activation selects the target component');
    assert.equal(await selectedTarget.evaluate(node=>{
      const target=node.getBoundingClientRect(),viewport=node.ownerSVGElement.getBoundingClientRect();
      return target.left>=viewport.left&&target.right<=viewport.right&&target.top>=viewport.top&&target.bottom<=viewport.bottom;
    }),true,'the destination device is in view');
    await examplePage.locator('#projectTree [data-sheet="ref-007"]').click();
    const keyboardConnector = examplePage.locator('#userDrawings .cross-sheet-connector').first();
    await keyboardConnector.focus();
    await examplePage.keyboard.press('Enter');
    await examplePage.locator('#sheetTabs .document-tab[data-sheet="ref-009"][aria-selected="true"]').waitFor({ timeout: 5000 });
    selectedTarget = examplePage.locator('#userDrawings [data-object].selected-object').first();
    await selectedTarget.waitFor({ timeout: 5000 });
    assert.equal(await selectedTarget.getAttribute('data-object'), 'distribution-x14', 'keyboard activation selects the target component');
    await examplePage.locator('#projectTree [data-sheet="ref-006"]').click();
    const component = examplePage.locator('#userDrawings [data-object="' + componentId + '"]');
    await component.waitFor();
    await component.dispatchEvent('click', { bubbles: true });
    await examplePage.locator('[aria-label="Properties"]').click();
    const overload = examplePage.locator('[data-component-property="overloadSettingA"][data-component-object="' + componentId + '"]');
    await overload.waitFor({ timeout: 5000 }).catch(async () => {
      const stateDump = await examplePage.evaluate(id => JSON.stringify({ tools: [...document.querySelectorAll('[data-tool]')].map(button => [button.dataset.tool, button.getAttribute('aria-pressed')]), element: document.querySelector('#userDrawings [data-object="' + id + '"]')?.outerHTML.slice(0, 250) }), componentId);
      throw new Error('Component editor did not render: ' + await examplePage.locator('#inspectorContent').innerText() + ' State: ' + stateDump);
    });
    await overload.fill('12.5');
    await examplePage.locator('[data-component-property="position"][data-component-object="' + componentId + '"]').fill('F2');
    await examplePage.locator('[data-action="palette"]').click();
    await examplePage.locator('#paletteSwatches [data-color="#ed3f38"]').click();
    const timerId = 'cmp-26019294-f36c-4d00-80ea-be2fe68ef09d';
    await examplePage.locator('#userDrawings [data-object="' + timerId + '"]').dispatchEvent('click', { bubbles: true });
    await examplePage.locator('[aria-label="Properties"]').click();
    await examplePage.locator('[data-component-property="delaySeconds"][data-component-object="' + timerId + '"]').fill('10');
    await examplePage.locator('[data-component-property="position"][data-component-object="' + timerId + '"]').fill('KT1');
    const sourceProject = JSON.parse(originalExample);
    const sourceWireIds = new Set(sourceProject.objects.filter(object => object.kind === 'wire').map(object => object.id));
    const sourceWireCount = sourceWireIds.size;
    const exampleCanvas = await examplePage.locator('#drawing').boundingBox();
    assert.ok(exampleCanvas && exampleCanvas.width > 100 && exampleCanvas.height > 100);
    const objectCountBeforeWire = await examplePage.locator('#userDrawings [data-object]').count();
    const browserErrors = [];
    examplePage.on('pageerror', error => browserErrors.push(error.stack || error.message));
    await examplePage.evaluate(() => {
      window.__wirePointerEvents = [];
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
        document.querySelector('#drawing').addEventListener(type, event => window.__wirePointerEvents.push({ type, x: event.clientX, y: event.clientY, button: event.button, target: event.target.tagName, targetClass: event.target.getAttribute('class') }), true);
      }
    });
    const wireTool = examplePage.getByRole('button', { name: 'Draw wire' });
    await wireTool.click();
    assert.equal(await wireTool.getAttribute('aria-pressed'), 'true', 'wire tool is active before drawing');
    await examplePage.mouse.move(exampleCanvas.x + exampleCanvas.width * 0.30, exampleCanvas.y + exampleCanvas.height * 0.30);
    await examplePage.mouse.down();
    await examplePage.mouse.move(exampleCanvas.x + exampleCanvas.width * 0.40, exampleCanvas.y + exampleCanvas.height * 0.40, { steps: 3 });
    await examplePage.mouse.up();
    await examplePage.waitForFunction(count => document.querySelectorAll('#userDrawings [data-object]').length > count, objectCountBeforeWire, { timeout: 5000 }).catch(async () => {
      const diagnostics = await examplePage.evaluate(() => JSON.stringify({ events: window.__wirePointerEvents, drawing: document.querySelector('#drawing').getBoundingClientRect().toJSON(), objects: document.querySelectorAll('#userDrawings [data-object]').length, toolPressed: document.querySelector('[data-draw="wire"]').getAttribute('aria-pressed') }));
      throw new Error('Wire drawing did not add a native object: ' + diagnostics + ' Browser errors: ' + JSON.stringify(browserErrors));
    });
    await examplePage.keyboard.press('Control+Shift+S');
    await examplePage.waitForFunction(() => window.__savedProjectWrites.length === 1);
    const exampleSavedText = await examplePage.evaluate(() => window.__savedProjectWrites[0]);
    const exampleSaved = JSON.parse(exampleSavedText);
    const editedComponent = exampleSaved.objects.find(object => object.id === componentId);
    const editedTimer = exampleSaved.objects.find(object => object.id === timerId);
    const savedWires = exampleSaved.objects.filter(object => object.kind === 'wire');
    const addedWire = savedWires.find(wire => !sourceWireIds.has(wire.id));
    assert.equal(exampleSaved.projectModel.name, ('Copy of '+sourceProject.project).slice(0,80));
    assert.equal(editedComponent.properties.overloadSettingA, 12.5);
    assert.equal(editedComponent.properties.position, 'F2');
    assert.equal(editedComponent.stroke, '#ed3f38');
    assert.equal(editedTimer.properties.delaySeconds, 10);
    assert.equal(editedTimer.properties.position, 'KT1');
    assert.equal(savedWires.length, sourceWireCount + 1, 'new editable wire is included in the native project');
    assert.ok(addedWire && addedWire.sheetId === 'ref-006', 'new wire belongs to the selected A2 sheet');
    assert.ok(exampleSaved.crossSheetConnections.length > 0, 'example electrical relationships remain in the saved copy');
    for (const link of exampleSaved.crossSheetConnections) {
      for (const endpoint of link.endpoints) {
        assert.ok(savedWires.some(wire => wire.id === endpoint.wireId && wire.sheetId === endpoint.sheetId), 'cross-sheet endpoints still resolve to their wires');
      }
    }
    assert.equal(await examplePage.evaluate(async () => fetch('examples/real-projects/siemens-sew-star-delta-reference.adigun.json').then(response => response.text())), originalExample, 'editing the copy must not change its source example');
    await examplePage.close({ runBeforeUnload: false });

    const breakerId = sourceProject.objects.find(object => object.ref === 'Q1').id;
    const offlineLibraryPage = await context.newPage();
    await offlineLibraryPage.goto(address+'?layout=full#studio');
    await offlineLibraryPage.waitForFunction(() => !!navigator.serviceWorker.controller);
    shellOutage = true;
    try {
      await offlineLibraryPage.reload();
      await offlineLibraryPage.locator('[data-example-project="star-delta-100-sheet"]').click();
      await offlineLibraryPage.locator('#projectTree [data-sheet="ref-006"]').click();
      await offlineLibraryPage.locator('#userDrawings [data-object="' + breakerId + '"]').waitFor();
      assert.deepEqual([...outageRequests].sort(), ['cad-engine.js', 'index.html', 'terminal-catalog.js'], 'the cached editor, engine and terminal catalog were needed during the outage');
    } finally {
      shellOutage = false;
    }
    await context.setOffline(true);
    try {
      await offlineLibraryPage.reload();
      await offlineLibraryPage.locator('[data-example-project="star-delta-100-sheet"]').click();
      await offlineLibraryPage.locator('#projectTree [data-sheet="ref-006"]').click();
      await offlineLibraryPage.locator('#userDrawings [data-object="' + breakerId + '"]').waitFor();
    } finally {
      await context.setOffline(false);
      await offlineLibraryPage.close({ runBeforeUnload: false });
    }

    const reopenedExample = await context.newPage();
    await reopenedExample.goto(address+'?layout=full#studio');
    await reopenedExample.locator('#openFile').setInputFiles({
      name: 'Editable-star-delta-browser-copy.adigun.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exampleSavedText)
    });
    await reopenedExample.locator('#projectTree [data-sheet="ref-006"]').waitFor();
    await reopenedExample.locator('#userDrawings [data-object="' + componentId + '"]').dispatchEvent('click', { bubbles: true });
    await reopenedExample.locator('[aria-label="Properties"]').click();
    assert.equal(await reopenedExample.locator('[data-component-property="overloadSettingA"][data-component-object="' + componentId + '"]').inputValue(), '12.5');
    assert.equal(await reopenedExample.locator('[data-component-property="position"][data-component-object="' + componentId + '"]').inputValue(), 'F2');
    assert.equal(await reopenedExample.locator('#userDrawings [data-object="' + componentId + '"]').getAttribute('stroke'), '#ed3f38', 'component color survives reopen');
    await reopenedExample.locator('#userDrawings [data-object="' + timerId + '"]').dispatchEvent('click', { bubbles: true });
    await reopenedExample.locator('[aria-label="Properties"]').click();
    assert.equal(await reopenedExample.locator('[data-component-property="delaySeconds"][data-component-object="' + timerId + '"]').inputValue(), '10');
    assert.equal(await reopenedExample.locator('[data-component-property="position"][data-component-object="' + timerId + '"]').inputValue(), 'KT1');
    assert.ok(await reopenedExample.locator('#userDrawings [data-object="' + addedWire.id + '"]').count() > 0, 'added wire geometry survives reopen');
    await reopenedExample.locator('#projectTree [data-sheet="ref-007"]').click();
    await reopenedExample.locator('#closeRightPanel').click();
    const spareOutputLink = reopenedExample.getByRole('link', { name: /Q0\.1 spare field output/ });
    await spareOutputLink.press('Enter');
    await reopenedExample.locator('#sheetTabs [data-sheet="ref-019"][aria-selected="true"]').waitFor();
    const spareTerminal = reopenedExample.locator('#userDrawings [data-object="a1-019-xt6-x22"]');
    assert.match(await spareTerminal.getAttribute('class'), /selected-object/, 'the cross-reference selects X22');
    await reopenedExample.locator('#rightPanel.open [data-component-property="ref"][data-component-object="a1-019-xt6-x22"]').waitFor();
    const spareWire = reopenedExample.locator('#userDrawings [data-object="a1-019-xt6-x22-receive"]');
    const beforeMove = await spareWire.getAttribute('d');
    await reopenedExample.keyboard.press('ArrowDown');
    assert.notEqual(await spareWire.getAttribute('d'), beforeMove, 'moving X22 updates the routed endpoint');
    await reopenedExample.getByRole('button', { name: 'Electrical checks', exact: true }).click();
    await reopenedExample.getByRole('link', { name: /Q0\.1 spare field output/ }).press('Enter');
    await reopenedExample.locator('#sheetTabs [data-sheet="ref-007"][aria-selected="true"]').waitFor();
    assert.match(await reopenedExample.locator('#userDrawings [data-object="sensor-plc-a1"]').getAttribute('class'), /selected-object/);
    await reopenedExample.locator('#rightPanel.open [data-component-property="ref"][data-component-object="sensor-plc-a1"]').waitFor();
    await reopenedExample.keyboard.press('Control+Shift+S');
    await reopenedExample.waitForFunction(() => window.__savedProjectWrites.length === 1);
    const xt6Copy = engine.parseProject(await reopenedExample.evaluate(() => window.__savedProjectWrites[0]));
    assert.equal(xt6Copy.valid, true, xt6Copy.errors.join(' '));
    const output = engine.analyzeProject(xt6Copy.project).globalNets.find(net => net.pins.some(pin => pin.ref === 'X22'));
    assert.deepEqual(output.pins.map(pin => pin.ref + ':' + pin.number).sort(), ['A1:X12:4', 'X22:1', 'X22:2']);
    await reopenedExample.close({ runBeforeUnload: false });
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('new project has empty A1–A4 sections and supports uncapped continuous numbering and paper formats', () => {
  const project = engine.createProjectModel('project-test-1', 'Motor control reference');
  assert.equal(project.name, 'Motor control reference');
  assert.equal(project.sheets.length, 0);
  assert.deepEqual(project.sections.map(section => section.id), ['A1', 'A2', 'A3', 'A4']);
  assert.equal(project.activeSheetId, null);
  assert.deepEqual(project.openTabs, []);

  const power = engine.addProjectSheet(project, 'A2', '', 'sheet-power');
  assert.deepEqual([power.paperSize, power.orientation, power.paperWidthMm, power.paperHeightMm], ['A3', 'landscape', 420, 297]);
  assert.deepEqual(engine.setProjectSheetPaperFormat(power, 'A4', 'portrait'), { width: 210, height: 297 });
  assert.deepEqual([power.paperSize, power.orientation], ['A4', 'portrait']);
  assert.deepEqual(engine.setProjectSheetPaperFormat(power, 'Custom', 'portrait', { width: 470, height: 315 }), { width: 470, height: 315 });
  assert.equal(power.orientation, 'landscape');
  assert.throws(() => engine.setProjectSheetPaperFormat(power, 'Custom', 'landscape', { width: 0, height: 315 }), /positive numbers/);
  assert.equal(power.paperWidthMm, 470);
  engine.setProjectSheetPaperFormat(power, 'A3', 'landscape');
  assert.equal(engine.setProjectSheetDrawingScale(power, ' 1 : 2 '), '1:2');
  assert.equal(engine.projectSheetDrawingScaleFactor(power), 0.5);
  assert.throws(() => engine.setProjectSheetDrawingScale(power, '1:0'), /positive ratio/);
  assert.equal(engine.projectSheetDrawingScaleFactor(power), 0.5);
  assert.equal(engine.setProjectSheetDrawingScale(power, 'Fit to page'), 'Fit to page');
  assert.equal(power.drawingFitToPage, true);
  assert.equal(engine.projectSheetDrawingScaleFactor({ scale: '1:2' }), 1, 'legacy title labels do not scale drawings');

  const overview = engine.addProjectSheet(project, 'A1', '', 'sheet-overview');
  assert.equal(overview.number, 'A1/0001');
  assert.equal(power.number, 'A2/0002');
  assert.equal(power.customName, false);
  engine.renameProjectSheet(project, power.id, 'Power');
  assert.equal(power.customName, true);

  const a5 = engine.addProjectSection(project, 'Field wiring', 'External equipment and installation wiring.');
  assert.equal(a5.id, 'A5');
  const field = engine.addProjectSheet(project, 'A5', '', 'sheet-field');
  assert.equal(field.number, 'A5/0003');
  for (let index = 0; index < 205; index += 1) engine.addProjectSheet(project, 'A4', 'Record ' + (index + 1), 'sheet-record-' + index);
  assert.equal(project.sheets.length, 208);
  assert.equal(project.sheets[0].id, overview.id);
  assert.equal(project.sheets.find(sheet => sheet.id === 'sheet-record-204').order, 207);
  assert.equal(project.sheets.at(-1).id, field.id);
});

test('moving a sheet before another preserves the requested position within a section', () => {
  const project = engine.createProjectModel('sheet-order', 'Sheet order');
  for (const id of ['first', 'second', 'third']) engine.addProjectSheet(project, 'A2', id, id);
  engine.moveProjectSheet(project, 'first', 'A2', 1);
  assert.deepEqual(project.sheets.map(sheet => [sheet.id, sheet.number]), [
    ['second', 'A2/0001'], ['first', 'A2/0002'], ['third', 'A2/0003']
  ]);
  engine.moveProjectSheet(project, 'first', 'A4');
  assert.deepEqual(project.sheets.map(sheet => [sheet.id, sheet.number]), [
    ['second', 'A2/0001'], ['third', 'A2/0002'], ['first', 'A4/0003']
  ]);
});

test('sheets can be renamed, moved, reordered, and deleted without changing link targets', () => {
  const project = engine.createProjectModel('project-edit-1', 'Pump station controls');
  const overview = engine.addProjectSheet(project, 'A1', 'Overview', 'sheet-overview-edit');
  const power = engine.addProjectSheet(project, 'A2', 'Sheet', 'sheet-power-edit');
  const layout = engine.addProjectSheet(project, 'A3', 'Panel layout', 'sheet-layout-edit');
  power.devices.push({ id: 'device-k1' });
  project.openTabs = [power.id, layout.id];
  project.activeSheetId = power.id;
  project.crossSheetConnections = [{ id: 'link-1', endpoints: [{ sheetId: power.id }, { sheetId: layout.id }] }];

  engine.renameProjectSheet(project, power.id, 'Power');
  engine.renameProjectSection(project, 'A3', 'Installation layout');
  engine.moveProjectSheet(project, power.id, 'A4', 0);
  assert.equal(power.id, 'sheet-power-edit');
  assert.equal(power.name, 'Power');
  assert.deepEqual(power.devices, [{ id: 'device-k1' }]);
  assert.equal(project.sections.find(section => section.id === 'A3').name, 'Installation layout');
  assert.deepEqual([overview.number, layout.number, power.number], ['A1/0001', 'A3/0002', 'A4/0003']);
  assert.deepEqual(project.openTabs, [power.id, layout.id]);
  assert.equal(project.crossSheetConnections[0].endpoints[0].sheetId, power.id);

  engine.deleteProjectSheet(project, layout.id);
  assert.equal(project.sheets.some(sheet => sheet.id === layout.id), false);
  assert.equal(project.openTabs.includes(layout.id), false);
  assert.equal(project.activeSheetId, power.id);
  assert.deepEqual(project.crossSheetConnections, []);
  assert.equal(project.diagnostics[0].type, 'unresolved-cross-sheet-reference');
  assert.equal(project.diagnostics[0].connectionId, 'link-1');
  assert.equal(project.diagnostics[0].connection.endpoints[1].sheetId, layout.id);
  assert.equal(power.number, 'A4/0002');
});

test('project metadata, open views, sheets, links, and independent example copies survive JSON save/reopen', () => {
  const projectModel = engine.createProjectModel('project-roundtrip-1', 'Local editable copy');
  engine.addProjectSection(projectModel, 'Field wiring', 'External field conductors.');
  const source = engine.addProjectSheet(projectModel, 'A2', 'Power', 'sheet-source');
  const target = engine.addProjectSheet(projectModel, 'A5', 'Field wiring', 'sheet-target');
  projectModel.metadata.manager = 'Project manager';
  projectModel.metadata.customer = 'Example client';
  source.revision = 'B';
  source.description = '24 V DC distribution';
  projectModel.activeSheetId = source.id;
  projectModel.openTabs = [source.id, target.id];
  projectModel.crossSheetConnections = [{ id: 'net-24v-1', name: '+24VDC', endpoints: [
    { sheetId: source.id, wireId: 'wire-source', point: { x: 10, y: 0 } },
    { sheetId: target.id, wireId: 'wire-target', point: { x: 30, y: 0 } }
  ] }];
  const payload = {
    product: 'AdigunAiAutoCad', project: projectModel.name, projectModel,
    activeSheet: projectModel.activeSheetId, sheets: projectModel.sheets,
    objects: [
      { id: 'wire-source', kind: 'wire', sheetId: source.id, x1: 0, y1: 0, x2: 10, y2: 0 },
      { id: 'wire-target', kind: 'wire', sheetId: target.id, x1: 20, y1: 0, x2: 30, y2: 0 }
    ],
    crossSheetConnections: projectModel.crossSheetConnections
  };
  const first = engine.parseProject(engine.serializeProject(payload));
  const second = engine.parseProject(engine.serializeProject(payload));
  assert.equal(first.valid, true);
  assert.equal(second.valid, true);
  assert.equal(first.project.projectModel.metadata.manager, 'Project manager');
  assert.equal(first.project.projectModel.sheets.find(sheet => sheet.id === source.id).revision, 'B');
  assert.equal(first.project.projectModel.sheets.find(sheet => sheet.id === target.id).sectionId, 'A5');
  assert.deepEqual(first.project.projectModel.openTabs, [source.id, target.id]);
  assert.deepEqual(first.project.crossSheetConnections, payload.crossSheetConnections);
  const edited = engine.copyExampleProject(first.project, 'linked-sheet-removal', 'Linked sheet removal');
  const originalConnection = edited.crossSheetConnections[0];
  engine.deleteProjectSheet(edited.projectModel, target.id);
  edited.sheets = edited.projectModel.sheets;
  edited.objects = edited.objects.filter(object => object.sheetId !== target.id);
  edited.crossSheetConnections = edited.projectModel.crossSheetConnections;
  const afterDeletion = engine.parseProject(engine.serializeProject(edited));
  assert.equal(afterDeletion.valid, true);
  assert.deepEqual(afterDeletion.project.crossSheetConnections, []);
  assert.deepEqual(afterDeletion.project.projectModel.diagnostics[0].connection, originalConnection);
  assert.equal(engine.analyzeProject(afterDeletion.project).openEndpointCount, 2);
  const electrical = engine.projectElectricalReport(afterDeletion.project);
  assert.equal(electrical.analysisComplete, true);
  assert.equal(electrical.summary.resolvedCrossSheetLinks, 0);
  const unresolvedLink = electrical.findings.find(finding => finding.ruleId === 'ERC-UNRESOLVED-CROSS-SHEET-REFERENCE');
  assert.match(unresolvedLink.message, /net-24v-1/);
  assert.deepEqual(unresolvedLink.locations, [{ sheetId: source.id, objectId: 'wire-source' }]);
  assert.deepEqual(first.project.crossSheetConnections, payload.crossSheetConnections);
  first.project.projectModel.metadata.manager = 'Changed copy';
  assert.equal(second.project.projectModel.metadata.manager, 'Project manager');
  const nativeCopy = engine.copyExampleProject(first.project, 'project-roundtrip-copy', 'Named native copy');
  assert.equal(nativeCopy.projectModel.id, 'project-roundtrip-copy');
  assert.equal(nativeCopy.projectModel.name, 'Named native copy');
  assert.ok(nativeCopy.projectModel.sheets.every(sheet => sheet.projectId === 'project-roundtrip-copy'));
  assert.equal(engine.parseProject(engine.serializeProject(nativeCopy)).valid, true);
});


test('legacy drawing content fits the page while edits map back to native coordinates', () => {
  const transform = engine.fitDrawingToPage({ left: 100, top: 50, right: 1100, bottom: 650 }, 420, 297, 10, 60);
  assert.ok(transform.scale > 0);
  assert.ok(transform.x + transform.scale * 100 >= 10 - 1e-9);
  assert.ok(transform.y + transform.scale * 50 >= 10 - 1e-9);
  assert.ok(transform.y + transform.scale * 650 <= 227 + 1e-9);
  const sourcePoint = { x: 480, y: 255 };
  const pagePoint = { x: transform.x + sourcePoint.x * transform.scale, y: transform.y + sourcePoint.y * transform.scale };
  const restored = engine.invertDrawingTransform(pagePoint, transform);
  assert.ok(Math.abs(restored.x - sourcePoint.x) < 1e-9);
  assert.ok(Math.abs(restored.y - sourcePoint.y) < 1e-9);
  assert.deepEqual(
    engine.fitDrawingToPage({ left: 0, top: 20, right: 100, bottom: 20 }, 420, 297, 10, 62),
    { scale: 4, x: 10, y: 37.5 }
  );
});

test('every published catalog example opens as an independent sectioned native copy', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, 'examples/real-projects/library.json'), 'utf8'));
  assert.ok(catalog.projects.length >= 8);
  for (const entry of catalog.projects) {
    const file = path.join(__dirname, entry.path);
    const parsed = engine.parseProject(fs.readFileSync(file, 'utf8'));
    assert.equal(parsed.valid, true, entry.title + ': ' + parsed.errors.join(' '));
    const sourceSnapshot = JSON.stringify(parsed.project);
    const copy = engine.copyExampleProject(parsed.project, 'catalog-copy-' + entry.id, 'Editable ' + entry.title);
    assert.deepEqual(copy.projectModel.sections.map(section => section.id), ['A1', 'A2', 'A3', 'A4']);
    assert.equal(copy.projectModel.sheets.length, parsed.project.sheets.length);
    assert.ok(copy.projectModel.sheets.every(sheet => sheet.drawingFitToPage));
    assert.ok(copy.projectModel.sheets.some(sheet => sheet.id === parsed.project.sheets[0].id));
    assert.notEqual(copy.objects, parsed.project.objects);
    assert.equal(JSON.stringify(parsed.project), sourceSnapshot);
    assert.equal(engine.parseProject(engine.serializeProject(copy)).valid, true);
  }
});

test('SITOP circuit source reproduces the published sheets', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'scripts/author-sitop-sheets.js')]);
});

test('terminal-marshalling project regenerates and keeps its three field cable cores separate', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'scripts/author-terminal-marshalling.js')]);
  const file = path.join(__dirname, 'examples/real-projects/terminal-marshalling.adigun.json');
  const project = engine.parseProject(fs.readFileSync(file, 'utf8')).project;
  const analysis = engine.analyzeProject(project);
  const nets = ['1', '3', '4'].map(number => analysis.globalNets.find(net => net.pins.some(pin => pin.ref === 'B1' && pin.number === number)));
  assert.equal(new Set(nets.map(net => net.id)).size, 3);
  for (const [net, terminal] of nets.map((net, index) => [net, ['X10:4', 'X10:5', 'X10:7'][index]])) {
    assert.ok(net.pins.some(pin => pin.ref === 'A1' && pin.number === terminal));
    const sheets = ['marshalling-cabinet', 'marshalling-field', 'marshalling-proximity-test'];
    if (terminal === 'X10:4') sheets.push('marshalling-operator-station', 'marshalling-operator-test', 'marshalling-station-disconnect', 'marshalling-station-feed-test');
    if (terminal === 'X10:5') sheets.push('marshalling-analog-pressure', 'marshalling-field-indicator', 'marshalling-ai0-test', 'marshalling-cpu-supply-test', 'marshalling-indicator-test', 'marshalling-transmitter-test', 'marshalling-incoming-supply-test');
    assert.deepEqual([...net.sheetIds].sort(), sheets.sort());
  }
  const start = analysis.globalNets.find(net => net.pins.some(pin => pin.ref === 'S1' && pin.number === '14'));
  assert.deepEqual(['X41', 'X42', 'X43'].map(ref => analysis.globalNets.find(net => net.pins.some(pin => pin.ref === ref))?.id),
    nets.map(net => net.id));
  const stop = analysis.globalNets.find(net => net.pins.some(pin => pin.ref === 'S2' && pin.number === '22'));
  assert.notEqual(start.id, stop.id);
  const operatorFeed = analysis.globalNets.find(net => net.pins.some(pin => pin.ref === 'X48'));
  assert.equal(operatorFeed, nets[0]);
  assert.ok(operatorFeed.pins.some(pin => pin.ref === 'S1' && pin.number === '13'));
  assert.ok(operatorFeed.pins.some(pin => pin.ref === 'S2' && pin.number === '21'));
  assert.deepEqual(start.pins.map(pin => pin.ref + ':' + pin.number).sort(), ['A1:X10:8', 'S1:14', 'X11:1', 'X11:2', 'X39:1', 'X39:2', 'X8:1', 'X8:2']);
  assert.deepEqual(stop.pins.map(pin => pin.ref + ':' + pin.number).sort(), ['A1:X10:9', 'S2:22', 'X12:1', 'X12:2', 'X40:1', 'X40:2', 'X9:1', 'X9:2']);
  const pe = analysis.globalNets.find(net => net.pins.some(pin => pin.ref === 'X13'));
  assert.notEqual(pe.id, nets[1].id, 'PE is separate from the 0 V control return');
  assert.equal(new Set(pe.sheetIds).size, 5);
  assert.deepEqual([...new Set(pe.pins.map(pin => pin.ref))].sort(), ['X13', 'X14', 'X15', 'X16', 'X17', 'X18', 'X29', 'X30']);
  assert.ok(pe.pins.some(pin => pin.ref === 'X30' && pin.sheetId === 'marshalling-indicator-earth'));
  assert.ok(!analysis.findings.some(finding => finding.ruleId === 'ERC-PE-DESIGNATION-MISSING'));
  const pressureNets = ['1', '2', '3', '4'].map(number =>
    analysis.globalNets.find(net => net.pins.some(pin => pin.ref === 'B2' && pin.number === number))
  );
  const [feed, signal, reference, unused] = pressureNets;
  assert.equal(new Set([feed.id, signal.id, reference.id]).size, 3);
  assert.ok(feed.pins.some(pin => pin.ref === 'A1' && pin.number === 'X10:1'));
  assert.deepEqual(signal.pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['A1:X11:2', 'B2:2', 'X21:1', 'X21:2', 'X24:1', 'X24:2', 'X32:1', 'X32:2', 'X33:1', 'X33:2', 'X46:1', 'X46:2']);
  assert.equal(reference.id, nets[1].id);
  assert.ok(reference.pins.some(pin => pin.ref === 'A1' && pin.number === 'X11:1'));
  assert.equal(unused, undefined);
  const lampOutput = analysis.globalNets.find(net => net.pins.some(pin => pin.ref === 'H1' && pin.number === 'X1'));
  assert.deepEqual(lampOutput.pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['A1:X12:3', 'H1:X1', 'X25:1', 'X25:2', 'X27:1', 'X27:2', 'X37:1', 'X37:2', 'X47:1', 'X47:2']);
  assert.ok(reference.pins.some(pin => pin.ref === 'X38' && pin.sheetId === 'marshalling-indicator-test'));
  assert.notEqual(lampOutput.id, reference.id);
  assert.ok(feed.pins.some(pin => pin.ref === 'A1' && pin.number === 'X12:1'));
  assert.ok(reference.pins.some(pin => pin.ref === 'A1' && pin.number === 'X12:2'));
  assert.ok(reference.pins.some(pin => pin.ref === 'H1' && pin.number === 'X2'));
  assert.equal(analysis.openEndpointCount, 0);
  assert.equal(engine.cableScheduleCsv(project).trim().split('\r\n').length, 23);
  const scheduleRows = project.objects.filter(object => object.sheetId === 'marshalling-cable-schedule' && object.id.includes('-W-'));
  assert.equal(scheduleRows.length, 11);
  const terminalIndexRows = project.objects.filter(object => /^marshalling-terminal-index-\d+-x\d+$/.test(object.id));
  assert.equal(terminalIndexRows.length, 53);
  assert.equal(new Set(terminalIndexRows.map(object => object.id.split('-').at(-1))).size, 53);
  assert.ok(terminalIndexRows.some(object => object.text.startsWith('XT15:3 | X46 | A2/015 |')));
  const assignments = project.objects.filter(object => object.sheetId === 'marshalling-io-schedule');
  assert.equal(assignments.filter(object => /^marshalling-io-schedule-a1-x\d+-\d+$/.test(object.id)).length, 5);
  assert.ok(assignments.some(object => object.id.startsWith('marshalling-io-schedule-a1-x11-2-pins-') && object.text.includes('A2/005 B2:2')));
  assert.ok(assignments.some(object => object.id.startsWith('marshalling-io-schedule-a1-x12-3-pins-') && object.text.includes('A2/006 H1:X1')));
  assert.ok(scheduleRows.some(object => object.text === 'W-04:1 | H1 switched output | A2/001 X25:2 | A2/006 X27:1'));
  const openedProject = structuredClone(project);
  openedProject.objects.find(object => object.ref === 'X31').properties.knifePosition = 'open';
  const opened = engine.analyzeProject(openedProject);
  assert.equal(opened.valid, true);
  assert.equal(opened.openEndpointCount, 0);
  const findNet = (result, ref, number) => result.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.equal(findNet(analysis, 'A1', 'X10:1'), feed);
  const isolatedCpu = findNet(opened, 'A1', 'X10:1');
  const fieldFeed = findNet(opened, 'B2', '1');
  assert.ok(isolatedCpu && fieldFeed);
  assert.notEqual(isolatedCpu, fieldFeed);
  assert.equal(findNet(opened, 'X35', '1'), isolatedCpu);
  assert.equal(findNet(opened, 'X49', '1'), fieldFeed);
  assert.equal(findNet(opened, 'X50', '1'), findNet(opened, 'A1', 'X10:2'));
  assert.ok(findNet(opened, 'A1', 'X10:2'));
  assert.equal(findNet(opened, 'X36', '1'), findNet(opened, 'A1', 'X10:2'));
  assert.notEqual(findNet(opened, 'X36', '1'), isolatedCpu);
  assert.equal(fieldFeed, findNet(opened, 'A1', 'X12:1'));
  const signalIsolated = structuredClone(project);
  signalIsolated.objects.find(object => object.ref === 'X32').properties.knifePosition = 'open';
  const signalReport = engine.analyzeProject(signalIsolated);
  assert.equal(signalReport.valid, true);
  assert.equal(signalReport.openEndpointCount, 0);
  assert.ok(findNet(signalReport, 'B2', '2') && findNet(signalReport, 'A1', 'X11:2'));
  assert.notEqual(findNet(signalReport, 'B2', '2'), findNet(signalReport, 'A1', 'X11:2'));
  assert.equal(findNet(signalReport, 'X33', '1'), findNet(signalReport, 'A1', 'X11:2'));
  assert.equal(findNet(signalReport, 'X34', '1'), findNet(signalReport, 'A1', 'X11:1'));
  assert.deepEqual(['X44', 'X45', 'X46'].map(ref => findNet(signalReport, ref, '1')?.id),
    ['1', '3', '2'].map(pin => findNet(signalReport, 'B2', pin).id));
  assert.equal(findNet(signalReport, 'B2', '3'), findNet(signalReport, 'A1', 'X11:1'));
  assert.equal(findNet(signalReport, 'B2', '1'), findNet(signalReport, 'A1', 'X10:1'));
  const lampIsolated = structuredClone(project);
  lampIsolated.objects.find(object => object.ref === 'X47').properties.knifePosition = 'open';
  const lampReport = engine.analyzeProject(lampIsolated);
  assert.equal(lampReport.valid, true);
  assert.equal(lampReport.openEndpointCount, 0);
  const isolatedLamp = findNet(lampReport, 'H1', 'X1');
  assert.ok(isolatedLamp && findNet(lampReport, 'A1', 'X12:3'));
  assert.equal(isolatedLamp, findNet(lampReport, 'X37', '1'));
  assert.notEqual(isolatedLamp, findNet(lampReport, 'A1', 'X12:3'));
  assert.equal(findNet(lampReport, 'H1', 'X2'), findNet(lampReport, 'X38', '1'));
  const stationIsolated = structuredClone(project);
  stationIsolated.objects.find(object => object.ref === 'X51').properties.knifePosition = 'open';
  const stationReport = engine.analyzeProject(stationIsolated);
  assert.equal(stationReport.valid, true);
  assert.equal(stationReport.openEndpointCount, 0);
  const isolatedFeed = findNet(stationReport, 'X48', '1');
  assert.ok(isolatedFeed && findNet(stationReport, 'A1', 'X10:4'));
  assert.notEqual(isolatedFeed, findNet(stationReport, 'A1', 'X10:4'));
  assert.equal(findNet(stationReport, 'X52', '1'), findNet(stationReport, 'A1', 'X10:4'));
  assert.equal(findNet(stationReport, 'X53', '1'), isolatedFeed);
  assert.equal(isolatedFeed, findNet(stationReport, 'S1', '13'));
  assert.equal(isolatedFeed, findNet(stationReport, 'S2', '21'));
  assert.equal(findNet(stationReport, 'S1', '14'), findNet(stationReport, 'A1', 'X10:8'));
  assert.equal(findNet(stationReport, 'S2', '22'), findNet(stationReport, 'A1', 'X10:9'));
});

test('relay test bench regenerates with separate coil and indication supplies', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'scripts/author-relay-test-bench.js')]);
  const file = path.join(__dirname, 'examples/real-projects/relay-test-bench.adigun.json');
  const project = engine.parseProject(fs.readFileSync(file, 'utf8')).project;
  const report = engine.analyzeProject(project);
  assert.deepEqual([report.sheetCount, report.crossSheetConnectionCount, report.openEndpointCount, report.geometryErrorCount], [11, 19, 0, 0]);
  const matrix = project.objects.filter(object => object.sheetId === 'bench-indication-matrix');
  const matrixRow = row => matrix.filter(object => object.id.startsWith('bench-matrix-' + row + '-')).map(object => object.text);
  assert.deepEqual(matrixRow(2), ['Coil command', 'Closed', 'Pressed', 'Closed', 'On', 'On', 'Off', 'On']);
  assert.deepEqual(matrixRow(5), ['Indicator feed open, commanded', 'Closed', 'Pressed', 'Open', 'On', 'Off', 'Off', 'Off']);
  const membership = analysis => analysis.globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(',')).sort();
  assert.deepEqual(membership(report), [
    'H1:X1,K1:12,X7:1,X7:2', 'H1:X2,H2:X2,H5:X2,H6:X2,X13:1,X13:2,X17:1,X17:2,X25:1,X25:2,X4:1,X4:2,X9:1,X9:2',
    'H2:X1,K1:14,X8:1,X8:2', 'H5:X1,H6:X1,K1:11,X12:1,X12:2,X15:1,X15:2,X16:1,X16:2,X24:1,X24:2,X3:1,X3:2',
    'H3:X1,K1:A1,S1:14,X5:1,X5:2', 'H3:X2,H4:X2,K1:A2,PS1:-,X11:1,X11:2,X2:1,X2:2,X6:1,X6:2',
    'H4:X1,PS1:+,S1:13,X10:1,X10:2,X14:1,X14:2,X1:1,X1:2',
    'PS1:L,X18:1,X18:2', 'PS1:N,X19:1,X19:2',
    'PS1:PE,X20:1,X20:2,X21:1,X21:2,X22:1,X22:2,X23:1,X23:2'
  ].sort());
  const disconnect = project.objects.find(object => object.ref === 'X14');
  disconnect.properties.knifePosition = 'open';
  const reopened = engine.parseProject(engine.serializeProject(project));
  assert.equal(reopened.valid, true);
  const opened = engine.analyzeProject(reopened.project);
  const openedNets = membership(opened);
  assert.ok(!report.findings.some(finding => finding.ruleId === 'ERC-OPEN-DISCONNECT'));
  assert.deepEqual(opened.findings.filter(finding => finding.ruleId === 'ERC-OPEN-DISCONNECT')
    .map(finding => [finding.severity, finding.locations[0].objectId]), [['info', 'x14']]);
  assert.ok(openedNets.includes('S1:13,X14:2'));
  const indicatorOpen = structuredClone(project);
  indicatorOpen.objects.find(object => object.ref === 'X14').properties.knifePosition = 'closed';
  indicatorOpen.objects.find(object => object.ref === 'X15').properties.knifePosition = 'open';
  const indicatorOpenNets = membership(engine.analyzeProject(indicatorOpen));
  assert.ok(indicatorOpenNets.includes('H6:X1,K1:11,X15:2,X16:1,X16:2'));
  assert.ok(indicatorOpenNets.includes('H5:X1,X12:1,X12:2,X15:1,X24:1,X24:2,X3:1,X3:2'));
  assert.ok(indicatorOpenNets.includes('H4:X1,PS1:+,S1:13,X10:1,X10:2,X14:1,X14:2,X1:1,X1:2'));
  const bypassedProject = structuredClone(reopened.project);
  const [left, right] = engine.worldPins(disconnect);
  bypassedProject.objects.push({
    id: 'disconnect-bypass', kind: 'wire', sheetId: disconnect.sheetId, x: left.x, y: left.y,
    x1: left.x, y1: left.y, x2: right.x, y2: right.y,
    bends: [{ x: left.x, y: left.y + 30 }, { x: right.x, y: right.y + 30 }],
    pinAttachments: { start: { instanceId: disconnect.id, pinId: left.id }, end: { instanceId: disconnect.id, pinId: right.id } }
  });
  const bypassed = engine.analyzeProject(bypassedProject);
  assert.equal(bypassed.valid, true);
  assert.deepEqual(bypassed.findings.filter(finding => finding.ruleId === 'ERC-BYPASSED-DISCONNECT')
    .map(finding => [finding.severity, finding.locations[0].objectId]), [['warning', 'x14']]);
  assert.ok(openedNets.includes('H4:X1,PS1:+,X10:1,X10:2,X14:1,X1:1,X1:2'));
  assert.equal(engine.validateInstance({ ...disconnect, properties: { ...disconnect.properties, knifePosition: 'invalid' } }).valid, false);
  const schedule = engine.cableScheduleCsv(project);
  for (const core of ['1', '2', '3']) {
    assert.ok(schedule.includes(`"W-T01","${core}","bench-coil-actuation","fixture-core-${core}-relay"`));
    const destination = core === '1' ? 'bench-indicator-disconnect' : 'bench-contact-indication';
    assert.ok(schedule.includes(`"W-T01","${core}","${destination}","fixture-core-${core}-indicator"`));
  }
});

test('PE designation check follows the connected net across sheets', () => {
  const fixture = path.join(__dirname, 'examples/real-projects/sitop-24v-dc-distribution.adigun.json');
  const project = JSON.parse(fs.readFileSync(fixture, 'utf8'));
  const peFinding = () => engine.analyzeProject(project).findings.find(finding => finding.ruleId === 'ERC-PE-DESIGNATION-MISSING');
  assert.equal(peFinding(), undefined);
  const peWires = project.objects.filter(object => object.kind === 'wire' && object.potential === 'PE');
  assert.equal(new Set(peWires.map(wire => wire.sheetId)).size, 3);
  for (const wire of peWires) delete wire.potential;
  const warning = peFinding();
  assert.equal(warning.severity, 'warning');
  assert.equal(warning.editionMapping, null);
  assert.deepEqual(warning.locations.map(pin => pin.ref + ':' + pin.pinNumber).sort(), ['PS1:PE', 'X21:1', 'X21:2', 'X9:1', 'X9:2']);
  peWires[0].potential = 'Protective earth';
  assert.equal(peFinding(), undefined, 'one designation applies to the complete connected net');
});

test('SITOP distribution keeps both terminal branches on separate supply and return nets', () => {
  const file = path.join(__dirname, 'examples/real-projects/sitop-24v-dc-distribution.adigun.json');
  const source = engine.parseProject(fs.readFileSync(file, 'utf8'));
  assert.equal(source.valid, true, source.errors.join(' '));
  const copy = engine.copyExampleProject(source.project, 'distribution-test', 'Editable distribution');
  const reopened = engine.parseProject(engine.serializeProject(copy));
  const report = engine.analyzeProject(reopened.project);
  assert.deepEqual([report.sheetCount, report.crossSheetConnectionCount, report.openEndpointCount], [100, 120, 0]);
  const releaseText = new Map(reopened.project.objects.filter(object=>object.kind==='text').map(object=>[object.id,object.text]));
  const sortedDrawings = reopened.project.sheets.slice().sort((a,b)=>a.number.localeCompare(b.number,'en',{numeric:true}));
  sortedDrawings.forEach((sheet,index)=>{
    assert.equal(releaseText.get('sitop-drawing-index-'+(1+Math.floor(index/34))+'-'+sheet.id),sheet.number+' · '+sheet.name);
  });
  const bom = engine.billOfMaterials(reopened.project.objects);
  assert.equal(bom.valid,true);
  for(const part of bom.rows)assert.equal(releaseText.get('sitop-bom-'+part.componentId),
    part.quantity+' × '+part.manufacturer+' '+part.partNumber+' · '+part.model);
  const disconnects = reopened.project.objects.filter(object=>object.properties?.knifePosition==='closed')
    .sort((a,b)=>a.ref.localeCompare(b.ref,'en',{numeric:true}));
  assert.equal(disconnects.length,34);
  for(const [index,device] of disconnects.entries()){
    const prefix='sitop-isolation-'+(1+Math.floor(index/12))+'-'+device.ref;
    const opened={...reopened.project,objects:reopened.project.objects.map(object=>object!==device?object:
      {...device,properties:{...device.properties,knifePosition:'open'}})};
    const outcome=engine.analyzeProject(opened);
    const pins=(analysis,number)=>analysis.globalNets.find(net=>net.pins.some(pin=>pin.ref===device.ref&&pin.number===number)).pins.length;
    assert.equal(releaseText.get(prefix+'-result'),
      'Closed: '+pins(report,'1')+' pins · Open: terminal 1 has '+pins(outcome,'1')+' pins, terminal 2 has '+pins(outcome,'2')+' pins');
  }
  const membership = groups => groups.map(pins => pins.sort().join(',')).sort();
  assert.deepEqual(membership(report.globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number))), membership([
    ['X7:1', 'X7:2', 'PS1:L'],
    ['X8:1', 'X8:2', 'PS1:N'],
    ['X21:1', 'X21:2', 'X9:1', 'X9:2', 'PS1:PE'],
    ['B1:1', 'B2:1', 'KM1:13', 'KM1:21', 'X1:1', 'X1:2', 'X2:1', 'X2:2', 'X5:1', 'X5:2', 'X13:1', 'X13:2', 'X19:1', 'X19:2', 'A1:X10:1', 'A1:X12:1', 'K1:11', 'S1:13', 'S2:21', 'PS1:+', 'X26:1', 'X26:2', 'H2:X1', 'B3:1', 'K4:A1', 'X42:1', 'X42:2', 'X59:1', 'X59:2', 'X60:1', 'X60:2', 'X61:1', 'X61:2', 'X62:1', 'X62:2', 'X63:1', 'X63:2', 'X64:1', 'X64:2', 'X113:1', 'X113:2', 'X114:1', 'X114:2', 'X115:1', 'X115:2', 'X116:1', 'X116:2', 'X117:1', 'X117:2', 'X118:1', 'X118:2', 'X119:1', 'X119:2', 'X120:1', 'X120:2', 'X121:1', 'X121:2', 'X122:1', 'X122:2', 'X123:1', 'X123:2', 'X124:1', 'X124:2', 'X125:1', 'X125:2', 'X126:1', 'X126:2', 'X127:1', 'X127:2', 'H9:X1'],
    ['B1:3', 'B2:3', 'KM1:A2', 'X3:1', 'X3:2', 'X4:1', 'X4:2', 'X14:1', 'X14:2', 'A1:X10:2', 'A1:X10:6', 'A1:X11:1', 'A1:X12:2', 'K1:A2', 'K2:A2', 'K3:A2', 'PS1:-', 'X23:1', 'X23:2', 'X27:1', 'X27:2', 'H2:X2', 'B3:3', 'K4:A2', 'X44:1', 'X44:2', 'X47:1', 'X47:2', 'K5:A2', 'X58:1', 'X58:2', 'X128:1', 'X128:2', 'H9:X2'],
    ['B1:4', 'X15:1', 'X15:2', 'A1:X10:7', 'X65:1', 'X65:2', 'X66:1', 'X66:2'],
    ['B2:2', 'X11:1', 'X11:2', 'A1:X11:2', 'X67:1', 'X67:2', 'X68:1', 'X68:2'],
    ['X22:1', 'X22:2', 'A1:X11:3', 'B3:2', 'X43:1', 'X43:2', 'X57:1', 'X57:2', 'X73:1', 'X73:2', 'X74:1', 'X74:2'],
    ['B2:4', 'X12:1', 'X12:2', 'A1:X10:13', 'X69:1', 'X69:2', 'X70:1', 'X70:2'],
    ['B3:4', 'X45:1', 'X45:2', 'X46:1', 'X46:2', 'K5:A1', 'X71:1', 'X71:2', 'X72:1', 'X72:2'],
    ['K5:11', 'X48:1', 'X48:2', 'X50:1', 'X50:2', 'X52:1', 'X52:2', 'H7:X1', 'X95:1', 'X95:2', 'X96:1', 'X96:2', 'X109:1', 'X109:2', 'X110:1', 'X110:2'],
    ['K5:14', 'X49:1', 'X49:2', 'H6:X1', 'X99:1', 'X99:2', 'X100:1', 'X100:2'],
    ['H6:X2', 'X51:1', 'X51:2', 'X53:1', 'X53:2', 'H7:X2', 'X56:1', 'X56:2', 'H8:X2'],
    ['K5:12', 'X54:1', 'X54:2', 'X55:1', 'X55:2', 'H8:X1', 'X97:1', 'X97:2', 'X98:1', 'X98:2'],
    ['KM1:A1', 'K1:14', 'X81:1', 'X81:2', 'X82:1', 'X82:2'],
    ['KM1:14', 'A1:X10:8', 'X83:1', 'X83:2', 'X84:1', 'X84:2'],
    ['A1:X12:3', 'K1:A1', 'X77:1', 'X77:2', 'X78:1', 'X78:2'],
    ['A1:X10:9', 'S1:14', 'X89:1', 'X89:2', 'X90:1', 'X90:2'],
    ['A1:X10:10', 'S2:22', 'X91:1', 'X91:2', 'X92:1', 'X92:2'],
    ['X6:1', 'X6:2', 'KM1:22', 'A1:X10:11', 'X85:1', 'X85:2', 'X86:1', 'X86:2'],
    ['K1:12', 'X10:1', 'X10:2', 'A1:X10:12', 'X87:1', 'X87:2', 'X88:1', 'X88:2'],
    ['A1:X12:4', 'K2:A1', 'X79:1', 'X79:2', 'X80:1', 'X80:2'],
    ['A1:X12:5', 'K3:A1', 'X75:1', 'X75:2', 'X76:1', 'X76:2'],
    ['K3:11', 'X24:1', 'X24:2', 'X28:1', 'X28:2', 'X105:1', 'X105:2', 'X106:1', 'X106:2'],
    ['K3:14', 'X25:1', 'X25:2', 'H1:X1', 'X93:1', 'X93:2', 'X94:1', 'X94:2'],
    ['H1:X2', 'X29:1', 'X29:2'],
    ['K2:11', 'X16:1', 'X16:2'],
    ['K2:12', 'X17:1', 'X17:2'],
    ['K2:14', 'X18:1', 'X18:2'],
    ['K4:11', 'X30:1', 'X30:2', 'X33:1', 'X33:2', 'X40:1', 'X40:2', 'H5:X1', 'X107:1', 'X107:2', 'X108:1', 'X108:2', 'X111:1', 'X111:2', 'X112:1', 'X112:2'],
    ['K4:12', 'X31:1', 'X31:2', 'X35:1', 'X35:2', 'X36:1', 'X36:2', 'H3:X1', 'X101:1', 'X101:2', 'X102:1', 'X102:2'],
    ['K4:14', 'X32:1', 'X32:2', 'X38:1', 'X38:2', 'X39:1', 'X39:2', 'H4:X1', 'X103:1', 'X103:2', 'X104:1', 'X104:2'],
    ['H3:X2', 'H4:X2', 'X34:1', 'X34:2', 'X37:1', 'X37:2', 'X41:1', 'X41:2', 'H5:X2'],
    ['X20:1', 'X20:2', 'A1:X10:14']
  ]));
  const isolated = structuredClone(reopened.project);
  isolated.objects.find(object => object.ref === 'X59').properties.knifePosition = 'open';
  const opened = engine.analyzeProject(isolated);
  assert.equal(opened.valid, true);
  const netAt = (ref, number) => opened.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(netAt('B3', '1').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['B3:1', 'X42:1', 'X42:2', 'X59:2', 'X60:1', 'X60:2']);
  assert.equal(netAt('PS1', '+'), netAt('B2', '1'));
  assert.equal(netAt('PS1', '+'), netAt('K4', 'A1'));
  assert.equal(netAt('B3', '2'), netAt('A1', 'X11:3'));
  assert.equal(netAt('B3', '3'), netAt('A1', 'X11:1'));
  const b2Isolated = structuredClone(reopened.project);
  b2Isolated.objects.find(object => object.ref === 'X61').properties.knifePosition = 'open';
  const b2Report = engine.analyzeProject(b2Isolated);
  assert.equal(b2Report.valid, true);
  const feedAt = (ref, number) => b2Report.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(feedAt('B2', '1').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['B2:1', 'X61:2', 'X62:1', 'X62:2']);
  assert.equal(feedAt('PS1', '+'), feedAt('B3', '1'));
  assert.equal(feedAt('PS1', '+'), feedAt('K4', 'A1'));
  assert.equal(feedAt('B2', '2'), feedAt('A1', 'X11:2'));
  const b1Isolated = structuredClone(reopened.project);
  b1Isolated.objects.find(object => object.ref === 'X63').properties.knifePosition = 'open';
  const b1Report = engine.analyzeProject(b1Isolated);
  assert.equal(b1Report.valid, true);
  const b1NetAt = (ref, number) => b1Report.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(b1NetAt('B1', '1').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['B1:1', 'X63:2', 'X64:1', 'X64:2']);
  for (const [ref, number] of [['B2', '1'], ['B3', '1'], ['H2', 'X1']]) {
    assert.equal(b1NetAt('PS1', '+'), b1NetAt(ref, number));
  }
  assert.equal(b1NetAt('B1', '4'), b1NetAt('A1', 'X10:7'));
  const signalIsolated = structuredClone(reopened.project);
  signalIsolated.objects.find(object => object.ref === 'X65').properties.knifePosition = 'open';
  const signalReport = engine.analyzeProject(signalIsolated);
  assert.equal(signalReport.valid, true);
  const signalNetAt = (ref, number) => signalReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(signalNetAt('B1', '4').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['B1:4', 'X65:1']);
  assert.deepEqual(signalNetAt('A1', 'X10:7').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['A1:X10:7', 'X15:1', 'X15:2', 'X65:2', 'X66:1', 'X66:2']);
  assert.equal(signalNetAt('PS1', '+'), signalNetAt('B1', '1'));
  assert.equal(signalNetAt('PS1', '-'), signalNetAt('B1', '3'));
  const analogIsolated = structuredClone(reopened.project);
  analogIsolated.objects.find(object => object.ref === 'X67').properties.knifePosition = 'open';
  const analogReport = engine.analyzeProject(analogIsolated);
  assert.equal(analogReport.valid, true);
  const analogNetAt = (ref, number) => analogReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(analogNetAt('B2', '2').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['B2:2', 'X67:1']);
  assert.deepEqual(analogNetAt('A1', 'X11:2').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['A1:X11:2', 'X11:1', 'X11:2', 'X67:2', 'X68:1', 'X68:2']);
  assert.equal(analogNetAt('PS1', '+'), analogNetAt('B2', '1'));
  assert.equal(analogNetAt('PS1', '-'), analogNetAt('B2', '3'));
  assert.equal(analogNetAt('B2', '4'), analogNetAt('A1', 'X10:13'));
  const switchIsolated = structuredClone(reopened.project);
  switchIsolated.objects.find(object => object.ref === 'X69').properties.knifePosition = 'open';
  const switchReport = engine.analyzeProject(switchIsolated);
  assert.equal(switchReport.valid, true);
  const switchNetAt = (ref, number) => switchReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(switchNetAt('B2', '4').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['B2:4', 'X69:1']);
  assert.deepEqual(switchNetAt('A1', 'X10:13').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['A1:X10:13', 'X12:1', 'X12:2', 'X69:2', 'X70:1', 'X70:2']);
  assert.equal(switchNetAt('B2', '2'), switchNetAt('A1', 'X11:2'));
  assert.equal(switchNetAt('B2', '1'), switchNetAt('PS1', '+'));
  assert.equal(switchNetAt('B2', '3'), switchNetAt('PS1', '-'));
  const relayIsolated = structuredClone(reopened.project);
  relayIsolated.objects.find(object => object.ref === 'X71').properties.knifePosition = 'open';
  const relayReport = engine.analyzeProject(relayIsolated);
  assert.equal(relayReport.valid, true);
  const relayNetAt = (ref, number) => relayReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(relayNetAt('B3', '4').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['B3:4', 'X45:1', 'X45:2', 'X71:1']);
  assert.deepEqual(relayNetAt('K5', 'A1').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['K5:A1', 'X46:1', 'X46:2', 'X71:2', 'X72:1', 'X72:2']);
  assert.equal(relayNetAt('B3', '2'), relayNetAt('A1', 'X11:3'));
  assert.equal(relayNetAt('B3', '1'), relayNetAt('PS1', '+'));
  assert.equal(relayNetAt('B3', '3'), relayNetAt('PS1', '-'));
  const ai1Isolated = structuredClone(reopened.project);
  ai1Isolated.objects.find(object => object.ref === 'X73').properties.knifePosition = 'open';
  const ai1Report = engine.analyzeProject(ai1Isolated);
  assert.equal(ai1Report.valid, true);
  const ai1NetAt = (ref, number) => ai1Report.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(ai1NetAt('B3', '2').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['B3:2', 'X43:1', 'X43:2', 'X73:2', 'X74:1', 'X74:2']);
  assert.deepEqual(ai1NetAt('A1', 'X11:3').pins.map(pin => pin.ref + ':' + pin.number).sort(),
    ['A1:X11:3', 'X22:1', 'X22:2', 'X57:1', 'X57:2', 'X73:1']);
  assert.equal(ai1NetAt('B3', '4'), ai1NetAt('K5', 'A1'));
  assert.equal(ai1NetAt('B3', '1'), ai1NetAt('PS1', '+'));
  assert.equal(ai1NetAt('B3', '3'), ai1NetAt('A1', 'X11:1'));
  const annunciatorIsolated = structuredClone(reopened.project);
  annunciatorIsolated.objects.find(object => object.ref === 'X75').properties.knifePosition = 'open';
  const annunciatorReport = engine.analyzeProject(annunciatorIsolated);
  assert.equal(annunciatorReport.valid, true);
  const annunciatorNetAt = (ref, number) => annunciatorReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(annunciatorNetAt('A1', 'X12:5').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['A1:X12:5', 'X75:1']);
  assert.deepEqual(annunciatorNetAt('K3', 'A1').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['K3:A1', 'X75:2', 'X76:1', 'X76:2']);
  assert.equal(annunciatorNetAt('K3', 'A2'), annunciatorNetAt('PS1', '-'));
  assert.equal(annunciatorNetAt('K3', '14'), annunciatorNetAt('H1', 'X1'));
  for (const [disconnect, downstream, output, relay, otherOutput, otherRelay] of [
    ['X77', 'X78', 'X12:3', 'K1', 'X12:4', 'K2'],
    ['X79', 'X80', 'X12:4', 'K2', 'X12:3', 'K1']
  ]) {
    const isolatedCommand = structuredClone(reopened.project);
    isolatedCommand.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const commandReport = engine.analyzeProject(isolatedCommand);
    assert.equal(commandReport.valid, true, commandReport.errors.join(' '));
    const commandNet = (ref, number) => commandReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.deepEqual(commandNet('A1', output).pins.map(pin => pin.ref + ':' + pin.number).sort(),
      ['A1:' + output, disconnect + ':1']);
    assert.deepEqual(commandNet(relay, 'A1').pins.map(pin => pin.ref + ':' + pin.number).sort(),
      [relay + ':A1', disconnect + ':2', downstream + ':1', downstream + ':2']);
    assert.equal(commandNet(relay, 'A2'), commandNet('PS1', '-'));
    assert.equal(commandNet('A1', otherOutput), commandNet(otherRelay, 'A1'));
  }
  const coilIsolated = structuredClone(reopened.project);
  coilIsolated.objects.find(object => object.ref === 'X81').properties.knifePosition = 'open';
  const coilReport = engine.analyzeProject(coilIsolated);
  assert.equal(coilReport.valid, true, coilReport.errors.join(' '));
  const coilNet = (ref, number) => coilReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(coilNet('K1', '14').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['K1:14', 'X81:1']);
  assert.deepEqual(coilNet('KM1', 'A1').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['KM1:A1', 'X81:2', 'X82:1', 'X82:2']);
  assert.equal(coilNet('KM1', 'A2'), coilNet('PS1', '-'));
  assert.equal(coilNet('K1', 'A1'), coilNet('A1', 'X12:3'));
  assert.equal(coilNet('KM1', '14'), coilNet('A1', 'X10:8'));
  for (const [disconnect, downstream, contact, input, otherContact, otherInput, terminals] of [
    ['X83', 'X84', '14', 'X10:8', '22', 'X10:11', []],
    ['X85', 'X86', '22', 'X10:11', '14', 'X10:8', ['X6:1', 'X6:2']]
  ]) {
    const isolatedFeedback = structuredClone(reopened.project);
    isolatedFeedback.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const feedbackReport = engine.analyzeProject(isolatedFeedback);
    assert.equal(feedbackReport.valid, true, feedbackReport.errors.join(' '));
    const feedbackNet = (ref, number) => feedbackReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.deepEqual(feedbackNet('KM1', contact).pins.map(pin => pin.ref + ':' + pin.number).sort(), ['KM1:' + contact, disconnect + ':1']);
    assert.deepEqual(feedbackNet('A1', input).pins.map(pin => pin.ref + ':' + pin.number).sort(),
      ['A1:' + input, disconnect + ':2', downstream + ':1', downstream + ':2', ...terminals].sort());
    assert.equal(feedbackNet('KM1', otherContact), feedbackNet('A1', otherInput));
    assert.equal(feedbackNet('KM1', 'A1'), feedbackNet('K1', '14'));
    assert.equal(feedbackNet('KM1', 'A2'), feedbackNet('PS1', '-'));
  }
  for (const [disconnect, terminal, ref, contact, input, marshalling] of [
    ['X87', 'X88', 'K1', '12', 'X10:12', ['X10:1', 'X10:2']],
    ['X89', 'X90', 'S1', '14', 'X10:9', []],
    ['X91', 'X92', 'S2', '22', 'X10:10', []]
  ]) {
    const isolatedInput = structuredClone(reopened.project);
    isolatedInput.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const inputReport = engine.analyzeProject(isolatedInput);
    assert.equal(inputReport.valid, true, inputReport.errors.join(' '));
    const inputNet = (ref, number) => inputReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.deepEqual(inputNet(ref, contact).pins.map(pin => pin.ref + ':' + pin.number).sort(), [ref + ':' + contact, disconnect + ':1']);
    assert.deepEqual(inputNet('A1', input).pins.map(pin => pin.ref + ':' + pin.number).sort(),
      ['A1:' + input, disconnect + ':2', terminal + ':1', terminal + ':2', ...marshalling].sort());
    for (const [otherRef, otherContact, otherInput] of [['K1','12','X10:12'], ['S1','14','X10:9'], ['S2','22','X10:10']]) {
      if (otherRef !== ref) assert.equal(inputNet(otherRef, otherContact), inputNet('A1', otherInput));
    }
    assert.equal(inputNet('K1', 'A1'), inputNet('A1', 'X12:3'));
    assert.equal(inputNet('S1', '13'), inputNet('PS1', '+'));
    assert.equal(inputNet('S2', '21'), inputNet('PS1', '+'));
  }
  const isolatedLamp = structuredClone(reopened.project);
  isolatedLamp.objects.find(object => object.ref === 'X93').properties.knifePosition = 'open';
  const lampReport = engine.analyzeProject(isolatedLamp);
  assert.equal(lampReport.valid, true, lampReport.errors.join(' '));
  const lampNet = (ref, number) => lampReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(lampNet('H1', 'X1').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['H1:X1', 'X93:2', 'X94:1', 'X94:2']);
  assert.deepEqual(lampNet('K3', '14').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['K3:14', 'X25:1', 'X25:2', 'X93:1']);
  assert.equal(lampNet('K3', 'A1'), lampNet('A1', 'X12:5'));
  assert.equal(lampNet('K3', 'A2'), lampNet('PS1', '-'));
  assert.equal(lampNet('H1', 'X2'), lampNet('X29', '2'));
  const isolatedBus = structuredClone(reopened.project);
  isolatedBus.objects.find(object => object.ref === 'X125').properties.knifePosition = 'open';
  const busReport = engine.analyzeProject(isolatedBus);
  assert.equal(busReport.valid, true, busReport.errors.join(' '));
  assert.equal(busReport.openEndpointCount, 0);
  const busNet = (ref, number) => busReport.globalNets.find(net=>net.pins.some(pin=>pin.ref===ref&&pin.number===number));
  assert.notEqual(busNet('H9', 'X1'), busNet('PS1', '+'));
  assert.equal(busNet('H9', 'X1'), busNet('X125', '2'));
  assert.equal(busNet('X125', '1'), busNet('PS1', '+'));
  assert.equal(busNet('H9', 'X2'), busNet('PS1', '-'));
  for (const sensor of ['B1', 'B2', 'B3']) assert.equal(busNet(sensor, '1'), busNet('H9', 'X1'));
  for (const ref of ['X10:1', 'X12:1']) assert.equal(busNet('A1', ref), busNet('PS1', '+'));
  for (const [disconnect, isolatedSensor, retainedSensor] of [
    ['X121', 'B1', 'B2'], ['X123', 'B2', 'B1']
  ]) {
    const isolatedField = structuredClone(reopened.project);
    isolatedField.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const fieldReport = engine.analyzeProject(isolatedField);
    assert.equal(fieldReport.valid, true, fieldReport.errors.join(' '));
    const fieldNet = (ref, number) => fieldReport.globalNets.find(net=>net.pins.some(pin=>pin.ref===ref&&pin.number===number));
    assert.equal(fieldNet(disconnect, '1'), fieldNet('PS1', '+'));
    assert.equal(fieldNet(disconnect, '2'), fieldNet(isolatedSensor, '1'));
    assert.notEqual(fieldNet(isolatedSensor, '1'), fieldNet('PS1', '+'));
    assert.equal(fieldNet(retainedSensor, '1'), fieldNet('PS1', '+'));
    assert.equal(fieldNet('B3', '1'), fieldNet('PS1', '+'));
    assert.equal(fieldNet('H2', 'X1'), fieldNet('PS1', '+'));
    assert.equal(fieldNet('K4', 'A1'), fieldNet('B2', '1'));
    for (const ref of ['B1', 'B2', 'B3']) assert.equal(fieldNet(ref, '3'), fieldNet('PS1', '-'));
  }
  for (const [disconnect, isolatedPin, retainedPin] of [
    ['X117', 'X10:1', 'X12:1'], ['X119', 'X12:1', 'X10:1']
  ]) {
    const isolatedCpuFeed = structuredClone(reopened.project);
    isolatedCpuFeed.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const cpuReport = engine.analyzeProject(isolatedCpuFeed);
    assert.equal(cpuReport.valid, true, cpuReport.errors.join(' '));
    const cpuNet = (ref, number) => cpuReport.globalNets.find(net=>net.pins.some(pin=>pin.ref===ref&&pin.number===number));
    assert.notEqual(cpuNet('A1', isolatedPin), cpuNet('PS1', '+'));
    assert.equal(cpuNet('A1', isolatedPin), cpuNet(disconnect, '2'));
    assert.equal(cpuNet(disconnect, '1'), cpuNet('PS1', '+'));
    assert.equal(cpuNet('A1', retainedPin), cpuNet('PS1', '+'));
    for (const reference of ['X10:2', 'X12:2', 'X11:1']) assert.equal(cpuNet('A1', reference), cpuNet('PS1', '-'));
  }
  for (const [disconnect, monitor, feed, returnPin, otherMonitor, otherFeed] of [
    ['X113', 'H2', 'X1', 'X2', 'K4', 'A1'], ['X115', 'K4', 'A1', 'A2', 'H2', 'X1']
  ]) {
    const isolated = structuredClone(reopened.project);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const monitorReport = engine.analyzeProject(isolated);
    assert.equal(monitorReport.valid, true, monitorReport.errors.join(' '));
    const monitorNet = (ref, number) => monitorReport.globalNets.find(net=>net.pins.some(pin=>pin.ref===ref&&pin.number===number));
    assert.notEqual(monitorNet(monitor, feed), monitorNet('PS1', '+'));
    assert.equal(monitorNet(monitor, feed), monitorNet(disconnect, '2'));
    assert.equal(monitorNet(disconnect, '1'), monitorNet('PS1', '+'));
    assert.equal(monitorNet(monitor, returnPin), monitorNet('PS1', '-'));
    assert.equal(monitorNet(otherMonitor, otherFeed), monitorNet('PS1', '+'));
    for (const sensor of ['B1', 'B2', 'B3']) assert.equal(monitorNet(sensor, '1'), monitorNet('PS1', '+'));
  }
  for (const [disconnect, relay, source, otherRelay, otherSource] of [
    ['X105', 'K3', 'X28', 'K4', 'X33'], ['X107', 'K4', 'X33', 'K3', 'X28']
  ]) {
    const isolatedSupply = structuredClone(reopened.project);
    isolatedSupply.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const supplyReport = engine.analyzeProject(isolatedSupply);
    assert.equal(supplyReport.valid, true, supplyReport.errors.join(' '));
    const supplyNet = (ref, number) => supplyReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.notEqual(supplyNet(relay, '11'), supplyNet(source, '1'));
    assert.equal(supplyNet(disconnect, '1'), supplyNet(relay, '11'));
    assert.equal(supplyNet(disconnect, '2'), supplyNet(source, '1'));
    assert.equal(supplyNet(otherRelay, '11'), supplyNet(otherSource, '1'));
    assert.equal(supplyNet('H5', 'X1'), supplyNet('X33', '1'));
    assert.equal(supplyNet('H1', 'X2'), supplyNet('X29', '2'));
    assert.equal(supplyNet('K3', 'A1'), supplyNet('A1', 'X12:5'));
    assert.equal(supplyNet('K4', 'A1'), supplyNet('PS1', '+'));
  }
  for (const [disconnect, terminal, lamp, stripTerminal, otherLamp, otherContact] of [
    ['X95', 'X96', 'H7', 'X52', 'H8', '12'],
    ['X97', 'X98', 'H8', 'X55', 'H7', '11']
  ]) {
    const isolatedIndicator = structuredClone(reopened.project);
    isolatedIndicator.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const indicatorReport = engine.analyzeProject(isolatedIndicator);
    assert.equal(indicatorReport.valid, true, indicatorReport.errors.join(' '));
    assert.equal(indicatorReport.findings.some(finding=>finding.ruleId==='ERC-CABLE-CORE-DISCONNECTED'),false);
    const indicatorNet = (ref, number) => indicatorReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.deepEqual(indicatorNet(lamp, 'X1').pins.map(pin => pin.ref + ':' + pin.number).sort(),
      [lamp + ':X1', stripTerminal + ':1', stripTerminal + ':2', disconnect + ':2', terminal + ':1', terminal + ':2']);
    assert.equal(indicatorNet(otherLamp, 'X1'), indicatorNet('K5', otherContact));
    assert.equal(indicatorNet('H6', 'X1'), indicatorNet('K5', '14'));
    assert.equal(indicatorNet(lamp, 'X2'), indicatorNet('H6', 'X2'));
    assert.equal(indicatorNet('K5', '11'), indicatorNet('X50', '1'));
  }
  const io = engine.plcIoList(reopened.project);
  assert.equal(io.valid, true);
  assert.equal(io.rows.length, 16);
  for (const [type, sheet] of [
    ['DI','sitop-digital-input-schedule'], ['DQ','sitop-digital-output-schedule'], ['AI','sitop-analog-input-schedule']
  ]) {
    const cells = reopened.project.objects.filter(object => object.sheetId === sheet && object.kind === 'text');
    const channels = io.rows.filter(row => row.type === type);
    assert.equal(cells.filter(cell => cell.id.endsWith('-channel')).length, channels.length);
    for (const row of channels) {
      const prefix = sheet + '-' + row.terminal;
      assert.equal(cells.find(cell => cell.id === prefix + '-channel').text, row.ref + ' ' + row.terminal + ' · ' + row.channel);
      const listed = cells.filter(cell => cell.id.startsWith(prefix + '-pins-')).flatMap(cell => cell.text.split(' · '));
      assert.deepEqual(listed, row.connectedPins.length ? row.connectedPins : ['Unassigned']);
    }
  }
  assert.deepEqual(io.rows.filter(row => row.netId).map(row => row.terminal),
    ['X10:7', 'X10:8', 'X10:9', 'X10:10', 'X10:11', 'X10:12', 'X10:13', 'X10:14', 'X11:2', 'X11:3', 'X12:3', 'X12:4', 'X12:5']);
  assert.match(io.rows.find(row => row.terminal === 'X11:2').connectedPins[0], / B2:2$/);
  const modeledCableRows = engine.wireList(reopened.project).rows.filter(row => row.cableId);
  const terminalRows = engine.terminalList(reopened.project).rows;
  const terminalCells = new Map(reopened.project.objects.filter(object=>object.kind==='text'&&object.sheetId.startsWith('sitop-terminal-strips-'))
    .map(object=>[object.id,object.text]));
  assert.equal(terminalRows.length,256);
  assert.equal(terminalCells.size,terminalRows.length*4+15*6);
  for(const row of terminalRows){
    const first=1+Math.floor((Number(row.strip.slice(2))-1)/4)*4;
    const prefix='sitop-terminal-strips-'+first+'-'+Math.min(58,first+3)+'-'+row.ref+'-'+row.pin+'-';
    assert.deepEqual([0,1,2,3].map(column=>terminalCells.get(prefix+column)),[
      row.strip+':'+row.position+' · '+row.ref+':'+row.pin,row.sheet+' · '+row.partNumber,
      row.marking||'—',row.netId||'Unassigned'
    ]);
  }
  const cableText = new Map(reopened.project.objects.filter(object=>object.kind==='text'&&object.sheetId.startsWith('sitop-cable-'))
    .map(object=>[object.id,object.text]));
  const drawingNumbers = new Map(reopened.project.sheets.map(sheet=>[sheet.id,sheet.number]));
  assert.equal([...cableText.keys()].filter(id=>id.endsWith('-segment')).length,modeledCableRows.length);
  for(const row of modeledCableRows){
    const prefix='sitop-cable-'+row.cableId.toLowerCase()+'-'+row.wireId;
    assert.equal(cableText.get(prefix+'-segment'),row.wireId);
    assert.equal(cableText.get(prefix+'-core'),'Core '+row.coreId+' · '+drawingNumbers.get(row.sheetId)+' · '+row.potential);
    const pins=[...new Set([...row.startPinRefs,...row.endPinRefs])];
    assert.equal(cableText.get(prefix+'-terminals'),pins.length?'Terminals · '+pins.join(' · '):undefined);
  }
  const cables = engine.cableScheduleCsv(reopened.project);
  assert.equal(cables.trim().split('\r\n').length, 26);
  assert.ok(cables.includes('"W-H6","1","b3-switching-relay","b3-pressure-status-lamp-core-1-relay"'));
  assert.ok(cables.includes('"W-H6","1","k5-external-supply-isolation","k5-external-supply-isolation-incoming"'));
  for (const [disconnect, upstream, upstreamPin, downstream, downstreamPin, retained, retainedPin, source] of [
    ['X109', 'K5', '11', 'X50', '1', 'H7', 'X1', 'X50'],
    ['X111', 'X33', '1', 'H5', 'X1', 'K4', '11', 'X33']
  ]) {
    const isolated = structuredClone(reopened.project);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const isolatedReport = engine.analyzeProject(isolated);
    assert.equal(isolatedReport.valid, true, isolatedReport.errors.join(' '));
    assert.equal(isolatedReport.findings.some(finding=>finding.ruleId==='ERC-CABLE-CORE-DISCONNECTED'),false);
    const netAt = (ref, number) => isolatedReport.globalNets.find(net=>net.pins.some(pin=>pin.ref===ref&&pin.number===number));
    assert.notEqual(netAt(upstream, upstreamPin), netAt(downstream, downstreamPin));
    assert.equal(netAt(disconnect, '1'), netAt(upstream, upstreamPin));
    assert.equal(netAt(disconnect, '2'), netAt(downstream, downstreamPin));
    assert.equal(netAt(retained, retainedPin), netAt(source, '1'));
    assert.equal(netAt('H5', 'X2'), netAt('H3', 'X2'));
    assert.equal(netAt('H7', 'X2'), netAt('H6', 'X2'));
  }
  assert.ok(cables.includes('"W-H6","2","b3-switching-relay","b3-pressure-status-lamp-core-2-relay"'));
  assert.ok(cables.includes('"W-H6","2","h6-feed-isolation","h6-feed-isolation-incoming"'));
  const h6Isolated = structuredClone(reopened.project);
  h6Isolated.objects.find(object => object.ref === 'X99').properties.knifePosition = 'open';
  const h6Report = engine.analyzeProject(h6Isolated);
  assert.equal(h6Report.valid, true, h6Report.errors.join(' '));
  assert.equal(h6Report.findings.some(finding => finding.ruleId === 'ERC-CABLE-CORE-DISCONNECTED'), false);
  const h6Net = (ref, number) => h6Report.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.deepEqual(h6Net('H6', 'X1').pins.map(pin => pin.ref + ':' + pin.number).sort(), ['H6:X1', 'X100:1', 'X100:2', 'X99:2']);
  assert.equal(h6Net('X99', '1'), h6Net('K5', '14'));
  assert.equal(h6Net('H7', 'X1'), h6Net('K5', '11'));
  assert.equal(h6Net('H8', 'X1'), h6Net('K5', '12'));
  assert.equal(h6Net('H6', 'X2'), h6Net('H8', 'X2'));
  for (const [core, route] of [['1', 'power'], ['2', 'signal'], ['3', 'return'], ['4', 'switch']]) {
    assert.ok(cables.includes(`"W-B3","${core}","b3-field-terminations","ai1-pressure-sensor-${route}-cable-send"`));
    assert.ok(cables.includes(`"W-B3","${core}","ai1-pressure-sensor","ai1-pressure-sensor-${route}"`));
  }
  for (const [core, sheet, wireId] of [
    ['1', 'h3-feed-isolation', 'h3-feed-isolation-incoming'],
    ['2', 'branch-b-remote-indicator', 'branch-b-remote-indicator-core-2-receive'],
    ['3', 'h4-feed-isolation', 'h4-feed-isolation-incoming']
  ]) {
    assert.ok(cables.includes(`"W-H3","${core}","branch-b-loss-alert","branch-b-remote-indicator-core-${core}-send"`));
    assert.ok(cables.includes(`"W-H3","${core}","${sheet}","${wireId}"`));
  }
  for (const [disconnect, lamp, contact, otherLamp, otherContact] of [
    ['X101','H3','12','H4','14'], ['X103','H4','14','H3','12']
  ]) {
    const isolatedRemote = structuredClone(reopened.project);
    isolatedRemote.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const remoteReport = engine.analyzeProject(isolatedRemote);
    assert.equal(remoteReport.valid, true, remoteReport.errors.join(' '));
    assert.equal(remoteReport.findings.some(finding => finding.ruleId === 'ERC-CABLE-CORE-DISCONNECTED'), false);
    const remoteNet = (ref, number) => remoteReport.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.equal(remoteNet(lamp, 'X1'), remoteNet(disconnect, '2'));
    assert.notEqual(remoteNet(lamp, 'X1'), remoteNet('K4', contact));
    assert.equal(remoteNet(disconnect, '1'), remoteNet('K4', contact));
    assert.equal(remoteNet(otherLamp, 'X1'), remoteNet('K4', otherContact));
    assert.equal(remoteNet(lamp, 'X2'), remoteNet(otherLamp, 'X2'));
  }
  assert.match(cables, /"W-B1","4","branch-a","b1-signal-send"/);
  assert.match(cables, /"W-B2","2","branch-b","b2-signal-send"/);
  assert.match(cables, /"W-B2","4","branch-b","b2-switch-send"/);
  assert.ok(report.findings.every(finding => !finding.ruleId.includes('CABLE-CORE')));
  const edited = structuredClone(reopened.project);
  Object.assign(edited.objects.find(object => object.id === 'a-positive-send'), { cableId: 'W-B1', coreId: '1' });
  assert.ok(engine.analyzeProject(edited).findings.every(finding => !finding.ruleId.includes('CABLE-CORE')));
  Object.assign(edited.objects.find(object => object.id === 'a-return-receive'), { cableId: 'w-b1', coreId: '1' });
  delete edited.objects.find(object => object.id === 'b2-signal-send').cableId;
  const findings = engine.analyzeProject(edited).findings;
  const conflict = findings.find(finding => finding.ruleId === 'ERC-CABLE-CORE-DISCONNECTED');
  assert.equal(conflict.severity, 'error');
  assert.deepEqual(conflict.locations.map(location => location.objectId).sort(),
    ['a-positive-receive', 'a-positive-send', 'a-return-receive']);
  assert.ok(findings.some(finding => finding.ruleId === 'ERC-INCOMPLETE-CABLE-CORE'
    && finding.locations[0].objectId === 'b2-signal-send'));
  const terminal = edited.objects.find(object => object.id === 'x6');
  Object.assign(terminal.properties, { terminalStrip: ' xt1 ', position: '1' });
  const positionConflict = engine.analyzeProject(edited).findings.find(finding => finding.ruleId === 'ERC-TERMINAL-POSITION-CONFLICT');
  assert.deepEqual(positionConflict.locations.map(location => [location.sheetId, location.objectId]), [
    ['distribution', 'x1'], ['auxiliary-marshalling', 'x6']
  ]);
  const wrongInputs = structuredClone(reopened.project);
  const ai = wrongInputs.crossSheetConnections.find(link => link.id === 'plc-b2-ai0');
  const di = wrongInputs.crossSheetConnections.find(link => link.id === 'plc-b2-di6');
  [ai.endpoints[0], di.endpoints[0]] = [di.endpoints[0], ai.endpoints[0]];
  const wrongReport = engine.analyzeProject(wrongInputs);
  assert.equal(wrongReport.openEndpointCount, 0);
  const mismatches = wrongReport.findings.filter(finding => finding.ruleId === 'ERC-PLC-INPUT-TYPE-MISMATCH');
  assert.deepEqual(mismatches.map(finding => finding.locations.map(location => location.ref + ':' + location.pinNumber).join(',')).sort(),
    ['B2:2,A1:X10:13', 'B2:4,A1:X11:2']);
});

test('multi-sheet reference examples classify overview, circuits, installation, and reports by section', () => {
  const cases = [
    { file: 'siemens-schneider-sew-dol-reference.adigun.json', counts: { A1: 6, A2: 19, A3: 5, A4: 70 }, sections: { 'dol-reference-001': 'A2', 'dol-reference-002': 'A1', 'dol-reference-021': 'A3', 'dol-reference-panel-layout': 'A3', 'dol-reference-024': 'A4', 'dol-reference-095': 'A2', 'dol-reference-096': 'A2', 'dol-reference-097': 'A2', 'dol-reference-098': 'A2', 'dol-reference-099': 'A2' } },
    { file: 'siemens-sew-star-delta-reference.adigun.json', counts: { A1: 5, A2: 21, A3: 4, A4: 72 }, sections: { 'ref-001': 'A1', 'ref-006': 'A2', 'ref-040': 'A3', 'ref-025': 'A4' } }
  ];
  for (const [index, item] of cases.entries()) {
    const file = path.join(__dirname, 'examples/real-projects', item.file);
    const parsed = engine.parseProject(fs.readFileSync(file, 'utf8'));
    assert.equal(parsed.valid, true, item.file + ': ' + parsed.errors.join(' '));
    const snapshot = JSON.stringify(parsed.project);
    const copy = engine.copyExampleProject(parsed.project, 'sectioned-reference-' + index, 'Editable sectioned reference');
    const counts = Object.fromEntries(['A1', 'A2', 'A3', 'A4'].map(section => [section, copy.projectModel.sheets.filter(sheet => sheet.sectionId === section).length]));
    assert.deepEqual(counts, item.counts, item.file);
    for (const [sheetId, sectionId] of Object.entries(item.sections)) {
      assert.equal(copy.projectModel.sheets.find(sheet => sheet.id === sheetId)?.sectionId, sectionId, item.file + ' ' + sheetId);
    }
    assert.equal(copy.projectModel.sheets.length, parsed.project.sheets.length);
    if (item.file.startsWith('siemens-schneider-sew-dol-reference')) {
      const thermalSheet = parsed.project.sheets.find(sheet => sheet.id === 'dol-reference-095');
      assert.equal(thermalSheet.number, 'A2/095');
      assert.equal(thermalSheet.projectSectionId, 'A2');
      const copiedThermalSheet = copy.projectModel.sheets.find(sheet => sheet.id === 'dol-reference-095');
      assert.equal(copiedThermalSheet.sectionId, 'A2');
      assert.equal(copiedThermalSheet.number, 'A2/0021', 'source A2/095 keeps the A2 prefix at its project-order position in an editable copy');
      assert.ok(copy.projectModel.sheets.every(sheet => sheet.number.startsWith(sheet.sectionId + '/')), 'editable copies assign sheet numbers within their A1–A4 sections');
      const thermalText = parsed.project.objects.filter(object => object.sheetId === thermalSheet.id && object.kind === 'text').map(object => object.text).join(' ');
      assert.match(thermalText, /thermal class 130 \(B\)/i);
      assert.match(thermalText, /155 \(F\).*180 \(H\).*available on request/i);
      assert.match(thermalText, /does not identify the thermal class ordered/i);
      assert.match(thermalText, /30590116\/EN.*section 5\.7.*p\. 199/);
      const sensorOptionSheet = parsed.project.sheets.find(sheet => sheet.id === 'dol-reference-096');
      assert.equal(sensorOptionSheet.number, 'A2/096');
      assert.equal(sensorOptionSheet.projectSectionId, 'A2');
      const copiedSensorOptionSheet = copy.projectModel.sheets.find(sheet => sheet.id === 'dol-reference-096');
      assert.equal(copiedSensorOptionSheet.sectionId, 'A2');
      assert.equal(copiedSensorOptionSheet.number, 'A2/0022', 'source A2/096 follows A2/095 in A2 project-order numbering');
      const sensorOptionText = parsed.project.objects.filter(object => object.sheetId === sensorOptionSheet.id && object.kind === 'text').map(object => object.text).join(' ');
      assert.match(sensorOptionText, /\/TF.*PTC thermistor.*56–315/i);
      assert.match(sensorOptionText, /\/TH.*bimetallic switch.*56–315/i);
      assert.match(sensorOptionText, /\/PK.*Pt1000.*63–315/i);
      assert.match(sensorOptionText, /\/PT.*Pt100 sensor.*63–315/i);
      assert.match(sensorOptionText, /does not identify an option fitted to this M1/i);
      assert.match(sensorOptionText, /30590116\/EN.*section 3\.2\.2.*p\. 66/);
      const layoutSheet = parsed.project.sheets.find(sheet => sheet.id === 'dol-reference-panel-layout');
      assert.equal(layoutSheet.projectSectionId, 'A3');
      const layoutObjects = parsed.project.objects.filter(object => object.sheetId === layoutSheet.id);
      const plate = layoutObjects.find(object => object.id === 'dol-layout-enclosure');
      const width = layoutObjects.find(object => object.id === 'dol-layout-plate-width');
      const height = layoutObjects.find(object => object.id === 'dol-layout-plate-height');
      assert.deepEqual([plate.x2 - plate.x, plate.y2 - plate.y], [400, 300]);
      assert.deepEqual([width.x1, width.x2, height.y1, height.y2], [plate.x, plate.x2, plate.y, plate.y2]);
      assert.ok(layoutObjects.some(object => object.id === 'dol-layout-enclosure' && object.kind === 'rect' && object.projectAssumption === true));
      assert.ok(layoutObjects.some(object => object.deviceTag === 'Q1' && object.manufacturerPartNumber === '3RV2011-0FA10'));
      assert.ok(layoutObjects.some(object => object.deviceTag === 'KM1' && object.manufacturerPartNumber === 'LC1D09BD'));
      assert.equal(layoutObjects.filter(object => object.kind === 'rect' && object.deviceTag && object.deviceTag.startsWith('X')).length, 6);
      assert.ok(layoutObjects.every(object => !object.locked));
      assert.match(layoutObjects.find(object => object.id === 'dol-layout-note-limitations').text, /not.*construction-ready/i);
      const sourceLayoutSnapshot = layoutObjects.find(object => object.id === 'dol-layout-q1-footprint');
      const editableCopyFootprint = copy.objects.find(object => object.id === sourceLayoutSnapshot.id);
      editableCopyFootprint.x += 14;
      editableCopyFootprint.stroke = '#dc2626';
      const reopened = engine.parseProject(engine.serializeProject(copy));
      assert.equal(reopened.valid, true, reopened.errors.join(' '));
      const evidenceSheet = parsed.project.sheets.find(sheet => sheet.id === 'dol-reference-097');
      assert.equal(evidenceSheet.number, 'A2/097');
      assert.equal(reopened.project.sheets.find(sheet => sheet.id === evidenceSheet.id).number, 'A2/0023');
      const evidenceObjects = parsed.project.objects.filter(object => object.sheetId === evidenceSheet.id);
      assert.ok(evidenceObjects.every(object => object.kind === 'rect' || object.kind === 'text'));
      const evidenceText = evidenceObjects.map(object => object.text).join(' ');
      assert.match(evidenceText, /A2\/094.*site ambient.*installation altitude/);
      assert.match(evidenceText, /A2\/095.*thermal class/);
      assert.match(evidenceText, /A2\/096.*sensor code.*terminal diagram/);
      const reopenedEvidence = reopened.project.objects.filter(object => object.sheetId === evidenceSheet.id);
      assert.deepEqual(reopenedEvidence, copy.objects.filter(object => object.sheetId === evidenceSheet.id));
      for (const number of ['094', '095', '096']) {
        const target = reopened.project.sheets.find(sheet => sheet.id === 'dol-reference-' + number);
        assert.ok(reopenedEvidence.some(object => object.text?.startsWith(target.number + ' | ')));
      }
      for (const [suffix, copiedNumber, evidence] of [
        ['098', 'A2/0024', /Evidence pending: site fault-current basis/],
        ['099', 'A2/0025', /Evidence pending: total branch load/]
      ]) {
        const id = 'dol-reference-' + suffix;
        assert.equal(parsed.project.sheets.find(sheet => sheet.id === id).number, 'A2/' + suffix);
        assert.equal(reopened.project.sheets.find(sheet => sheet.id === id).number, copiedNumber);
        const objects = reopened.project.objects.filter(object => object.sheetId === id);
        assert.ok(objects.every(object => object.kind === 'rect' || object.kind === 'text'));
        assert.ok(objects.some(object => evidence.test(object.text)));
      }
      const reopenedFootprint = reopened.project.objects.find(object => object.id === editableCopyFootprint.id);
      assert.equal(reopenedFootprint.x, sourceLayoutSnapshot.x + 14);
      assert.equal(reopenedFootprint.stroke, '#dc2626');
      assert.equal(sourceLayoutSnapshot.x, 122.5, 'editing a copied layout must leave the library template unchanged');
    }
    assert.equal(engine.analyzeProject(copy).componentCount, engine.analyzeProject(parsed.project).componentCount);
    assert.equal(engine.analyzeProject(copy).wireCount, engine.analyzeProject(parsed.project).wireCount);
    assert.equal(engine.parseProject(engine.serializeProject(copy)).valid, true);
    assert.equal(JSON.stringify(parsed.project), snapshot, 'copying must leave the source library example unchanged');
  }
});

test('star-delta example opens with a sourced editable A3 layout alongside its A2 wiring sheet', () => {
  const file = path.join(__dirname, 'examples/real-projects/siemens-sew-star-delta-starter.adigun.json');
  const parsed = engine.parseProject(fs.readFileSync(file, 'utf8'));
  assert.equal(parsed.valid, true, parsed.errors.join(' '));
  const source = parsed.project;
  const sourceSnapshot = JSON.stringify(source);
  const copy = engine.copyExampleProject(source, 'star-delta-layout-copy', 'Editable star-delta starter');
  assert.deepEqual(copy.projectModel.sheets.map(sheet => [sheet.id, sheet.sectionId]), [['star-delta', 'A2'], ['star-delta-panel-layout', 'A3']]);
  assert.deepEqual(copy.projectModel.openTabs, ['star-delta']);
  const layout = copy.objects.filter(object => object.sheetId === 'star-delta-panel-layout');
  assert.equal(layout.length, 51);
  assert.equal(layout.filter(object => object.kind === 'rect' && object.deviceTag && /^X[1-6]$/.test(object.deviceTag)).length, 6);
  assert.equal(layout.filter(object => object.kind === 'rect' && ['Q1', 'KM1', 'KM2', 'KM3', 'F1', 'K1'].includes(object.deviceTag)).length, 6);
  assert.ok(layout.every(object => !object.locked));
  assert.match(layout.find(object => object.id === 'star-delta-layout-clearances').text, /not construction-ready/i);
  const before = engine.analyzeProject(copy);
  const footprint = copy.objects.find(object => object.id === 'star-delta-layout-q1-footprint');
  footprint.x += 10;
  footprint.stroke = '#dc2626';
  const reopened = engine.parseProject(engine.serializeProject(copy));
  assert.equal(reopened.valid, true, reopened.errors.join(' '));
  const saved = reopened.project.objects.find(object => object.id === footprint.id);
  assert.equal(saved.x, 160);
  assert.equal(saved.stroke, '#dc2626');
  const after = engine.analyzeProject(reopened.project);
  assert.deepEqual([after.componentCount, after.wireCount, after.netCount], [before.componentCount, before.wireCount, before.netCount]);
  assert.equal(JSON.stringify(source), sourceSnapshot, 'editing the project copy must not change the library source');
});

test('source-backed examples open as isolated native projects and retain editable engineering data through save and reopen', () => {
  const file = path.join(__dirname, 'examples/real-projects/siemens-sew-star-delta-reference.adigun.json');
  const sourceResult = engine.parseProject(fs.readFileSync(file, 'utf8'));
  assert.equal(sourceResult.valid, true, sourceResult.errors.join(' '));
  const source = sourceResult.project;
  const sourceSnapshot = JSON.stringify(source);
  const firstCopy = engine.copyExampleProject(source, 'example-copy-one', 'Editable star-delta design');
  const secondCopy = engine.copyExampleProject(source, 'example-copy-two', 'Independent star-delta design');

  assert.ok(firstCopy.projectModel);
  assert.deepEqual(firstCopy.projectModel.sections.map(section => section.id), ['A1', 'A2', 'A3', 'A4']);
  assert.equal(firstCopy.projectModel.sheets[0].id, 'ref-001');
  assert.equal(firstCopy.projectModel.sheets[0].drawingFitToPage, true);
  assert.deepEqual(firstCopy.sheetViews['ref-006'], { x: 0, y: 0, w: 420, h: 297 });
  assert.equal(firstCopy.id, 'example-copy-one');
  assert.equal(firstCopy.project, 'Editable star-delta design');
  assert.notEqual(firstCopy.id, secondCopy.id);
  assert.equal(firstCopy.sheets.length, 102);
  assert.notEqual(firstCopy.sheets, secondCopy.sheets);
  assert.notEqual(firstCopy.objects, secondCopy.objects);
  assert.equal(firstCopy.objects.filter(object => object.kind === 'component-instance').length, 72);
  assert.equal(firstCopy.objects.filter(object => object.kind === 'wire').length, 418);
  const nets = engine.analyzeProject(firstCopy).globalNets;
  const net = (ref, number) => nets.find(item => item.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.ok(net('X50-1', '1'));
  assert.equal(net('X50-1', '1'), net('A1', 'X11:2'));
  assert.equal(net('X50-1', '1'), net('B2', '2'));
  assert.equal(net('X50-2', '1'), net('A1', 'X11:1'));
  assert.equal(net('X50-2', '1'), net('B2', '3'));
  assert.notEqual(net('X50-1', '1'), net('X50-2', '1'));
  assert.equal(net('X51-1', '1'), net('B2', '1'));
  assert.equal(net('X51-2', '1'), net('B2', '3'));
  assert.notEqual(net('X51-1', '1'), net('X51-2', '1'));
  assert.equal(net('X52-1', '1'), net('A1', 'X10:8'));
  assert.equal(net('X52-1', '1'), net('S2', '14'));
  assert.equal(net('X52-2', '1'), net('A1', 'X10:14'));
  assert.equal(net('X52-2', '1'), net('F1', '98'));
  assert.notEqual(net('X52-1', '1'), net('X52-2', '1'));
  assert.ok(net('X54-1', '1'));
  assert.equal(net('X54-1', '1'), net('K2', 'A1'));
  assert.equal(net('X54-1', '1'), net('A1', 'X12:3'));
  assert.equal(net('X54-2', '1'), net('K2', 'A2'));
  assert.equal(net('X54-2', '1'), net('PS1', '-'));
  assert.notEqual(net('X54-1', '1'), net('X54-2', '1'));
  assert.ok(net('X55-1', '1'));
  assert.equal(net('X55-1', '1'), net('KM4', 'A1'));
  assert.equal(net('X55-1', '1'), net('K2', '14'));
  assert.equal(net('X55-2', '1'), net('KM4', 'A2'));
  assert.equal(net('X55-2', '1'), net('PS1', '-'));
  assert.notEqual(net('X55-1', '1'), net('X55-2', '1'));
  assert.ok(net('X56-1', '1'));
  assert.equal(net('X56-1', '1'), net('K2', '11'));
  assert.equal(net('X56-2', '1'), net('K2', '14'));
  assert.equal(net('X56-2', '1'), net('KM4', 'A1'));
  assert.notEqual(net('X56-1', '1'), net('X56-2', '1'));
  const isolatedKm4=structuredClone(firstCopy);
  isolatedKm4.objects.find(object=>object.ref==='X57').properties.knifePosition='open';
  const isolatedReport=engine.analyzeProject(isolatedKm4);
  const isolatedNet=(ref,number)=>isolatedReport.globalNets.find(item=>item.pins.some(pin=>pin.ref===ref&&pin.number===number));
  assert.equal(isolatedReport.valid,true);
  assert.equal(isolatedReport.openEndpointCount,0);
  assert.equal(isolatedNet('K2','14'),isolatedNet('A1','X10:13'));
  assert.equal(isolatedNet('K2','14'),isolatedNet('X57','1'));
  assert.equal(isolatedNet('KM4','A1'),isolatedNet('X57','2'));
  assert.notEqual(isolatedNet('K2','14'),isolatedNet('KM4','A1'));
  const isolatedK2=structuredClone(firstCopy);
  isolatedK2.objects.find(object=>object.ref==='X58').properties.knifePosition='open';
  const k2Report=engine.analyzeProject(isolatedK2);
  const k2Net=(ref,number)=>k2Report.globalNets.find(item=>item.pins.some(pin=>pin.ref===ref&&pin.number===number));
  assert.equal(k2Report.valid,true);
  assert.equal(k2Report.openEndpointCount,0);
  assert.equal(k2Net('A1','X12:3'),k2Net('X58','1'));
  assert.equal(k2Net('K2','A1'),k2Net('X58','2'));
  assert.notEqual(k2Net('A1','X12:3'),k2Net('K2','A1'));
  assert.equal(k2Net('K2','A2'),k2Net('PS1','-'));
  for (const [testRef, channel, contact, pin] of [
    ['X53-1', 'X10:11', 'KM4', '22'], ['X53-2', 'X10:12', 'K2', '12'], ['X53-3', 'X10:13', 'K2', '14']
  ]) {
    assert.ok(net(testRef, '1'));
    assert.equal(net(testRef, '1'), net('A1', channel));
    assert.equal(net(testRef, '1'), net(contact, pin));
  }
  assert.ok(firstCopy.crossSheetConnections.length > 0);

  const q1 = firstCopy.objects.find(object => object.kind === 'component-instance' && object.ref === 'Q1');
  assert.ok(q1);
  q1.ref = 'Q1_EDIT';
  q1.properties.overloadSettingA = 12;
  q1.stroke = '#22d3ee';
  const motor = firstCopy.objects.find(object => object.kind === 'component-instance' && object.ref === 'M1');
  motor.properties.marking = 'Owner instance note';
  const changedWire = firstCopy.objects.find(object => object.kind === 'wire' && object.sheetId === 'ref-009');
  assert.ok(changedWire);
  const wireStart = { x: changedWire.x1, y: changedWire.y1 };
  changedWire.x2 += 2.5;
  const link = firstCopy.crossSheetConnections.find(connection => connection.endpoints.some(endpoint => endpoint.wireId === changedWire.id));
  assert.ok(link);
  const endpoint = link.endpoints.find(item => item.wireId === changedWire.id);
  if (endpoint.point.x === wireStart.x && endpoint.point.y === wireStart.y) endpoint.point.x = changedWire.x1;
  else endpoint.point.x = changedWire.x2;
  const addedLabel = { id: 'owner-copy-label', kind: 'text', sheetId: 'ref-009', x: 300, y: 700, text: 'Owner field connection', stroke: '#be123c' };
  firstCopy.objects.push(addedLabel);
  const topologyAfterEdit = engine.analyzeProject(firstCopy);
  assert.equal(topologyAfterEdit.valid, true, topologyAfterEdit.errors.join(' '));

  const saved = engine.serializeProject(firstCopy);
  const reopened = engine.parseProject(saved);
  assert.equal(reopened.valid, true, reopened.errors.join(' '));
  const restored = reopened.project;
  assert.equal(restored.project, 'Editable star-delta design');
  assert.ok(restored.projectModel);
  assert.equal(restored.sheets.length, 102);
  assert.equal(restored.objects.find(object => object.id === q1.id).ref, 'Q1_EDIT');
  assert.equal(restored.objects.find(object => object.id === q1.id).properties.overloadSettingA, 12);
  assert.equal(restored.objects.find(object => object.id === q1.id).stroke, '#22d3ee');
  assert.equal(restored.objects.find(object => object.ref === 'M1').properties.marking, 'Owner instance note');
  assert.equal(restored.objects.find(object => object.id === changedWire.id).x2, changedWire.x2);
  assert.deepEqual(restored.crossSheetConnections, firstCopy.crossSheetConnections);
  assert.equal(restored.objects.find(object => object.id === addedLabel.id).text, addedLabel.text);
  assert.equal(engine.analyzeProject(restored).valid, true);
  assert.notEqual(secondCopy.objects.find(object => object.ref === 'Q1').properties.overloadSettingA, 12);
  assert.equal(JSON.stringify(source), sourceSnapshot);
});

test('sectioned project interface wires inline rename, section drag, title block, print/export, and separate close behavior', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /\.tree-row>span:not\(\.caret\):not\(\.folder\):not\(\.file\),\.tree-row>b\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/);
  assert.match(html, /\.tree-row \.detail\{margin-left:auto\}/);
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].find(match => !/\bsrc\s*=/.test(match[1]))[2];
  assert.match(inline, /function beginInlineSheetRename\(id\)/);
  assert.match(inline, /function applyProjectDrawingTransform\(forceFit\)/);
  assert.match(inline, /fitDrawingToPage\(bounds,page\.width,page\.height,10,projectTitleBlockHeight\(page\.height\)\)/);
  assert.match(inline, /invertDrawingTransform\(\{x:point\.x,y:point\.y\},transform\)/);
  assert.match(inline, /const anchor=svgViewPoint\(e\)/);
  assert.match(inline, /addEventListener\('dblclick'/);
  assert.match(inline, /data-sheet-name/);
  assert.match(inline, /data-section-row/);
  assert.match(inline, /moveProjectSheet\(state\.projectModel/);
  assert.match(inline, /function renderProjectMetadataEditor\(\)/);
  assert.match(inline, /function renderProjectTitleBlock\(\)/);
  assert.match(inline, /setProjectSheetPaperFormat\(sheet,sheet\.paperSize/);
  assert.match(inline, /function printActiveSheet\(\)/);
  assert.match(inline, /function exportSvg\(mode='frame',region\)/);
  assert.match(inline, /function closeSheetTab\(id\)/);
  assert.match(inline, /unresolved connection diagnostic/);
  assert.match(inline, /async function renderEditableExampleProjects\(query\)/);
  assert.match(inline, /copyExampleProject\(source,uniqueId,copyName\)/);
  assert.match(inline, /openNativeProject\(copy,entry\.path\)/);
  assert.match(inline, /state\.projectName\|\|'Untitled electrical project'/);
  assert.match(inline, /state\.projectName\|\|'Adigun-AutoCAD-project'/);
  assert.match(inline, /examples\/real-projects\/library\.json/);
  assert.match(inline, /data-example-project/);
  assert.match(inline, /setProjectExplorerView\('list'\)/);
  assert.match(html, /id="editableExampleProjects"/);
  assert.match(html, /id="blankProjectTemplate"/);
  const newProjectDialog = html.slice(html.indexOf('<dialog id="newProjectDialog"'), html.indexOf('</dialog>', html.indexOf('<dialog id="newProjectDialog"')));
  assert.doesNotMatch(newProjectDialog, /editableExampleProjects|source-backed editable examples/i);
  assert.match(html, />Hephzibah Behulah<\/text>/);
  assert.match(html, />AdigunAiAutoCad<\/text>/);
});

test('irrigation controller preserves separate field signals and an isolated pump demand contact', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'scripts/author-irrigation-controller.js')]);
  const file = path.join(__dirname, 'examples/real-projects/irrigation-controller.adigun.json');
  const project = engine.parseProject(fs.readFileSync(file, 'utf8')).project;
  const report = engine.analyzeProject(project);
  assert.deepEqual([report.sheetCount, report.crossSheetConnectionCount, report.openEndpointCount, report.geometryErrorCount], [15, 27, 0, 0]);
  const nets = report.globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(',')).sort();
  assert.deepEqual(nets, [
    'A1:X10:1,A1:X12:1,B1:1,PS1:+,S1:13,S2:21,X18:1,X18:2,X1:1,X1:2,X20:1,X20:2,X21:1,X21:2,X5:1,X5:2,X7:1,X7:2', 'A1:X10:10,X8:1,X8:2', 'A1:X10:11,X19:1,X19:2', 'A1:X10:12,S2:22', 'A1:X10:2,A1:X10:6,A1:X11:1,A1:X12:2,B1:3,H1:X2,K1:A2,K2:A2,PS1:-,X22:1,X22:2,X25:1,X25:2,X2:1,X2:2',
    'A1:X10:7,B1:4', 'A1:X10:8,S1:14', 'A1:X10:9,X6:1,X6:2', 'A1:X11:2,B1:2', 'A1:X12:3,K1:A1,X23:1,X23:2,X24:1,X24:2', 'A1:X12:4,H1:X1', 'A1:X12:5,K2:A1', 'K1:11,X3:1,X3:2', 'K1:14,X4:1,X4:2', 'K2:11,X15:1,X15:2', 'K2:12,X16:1,X16:2', 'K2:14,X17:1,X17:2', 'PS1:L,X9:1,X9:2', 'PS1:N,X10:1,X10:2', 'PS1:PE,X11:1,X11:2,X12:1,X12:2,X13:1,X13:2,X14:1,X14:2'
  ]);
  const opened = structuredClone(project);
  opened.objects.find(object => object.ref === 'X20').properties.knifePosition = 'open';
  const openedNets = engine.analyzeProject(opened).globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(','));
  assert.ok(openedNets.includes('B1:1,X20:2,X21:1,X21:2'));
  assert.ok(openedNets.some(net => net.includes('PS1:+') && net.includes('X20:1') && !net.includes('B1:1')));
  const demandOpened = structuredClone(project);
  demandOpened.objects.find(object => object.ref === 'X23').properties.knifePosition = 'open';
  const demandNets = engine.analyzeProject(demandOpened).globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(','));
  assert.ok(demandNets.includes('A1:X12:3,X23:1'));
  assert.ok(demandNets.includes('K1:A1,X23:2,X24:1,X24:2'));
  assert.ok(demandNets.includes('A1:X10:9,X6:1,X6:2'));
  const schedule = project.objects.filter(object => object.sheetId === 'irrigation-plc-io-schedule');
  const channels = engine.plcIoList(project).rows.filter(row => row.connectedPins.length);
  assert.equal(channels.length, 10);
  channels.forEach((channel, index) => {
    const cells = schedule.filter(object => object.id.startsWith('io-schedule-' + (index + 1) + '-'));
    assert.equal(cells[0].text, channel.ref + ' ' + channel.terminal);
    assert.equal(cells[1].text, channel.channel);
    assert.equal(cells[3].text, channel.connectedPins.join(' · '));
  });
});

test('pneumatic pick-and-place keeps position feedback and pilot demand on distinct nets', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'scripts/author-pneumatic-pick-place.js')]);
  const file = path.join(__dirname, 'examples/real-projects/pneumatic-pick-place.adigun.json');
  const project = engine.parseProject(fs.readFileSync(file, 'utf8')).project;
  const report = engine.analyzeProject(project);
  assert.deepEqual([report.sheetCount, report.crossSheetConnectionCount, report.openEndpointCount, report.geometryErrorCount], [124, 137, 0, 0]);
  for (const [prefix, sections] of [['electrical', ['A2']], ['document', ['A3', 'A4']]]) {
    const register = project.sheets.filter(sheet => sheet.id.startsWith('pick-place-' + prefix + '-index'));
    assert.equal(register.length, prefix === 'electrical' ? 4 : 3);
    const entries = register.flatMap(sheet => {
      const rows = project.objects.filter(object => object.sheetId === sheet.id && object.id.endsWith('-number'));
      assert.ok(rows.length <= 20 && rows.every((row, index) => row.y === 200 + index * 20));
      return rows.map(row => row.text);
    });
    assert.deepEqual(entries, project.sheets.filter(sheet => sections.includes(sheet.projectSectionId)).map(sheet => sheet.number));
  }
  const remotePaths = [['X70', 'X71', 'X67', 'X10:13'], ['X72', 'X73', 'X69', 'X10:14']];
  for (const [index, [disconnect, testPoint, field, input]] of remotePaths.entries()) {
    const isolated = structuredClone(project);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const analysis = engine.analyzeProject(isolated);
    assert.equal(analysis.openEndpointCount, 0);
    const hasNet = (...members) => analysis.globalNets.some(net =>
      members.every(member => net.pins.some(pin => pin.ref + ':' + pin.number === member)));
    const [, , otherField, otherInput] = remotePaths[1 - index];
    assert.ok(hasNet('A1:' + input, disconnect + ':1'));
    assert.ok(hasNet(field + ':1', testPoint + ':1', disconnect + ':2'));
    assert.equal(hasNet('A1:' + input, field + ':1'), false);
    assert.ok(hasNet('A1:' + otherInput, otherField + ':1'));
    assert.ok(hasNet('PS1:+', 'X66:1', 'X68:1'));
  }
  for (const [sheet, refs, off, on] of [
    ['gripper', ['K1', 'K2'], 'Separated', 'Connected'],
    ['slide-request', ['K3', 'K4'], 'Separated', 'Connected'],
    ['slide-inhibit', ['K6', 'K5'], 'Connected', 'Separated']
  ]) {
    for (const ref of refs) {
      const prefix = 'pick-place-relay-check-' + sheet + '-' + ref;
      assert.equal(project.objects.find(object => object.id === prefix + '-off')?.text, off);
      assert.equal(project.objects.find(object => object.id === prefix + '-on')?.text, on);
    }
  }
  const hardware = engine.billOfMaterials(project.objects);
  assert.equal(hardware.valid, true);
  for (const row of hardware.rows) {
    const fields = project.objects.filter(object => object.id.startsWith('pick-place-bill-of-materials-' + row.componentId + '-'));
    assert.deepEqual(fields.map(object => object.text), [String(row.quantity), row.manufacturer, row.partNumber, row.model]);
  }
  for (const [index, ref] of ['x44', 'x47', 'x48', 'x49', 'x50', 'x51', 'x52', 'x53'].entries()) {
    const sheet = project.sheets.find(sheet => sheet.id === 'pick-place-commission-' + ref);
    assert.equal(sheet?.number, 'A4/' + String(index + 19).padStart(3, '0'));
    const openChecks = project.objects.filter(object => object.sheetId === sheet.id && /-result-\d-open$/.test(object.id));
    assert.equal(openChecks[0]?.text, 'Separated');
    assert.ok(openChecks.length >= 4 && openChecks.slice(1).every(object => object.text === 'Connected'));
  }
  const supplyCommissioning = project.sheets.find(sheet => sheet.id === 'pick-place-commission-x41');
  const cpuIsolated = structuredClone(project);
  cpuIsolated.objects.find(object => object.ref === 'X44').properties.knifePosition = 'open';
  const isolatedCpuNets = engine.analyzeProject(cpuIsolated).globalNets;
  const netFor = (ref, number) => isolatedCpuNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
  assert.ok(netFor('A1', 'X10:1'));
  assert.equal(netFor('A1', 'X10:1'), netFor('X45', '1'));
  assert.equal(netFor('A1', 'X10:1'), netFor('H3', 'X1'));
  assert.notEqual(netFor('A1', 'X10:1'), netFor('PS1', '+'));
  assert.equal(netFor('PS1', '+'), netFor('A1', 'X12:1'));
  assert.equal(netFor('PS1', '+'), netFor('H4', 'X1'));
  assert.equal(netFor('PS1', '+'), netFor('X9', '1'));
  assert.equal(netFor('A1', 'X10:2'), netFor('X46', '1'));
  for (const [disconnect, feed, otherFeed, feedback, channel] of [
    ['X47', 'X7', 'X9', 'X8', 'X10:9'],
    ['X48', 'X9', 'X7', 'X10', 'X10:10']
  ]) {
    const isolated = structuredClone(project);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const analysis = engine.analyzeProject(isolated);
    assert.equal(analysis.openEndpointCount, 0);
    const netAt = (ref, number) => analysis.globalNets.find(net => net.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.ok(netAt('PS1', '+'));
    assert.equal(netAt(disconnect, '1'), netAt('PS1', '+'));
    assert.equal(netAt(feed, '1'), netAt(disconnect, '2'));
    assert.notEqual(netAt(feed, '1'), netAt('PS1', '+'));
    assert.equal(netAt(otherFeed, '1'), netAt('PS1', '+'));
    assert.ok(netAt('A1', channel));
    assert.equal(netAt(feedback, '1'), netAt('A1', channel));
  }
  for (const [disconnect, sensor, channel, otherSensor, otherChannel] of [
    ['X49', 'B1', 'X10:7', 'B2', 'X10:8'],
    ['X50', 'B2', 'X10:8', 'B1', 'X10:7']
  ]) {
    const isolated = structuredClone(project);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const analysis = engine.analyzeProject(isolated);
    assert.equal(analysis.openEndpointCount, 0);
    const hasNet = (...members) => analysis.globalNets.some(net =>
      members.every(member => net.pins.some(pin => pin.ref + ':' + pin.number === member)));
    assert.ok(hasNet(sensor + ':4', disconnect + ':1'));
    assert.ok(hasNet('A1:' + channel, disconnect + ':2'));
    assert.equal(hasNet(sensor + ':4', 'A1:' + channel), false);
    assert.ok(hasNet(otherSensor + ':4', 'A1:' + otherChannel));
    assert.ok(hasNet('PS1:+', 'B1:1', 'B2:1'));
    assert.ok(hasNet('PS1:-', 'B1:3', 'B2:3'));
  }
  const stationPaths = [['PS1:+', 'S1:13', 'S2:21'], ['A1:X10:11', 'S1:14'], ['A1:X10:12', 'S2:22']];
  for (const [index, disconnect] of ['X51', 'X52', 'X53'].entries()) {
    const isolated = structuredClone(project);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const analysis = engine.analyzeProject(isolated);
    assert.equal(analysis.openEndpointCount, 0);
    const hasNet = (...members) => analysis.globalNets.some(net =>
      members.every(member => net.pins.some(pin => pin.ref + ':' + pin.number === member)));
    stationPaths.forEach(([source, ...fieldPins], pathIndex) => {
      if (index === pathIndex) {
        assert.ok(hasNet(source, disconnect + ':1'));
        assert.ok(hasNet(disconnect + ':2', ...fieldPins));
        assert.equal(hasNet(source, ...fieldPins), false);
      } else {
        assert.ok(hasNet(source, ...fieldPins));
      }
    });
  }
  assert.equal(supplyCommissioning.number, 'A4/018');
  const openResults = project.objects.filter(object => object.sheetId === supplyCommissioning.id && /-result-\d-open$/.test(object.id));
  assert.deepEqual(openResults.map(object => object.text), ['Separated', 'Connected', 'Connected', 'Connected', 'Connected']);
  const nets = report.globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(',')).sort();
  assert.deepEqual(nets, [
    'A1:X10:1,A1:X12:1,B1:1,B2:1,H3:X1,H4:X1,H5:X1,H6:X1,PS1:+,S1:13,S2:21,X1:1,X1:2,X26:1,X26:2,X27:1,X27:2,X41:1,X41:2,X42:1,X42:2,X44:1,X44:2,X45:1,X45:2,X47:1,X47:2,X48:1,X48:2,X51:1,X51:2,X54:1,X54:2,X56:1,X56:2,X66:1,X66:2,X68:1,X68:2,X74:1,X74:2,X75:1,X75:2,X7:1,X7:2,X9:1,X9:2', 'A1:X10:10,X10:1,X10:2,X38:1,X38:2,X40:1,X40:2', 'A1:X10:11,S1:14,X52:1,X52:2', 'A1:X10:12,S2:22,X53:1,X53:2', 'A1:X10:13,X67:1,X67:2,X70:1,X70:2,X71:1,X71:2', 'A1:X10:14,X69:1,X69:2,X72:1,X72:2,X73:1,X73:2',
    'A1:X10:2,A1:X10:6,A1:X12:2,B1:3,B2:3,H13:X2,H14:X2,H15:X2,H16:X2,H1:X2,H2:X2,H3:X2,H4:X2,H5:X2,H6:X2,K1:A2,K2:A2,K3:A2,K4:A2,K5:A2,K6:A2,PS1:-,X28:1,X28:2,X2:1,X2:2,X43:1,X43:2,X46:1,X46:2,X55:1,X55:2,X57:1,X57:2',
    'A1:X10:7,B1:4,X49:1,X49:2', 'A1:X10:8,B2:4,X50:1,X50:2', 'A1:X10:9,X37:1,X37:2,X39:1,X39:2,X8:1,X8:2', 'A1:X12:3,H13:X1,K1:A1,X33:1,X33:2,X35:1,X35:2', 'A1:X12:4,H14:X1,K2:A1,X34:1,X34:2,X36:1,X36:2', 'A1:X12:5,H15:X1,K3:A1,K5:A1,X29:1,X29:2,X31:1,X31:2', 'A1:X12:6,H16:X1,K4:A1,K6:A1,X30:1,X30:2,X32:1,X32:2',
    'A1:X12:7,H1:X1', 'A1:X12:8,H2:X1',
    'H7:X1,H8:X1,K1:11,K2:11,K3:11,K4:11,PS2:+,X11:1,X11:2,X13:1,X13:2,X3:1,X3:2,X58:1,X58:2,X5:1,X5:2,X60:1,X60:2,X62:1,X62:2,X64:1,X64:2,X78:1,X78:2,X83:1,X83:2,X84:1,X84:2,X94:1,X94:2,X95:1,X95:2,X96:1,X96:2,X97:1,X97:2', 'H10:X2,H11:X2,H12:X2,H7:X2,H8:X2,H9:X2,PS2:-,V1:A,V2:A,V3:A,V4:A,X79:1,X79:2,X85:1,X85:2,Y1:2,Y2:2,Y3:2,Y4:2', 'H9:X1,K1:14,V1:K,X4:1,X4:2,X59:1,X59:2,X86:1,X86:2,X87:1,X87:2,Y1:1', 'H10:X1,K2:14,V2:K,X61:1,X61:2,X6:1,X6:2,X88:1,X88:2,X89:1,X89:2,Y2:1',
    'K3:14,K6:11,X12:1,X12:2', 'K4:14,K5:11,X14:1,X14:2', 'H12:X1,K5:12,V4:K,X15:1,X15:2,X65:1,X65:2,X92:1,X92:2,X93:1,X93:2,Y4:1', 'H11:X1,K6:12,V3:K,X16:1,X16:2,X63:1,X63:2,X90:1,X90:2,X91:1,X91:2,Y3:1', 'PS1:L,X17:1,X17:2', 'PS1:N,X18:1,X18:2', 'PS1:PE,PS2:PE,X19:1,X19:2,X20:1,X20:2,X21:1,X21:2,X22:1,X22:2,X23:1,X23:2,X24:1,X24:2,X25:1,X25:2,X76:1,X76:2,X77:1,X77:2,X82:1,X82:2,Y1:PE,Y2:PE,Y3:PE,Y4:PE', 'PS2:L,X80:1,X80:2', 'PS2:N,X81:1,X81:2'
  ].sort());
  const opened = structuredClone(project);
  opened.objects.find(object => object.ref === 'X26').properties.knifePosition = 'open';
  const indicators = model => engine.dcSupplyTrace(model, 'ps1').connectedIndicators.map(indicator => indicator.ref).sort();
  assert.deepEqual(indicators(project), ['H3', 'H4', 'H5', 'H6']);
  assert.deepEqual(indicators(opened), ['H3', 'H4', 'H5']);
  const valveIndicators = model => engine.dcSupplyTrace(model, 'ps2').connectedIndicators.map(indicator => indicator.ref).sort();
  assert.deepEqual(valveIndicators(project), ['H7', 'H8']);
  const valveIsolated = structuredClone(project);
  valveIsolated.objects.find(object => object.ref === 'X83').properties.knifePosition = 'open';
  assert.deepEqual(valveIndicators(valveIsolated), ['H7']);
  assert.deepEqual(indicators(valveIsolated), indicators(project));
  const openedNets = engine.analyzeProject(opened).globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(','));
  assert.ok(openedNets.includes('B1:1,B2:1,H6:X1,X26:2,X27:1,X27:2,X54:1,X54:2,X56:1,X56:2'));
  assert.ok(openedNets.some(net => net.includes('PS1:+') && net.includes('A1:X12:1') && net.includes('X26:1') && net.includes('H5:X1') && !net.includes('B1:1') && !net.includes('H6:X1')));
  for (const [ref, upstream, downstream, other] of [
    ['X41', 'A1:X10:1,B1:1,B2:1,H3:X1,H5:X1,H6:X1,PS1:+,S1:13,S2:21,X1:1,X1:2,X26:1,X26:2,X27:1,X27:2,X41:1,X44:1,X44:2,X45:1,X45:2,X47:1,X47:2,X48:1,X48:2,X51:1,X51:2,X54:1,X54:2,X56:1,X56:2,X66:1,X66:2,X68:1,X68:2,X74:1,X74:2,X75:1,X75:2,X7:1,X7:2,X9:1,X9:2', 'A1:X12:1,H4:X1,X41:2,X42:1,X42:2', 'A1:X10:10,X10:1,X10:2,X38:1,X38:2,X40:1,X40:2'],
    ['X37', 'A1:X10:9,X37:1', 'X37:2,X39:1,X39:2,X8:1,X8:2', 'A1:X10:10,X10:1,X10:2,X38:1,X38:2,X40:1,X40:2'],
    ['X38', 'A1:X10:10,X38:1', 'X10:1,X10:2,X38:2,X40:1,X40:2', 'A1:X10:9,X37:1,X37:2,X39:1,X39:2,X8:1,X8:2'],
    ['X33', 'A1:X12:3,X33:1', 'H13:X1,K1:A1,X33:2,X35:1,X35:2', 'A1:X12:4,H14:X1,K2:A1,X34:1,X34:2,X36:1,X36:2'],
    ['X34', 'A1:X12:4,X34:1', 'H14:X1,K2:A1,X34:2,X36:1,X36:2', 'A1:X12:3,H13:X1,K1:A1,X33:1,X33:2,X35:1,X35:2'],
    ['X29', 'A1:X12:5,X29:1', 'H15:X1,K3:A1,K5:A1,X29:2,X31:1,X31:2', 'A1:X12:6,H16:X1,K4:A1,K6:A1,X30:1,X30:2,X32:1,X32:2'],
    ['X30', 'A1:X12:6,X30:1', 'H16:X1,K4:A1,K6:A1,X30:2,X32:1,X32:2', 'A1:X12:5,H15:X1,K3:A1,K5:A1,X29:1,X29:2,X31:1,X31:2']
  ]) {
    const commandOpened = structuredClone(project);
    commandOpened.objects.find(object => object.ref === ref).properties.knifePosition = 'open';
    const commandNets = engine.analyzeProject(commandOpened).globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(','));
    assert.ok(commandNets.includes(upstream));
    assert.ok(commandNets.includes(downstream));
    assert.ok(commandNets.includes(other));
  }
  const schedule = project.objects.filter(object => object.sheetId === 'pick-place-plc-io-schedule');
  const channels = engine.plcIoList(project).rows.filter(row => row.connectedPins.length);
  assert.equal(channels.length, 14);
  channels.forEach((channel, index) => {
    const prefix = 'plc-io-row-' + index;
    assert.equal(schedule.find(object => object.id === prefix + '-0').text, channel.ref + ' ' + channel.terminal);
    assert.equal(schedule.find(object => object.id === prefix + '-1').text, channel.channel);
    const pins = schedule.filter(object => object.id.startsWith(prefix + '-pins-')).flatMap(object => object.text.split(' · '));
    assert.deepEqual(pins, channel.connectedPins);
  });
});

test('water-treatment dosing separates the filter pressure signals and dosing enable contact', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'scripts/author-water-treatment-dosing.js')]);
  const file = path.join(__dirname, 'examples/real-projects/water-treatment-dosing.adigun.json');
  const project = engine.parseProject(fs.readFileSync(file, 'utf8')).project;
  const relayTrace = engine.relayCircuitTimeline(project, 'k1', [
    { timeMs: 0, energized: true }, { timeMs: 20, energized: false }
  ]);
  assert.deepEqual(relayTrace.map(event => event.timeMs), [0, 5, 28]);
  const tracedWires = event => new Set(event.paths.flatMap(path => path.wireIds));
  assert.ok(tracedWires(relayTrace[0]).has('dosing-enable-interface:dosing-contact-common'));
  assert.equal(tracedWires(relayTrace[0]).has('dosing-enable-interface:dosing-contact-no'), false);
  assert.ok(tracedWires(relayTrace[1]).has('dosing-enable-interface:dosing-contact-no'));
  assert.ok(tracedWires(relayTrace[1]).has('dosing-enable-interface-field-test:dosing-enable-interface-field-test-x114-field'));
  assert.equal(tracedWires(relayTrace[2]).has('dosing-enable-interface:dosing-contact-no'), false);
  const supplyTrace = engine.dcSupplyTrace(project, 'ps1');
  assert.equal(supplyTrace.voltage, 24);
  assert.ok(supplyTrace.positiveWireIds.includes('dosing-output-group-test:dosing-output-group-test-positive-field'));
  assert.ok(supplyTrace.returnWireIds.includes('dosing-output-group-test:dosing-output-group-test-reference-field'));
  assert.equal(supplyTrace.positiveWireIds.some(id => id.includes('ps1-input-l')), false);
  const isolatedOutputGroup = structuredClone(project);
  isolatedOutputGroup.objects.find(object => object.ref === 'X105').properties.knifePosition = 'open';
  const isolatedTrace = engine.dcSupplyTrace(isolatedOutputGroup, 'ps1');
  assert.equal(isolatedTrace.positiveWireIds.includes('dosing-output-group-test:dosing-output-group-test-positive-field'), false);
  assert.deepEqual(isolatedTrace.returnWireIds, supplyTrace.returnWireIds);
  const commandPulse = engine.plcOutputPulse(project, 'a1', 'X12:3', 20);
  assert.equal(commandPulse.supply, 'PS1');
  assert.deepEqual(commandPulse.relays.map(({ref,timeline})=>[ref,timeline.map(event=>event.timeMs)]), [['K1',[0,5,28]]]);
  const idealCoil = engine.plcRelayLoadEstimate(project,commandPulse,0);
  assert.equal(idealCoil.coilVoltage,24);
  assert.ok(Math.abs(idealCoil.currentAmps-0.009)<1e-10);
  const loadedCoil = engine.plcRelayLoadEstimate(project,commandPulse,24/0.009);
  assert.equal(loadedCoil.coilVoltage,12);
  assert.equal(loadedCoil.dropVoltage,12);
  assert.ok(Math.abs(loadedCoil.currentAmps-0.0045)<1e-10);
  assert.throws(()=>engine.plcOutputPulse(isolatedOutputGroup,'a1','X12:3',20), /output group need connected/);
  const isolatedCommand = structuredClone(project);
  isolatedCommand.objects.find(object=>object.ref==='X33').properties.knifePosition='open';
  assert.deepEqual(engine.plcOutputPulse(isolatedCommand,'a1','X12:3',20).relays,[]);
  assert.deepEqual(engine.plcOutputPulse(isolatedCommand,'a1','X12:4',20).relays.map(relay=>relay.ref),['K2']);
  const inputPulse = [
    {timeMs:1,active:true}, {timeMs:21,active:false}
  ];
  const scenario = engine.plcDigitalScenario(project,'a1','X10:7','X12:3',10,inputPulse);
  assert.deepEqual(scenario.outputTransitions,[{timeMs:10,energized:true},{timeMs:30,energized:false}]);
  assert.deepEqual(scenario.relays[0].timeline.map(event=>event.timeMs),[0,15,38]);
  const missedPulse = engine.plcDigitalScenario(project,'a1','X10:7','X12:3',10,[
    {timeMs:1,active:true},{timeMs:3,active:false}
  ]);
  assert.deepEqual(missedPulse.outputTransitions,[]);
  assert.deepEqual(missedPulse.relays[0].timeline.map(event=>event.timeMs),[0]);
  const twoInputScenario = {
    inputs:['X10:7','X10:8'],outputTerminal:'X12:3',scanMs:10,transitions:[
      {terminal:'X10:7',timeMs:1,active:true},{terminal:'X10:7',timeMs:21,active:false},
      {terminal:'X10:8',timeMs:11,active:true},{terminal:'X10:8',timeMs:31,active:false}
    ]
  };
  const andResult=engine.plcDigitalRule(project,'a1',{...twoInputScenario,operator:'and'});
  assert.deepEqual(andResult.outputTransitions,[{timeMs:20,energized:true},{timeMs:30,energized:false}]);
  assert.deepEqual(andResult.relays[0].timeline.map(event=>event.timeMs),[0,25,38]);
  const orResult=engine.plcDigitalRule(project,'a1',{...twoInputScenario,operator:'or'});
  assert.deepEqual(orResult.outputTransitions,[{timeMs:10,energized:true},{timeMs:40,energized:false}]);
  const fieldScenario={...twoInputScenario,operator:'and',sourceTerminations:['X6:2','X8:2']};
  assert.deepEqual(engine.plcDigitalRule(project,'a1',fieldScenario).outputTransitions,andResult.outputTransitions);
  const openFieldReturn=structuredClone(project);
  openFieldReturn.objects.find(object=>object.ref==='X71').properties.knifePosition='open';
  assert.throws(()=>engine.plcDigitalRule(openFieldReturn,'a1',fieldScenario),/X6:2 has no continuity to X10:7/);
  const scenarioProject=structuredClone(project);
  const savedCpu=scenarioProject.objects.find(object=>object.id==='a1');
  savedCpu.plcScenario={output:'X12:3',input:'X10:7',secondInput:'X10:8',operator:'and',
    durationMs:20,scanMs:10,delayMs:10,secondDurationMs:20,seriesResistanceOhms:50,inputSource:'X6:2',secondInputSource:'X8:2',
    inputSourceInstanceId:'x6',secondInputSourceInstanceId:'x8'};
  const reopenedScenario=engine.parseProject(engine.serializeProject(scenarioProject));
  assert.equal(reopenedScenario.valid,true);
  assert.deepEqual(reopenedScenario.project.objects.find(object=>object.id==='a1').plcScenario,savedCpu.plcScenario);
  savedCpu.plcScenario.secondInput=savedCpu.plcScenario.input;
  assert.equal(engine.validateInstance(savedCpu).valid,false);
  const report = engine.analyzeProject(project);
  assert.deepEqual([report.sheetCount, report.crossSheetConnectionCount, report.openEndpointCount, report.geometryErrorCount], [100, 116, 0, 0]);
  const nets = report.globalNets.map(net => net.pins.map(pin => pin.ref + ':' + pin.number).sort().join(',')).sort();
  assert.deepEqual(nets, [
    'A1:X10:1,A1:X12:1,B1:1,B2:1,PS1:+,X100:1,X100:2,X105:1,X105:2,X106:1,X106:2,X107:1,X107:2,X109:1,X109:2,X111:1,X111:2,X121:1,X121:2,X123:1,X123:2,X125:1,X125:2,X127:1,X127:2,X129:1,X129:2,X131:1,X131:2,X133:1,X133:2,X135:1,X135:2,X17:1,X17:2,X19:1,X19:2,X1:1,X1:2,X31:1,X31:2,X32:1,X32:2,X39:1,X39:2,X41:1,X41:2,X43:1,X43:2,X55:1,X55:2,X56:1,X56:2,X57:1,X57:2,X58:1,X58:2,X59:1,X59:2,X5:1,X5:2,X60:1,X60:2,X61:1,X61:2,X62:1,X62:2,X63:1,X63:2,X64:1,X64:2,X65:1,X65:2,X66:1,X66:2,X67:1,X67:2,X68:1,X68:2,X69:1,X69:2,X70:1,X70:2,X7:1,X7:2,X99:1,X99:2,X9:1,X9:2',
    'A1:X10:10,X128:1,X128:2,X18:1,X18:2,X77:1,X77:2,X78:1,X78:2', 'A1:X10:11,X130:1,X130:2,X20:1,X20:2,X79:1,X79:2,X80:1,X80:2', 'A1:X10:12,X132:1,X132:2,X40:1,X40:2,X81:1,X81:2,X82:1,X82:2', 'A1:X10:13,X134:1,X134:2,X42:1,X42:2,X83:1,X83:2,X84:1,X84:2',
    'A1:X10:14,X136:1,X136:2,X44:1,X44:2,X85:1,X85:2,X86:1,X86:2',
    'A1:X10:2,A1:X10:6,A1:X11:1,A1:X12:2,B1:3,B2:3,H1:X2,H2:X2,K1:A2,K2:A2,K3:A2,K4:A2,PS1:-,X108:1,X108:2,X110:1,X110:2,X112:1,X112:2,X138:1,X138:2,X140:1,X140:2,X142:1,X142:2,X144:1,X144:2,X26:1,X26:2,X2:1,X2:2,X46:1,X46:2,X52:1,X52:2,X54:1,X54:2',
    'A1:X10:7,X122:1,X122:2,X6:1,X6:2,X71:1,X71:2,X72:1,X72:2', 'A1:X10:8,X124:1,X124:2,X73:1,X73:2,X74:1,X74:2,X8:1,X8:2', 'A1:X10:9,X10:1,X10:2,X126:1,X126:2,X75:1,X75:2,X76:1,X76:2',
    'A1:X11:2,B1:2,X27:1,X27:2,X28:1,X28:2,X51:1,X51:2', 'A1:X11:3,B2:2,X29:1,X29:2,X30:1,X30:2,X53:1,X53:2',
    'A1:X12:3,K1:A1,X137:1,X137:2,X33:1,X33:2,X34:1,X34:2', 'A1:X12:4,K2:A1,X139:1,X139:2,X35:1,X35:2,X36:1,X36:2',
    'A1:X12:5,K3:A1,X141:1,X141:2,X37:1,X37:2,X38:1,X38:2', 'A1:X12:6,H1:X1,X101:1,X101:2,X102:1,X102:2,X25:1,X25:2', 'A1:X12:7,H2:X1,X103:1,X103:2,X104:1,X104:2,X45:1,X45:2',
    'A1:X12:8,K4:A1,X143:1,X143:2,X49:1,X49:2,X50:1,X50:2',
    'K1:11,X113:1,X113:2,X3:1,X3:2,X89:1,X89:2', 'K1:14,X114:1,X114:2,X4:1,X4:2,X87:1,X87:2,X88:1,X88:2',
    'K2:11,X115:1,X115:2,X21:1,X21:2,X92:1,X92:2', 'K2:14,X116:1,X116:2,X22:1,X22:2,X90:1,X90:2,X91:1,X91:2', 'K3:11,X117:1,X117:2,X23:1,X23:2,X95:1,X95:2', 'K3:14,X118:1,X118:2,X24:1,X24:2,X93:1,X93:2,X94:1,X94:2',
    'K4:11,X119:1,X119:2,X47:1,X47:2,X98:1,X98:2', 'K4:14,X120:1,X120:2,X48:1,X48:2,X96:1,X96:2,X97:1,X97:2',
    'PS1:L,X11:1,X11:2', 'PS1:N,X12:1,X12:2', 'PS1:PE,X13:1,X13:2,X14:1,X14:2,X15:1,X15:2,X16:1,X16:2'
  ]);
  const io = engine.plcIoList(project);
  assert.equal(io.valid, true);
  assert.ok(io.rows.find(row=>row.terminal==='X10:10').connectedPins.includes('A2/009 X18:2'));
  assert.ok(io.rows.find(row=>row.terminal==='X10:11').connectedPins.includes('A2/010 X20:2'));
  assert.deepEqual(io.rows.find(row=>row.terminal==='X10:12').connectedPins,['A2/020 X40:1','A2/020 X40:2','A2/041 X81:1','A2/041 X81:2','A2/041 X82:1','A2/041 X82:2','A2/064 X132:1','A2/064 X132:2']);
  assert.deepEqual(io.rows.find(row=>row.terminal==='X10:13').connectedPins,['A2/021 X42:1','A2/021 X42:2','A2/042 X83:1','A2/042 X83:2','A2/042 X84:1','A2/042 X84:2','A2/065 X134:1','A2/065 X134:2']);
  assert.deepEqual(io.rows.find(row=>row.terminal==='X10:14').connectedPins,['A2/022 X44:1','A2/022 X44:2','A2/043 X85:1','A2/043 X85:2','A2/043 X86:1','A2/043 X86:2','A2/066 X136:1','A2/066 X136:2']);
  assert.deepEqual(io.rows.find(row=>row.terminal==='X12:7').connectedPins,['A2/023 H2:X1','A2/023 X45:1','A2/023 X45:2','A2/050 X103:1','A2/050 X103:2','A2/050 X104:1','A2/050 X104:2']);
  for (const [type, sheet] of [
    ['DI','dosing-digital-input-schedule'], ['DQ','dosing-digital-output-schedule'], ['AI','dosing-analog-input-schedule']
  ]) {
    const cells=project.objects.filter(object=>object.sheetId===sheet&&object.kind==='text');
    const channels=io.rows.filter(row=>row.type===type);
    assert.equal(cells.filter(cell=>cell.id.endsWith('-channel')).length,channels.length);
    for(const row of channels){
      const prefix=sheet+'-'+row.terminal;
      assert.equal(cells.find(cell=>cell.id===prefix+'-channel').text,row.ref+' '+row.terminal+' · '+row.channel);
      const pins=cells.filter(cell=>cell.id.startsWith(prefix+'-pins-')).flatMap(cell=>cell.text.split(' · '));
      assert.deepEqual(pins,row.connectedPins.length?row.connectedPins:['Unassigned']);
    }
  }
  const commands = [
    ['X33', 'X34', 'K1', 'X12:3', 'A2/003', 'A2/017', 'X4'],
    ['X35', 'X36', 'K2', 'X12:4', 'A2/011', 'A2/018', 'X22'],
    ['X37', 'X38', 'K3', 'X12:5', 'A2/012', 'A2/019', 'X24'],
    ['X49', 'X50', 'K4', 'X12:8', 'A2/024', 'A2/025', 'X48']
  ];
  for(const [index, [disconnect, terminal, relay, output, relaySheet, switchSheet, dryOutput]] of commands.entries()){
    const commandTest = 'X' + (137 + index * 2);
    const testSheet = 'A2/0' + (67 + index);
    assert.deepEqual(io.rows.find(row=>row.terminal===output).connectedPins,
      [relaySheet+' '+relay+':A1',...['1','2'].map(pin=>switchSheet+' '+disconnect+':'+pin),
        ...['1','2'].map(pin=>switchSheet+' '+terminal+':'+pin),
        ...['1','2'].map(pin=>testSheet+' '+commandTest+':'+pin)]);
    const isolated=structuredClone(project);
    isolated.objects.find(object=>object.ref===disconnect).properties.knifePosition='open';
    const opened=engine.analyzeProject(isolated);
    assert.equal(opened.valid,true,opened.errors.join(' '));
    assert.equal(opened.openEndpointCount,0);
    const net=(ref,number)=>opened.globalNets.find(item=>item.pins.some(pin=>pin.ref===ref&&pin.number===number));
    assert.equal(net('A1',output),net(disconnect,'1'));
    assert.equal(net(relay,'A1'),net(disconnect,'2'));
    assert.equal(net(relay,'A1'),net(commandTest,'1'));
    assert.equal(net(relay,'A2'),net('X' + (138 + index * 2),'1'));
    assert.notEqual(net(relay,'A1'),net('A1',output));
    assert.equal(net(relay,'A2'),net('PS1','-'));
    assert.equal(net(relay,'14'),net(dryOutput,'2'));
    for(const [, , other, otherOutput] of commands)if(other!==relay)assert.equal(net(other,'A1'),net('A1',otherOutput));
  }
  assert.deepEqual(io.rows.find(row=>row.terminal==='X12:6').connectedPins,['A2/013 H1:X1','A2/013 X25:1','A2/013 X25:2','A2/049 X101:1','A2/049 X101:2','A2/049 X102:1','A2/049 X102:2']);
  const supplyIsolated = structuredClone(project);
  supplyIsolated.objects.find(object=>object.ref==='X31').properties.knifePosition='open';
  const supplyReport = engine.analyzeProject(supplyIsolated);
  assert.equal(supplyReport.valid,true,supplyReport.errors.join(' '));
  assert.equal(supplyReport.openEndpointCount,0);
  const supplyNet = (ref, number) => supplyReport.globalNets.find(item=>item.pins.some(pin=>pin.ref===ref&&pin.number===number));
  assert.deepEqual(supplyNet('B1','1').pins.map(pin=>pin.ref+':'+pin.number).sort(),['B1:1','B2:1','X111:1','X111:2','X31:2','X32:1','X32:2']);
  assert.equal(supplyNet('X112','1'),supplyNet('PS1','-'));
  assert.equal(supplyNet('X31','1'),supplyNet('PS1','+'));
  assert.equal(supplyNet('A1','X10:1'),supplyNet('PS1','+'));
  assert.equal(supplyNet('B1','2'),supplyNet('A1','X11:2'));
  assert.equal(supplyNet('B2','2'),supplyNet('A1','X11:3'));
  assert.equal(supplyNet('B1','3'),supplyNet('PS1','-'));
  assert.equal(supplyNet('B2','3'),supplyNet('PS1','-'));
  for (const [disconnect, sensor, channel, otherSensor, otherChannel, signalTest, referenceTest] of [
    ['X27','B1','X11:2','B2','X11:3','X51','X52'], ['X29','B2','X11:3','B1','X11:2','X53','X54']
  ]) {
    const isolated = structuredClone(project);
    isolated.objects.find(object=>object.ref===disconnect).properties.knifePosition='open';
    const opened = engine.analyzeProject(isolated);
    assert.equal(opened.valid,true,opened.errors.join(' '));
    assert.equal(opened.openEndpointCount,0);
    const net = (ref, number) => opened.globalNets.find(item=>item.pins.some(pin=>pin.ref===ref&&pin.number===number));
    assert.equal(net(sensor,'2'),net(disconnect,'1'));
    assert.equal(net('A1',channel),net(disconnect,'2'));
    assert.equal(net(signalTest,'1'),net('A1',channel));
    assert.equal(net(referenceTest,'1'),net('A1','X11:1'));
    assert.notEqual(net(sensor,'2'),net('A1',channel));
    assert.equal(net(otherSensor,'2'),net('A1',otherChannel));
    for(const ref of ['B1','B2']){
      assert.equal(net(ref,'1'),net('PS1','+'));
      assert.equal(net(ref,'3'),net('PS1','-'));
    }
  }
  const cableCells = project.objects.filter(object => object.sheetId === 'dosing-field-cable-schedule-1' && /-W-\d+-\d+$/.test(object.id));
  const commissioning = project.sheets.filter(sheet => sheet.id.startsWith('dosing-commissioning-'));
  assert.equal(commissioning.length, 17);
  for (const sheet of commissioning) {
    const cases = project.objects.filter(object => object.sheetId === sheet.id && /-pair-\d+$/.test(object.id));
    const expected = sheet.id.includes('field-loop')
      ? ['Connected', 'Connected', 'Separated', 'Connected', 'Connected', 'Separated']
      : sheet.id.endsWith('-analog')
        ? ['Connected', 'Connected', 'Connected', 'Separated', 'Connected', 'Connected']
        : ['Connected', 'Connected', 'Separated', 'Connected'];
    assert.deepEqual(cases.map(object => object.text.split(' · ').at(-1)), expected, sheet.id);
  }
  assert.equal(cableCells.length, 16);
  const sheetNumbers = new Map(project.sheets.map(sheet => [sheet.id, sheet.number]));
  for (const row of engine.wireList(project).rows.filter(row => row.cableId)) {
    const cell = cableCells.find(object => object.id.endsWith('-' + row.cableId + '-' + row.coreId));
    assert.ok(cell.text.endsWith(' · ' + row.netId));
    for (const ref of [...row.startPinRefs, ...row.endPinRefs]) {
      assert.ok(cell.text.includes(sheetNumbers.get(row.sheetId) + ' ' + ref));
    }
  }
  const terminalCells = project.objects.filter(object => /^dosing-terminal-schedule-\d+-X\d+$/.test(object.id));
  const terminalRows = engine.terminalList(project).rows;
  assert.equal(terminalCells.length, new Set(terminalRows.map(row => row.ref)).size);
  for (const row of terminalRows) {
    const cell = terminalCells.find(object => object.id.endsWith('-' + row.ref));
    assert.ok(cell.text.startsWith(row.strip + ':' + row.position + ' · ' + row.sheet + ' ' + row.ref + ' · '));
    assert.ok(cell.text.includes(row.pin + '=' + (row.netId || 'Unwired')));
  }
  const fieldInputs = [['X5','X6'], ['X7','X8'], ['X9','X10'], ['X17','X18'],
    ['X19','X20'], ['X39','X40'], ['X41','X42'], ['X43','X44']];
  for (const [index, [feed, feedback]] of fieldInputs.entries()) {
    const isolated = structuredClone(project);
    const disconnect = 'X' + (55 + index * 2);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const opened = engine.analyzeProject(isolated);
    assert.equal(opened.valid, true, opened.errors.join(' '));
    const net = (ref, number) => opened.globalNets.find(item => item.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.ok(net(feed, '1'));
    assert.equal(net(feed, '1'), net(disconnect, '2'));
    assert.equal(net(feed, '1'), net('X' + (121 + index * 2), '1'));
    assert.equal(net('PS1', '+'), net(disconnect, '1'));
    assert.notEqual(net(feed, '1'), net('PS1', '+'));
    assert.equal(net(feedback, '1'), net('A1', 'X10:' + (7 + index)));
    for (const [otherFeed] of fieldInputs.filter((_, other) => other !== index)) {
      assert.equal(net(otherFeed, '1'), net('PS1', '+'));
    }
  }
  for (const [index, [feed, feedback]] of fieldInputs.entries()) {
    const isolated = structuredClone(project);
    const disconnect = 'X' + (71 + index * 2);
    const channel = 'X10:' + (7 + index);
    isolated.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
    const opened = engine.analyzeProject(isolated);
    assert.equal(opened.valid, true, opened.errors.join(' '));
    const net = (ref, number) => opened.globalNets.find(item => item.pins.some(pin => pin.ref === ref && pin.number === number));
    assert.ok(net(feedback, '1'));
    assert.equal(net(feedback, '1'), net(disconnect, '2'));
    assert.equal(net(feedback, '1'), net('X' + (122 + index * 2), '1'));
    assert.equal(net('A1', channel), net(disconnect, '1'));
    assert.notEqual(net(feedback, '1'), net('A1', channel));
    assert.equal(net(feed, '1'), net('PS1', '+'));
    for (const [other, [, otherFeedback]] of fieldInputs.entries()) {
      if (other !== index) assert.equal(net(otherFeedback, '1'), net('A1', 'X10:' + (7 + other)));
    }
  }
  for (const [index, output] of ['X12:3','X12:4','X12:5','X12:8'].entries()) {
    const projectCopy = structuredClone(project);
    const knife = 87 + index * 3;
    const relay = 'K' + (1 + index);
    projectCopy.objects.find(object => object.ref === 'X' + knife).properties.knifePosition = 'open';
    const opened = engine.analyzeProject(projectCopy);
    assert.equal(opened.valid, true, opened.errors.join(' '));
    const net = (ref, pin) => opened.globalNets.find(item => item.pins.some(candidate => candidate.ref === ref && candidate.number === pin));
    const field = net('X' + (knife + 1), '2');
    assert.ok(field);
    assert.equal(field, net('X' + knife, '2'));
    assert.equal(net(relay, '14'), net('X' + knife, '1'));
    assert.notEqual(field, net(relay, '14'));
    assert.equal(net(relay, '11'), net('X' + (knife + 2), '2'));
    assert.equal(net(relay, '11'), net('X' + (113 + index * 2), '1'));
    assert.equal(field, net('X' + (114 + index * 2), '1'));
    assert.equal(net(relay, 'A1'), net('A1', output));
    assert.equal(net(relay, 'A2'), net('PS1', '-'));
  }
  for (const [knife, sourceRef, sourcePin, loadRef, loadPin] of [
    ['X99','PS1','+','A1','X10:1'], ['X101','A1','X12:6','H1','X1'], ['X103','A1','X12:7','H2','X1'],
    ['X105','PS1','+','A1','X12:1']
  ]) {
    const isolated = structuredClone(project);
    isolated.objects.find(object => object.ref === knife).properties.knifePosition = 'open';
    const result = engine.analyzeProject(isolated);
    assert.equal(result.valid, true, result.errors.join(' '));
    const net = (ref, pin) => result.globalNets.find(item => item.pins.some(candidate => candidate.ref === ref && candidate.number === pin));
    assert.ok(net(loadRef, loadPin));
    assert.equal(net(loadRef, loadPin), net(knife, '2'));
    assert.equal(net(sourceRef, sourcePin), net(knife, '1'));
    assert.notEqual(net(loadRef, loadPin), net(sourceRef, sourcePin));
    if (knife !== 'X105') assert.equal(net('PS1', '+'), net('A1', 'X12:1'));
    if (knife !== 'X99') assert.equal(net('PS1', '+'), net('A1', 'X10:1'));
    assert.equal(net('PS1', '-'), net('A1', 'X12:2'));
    assert.equal(net('X107', '1'), net('A1', 'X10:1'));
    assert.equal(net('X109', '1'), net('A1', 'X12:1'));
    assert.equal(net('X108', '1'), net('PS1', '-'));
    assert.equal(net('X110', '1'), net('PS1', '-'));
    assert.equal(net('PS1', '+'), net('B1', '1'));
    assert.equal(net('PS1', '+'), net('X43', '1'));
    assert.equal(net('PS1', '-'), net('H1', 'X2'));
    assert.equal(net('PS1', '-'), net('H2', 'X2'));
  }
  const cables = engine.cableScheduleCsv(project);
  for (const [id, sheet] of [['W-04','dosing-chemical-available'],['W-05','dosing-operational-stop'],
    ['W-06','dosing-tank-high-input'],['W-07','dosing-filter-service-complete'],['W-08','dosing-cabinet-leak-input']]) {
    assert.ok(cables.includes(`"${id}","1","${sheet}","${sheet}-feed-field"`));
    assert.ok(cables.includes(`"${id}","2","${sheet}","${sheet}-input-field"`));
  }
});
