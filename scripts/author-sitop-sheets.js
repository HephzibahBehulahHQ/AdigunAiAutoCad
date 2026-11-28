'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
require('../cad-engine.js');
const engine = globalThis.AdigunCADEngine;
const file = path.join(__dirname, '../examples/real-projects/sitop-24v-dc-distribution.adigun.json');
const source = JSON.parse(fs.readFileSync(file, 'utf8'));
const annunciator = { id: 'annunciator-interface', number: 'A2/020', name: 'XT10 isolated annunciator request', projectSectionId: 'A2' };
const testAccess = { id: 'distribution-test-access', number: 'A2/021', name: 'XT11 downstream DC voltage test access', projectSectionId: 'A2' };
const fieldIndicator = { id: 'field-indicator', number: 'A2/022', name: 'Externally powered H1 annunciator', projectSectionId: 'A2' };
const branchIndicator = { id: 'branch-a-indicator', number: 'A2/023', name: 'Branch A voltage indication', projectSectionId: 'A2' };
const secondPressureSensor = { id: 'ai1-pressure-sensor', number: 'A2/024', name: 'B3 pressure sensor to AI1', projectSectionId: 'A2' };
const branchBMonitor = { id: 'branch-b-monitor', number: 'A2/025', name: 'Branch B voltage-present relay and dry contacts', projectSectionId: 'A2' };
const branchBLossAlert = { id: 'branch-b-loss-alert', number: 'A2/026', name: 'Branch B loss indication from independent supply', projectSectionId: 'A2' };
const fieldSupplyPotential = 'External annunciator +24 V';
const fieldRequestPotential = 'Annunciator switched +24 V';
const remoteLossIndicator = { id: 'branch-b-remote-indicator', number: 'A2/027', name: 'XT15 remote Branch B status indicators', projectSectionId: 'A2' };
const indicatorSupplyTest = { id: 'indicator-supply-test', number: 'A2/028', name: 'XT16 independent indicator supply test access', projectSectionId: 'A2' };
const pressureTerminations = { id: 'b3-field-terminations', number: 'A2/029', name: 'XT17 B3 field cable terminations', projectSectionId: 'A2' };
const pressureStatus = { id: 'b3-switching-boundary', number: 'A2/030', name: 'XT18 B3 switching output boundary', projectSectionId: 'A2' };
const pressureRelay = { id: 'b3-switching-relay', number: 'A2/031', name: 'K5 pressure status relay and dry output', projectSectionId: 'A2' };
const pressureLamp = { id: 'b3-pressure-status-lamp', number: 'A2/032', name: 'XT20 externally powered B3 pressure indication', projectSectionId: 'A2' };
const pressureLampSupply = { id: 'b3-indicator-supply-monitor', number: 'A2/033', name: 'XT21 B3 indicator supply monitoring', projectSectionId: 'A2' };
const pressureIdleLamp = { id: 'b3-relay-idle-indicator', number: 'A2/034', name: 'XT22 B3 relay de-energized indication', projectSectionId: 'A2' };
const pressureAnalogAccess = { id: 'b3-analog-test-access', number: 'A2/035', name: 'XT23 B3 analog signal and reference access', projectSectionId: 'A2' };
const pressureIsolation = { id: 'b3-supply-isolation', number: 'A2/036', name: 'XT24 B3 supply isolation', projectSectionId: 'A2' };
const pressureB2Isolation = { id: 'b2-supply-isolation', number: 'A2/037', name: 'XT25 B2 supply isolation', projectSectionId: 'A2' };
const proximityIsolation = { id: 'b1-supply-isolation', number: 'A2/038', name: 'XT26 B1 supply isolation', projectSectionId: 'A2' };
const proximitySignalIsolation = { id: 'b1-signal-isolation', number: 'A2/039', name: 'XT27 B1 signal isolation', projectSectionId: 'A2' };
const pressureAnalogIsolation = { id: 'b2-analog-isolation', number: 'A2/040', name: 'XT28 B2 analog signal isolation', projectSectionId: 'A2' };
const pressureSwitchIsolation = { id: 'b2-switch-isolation', number: 'A2/041', name: 'XT29 B2 switching signal isolation', projectSectionId: 'A2' };
const pressureB3SwitchIsolation = { id: 'b3-switch-isolation', number: 'A2/042', name: 'XT30 B3 switching signal isolation', projectSectionId: 'A2' };
const pressureB3AnalogIsolation = { id: 'b3-analog-isolation', number: 'A2/043', name: 'XT31 B3 analog signal isolation', projectSectionId: 'A2' };
const annunciatorIsolation = { id: 'annunciator-command-isolation', number: 'A2/044', name: 'XT32 K3 annunciator command isolation', projectSectionId: 'A2' };
const starterCommandIsolation = { id: 'starter-command-isolation', number: 'A2/045', name: 'XT33 K1 starter command isolation', projectSectionId: 'A2' };
const remoteCommandIsolation = { id: 'remote-status-command-isolation', number: 'A2/046', name: 'XT34 K2 remote status command isolation', projectSectionId: 'A2' };
const contactorCoilIsolation = { id: 'contactor-coil-isolation', number: 'A2/047', name: 'XT35 KM1 coil feed isolation', projectSectionId: 'A2' };
const contactorNoIsolation = { id: 'contactor-no-feedback-isolation', number: 'A2/048', name: 'XT36 KM1 normally open feedback isolation', projectSectionId: 'A2' };
const contactorNcIsolation = { id: 'contactor-nc-feedback-isolation', number: 'A2/049', name: 'XT37 KM1 normally closed feedback isolation', projectSectionId: 'A2' };
const k1FeedbackIsolation = { id: 'k1-feedback-isolation', number: 'A2/050', name: 'XT38 K1 NC feedback isolation', projectSectionId: 'A2' };
const startIsolation = { id: 'start-request-isolation', number: 'A2/051', name: 'XT39 S1 start request isolation', projectSectionId: 'A2' };
const stopIsolation = { id: 'stop-request-isolation', number: 'A2/052', name: 'XT40 S2 operational stop request isolation', projectSectionId: 'A2' };
const fieldIndicatorIsolation = { id: 'h1-feed-isolation', number: 'A2/053', name: 'XT41 H1 annunciator feed isolation', projectSectionId: 'A2' };
const indicatorSupplyIsolation = { id: 'h7-feed-isolation', number: 'A2/054', name: 'XT42 H7 monitor feed isolation', projectSectionId: 'A2' };
const indicatorIdleIsolation = { id: 'h8-feed-isolation', number: 'A2/055', name: 'XT43 H8 switched feed isolation', projectSectionId: 'A2' };
const pressureLampIsolation = { id: 'h6-feed-isolation', number: 'A2/056', name: 'XT44 H6 switched feed isolation', projectSectionId: 'A2' };
const h3FeedIsolation = { id: 'h3-feed-isolation', number: 'A2/057', name: 'XT45 H3 switched feed isolation', projectSectionId: 'A2' };
const h4FeedIsolation = { id: 'h4-feed-isolation', number: 'A2/058', name: 'XT46 H4 switched feed isolation', projectSectionId: 'A2' };
const h1SupplyIsolation = { id: 'h1-external-supply-isolation', number: 'A2/059', name: 'XT47 H1 external supply isolation', projectSectionId: 'A2' };
const k4SupplyIsolation = { id: 'k4-external-supply-isolation', number: 'A2/060', name: 'XT48 K4 indicator supply isolation', projectSectionId: 'A2' };
const k5SupplyIsolation = { id: 'k5-external-supply-isolation', number: 'A2/061', name: 'XT49 K5 indicator supply isolation', projectSectionId: 'A2' };
const h5FeedIsolation = { id: 'h5-feed-isolation', number: 'A2/062', name: 'XT50 H5 supply monitor isolation', projectSectionId: 'A2' };
const h2FeedIsolation = { id: 'h2-feed-isolation', number: 'A2/063', name: 'XT51 H2 Branch A monitor isolation', projectSectionId: 'A2' };
const k4CoilIsolation = { id: 'k4-coil-isolation', number: 'A2/064', name: 'XT52 K4 Branch B monitor isolation', projectSectionId: 'A2' };
const cpuSupplyIsolation = { id: 'cpu-logic-supply-isolation', number: 'A2/065', name: 'XT53 CPU logic supply isolation', projectSectionId: 'A2' };
const outputSupplyIsolation = { id: 'cpu-output-supply-isolation', number: 'A2/066', name: 'XT54 CPU digital-output supply isolation', projectSectionId: 'A2' };
const branchAFieldIsolation = { id: 'branch-a-field-feed-isolation', number: 'A2/067', name: 'XT55 Branch A field feed isolation', projectSectionId: 'A2' };
const branchBFieldIsolation = { id: 'branch-b-field-feed-isolation', number: 'A2/068', name: 'XT56 Branch B field feed isolation', projectSectionId: 'A2' };
const distributionIsolation = { id: 'distribution-bus-isolation', number: 'A2/069', name: 'XT57 distribution bus isolation', projectSectionId: 'A2' };
const distributionMonitor = { id: 'distribution-bus-monitor', number: 'A2/070', name: 'XT58 switched distribution bus indication', projectSectionId: 'A2' };
const ioSchedules = [
  { id: 'sitop-digital-input-schedule', number: 'A4/001', name: 'CPU digital input schedule', projectSectionId: 'A4', channelType: 'DI' },
  { id: 'sitop-digital-output-schedule', number: 'A4/002', name: 'CPU digital output schedule', projectSectionId: 'A4', channelType: 'DQ' },
  { id: 'sitop-analog-input-schedule', number: 'A4/003', name: 'CPU analog input schedule', projectSectionId: 'A4', channelType: 'AI' }
];
const cableSchedules = ['W-B1', 'W-B2', 'W-B3', 'W-H3', 'W-H6'].map((cableId, index) => ({
  id: 'sitop-cable-' + cableId.toLowerCase(), number: 'A4/00' + (index + 4),
  name: cableId + ' cable schedule', projectSectionId: 'A4', cableId
}));
const terminalSchedules = Array.from({ length: 15 }, (_, index) => {
  const first = 1 + index * 4, last = Math.min(58, first + 3);
  return {
    id: 'sitop-terminal-strips-' + first + '-' + last,
    number: 'A4/' + String(index + 9).padStart(3, '0'),
    name: 'Terminal strips XT' + first + '–XT' + last,
    projectSectionId: 'A4', firstStrip: first, lastStrip: last
  };
});
const releaseSchedules = [
  ['drawing-index-1', 'Drawing index · 1 of 3'], ['drawing-index-2', 'Drawing index · 2 of 3'],
  ['drawing-index-3', 'Drawing index · 3 of 3'], ['bom', 'Modeled parts list'],
  ['isolation-1', 'Disconnect verification · 1 of 3'], ['isolation-2', 'Disconnect verification · 2 of 3'],
  ['isolation-3', 'Disconnect verification · 3 of 3']
].map(([id, name], index) => ({
  id: 'sitop-' + id, name, number: 'A4/' + String(index + 24).padStart(3, '0'), projectSectionId: 'A4'
}));
const authoredSheets = [annunciator, testAccess, fieldIndicator, branchIndicator, secondPressureSensor, branchBMonitor, branchBLossAlert, remoteLossIndicator, indicatorSupplyTest, pressureTerminations, pressureStatus, pressureRelay, pressureLamp, pressureLampSupply, pressureIdleLamp, pressureAnalogAccess, pressureIsolation, pressureB2Isolation, proximityIsolation, proximitySignalIsolation, pressureAnalogIsolation, pressureSwitchIsolation, pressureB3SwitchIsolation, pressureB3AnalogIsolation, annunciatorIsolation, starterCommandIsolation, remoteCommandIsolation, contactorCoilIsolation, contactorNoIsolation, contactorNcIsolation, k1FeedbackIsolation, startIsolation, stopIsolation, fieldIndicatorIsolation, indicatorSupplyIsolation, indicatorIdleIsolation, pressureLampIsolation, h3FeedIsolation, h4FeedIsolation, h1SupplyIsolation, k4SupplyIsolation, k5SupplyIsolation, h5FeedIsolation, h2FeedIsolation, k4CoilIsolation, cpuSupplyIsolation, outputSupplyIsolation, branchAFieldIsolation, branchBFieldIsolation, distributionIsolation, distributionMonitor, ...ioSchedules, ...cableSchedules, ...terminalSchedules, ...releaseSchedules];
const authoredObject = item => authoredSheets.some(sheet => item.id.startsWith(sheet.id + '-'));

const project = structuredClone(source);
project.revision = '3.40';
project.sheets = project.sheets.filter(item => !authoredSheets.some(sheet => sheet.id === item.id));
project.sheets.push(...authoredSheets.map(({ channelType, cableId, firstStrip, lastStrip, ...sheet }) => sheet));
project.objects = project.objects.filter(object => !authoredObject(object));
project.crossSheetConnections = project.crossSheetConnections.filter(link => !authoredObject(link));

function author(sheet, draw) {
  const prefix = sheet.id + '-';

  function device(ref, componentId, x, y, properties) {
    const instance = { schemaVersion: 1, kind: 'component-instance', id: prefix + ref.toLowerCase(),
      componentId, ref, x, y, rotation: 0, properties, sheetId: sheet.id };
    project.objects.push(instance);
    return instance;
  }

  function pin(instance, number) {
    const anchor = engine.worldPins(instance).find(item => item.number === number);
    if (!anchor) throw new Error('Missing terminal ' + instance.ref + ':' + number);
    return { x: anchor.x, y: anchor.y, attachment: { instanceId: instance.id, pinId: anchor.id } };
  }

  function wire(id, sheetId, start, end, potential) {
    if (start.x !== end.x && start.y !== end.y) throw new Error('Non-orthogonal segment ' + id);
    const pinAttachments = {};
    if (start.attachment) pinAttachments.start = start.attachment;
    if (end.attachment) pinAttachments.end = end.attachment;
    const object = { id: prefix + id, kind: 'wire', sheetId, x: start.x, y: start.y,
      x1: start.x, y1: start.y, x2: end.x, y2: end.y, potential,
      stroke: potential === '0 V DC' ? '#164eac' : '#38734b', strokeWidth: 1.5 };
    if (Object.keys(pinAttachments).length) object.pinAttachments = pinAttachments;
    project.objects.push(object);
    return object;
  }

  function link(id, name, from, to, sourceRef, destinationRef, directions = ['right', 'left'], destinationPoint = { x: to.x1, y: to.y1 }) {
    project.crossSheetConnections.push({ id: prefix + id, name, endpoints: [
      { sheetId: from.sheetId, wireId: from.id, point: { x: from.x2, y: from.y2 },
        connector: { direction: directions[0], targetSheetId: to.sheetId, targetRef: destinationRef } },
      { sheetId: to.sheetId, wireId: to.id, point: destinationPoint,
        connector: { direction: directions[1], targetSheetId: from.sheetId, targetRef: sourceRef } }
    ] });
  }

  function notes(rows) {
    for (const [id, y, text] of rows) {
      project.objects.push({ id: prefix + id, kind: 'text', sheetId: sheet.id, x: 110, y, text, stroke: '#13263b' });
    }
  }
  draw({ device, pin, wire, link, notes });
}

author(annunciator, ({ device, pin, wire, link, notes }) => {
  const sheet = annunciator;
  const relay = device('K3', 'phoenix-contact-2966171', 435, 345, { marking: 'Annunciator request' });
  const xt10 = (ref, y, position, marking) => device(ref, 'phoenix-contact-3209510', 760, y,
    { terminalStrip: 'XT10', position, marking, comment: 'Field indicator circuit on A2/022.' });
  const common = xt10('X24', 345, '1', 'Dry contact common');
  const request = xt10('X25', 412, '2', 'Dry normally open request');
  const cpuPin = pin(project.objects.find(object => object.id === 'a1'), 'X12:5');
  const command = 'Q0.2 annunciator request';
  const elbow = { x: 715, y: cpuPin.y };
  const drop = { x: 715, y: 605 };
  wire('q2-pin', 'plc-inputs', cpuPin, elbow, command);
  wire('q2-drop', 'plc-inputs', elbow, drop, command);
  const commandSend = wire('q2-send', 'plc-inputs', drop, { x: 870, y: drop.y }, command);
  const returnSend = wire('return-send', 'supply', { x: 675, y: 320 }, { x: 675, y: 582 }, '0 V DC');
  const coil = pin(relay, 'A1');
  const coilReturn = pin(relay, 'A2');
  link('command', command, commandSend,
    wire('coil', sheet.id, { x: 195, y: coil.y }, coil, command), 'A1', 'K3');
  link('return', 'K3 coil return', returnSend,
    wire('coil-return', sheet.id, { x: 195, y: coilReturn.y }, coilReturn, '0 V DC'), 'PS1', 'K3');
  wire('common', sheet.id, pin(relay, '11'), pin(common, '1'), fieldSupplyPotential);
  const requestPin = pin(relay, '14');
  const requestTerminal = pin(request, '1');
  const requestTurn = { x: 620, y: requestPin.y };
  const requestDrop = { x: 620, y: requestTerminal.y };
  wire('request-contact', sheet.id, requestPin, requestTurn, fieldRequestPotential);
  wire('request-drop', sheet.id, requestTurn, requestDrop, fieldRequestPotential);
  wire('request-terminal', sheet.id, requestDrop, requestTerminal, fieldRequestPotential);

  notes([
    ['title', 108, 'XT10 · ISOLATED ANNUNCIATOR REQUEST'],
    ['coil-note', 198, 'A1 Q0.2 commands K3. The coil returns to PS1 0 V.'],
    ['contact-note', 465, 'XT10:1 is K3 common. XT10:2 is the normally open request contact.'],
    ['scope', 515, 'See A2/022 for the separate field supply boundary and H1 indicator. PLC switching logic is outside this drawing.']
  ]);
});

author(testAccess, ({ device, pin, wire, link, notes }) => {
  const channels = [
    { id: 'positive', ref: 'X26', position: '1', y: 275, potential: '+24 V DC', sourceWire: 'b-positive-send', sourceRef: 'X2', tapX: 760, offset: -55 },
    { id: 'return', ref: 'X27', position: '2', y: 390, potential: '0 V DC', sourceWire: 'b-return-send', sourceRef: 'X4', tapX: 760, offset: 45 }
  ];
  for (const channel of channels) {
    const feed = project.objects.find(object => object.id === channel.sourceWire);
    if (!feed || feed.y1 !== feed.y2 || channel.tapX <= feed.x1 || channel.tapX >= feed.x2) {
      throw new Error('Branch B voltage tap no longer meets ' + channel.sourceWire);
    }
    const terminal = device(channel.ref, 'phoenix-contact-3209510', 565, channel.y,
      { terminalStrip: 'XT11', position: channel.position, marking: 'Branch B ' + channel.potential,
        comment: 'Reserved voltage measurement access. No instrument installed.' });
    const send = wire(channel.id + '-send', feed.sheetId,
      { x: channel.tapX, y: feed.y1 }, { x: channel.tapX, y: feed.y1 + channel.offset }, channel.potential);
    const receive = wire(channel.id + '-receive', testAccess.id, { x: 225, y: channel.y }, pin(terminal, '1'), channel.potential);
    link(channel.id, 'Branch B test access ' + channel.potential, send, receive, channel.sourceRef, channel.ref);
  }
  notes([
    ['title', 108, 'XT11 · BRANCH B VOLTAGE TEST ACCESS'],
    ['positive-note', 225, 'XT11:1 is taken downstream of X2 on the Branch B positive conductor.'],
    ['return-note', 340, 'XT11:2 is taken downstream of X4 on the Branch B return conductor.'],
    ['scope', 490, 'The terminals document measurement access. No instrument or test result is assigned.']
  ]);
});

author(fieldIndicator, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H1', 'schneider-electric-xb5avb3', 620, 410, { marking: 'Annunciator requested' });
  const terminal = (ref, x, y, position, marking) => device(ref, 'phoenix-contact-3209510', x, y,
    { terminalStrip: 'XT12', position, marking, comment: 'External annunciator supply boundary.' });
  const positive = terminal('X28', 430, 280, '1', 'External +24 V');
  const returnTerminal = terminal('X29', 840, 410, '2', 'External 0 V');
  const xt10Common = project.objects.find(object => object.ref === 'X24');
  const xt10Request = project.objects.find(object => object.ref === 'X25');
  const common = pin(xt10Common, '2');
  const request = pin(xt10Request, '2');
  const feed = fieldSupplyPotential;
  const switched = fieldRequestPotential;
  link('feed', feed, wire('common-send', annunciator.id, common, { x: 960, y: common.y }, feed),
    wire('feed-receive', fieldIndicator.id, { x: 225, y: 280 }, pin(positive, '1'), feed), 'X24', 'X28');
  link('request', switched, wire('request-send', annunciator.id, request, { x: 960, y: request.y }, switched),
    wire('request-receive', fieldIndicator.id, { x: 225, y: 410 }, pin(lamp, 'X1'), switched), 'X25', 'H1');
  wire('return', fieldIndicator.id, pin(lamp, 'X2'), pin(returnTerminal, '1'), 'External annunciator 0 V');
  notes([
    ['title', 108, 'H1 · EXTERNALLY POWERED ANNUNCIATOR'],
    ['feed-note', 230, 'XT12:1 feeds the K3 dry common on A2/020.'],
    ['command-note', 360, 'K3 normally open contact feeds H1. XT12:2 is the external return.'],
    ['scope', 510, 'The external supply, protection and cable are unassigned. No connection to the SITOP return is modeled.']
  ]);
});

author(branchIndicator, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H2', 'schneider-electric-xb5avb3', 550, 320, { marking: 'Branch A voltage present' });
  for (const [name, sourceId, sourceRef, terminal, potential, tapEndY, boundaryX] of [
    ['feed', 'a-positive-send', 'X1', 'X1', '+24 V DC', 187, 230],
    ['return', 'a-return-send', 'X3', 'X2', '0 V DC', 645, 880]
  ]) {
    const trunk = project.objects.find(object => object.id === sourceId);
    const tapX = 735;
    if (!trunk || trunk.y1 !== trunk.y2 || tapX <= trunk.x1 || tapX >= trunk.x2 || trunk.potential !== potential) {
      throw new Error('Branch A indicator tap no longer meets ' + sourceId);
    }
    const end = pin(lamp, terminal);
    const send = wire(name + '-send', trunk.sheetId, { x: tapX, y: trunk.y1 }, { x: tapX, y: tapEndY }, potential);
    const receive = wire(name + '-receive', branchIndicator.id, { x: boundaryX, y: end.y }, end, potential);
    link(name, 'Branch A H2 ' + potential, send, receive, sourceRef, lamp.ref);
  }
  notes([
    ['title', 108, 'H2 · BRANCH A VOLTAGE INDICATION'],
    ['feed-note', 225, 'H2 connects downstream of X1 and X3, in parallel with the Branch A load.'],
    ['scope', 430, 'H2 indicates voltage at its terminals. The schematic does not establish voltage at the field sensor.'],
    ['review', 475, 'Verify actual supply loading, protection and conductor sizing before installation.']
  ]);
});

const pressureCable = [
  { id: 'power', coreId: '1', ref: 'X42', pinNumber: '1', potential: '+24 V DC', marking: 'B3 supply', y: 280 },
  { id: 'signal', coreId: '2', ref: 'X43', pinNumber: '2', potential: 'B3 analog output', marking: 'B3 OUT2 to AI1', y: 350 },
  { id: 'return', coreId: '3', ref: 'X44', pinNumber: '3', potential: '0 V DC', marking: 'B3 return to 2M', y: 420 },
  { id: 'switch', coreId: '4', ref: 'X45', pinNumber: '4', potential: 'B3 switching output', marking: 'B3 OUT1 to XT18', y: 480 }
];
author(pressureTerminations, ({ device, notes }) => {
  for (const { ref, coreId, marking, y } of pressureCable) {
    device(ref, 'phoenix-contact-3209510', 560, y, { terminalStrip: 'XT17', position: coreId, marking });
  }
  notes([
    ['title', 108, 'XT17 · B3 FIELD CABLE TERMINATIONS'],
    ['feed', 205, 'XT17 receives Branch B power and routes the AI1 signal and reference through XT23.'],
    ['cable', 545, 'W-B3 carries L+, OUT2, L− and OUT1 to B3. OUT1 terminates at XT18 on A2/030.'],
    ['scope', 580, 'The schedule identifies the connected cores. Cable construction and routing remain unassigned.']
  ]);
});

author(pressureIsolation, ({ device, pin, wire, notes }) => {
  const disconnect = device('X59', 'phoenix-contact-3210156', 450, 330,
    { terminalStrip: 'XT24', position: '1', marking: 'B3 +24 V disconnect', knifePosition: 'closed' });
  const terminal = device('X60', 'phoenix-contact-3209510', 750, 330,
    { terminalStrip: 'XT24', position: '2', marking: 'B3 switched supply' });
  wire('switched-feed', pressureIsolation.id, pin(disconnect, '2'), pin(terminal, '1'), '+24 V DC');
  notes([
    ['title', 108, 'XT24 · B3 SENSOR SUPPLY DISCONNECT'],
    ['feed', 195, 'X59 opens the B3 +24 V feed. X60 provides downstream terminal access.'],
    ['scope', 465, 'The PLC signal and reference conductors remain connected. This drawing shows feed isolation only.']
  ]);
});

author(secondPressureSensor, ({ device, pin, wire, link, notes }) => {
  const sensor = device('B3', 'ifm-pn2070', 510, 325, {
    marking: 'Second pressure input', signalConfigurationNote: 'Illustrative connection assumes OUT2 configured for 0–10 V.'
  });
  const analogSheet = 'spare-analog-interface';
  const analogSignal = 'B3 analog output';
  project.sheets.find(sheet => sheet.id === analogSheet).name = 'XT9 B3 analog voltage input interface';
  const output = project.objects.find(object => object.id === 'x22');
  const reference = project.objects.find(object => object.id === 'x23');
  output.properties.marking = 'B3 OUT2 to AI1';
  output.properties.comment = 'B3 OUT2 through XT23 on A2/035 and XT17 on A2/029.';
  reference.properties.comment = 'B3 L− through XT23 and XT17 to the CPU 2M reference.';
  for (const id of ['xt9-ai1', 'ai1-to-xt9']) project.objects.find(object => object.id === id).potential = analogSignal;
  project.crossSheetConnections.find(item => item.id === 'xt9-ai1-link').name = analogSignal;
  for (const [suffix, text] of [
    ['title', 'XT9 · B3 ANALOG VOLTAGE INPUT'],
    ['scope', 'B3 uses XT9:1 for OUT2 and XT9:2 for L− via XT23 and XT17. Scaling is unassigned.'],
    ['mode', 'The modeled connection assumes voltage mode on B3 OUT2.']
  ]) project.objects.find(object => object.id === analogSheet + '-' + suffix).text = text;

  const supply = project.objects.find(object => object.id === 'b-positive-send');
  const tapX = 690;
  if (supply.y1 !== supply.y2 || tapX <= supply.x1 || tapX >= supply.x2) throw new Error('B3 supply tap no longer meets Branch B.');
  const power = wire('power-send', supply.sheetId, { x: tapX, y: supply.y1 }, { x: tapX, y: supply.y1 + 65 }, '+24 V DC');
  for (const { id, coreId, ref, pinNumber, potential, marking } of pressureCable) {
    const terminal = project.objects.find(object => object.id === pressureTerminations.id + '-' + ref.toLowerCase());
    const cablePin = pin(terminal, '2'), target = pin(sensor, pinNumber);
    if(id==='power'){
      const disconnect = project.objects.find(object => object.id === pressureIsolation.id + '-x59');
      const supplyTerminal = project.objects.find(object => object.id === pressureIsolation.id + '-x60');
      const incoming = pin(disconnect, '1'), outgoing = pin(supplyTerminal, '2');
      const input = pin(terminal, '1');
      const receive = wire('isolation-receive', pressureIsolation.id, { x: 205, y: incoming.y }, incoming, potential);
      const send = wire('isolation-send', pressureIsolation.id, outgoing, { x: 965, y: outgoing.y }, potential);
      const feed = wire(id + '-xt17-feed', pressureTerminations.id, { x: 210, y: input.y }, input, potential);
      link('isolation-input', 'Branch B +24 V to XT24', power, receive, 'X2', disconnect.ref);
      link(id, marking + ' through XT24', send, feed, supplyTerminal.ref, ref);
    }
    const cableSend = wire(id + '-cable-send', pressureTerminations.id, cablePin, { x: 890, y: cablePin.y }, potential);
    const signal = id === 'signal' || id === 'switch';
    const cableReceive = wire(id, secondPressureSensor.id, { x: signal ? 815 : 200, y: target.y }, target, potential);
    for (const segment of [cableSend, cableReceive]) Object.assign(segment, { cableId: 'W-B3', coreId });
    link(id + '-cable', 'W-B3:' + coreId + ' · ' + marking, cableSend, cableReceive, ref, 'B3', ['right', signal ? 'right' : 'left']);
  }
  notes([
    ['title', 108, 'B3 · SECOND PRESSURE INPUT TO AI1'],
    ['input', 218, 'B3 OUT2 routes through XT9:1 to CPU AI1. B2 retains its own AI0 signal.'],
    ['return-note', 440, 'B3 L− returns via XT9:2 to the shared 2M and 0 V reference.'],
    ['scope', 490, 'W-B3 terminates at XT17 on A2/029. OUT2 assumes voltage mode. OUT1 reaches K5 through XT18.']
  ]);
});

author(pressureAnalogAccess, ({ device, pin, wire, link, notes }) => {
  for (const [route, cabinetId, fieldRef, ref, position, y, marking, potential] of [
    ['signal', 'x22', 'X43', 'X57', '1', 285, 'B3 OUT2 to AI1', 'B3 analog output'],
    ['reference', 'x23', 'X44', 'X58', '2', 390, 'CPU 2M reference', '0 V DC']
  ]) {
    const cabinet = project.objects.find(object => object.id === cabinetId);
    const field = project.objects.find(object => object.id === pressureTerminations.id + '-' + fieldRef.toLowerCase());
    const terminal = device(ref, 'phoenix-contact-3209510', 590, y, { terminalStrip: 'XT23', position, marking });
    const cabinetPin = pin(cabinet, '1'), fieldPin = pin(field, '1');
    const cabinetWire = wire(route + '-xt9', cabinet.sheetId, cabinetPin, { x: 210, y: cabinetPin.y }, potential);
    const accessIn = wire(route + '-access-in', pressureAnalogAccess.id, { x: 205, y }, pin(terminal, '1'), potential);
    link(route + '-cabinet', marking + ' · XT9 to XT23', cabinetWire, accessIn, cabinet.ref, ref, ['left', 'left']);
    const accessOut = wire(route + '-access-out', pressureAnalogAccess.id, pin(terminal, '2'), { x: 970, y }, potential);
    const fieldWire = wire(route + '-xt17', field.sheetId, { x: 210, y: fieldPin.y }, fieldPin, potential);
    link(route + '-field', marking + ' · XT23 to XT17', accessOut, fieldWire, ref, field.ref);
  }
  notes([
    ['title', 108, 'XT23 · B3 ANALOG SIGNAL AND REFERENCE ACCESS'],
    ['signal', 195, 'XT23:1 carries B3 OUT2 to CPU AI1. XT23:2 carries the CPU 2M reference.'],
    ['scope', 465, 'The terminal strip provides access to the modeled voltage signal and reference. Scaling remains unassigned.']
  ]);
});

author(pressureStatus, ({ device, pin, wire, link, notes }) => {
  const signal = device('X46', 'phoenix-contact-3209510', 550, 280,
    { terminalStrip: 'XT18', position: '1', marking: 'B3 OUT1 boundary' });
  const reference = device('X47', 'phoenix-contact-3209510', 550, 385,
    { terminalStrip: 'XT18', position: '2', marking: 'B3 0 V reference' });
  const fieldTerminal = project.objects.find(object=>object.id===pressureTerminations.id+'-x45');
  const start = pin(fieldTerminal, '1'), end = pin(signal, '1');
  const statusPotential = pressureCable.find(core=>core.id==='switch').potential;
  link('switch', 'B3 OUT1 to XT18:1',
    wire('switch-send', pressureTerminations.id, start, { x: 215, y: start.y }, statusPotential),
    wire('switch-receive', pressureStatus.id, { x: 215, y: end.y }, end, statusPotential), fieldTerminal.ref, signal.ref, ['left', 'left']);
  const returnFeed = project.objects.find(object=>object.id===pressureAnalogAccess.id+'-reference-xt17');
  const tapX = 355, boundaryY = 645, returnPin = pin(reference, '1');
  if (returnFeed.y1 !== returnFeed.y2 || tapX <= returnFeed.x1 || tapX >= returnFeed.x2) throw new Error('XT18 return tap no longer meets XT17.');
  link('reference', 'B3 return to XT18:2',
    wire('return-send', pressureTerminations.id, { x: tapX, y: returnFeed.y1 }, { x: tapX, y: boundaryY }, '0 V DC'),
    wire('return-receive', pressureStatus.id, { x: 215, y: returnPin.y }, returnPin, '0 V DC'), 'X44', reference.ref);
  notes([
    ['title', 108, 'XT18 · B3 SWITCHING OUTPUT BOUNDARY'],
    ['signal', 205, 'XT18:1 brings OUT1 from W-B3 core 4 to K5 A1 on A2/031.'],
    ['reference', 465, 'XT18:2 provides the associated 0 V reference. AI1 stays on the separate OUT2 net.'],
    ['scope', 510, 'The relay interface assumes OUT1 sourcing mode. Switching parameters and sensing threshold remain unassigned.']
  ]);
});

author(pressureRelay, ({ device, pin, wire, link, notes }) => {
  const relay = device('K5', 'phoenix-contact-2966171', 480, 330, { marking: 'B3 pressure switching status' });
  const common = device('X48', 'phoenix-contact-3209510', 790, 330,
    { terminalStrip: 'XT19', position: '1', marking: 'Dry contact common' });
  const contact = device('X49', 'phoenix-contact-3209510', 790, 420,
    { terminalStrip: 'XT19', position: '2', marking: 'Dry normally open output' });
  for (const [key, sourceRef, terminal, potential] of [
    ['switch', 'X46', 'A1', 'B3 switching output'],
    ['return', 'X47', 'A2', '0 V DC']
  ]) {
    const source = project.objects.find(object => object.id === pressureStatus.id + '-' + sourceRef.toLowerCase());
    const start = pin(source, '2'), end = pin(relay, terminal);
    const send = wire(key + '-send', pressureStatus.id, start, { x: 850, y: start.y }, potential);
    const receive = wire(key + '-receive', pressureRelay.id, { x: 210, y: end.y }, end, potential);
    link(key, 'K5 coil ' + key, send, receive, sourceRef, relay.ref);
  }
  wire('common', pressureRelay.id, pin(relay, '11'), pin(common, '1'), 'K5 dry contact common');
  const no = pin(relay, '14'), output = pin(contact, '1');
  const turn = { x: 645, y: no.y }, drop = { x: 645, y: output.y };
  wire('no-pin', pressureRelay.id, no, turn, 'K5 dry normally open output');
  wire('no-drop', pressureRelay.id, turn, drop, 'K5 dry normally open output');
  wire('no-terminal', pressureRelay.id, drop, output, 'K5 dry normally open output');
  const idle = device('X54', 'phoenix-contact-3209510', 790, 305,
    { terminalStrip: 'XT19', position: '3', marking: 'Dry normally closed output' });
  wire('nc-terminal', pressureRelay.id, pin(relay, '12'), pin(idle, '1'), 'K5 dry normally closed output');
  notes([
    ['title', 108, 'XT19 · B3 PRESSURE STATUS RELAY'],
    ['configuration', 210, 'The circuit assumes B3 OUT1 is configured as a PNP sourcing output.'],
    ['terminal', 465, 'XT19 presents the dry common, normally open output and normally closed output.'],
    ['scope', 510, 'Verify voltage at K5 and actual loading. See A2/032 for the external indicator circuit.']
  ]);
});

author(pressureLamp, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H6', 'schneider-electric-xb5avb3', 620, 370, { marking: 'B3 pressure switch indication' });
  const supply = device('X50', 'phoenix-contact-3209510', 480, 245,
    { terminalStrip: 'XT20', position: '1', marking: 'External indicator +24 V' });
  const returnTerminal = device('X51', 'phoenix-contact-3209510', 850, 370,
    { terminalStrip: 'XT20', position: '2', marking: 'External indicator 0 V' });
  for (const [coreId, ref, potential, destination, pinNumber, boundaryX, direction] of [
    ['1', 'X48', 'K5 dry contact common', supply, '2', 900, 'right'],
    ['2', 'X49', 'K5 dry normally open output', lamp, 'X1', 210, 'left']
  ]) {
    const terminal = project.objects.find(object=>object.id===pressureRelay.id+'-'+ref.toLowerCase());
    const start = pin(terminal, '2'), end = pin(destination, pinNumber);
    const id = 'core-' + coreId;
    const send = wire(id + '-relay', pressureRelay.id, start, { x: 950, y: start.y }, potential);
    const receive = wire(id + '-indicator', pressureLamp.id, { x: boundaryX, y: end.y }, end, potential);
    for (const segment of [send, receive]) Object.assign(segment, { cableId: 'W-H6', coreId });
    link(id, 'W-H6:' + coreId + ' · ' + potential, send, receive, ref, destination.ref, ['right', direction]);
  }
  wire('lamp-return', pressureLamp.id, pin(lamp, 'X2'), pin(returnTerminal, '1'), 'H6 external indicator 0 V');
  notes([
    ['title', 108, 'XT20 · EXTERNALLY POWERED PRESSURE INDICATION'],
    ['common', 195, 'XT20:1 supplies K5 common over W-H6 core 1.'],
    ['output', 455, 'K5 normally open feeds H6 over core 2 when K5 is energized.'],
    ['scope', 510, 'XT20:2 returns to the external supply. The drawing leaves supply hardware and protection unassigned.']
  ]);
});

function authorSensorIsolation(sheet, { strip, sensorId, disconnectRef, terminalRef, linkId, sourceRef, receiveId, scope }) {
  author(sheet, ({ device, pin, wire, link, notes }) => {
    const sensor = project.objects.find(object => object.id === sensorId);
    const disconnect = device(disconnectRef, 'phoenix-contact-3210156', 450, 330,
      { terminalStrip: strip, position: '1', marking: sensor.ref + ' +24 V disconnect', knifePosition: 'closed' });
    const terminal = device(terminalRef, 'phoenix-contact-3209510', 750, 330,
      { terminalStrip: strip, position: '2', marking: sensor.ref + ' switched supply' });
    const potential = '+24 V DC';
    const incoming = pin(disconnect, '1'), outgoing = pin(terminal, '2');
    const sourceWire = wire('incoming', sheet.id, { x: 205, y: incoming.y }, incoming, potential);
    wire('switched-feed', sheet.id, pin(disconnect, '2'), pin(terminal, '1'), potential);
    const send = wire('outgoing', sheet.id, outgoing, { x: 965, y: outgoing.y }, potential);
    const oldLink = project.crossSheetConnections.find(item => item.id === linkId);
    const upstream = oldLink.endpoints[0];
    upstream.connector = { direction: 'right', targetSheetId: sheet.id, targetRef: disconnect.ref };
    oldLink.endpoints[1] = { sheetId: sheet.id, wireId: sourceWire.id,
      point: { x: sourceWire.x1, y: sourceWire.y1 },
      connector: { direction: 'left', targetSheetId: upstream.sheetId, targetRef: sourceRef } };
    const receive = project.objects.find(object => object.id === receiveId);
    receive.pinAttachments = { end: pin(sensor, '1').attachment };
    link('outgoing', strip + ' switched ' + sensor.ref + ' feed', send, receive, terminal.ref, sensor.ref);
    notes([
      ['title', 108, strip + ' · ' + sensor.ref + ' SENSOR SUPPLY DISCONNECT'],
      ['feed', 175, disconnectRef + ' opens the ' + sensor.ref + ' +24 V feed. ' + terminalRef + ' provides downstream terminal access.'],
      ['monitor', 465, scope]
    ]);
  });
}

authorSensorIsolation(pressureB2Isolation, { strip: 'XT25', sensorId: 'b2', disconnectRef: 'X61',
  terminalRef: 'X62', linkId: 'b-positive', sourceRef: 'X2', receiveId: 'b-positive-receive',
  scope: 'K4 monitors Branch B upstream of X61. B3 remains on its separate XT24 feed.' });
authorSensorIsolation(proximityIsolation, { strip: 'XT26', sensorId: 'b1', disconnectRef: 'X63',
  terminalRef: 'X64', linkId: 'a-positive-xt5', sourceRef: 'X13', receiveId: 'a-positive-receive',
  scope: 'H2 monitors Branch A upstream of X63. B1 signal and return stay connected.' });

function authorSignalIsolation(definition, { strip, disconnectRef, terminalRef, sensorId, sensorPin, sourceId, destinationId, destinationRef, connectionId, input, scope, signalRef = sensorId.toUpperCase(), terminateCable = false, destinationAtEnd = false }) {
  author(definition, ({ device, pin, wire, link, notes }) => {
    const sheet = definition.id;
    const disconnect = device(disconnectRef, 'phoenix-contact-3210156', 450, 330,
      { terminalStrip: strip, position: '1', marking: signalRef + ' output disconnect', knifePosition: 'closed' });
    const terminal = device(terminalRef, 'phoenix-contact-3209510', 750, 330,
      { terminalStrip: strip, position: '2', marking: input + ' side' });
    const sensor = project.objects.find(object => object.id === sensorId);
    const source = project.objects.find(object => object.id === sourceId);
    const destination = project.objects.find(object => object.id === destinationId);
    const potential = source.potential;
    const incoming = pin(disconnect, '1'), outgoing = pin(terminal, '2');
    const receive = wire('incoming', sheet, { x: 205, y: incoming.y }, incoming, potential);
    const send = wire('outgoing', sheet, outgoing, { x: 965, y: outgoing.y }, potential);
    if (terminateCable) {
      receive.cableId = destination.cableId;
      receive.coreId = destination.coreId;
      delete destination.cableId;
      delete destination.coreId;
    }
    wire('signal', sheet, pin(disconnect, '2'), pin(terminal, '1'), potential);
    if (sensorPin) (source.pinAttachments ??= {}).start = pin(sensor, sensorPin).attachment;
    const existing = project.crossSheetConnections.find(item => item.id === connectionId);
    existing.endpoints[0].connector = { ...existing.endpoints[0].connector, targetSheetId: sheet, targetRef: disconnect.ref };
    existing.endpoints[1] = { sheetId: sheet, wireId: receive.id,
      point: { x: receive.x1, y: receive.y1 },
      connector: { direction: 'left', targetSheetId: sensor.sheetId, targetRef: sensor.ref } };
    link('plc-input', strip + ' switched path to ' + input, send, destination, terminal.ref, destinationRef,
      ['right', destinationAtEnd ? 'right' : 'left'],
      destinationAtEnd ? { x: destination.x2, y: destination.y2 } : undefined);
    notes([
      ['title', 108, strip + ' · ' + signalRef + ' SIGNAL DISCONNECT'],
      ['signal', 175, disconnectRef + ' opens the ' + signalRef + ' output path to ' + input + '. ' + terminalRef + ' provides downstream access.'],
      ['scope', 465, scope]
    ]);
  });
}

authorSignalIsolation(proximitySignalIsolation, { strip: 'XT27', disconnectRef: 'X65', terminalRef: 'X66',
  sensorId: 'b1', sensorPin: '4', sourceId: 'b1-signal-send', destinationId: 'x15-field-in', destinationRef: 'X15',
  connectionId: 'plc-b1-di0', input: 'PLC DI a.0', scope: 'B1 supply and return stay connected. XT26 separately controls the +24 V feed.' });
authorSignalIsolation(pressureAnalogIsolation, { strip: 'XT28', disconnectRef: 'X67', terminalRef: 'X68',
  sensorId: 'b2', sensorPin: '2', sourceId: 'b2-signal-send', destinationId: 'x11-b2-analog-in', destinationRef: 'X11',
  connectionId: 'b2-analog-marshalling', input: 'PLC AI0', scope: 'B2 supply, return and OUT1 stay connected when X67 opens.' });
authorSignalIsolation(pressureSwitchIsolation, { strip: 'XT29', disconnectRef: 'X69', terminalRef: 'X70',
  sensorId: 'b2', sensorPin: '4', sourceId: 'b2-switch-send', destinationId: 'x12-b2-switch-in', destinationRef: 'X12',
  connectionId: 'b2-switch-marshalling', input: 'PLC DI a.6', scope: 'B2 supply, return and analog OUT2 stay connected when X69 opens.' });
authorSignalIsolation(pressureB3SwitchIsolation, { strip: 'XT30', disconnectRef: 'X71', terminalRef: 'X72',
  sensorId: pressureTerminations.id + '-x45', sensorPin: '1', signalRef: 'B3',
  sourceId: pressureStatus.id + '-switch-send', destinationId: pressureStatus.id + '-switch-receive', destinationRef: 'X46',
  connectionId: pressureStatus.id + '-switch', input: 'K5 A1', scope: 'B3 supply, return and OUT2 to AI1 stay connected when X71 opens.' });
authorSignalIsolation(pressureB3AnalogIsolation, { strip: 'XT31', disconnectRef: 'X73', terminalRef: 'X74',
  sensorId: pressureAnalogAccess.id + '-x57', sensorPin: '2', signalRef: 'B3 OUT2',
  sourceId: pressureAnalogAccess.id + '-signal-access-out', destinationId: pressureAnalogAccess.id + '-signal-xt17', destinationRef: 'X43',
  connectionId: pressureAnalogAccess.id + '-signal-field', input: 'XT17',
  scope: 'Opening X73 separates PLC AI1 from B3 OUT2. B3 supply, reference and OUT1 to K5 stay connected.' });
authorSignalIsolation(annunciatorIsolation, { strip: 'XT32', disconnectRef: 'X75', terminalRef: 'X76',
  sensorId: 'a1', signalRef: 'PLC Q0.2', sourceId: annunciator.id + '-q2-send',
  destinationId: annunciator.id + '-coil', destinationRef: 'K3', connectionId: annunciator.id + '-command',
  input: 'K3 A1', scope: 'Opening X75 separates the coil command. The coil return and external annunciator wiring stay connected.' });
authorSignalIsolation(starterCommandIsolation, { strip: 'XT33', disconnectRef: 'X77', terminalRef: 'X78',
  sensorId: 'a1', signalRef: 'PLC Q0.0', sourceId: 'q0-relay-send', destinationId: 'q0-relay-receive',
  destinationRef: 'K1', connectionId: 'plc-q0-relay', input: 'K1 A1',
  scope: 'Opening X77 separates the K1 coil command. The coil return and contactor circuit wiring stay connected.' });
authorSignalIsolation(remoteCommandIsolation, { strip: 'XT34', disconnectRef: 'X79', terminalRef: 'X80',
  sensorId: 'a1', signalRef: 'PLC Q0.1', sourceId: 'q1-relay-send', destinationId: 'q1-relay-receive',
  destinationRef: 'K2', connectionId: 'plc-q1-relay', input: 'K2 A1',
  scope: 'Opening X79 separates the K2 coil command. The coil return and dry status contacts stay wired.' });
authorSignalIsolation(contactorCoilIsolation, { strip: 'XT35', disconnectRef: 'X81', terminalRef: 'X82',
  sensorId: 'k1', sensorPin: '14', signalRef: 'K1 normally open', sourceId: 'km1-coil-send',
  destinationId: 'km1-coil-feed', destinationRef: 'KM1', connectionId: 'km1-coil', input: 'KM1 A1',
  scope: 'Opening X81 separates the KM1 coil feed. K1 command, KM1 return and feedback wiring stay connected.' });
authorSignalIsolation(contactorNoIsolation, { strip: 'XT36', disconnectRef: 'X83', terminalRef: 'X84',
  sensorId: 'km1', signalRef: 'KM1 NO feedback', sourceId: 'km1-feedback-send',
  destinationId: 'km1-di1', destinationRef: 'A1', connectionId: 'km1-feedback-link', input: 'PLC DI a.1',
  scope: 'Opening X83 separates the normally open feedback. The NC feedback and KM1 coil wiring stay connected.' });
authorSignalIsolation(contactorNcIsolation, { strip: 'XT37', disconnectRef: 'X85', terminalRef: 'X86',
  sensorId: 'km1', sensorPin: '22', signalRef: 'KM1 NC feedback', sourceId: 'km1-nc-send',
  destinationId: 'x6-feedback-receive', destinationRef: 'X6', connectionId: 'km1-nc-return-link', input: 'X6 and PLC DI a.4',
  scope: 'Opening X85 separates the normally closed feedback. The NO feedback and KM1 coil wiring stay connected.' });

authorSignalIsolation(k1FeedbackIsolation, { strip: 'XT38', disconnectRef: 'X87', terminalRef: 'X88',
  sensorId: 'k1', sensorPin: '12', signalRef: 'K1 NC feedback', sourceId: 'k1-nc-send',
  destinationId: 'x10-status-in', destinationRef: 'X10', connectionId: 'k1-nc-marshalling', input: 'X10 and PLC DI a.5',
  scope: 'K1 coil and KM1 wiring stay connected.' });
authorSignalIsolation(startIsolation, { strip: 'XT39', disconnectRef: 'X89', terminalRef: 'X90',
  sensorId: 's1', sensorPin: '14', signalRef: 'S1 start request', sourceId: 'start-request-send-signal',
  destinationId: 'start-request-receive-signal', destinationRef: 'A1', connectionId: 'start-request-signal', input: 'PLC DI a.2',
  scope: 'S1 supply and the S2 stop request stay connected.' });
authorSignalIsolation(stopIsolation, { strip: 'XT40', disconnectRef: 'X91', terminalRef: 'X92',
  sensorId: 's2', sensorPin: '22', signalRef: 'S2 stop request', sourceId: 'stop-request-send-signal',
  destinationId: 'stop-request-receive-signal', destinationRef: 'A1', connectionId: 'stop-request-signal', input: 'PLC DI a.3',
  scope: 'S2 supply and the S1 start request stay connected.' });

authorSignalIsolation(fieldIndicatorIsolation, { strip: 'XT41', disconnectRef: 'X93', terminalRef: 'X94',
  sensorId: annunciator.id + '-x25', sensorPin: '2', signalRef: 'K3 switched feed',
  sourceId: fieldIndicator.id + '-request-send', destinationId: fieldIndicator.id + '-request-receive',
  destinationRef: 'H1', connectionId: fieldIndicator.id + '-request', input: 'H1 X1',
  scope: 'Opening X93 separates the H1 switched feed. K3 command, coil return, and H1 return stay connected.' });

author(branchBMonitor, ({ device, pin, wire, link, notes }) => {
  const relay = device('K4', 'phoenix-contact-2966171', 475, 330, { marking: 'Branch B voltage present' });
  const tapX = 315;
  for (const [key, trunkId, potential, pinNumber, boundaryY, sourceRef] of [
    ['feed', pressureB2Isolation.id + '-incoming', '+24 V DC', 'A1', 235, 'X61'],
    ['return', 'b-return-receive', '0 V DC', 'A2', 430, 'B2']
  ]) {
    const trunk = project.objects.find(object => object.id === trunkId);
    if (!trunk || trunk.y1 !== trunk.y2 || tapX <= trunk.x1 || tapX >= trunk.x2 || trunk.potential !== potential) {
      throw new Error('Branch B monitor tap no longer meets ' + trunkId);
    }
    const send = wire(key + '-send', trunk.sheetId, { x: tapX, y: trunk.y1 }, { x: tapX, y: boundaryY }, potential);
    const end = pin(relay, pinNumber);
    const receive = wire(key + '-receive', branchBMonitor.id, { x: 190, y: end.y }, end, potential);
    link(key, 'Branch B K4 ' + potential, send, receive, sourceRef, relay.ref);
  }
  for (const [ref, position, pinNumber, y, marking] of [
    ['X30', '1', '11', 330, 'Dry contact common'],
    ['X31', '2', '12', 240, 'Normally closed'],
    ['X32', '3', '14', 420, 'Normally open']
  ]) {
    const terminal = device(ref, 'phoenix-contact-3209510', 785, y, { terminalStrip: 'XT13', position, marking });
    const start = pin(relay, pinNumber);
    const end = pin(terminal, '1');
    const net = 'K4 ' + marking;
    const id = 'contact-' + pinNumber;
    if (start.y === end.y) {
      wire(id, branchBMonitor.id, start, end, net);
    } else {
      const turn = { x: 625, y: start.y };
      const drop = { x: turn.x, y: end.y };
      wire(id + '-pin', branchBMonitor.id, start, turn, net);
      wire(id + '-bend', branchBMonitor.id, turn, drop, net);
      wire(id + '-terminal', branchBMonitor.id, drop, end, net);
    }
  }
  notes([
    ['title', 108, 'XT13 · BRANCH B VOLTAGE-PRESENT CONTACTS'],
    ['coil', 175, 'K4 monitors the Branch B supply upstream of the B2 disconnect.'],
    ['contacts', 485, 'XT13 presents dry COM, NC and NO terminals for external indication.'],
    ['scope', 525, 'K4 reports coil energization. See A2/026 for the independent supply and loss indicator.']
  ]);
});

const lossSignal = 'K4 Normally closed';
const presentSignal = 'K4 Normally open';
const indicatorReturn = 'Independent indicator 0 V';
author(branchBLossAlert, ({ device, pin, wire, link, notes }) => {
  const feed = device('X33', 'phoenix-contact-3209510', 430, 245,
    { terminalStrip: 'XT14', position: '1', marking: 'Independent +24 V' });
  device('X34', 'phoenix-contact-3209510', 850, 425,
    { terminalStrip: 'XT14', position: '2', marking: 'Independent 0 V' });
  const output = device('X35', 'phoenix-contact-3209510', 850, 345,
    { terminalStrip: 'XT14', position: '3', marking: 'Switched power to H3' });
  const presentOutput = device('X38', 'phoenix-contact-3209510', 850, 290,
    { terminalStrip: 'XT14', position: '4', marking: 'Switched power to H4' });
  const monitorTerminals = ['x30', 'x31', 'x32'].map(ref => project.objects.find(object => object.id === branchBMonitor.id + '-' + ref));
  for (const [key, marking, terminal, destination, destinationPin, boundaryX, direction] of [
    ['common', 'Dry contact common', monitorTerminals[0], feed, '2', 940, 'right'],
    ['nc', 'Normally closed', monitorTerminals[1], output, '1', 215, 'left'],
    ['no', 'Normally open', monitorTerminals[2], presentOutput, '1', 215, 'left']
  ]) {
    const start = pin(terminal, '2'), end = pin(destination, destinationPin);
    const potential = 'K4 ' + marking;
    const send = wire(key + '-send', branchBMonitor.id, start, { x: 940, y: start.y }, potential);
    const receive = wire(key + '-receive', branchBLossAlert.id, { x: boundaryX, y: end.y }, end, potential);
    link(key, 'Branch B loss alert · ' + marking, send, receive, terminal.ref, destination.ref, ['right', direction]);
  }
  notes([
    ['title', 108, 'XT14 · BRANCH B INDICATOR SUPPLY'],
    ['feed', 195, 'XT14:1 supplies K4 common from an independent 24 V DC source.'],
    ['signal', 465, 'XT14:3 and XT14:4 send K4 NC and NO power to the indicators on A2/027.'],
    ['scope', 505, 'XT14:2 returns to the independent source. The drawing leaves that source and its protection unassigned.']
  ]);
});

author(remoteLossIndicator, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H3', 'schneider-electric-xb5avb3', 620, 370, { marking: 'Branch B loss indication' });
  const fieldFeed = device('X36', 'phoenix-contact-3209510', 370, 370,
    { terminalStrip: 'XT15', position: '1', marking: 'Switched feed from K4 NC' });
  const fieldReturn = device('X37', 'phoenix-contact-3209510', 850, 370,
    { terminalStrip: 'XT15', position: '2', marking: 'Independent indicator 0 V' });
  const presentLamp = device('H4', 'schneider-electric-xb5avb3', 620, 270, { marking: 'Branch B relay energized' });
  const presentFeed = device('X39', 'phoenix-contact-3209510', 370, 270,
    { terminalStrip: 'XT15', position: '3', marking: 'Switched feed from K4 NO' });
  wire('lamp-feed', remoteLossIndicator.id, pin(fieldFeed, '2'), pin(lamp, 'X1'), lossSignal);
  wire('present-lamp-feed', remoteLossIndicator.id, pin(presentFeed, '2'), pin(presentLamp, 'X1'), presentSignal);
  const returnJunction = { x: 745, y: 370 };
  const returnBend = { x: 745, y: 270 };
  wire('lamp-return', remoteLossIndicator.id, pin(lamp, 'X2'), returnJunction, indicatorReturn);
  wire('present-lamp-return', remoteLossIndicator.id, pin(presentLamp, 'X2'), returnBend, indicatorReturn);
  wire('shared-return-drop', remoteLossIndicator.id, returnBend, returnJunction, indicatorReturn);
  wire('shared-return-terminal', remoteLossIndicator.id, returnJunction, pin(fieldReturn, '1'), indicatorReturn);
  for (const [coreId, potential, cabinetRef, terminal, pinNumber, boundaryX, direction] of [
    ['1', lossSignal, 'X35', fieldFeed, '1', 200, 'left'],
    ['2', indicatorReturn, 'X34', fieldReturn, '2', 1020, 'right'],
    ['3', presentSignal, 'X38', presentFeed, '1', 200, 'left']
  ]) {
    const cabinetTerminal = project.objects.find(object => object.id === branchBLossAlert.id + '-' + cabinetRef.toLowerCase());
    const start = pin(cabinetTerminal, '2'), end = pin(terminal, pinNumber);
    const id = 'core-' + coreId;
    const send = wire(id + '-send', branchBLossAlert.id, start, { x: 1020, y: start.y }, potential);
    const receive = wire(id + '-receive', remoteLossIndicator.id, { x: boundaryX, y: end.y }, end, potential);
    for (const segment of [send, receive]) Object.assign(segment, { cableId: 'W-H3', coreId });
    link(id, 'W-H3:' + coreId + ' · ' + potential, send, receive, cabinetRef, terminal.ref, ['right', direction]);
  }
  notes([
    ['title', 108, 'XT15 · REMOTE BRANCH B STATUS INDICATORS'],
    ['feed', 220, 'W-H3 carries K4 NC, independent return and K4 NO from cabinet strip XT14.'],
    ['function', 465, 'With independent power available, H3 indicates K4 de-energized and H4 indicates K4 energized.'],
    ['scope', 510, 'Cable construction, routing, and conductor sizing are unassigned.']
  ]);
});

author(indicatorSupplyTest, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H5', 'schneider-electric-xb5avb3', 615, 330, { marking: 'Independent supply present' });
  for (const [key, sourceRef, ref, position, marking, potential, lampPin, boundaryX, direction] of [
    ['feed', 'X33', 'X40', '1', 'Independent +24 V test point', 'K4 Dry contact common', 'X1', 200, 'left'],
    ['return', 'X34', 'X41', '2', 'Independent 0 V test point', indicatorReturn, 'X2', 1010, 'right']
  ]) {
    const input = direction === 'left';
    const cabinet = project.objects.find(object => object.id === branchBLossAlert.id + '-' + sourceRef.toLowerCase());
    const testPoint = device(ref, 'phoenix-contact-3209510', input ? 365 : 850, 330,
      { terminalStrip: 'XT16', position, marking });
    const source = pin(cabinet, '1'), entry = pin(testPoint, input ? '1' : '2');
    const send = wire(key + '-send', branchBLossAlert.id, source, { x: 215, y: source.y }, potential);
    const receive = wire(key + '-receive', indicatorSupplyTest.id, { x: boundaryX, y: entry.y }, entry, potential);
    link(key, 'XT16 independent supply ' + key, send, receive, sourceRef, ref, ['left', direction]);
    wire(key + '-lamp', indicatorSupplyTest.id, pin(testPoint, input ? '2' : '1'), pin(lamp, lampPin), potential);
  }
  notes([
    ['title', 108, 'XT16 · INDEPENDENT INDICATOR SUPPLY TEST ACCESS'],
    ['purpose', 210, 'H5 monitors the supply feeding K4 common ahead of the changeover contacts.'],
    ['test', 460, 'XT16:1 and XT16:2 provide local test access to the independent 24 V supply.'],
    ['scope', 500, 'H5 shows local supply indication. Test equipment, source protection and cable sizing remain unassigned.']
  ]);
});

author(pressureLampSupply, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H7', 'schneider-electric-xb5avb3', 620, 330,
    { marking: 'Pressure indicator supply present' });
  for (const [id, sourceRef, sourcePin, ref, position, marking, potential, lampPin, direction] of [
    ['feed', 'X50', '1', 'X52', '1', 'Indicator supply +24 V', 'K5 dry contact common', 'X1', 'left'],
    ['return', 'X51', '2', 'X53', '2', 'Indicator supply 0 V', 'H6 external indicator 0 V', 'X2', 'right']
  ]) {
    const left = direction === 'left';
    const source = project.objects.find(object => object.id === pressureLamp.id + '-' + sourceRef.toLowerCase());
    const terminal = device(ref, 'phoenix-contact-3209510', left ? 385 : 850, 330,
      { terminalStrip: 'XT21', position, marking });
    const start = pin(source, sourcePin), entry = pin(terminal, left ? '1' : '2');
    const boundaryX = left ? 205 : 1020;
    const send = wire(id + '-send', pressureLamp.id, start, { x: boundaryX, y: start.y }, potential);
    const receive = wire(id + '-receive', pressureLampSupply.id, { x: boundaryX, y: entry.y }, entry, potential);
    link(id, 'H7 indicator supply ' + id, send, receive, sourceRef, ref, [direction, direction]);
    wire(id + '-lamp', pressureLampSupply.id, pin(terminal, left ? '2' : '1'), pin(lamp, lampPin), potential);
  }
  notes([
    ['title', 108, 'XT21 · B3 PRESSURE INDICATOR SUPPLY MONITOR'],
    ['feed', 195, 'H7 monitors the external 24 V supply at XT20 ahead of the K5 pressure-status contact.'],
    ['function', 455, 'H7 shows supply presence. H6 separately indicates the switched pressure-status circuit.'],
    ['scope', 510, 'External source, circuit protection and installed wiring details remain unassigned.']
  ]);
});

author(pressureIdleLamp, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H8', 'schneider-electric-xb5avb3', 620, 330,
    { marking: 'K5 de-energized' });
  const feed = device('X55', 'phoenix-contact-3209510', 385, 330,
    { terminalStrip: 'XT22', position: '1', marking: 'K5 normally closed feed' });
  const ret = device('X56', 'phoenix-contact-3209510', 850, 330,
    { terminalStrip: 'XT22', position: '2', marking: 'External indicator 0 V' });
  const contact = project.objects.find(object => object.id === pressureRelay.id + '-x54');
  const start = pin(contact, '2');
  const switched = 'K5 dry normally closed output';
  const common = 'H6 external indicator 0 V';
  const feedSend = wire('feed-send', pressureRelay.id, start, { x: 950, y: start.y }, switched);
  const feedReceive = wire('feed-receive', pressureIdleLamp.id, { x: 205, y: 330 }, pin(feed, '1'), switched);
  link('feed', 'K5 normally closed feed to H8', feedSend, feedReceive, 'X54', feed.ref);
  wire('feed-lamp', pressureIdleLamp.id, pin(feed, '2'), pin(lamp, 'X1'), switched);
  const trunk = project.objects.find(object => object.id === pressureLampSupply.id + '-return-receive');
  const tapX = 950;
  if (trunk.y1 !== trunk.y2 || tapX <= trunk.x2 || tapX >= trunk.x1) throw new Error('H8 return tap misses the XT21 return');
  const returnSend = wire('return-send', pressureLampSupply.id, { x: tapX, y: trunk.y1 }, { x: tapX, y: 400 }, common);
  const returnReceive = wire('return-receive', pressureIdleLamp.id, { x: 1020, y: 330 }, pin(ret, '2'), common);
  link('return', 'H8 return to XT21', returnSend, returnReceive, 'X53', ret.ref, ['right', 'right']);
  wire('return-lamp', pressureIdleLamp.id, pin(lamp, 'X2'), pin(ret, '1'), common);
  notes([
    ['title', 108, 'XT22 · K5 DE-ENERGIZED INDICATOR'],
    ['feed', 195, 'K5 contact 11–12 supplies H8 when the coil is de-energized and the external supply is present.'],
    ['scope', 460, 'H8 shows relay state. H7 indicates external supply presence on A2/033.']
  ]);
});

authorSignalIsolation(indicatorSupplyIsolation, { strip: 'XT42', disconnectRef: 'X95', terminalRef: 'X96',
  sensorId: pressureLamp.id + '-x50', sensorPin: '1', signalRef: 'H7 monitor feed',
  sourceId: pressureLampSupply.id + '-feed-send', destinationId: pressureLampSupply.id + '-feed-receive',
  destinationRef: 'X52', connectionId: pressureLampSupply.id + '-feed', input: 'H7 X1',
  scope: 'Opening X95 separates the H7 monitor. K5 common and both pressure status lamp feeds stay wired.' });
authorSignalIsolation(indicatorIdleIsolation, { strip: 'XT43', disconnectRef: 'X97', terminalRef: 'X98',
  sensorId: pressureRelay.id + '-x54', sensorPin: '2', signalRef: 'H8 switched feed',
  sourceId: pressureIdleLamp.id + '-feed-send', destinationId: pressureIdleLamp.id + '-feed-receive',
  destinationRef: 'X55', connectionId: pressureIdleLamp.id + '-feed', input: 'H8 X1',
  scope: 'Opening X97 separates H8. The independent H7 monitor and the H6 switched feed stay wired.' });

authorSignalIsolation(pressureLampIsolation, { strip: 'XT44', disconnectRef: 'X99', terminalRef: 'X100',
  sensorId: pressureRelay.id + '-x49', sensorPin: '2', signalRef: 'H6 switched feed',
  sourceId: pressureLamp.id + '-core-2-relay', destinationId: pressureLamp.id + '-core-2-indicator',
  destinationRef: 'H6', connectionId: pressureLamp.id + '-core-2', input: 'H6 X1', terminateCable: true,
  scope: 'W-H6 core 2 terminates at X99. Opening X99 separates H6 while H7, H8 and the shared return stay wired.' });

authorSignalIsolation(h3FeedIsolation, { strip: 'XT45', disconnectRef: 'X101', terminalRef: 'X102',
  sensorId: branchBLossAlert.id + '-x35', sensorPin: '2', signalRef: 'H3 switched feed',
  sourceId: remoteLossIndicator.id + '-core-1-send', destinationId: remoteLossIndicator.id + '-core-1-receive',
  destinationRef: 'X36', connectionId: remoteLossIndicator.id + '-core-1', input: 'H3 X1', terminateCable: true,
  scope: 'W-H3 core 1 terminates at X101. Opening the disconnect separates H3 while the shared return stays wired.' });
authorSignalIsolation(h4FeedIsolation, { strip: 'XT46', disconnectRef: 'X103', terminalRef: 'X104',
  sensorId: branchBLossAlert.id + '-x38', sensorPin: '2', signalRef: 'H4 switched feed',
  sourceId: remoteLossIndicator.id + '-core-3-send', destinationId: remoteLossIndicator.id + '-core-3-receive',
  destinationRef: 'X39', connectionId: remoteLossIndicator.id + '-core-3', input: 'H4 X1', terminateCable: true,
  scope: 'W-H3 core 3 terminates at X103. Opening the disconnect separates H4 while the shared return stays wired.' });

authorSignalIsolation(h1SupplyIsolation, { strip: 'XT47', disconnectRef: 'X105', terminalRef: 'X106',
  sensorId: annunciator.id + '-x24', sensorPin: '2', signalRef: 'H1 external supply',
  sourceId: fieldIndicator.id + '-common-send', destinationId: fieldIndicator.id + '-feed-receive',
  destinationRef: 'X28', connectionId: fieldIndicator.id + '-feed', input: 'XT12',
  scope: 'Opening X105 separates the external supply from K3 common. The command and indicator return stay wired.' });
authorSignalIsolation(k4SupplyIsolation, { strip: 'XT48', disconnectRef: 'X107', terminalRef: 'X108',
  sensorId: branchBMonitor.id + '-x30', sensorPin: '2', signalRef: 'K4 indicator supply',
  sourceId: branchBLossAlert.id + '-common-send', destinationId: branchBLossAlert.id + '-common-receive',
  destinationRef: 'X33', connectionId: branchBLossAlert.id + '-common', input: 'XT14',
  scope: 'Opening X107 separates K4 common from the independent indicator supply. H5 still monitors that supply upstream.' });

authorSignalIsolation(k5SupplyIsolation, { strip: 'XT49', disconnectRef: 'X109', terminalRef: 'X110',
  sensorId: pressureRelay.id + '-x48', sensorPin: '2', signalRef: 'K5 indicator supply',
  sourceId: pressureLamp.id + '-core-1-relay', destinationId: pressureLamp.id + '-core-1-indicator',
  destinationRef: 'X50', connectionId: pressureLamp.id + '-core-1', input: 'XT20', terminateCable: true,
  scope: 'W-H6 core 1 terminates at X109. H7 stays on the external supply side when X109 opens.' });
authorSignalIsolation(h5FeedIsolation, { strip: 'XT50', disconnectRef: 'X111', terminalRef: 'X112',
  sensorId: branchBLossAlert.id + '-x33', sensorPin: '1', signalRef: 'H5 monitor feed',
  sourceId: indicatorSupplyTest.id + '-feed-send', destinationId: indicatorSupplyTest.id + '-feed-receive',
  destinationRef: 'X40', connectionId: indicatorSupplyTest.id + '-feed', input: 'H5 X1',
  scope: 'Opening X111 separates the H5 supply monitor while K4 common and the shared return stay wired.' });

authorSignalIsolation(h2FeedIsolation, { strip: 'XT51', disconnectRef: 'X113', terminalRef: 'X114',
  sensorId: 'x1', signalRef: 'H2 Branch A feed', sourceId: branchIndicator.id + '-feed-send',
  destinationId: branchIndicator.id + '-feed-receive', destinationRef: 'H2', connectionId: branchIndicator.id + '-feed',
  input: 'H2 X1', scope: 'Opening X113 separates H2 from the Branch A supply. B1 supply and the H2 return stay wired.' });
authorSignalIsolation(k4CoilIsolation, { strip: 'XT52', disconnectRef: 'X115', terminalRef: 'X116',
  sensorId: pressureB2Isolation.id + '-x61', signalRef: 'K4 Branch B feed', sourceId: branchBMonitor.id + '-feed-send',
  destinationId: branchBMonitor.id + '-feed-receive', destinationRef: 'K4', connectionId: branchBMonitor.id + '-feed',
  input: 'K4 A1', scope: 'Opening X115 separates the K4 monitor coil from Branch B. B2 and B3 supplies stay wired.' });

authorSignalIsolation(cpuSupplyIsolation, { strip: 'XT53', disconnectRef: 'X117', terminalRef: 'X118',
  sensorId: 'ps1', signalRef: 'CPU logic supply', sourceId: 'cpu-feed-send', destinationId: 'cpu-feed',
  destinationRef: 'A1', connectionId: 'plc-feed', input: 'A1 X10:1',
  scope: 'Opening X117 separates CPU L+. Output-group 3L+ and all return wiring stay connected.' });
authorSignalIsolation(outputSupplyIsolation, { strip: 'XT54', disconnectRef: 'X119', terminalRef: 'X120',
  sensorId: 'ps1', signalRef: 'CPU output supply', sourceId: 'plc-1l-send', destinationId: 'plc-1l-receive',
  destinationRef: 'A1', connectionId: 'plc-1l', input: 'A1 X12:1', destinationAtEnd: true,
  scope: 'Opening X119 separates 3L+ from the supply. CPU L+ and all return wiring stay connected.' });

authorSignalIsolation(branchAFieldIsolation, { strip: 'XT55', disconnectRef: 'X121', terminalRef: 'X122',
  sensorId: 'x1', signalRef: 'Branch A field feed', sourceId: 'a-positive-send', destinationId: 'x13-field-in',
  destinationRef: 'X13', connectionId: 'a-positive', input: 'XT5 X13',
  scope: 'Opening X121 separates the B1 field feed. The H2 cabinet monitor stays on the supply side.' });
authorSignalIsolation(branchBFieldIsolation, { strip: 'XT56', disconnectRef: 'X123', terminalRef: 'X124',
  sensorId: 'x2', signalRef: 'Branch B field feed', sourceId: 'b-positive-send',
  destinationId: pressureB2Isolation.id + '-incoming', destinationRef: 'X61', connectionId: 'b-positive', input: 'XT25 X61',
  scope: 'Opening X123 separates B2 and K4. The separately tapped B3 supply stays connected.' });

authorSignalIsolation(distributionIsolation, { strip: 'XT57', disconnectRef: 'X125', terminalRef: 'X126',
  sensorId: 'ps1', signalRef: 'Distribution bus feed', sourceId: 'positive-supply', destinationId: 'positive-trunk',
  destinationRef: 'X1', connectionId: 'dc-positive', input: 'DC distribution bus',
  scope: 'Opening X125 separates the field distribution bus. Direct PS1 feeds to the CPU stay connected.' });

author(distributionMonitor, ({ device, pin, wire, link, notes }) => {
  const lamp = device('H9', 'schneider-electric-xb5avb3', 620, 330, { marking: 'Switched DC bus present' });
  for (const [id, trunkId, ref, position, x, edge, lampPin, sourceRef, direction] of [
    ['feed', 'positive-trunk', 'X127', '1', 385, 205, 'X1', 'X1', 'left'],
    ['return', 'return-trunk', 'X128', '2', 850, 1020, 'X2', 'X3', 'right']
  ]) {
    const trunk = project.objects.find(object => object.id === trunkId);
    const terminal = device(ref, 'phoenix-contact-3209510', x, 330,
      { terminalStrip: 'XT58', position, marking: id === 'feed' ? 'Switched bus +24 V' : 'Distribution 0 V' });
    const left = direction === 'left', tapX = 300;
    if (trunk.y1 !== trunk.y2 || tapX <= trunk.x1 || tapX >= trunk.x2) throw new Error('H9 monitor tap misses ' + trunkId);
    const tap = { x: tapX, y: trunk.y1 };
    const send = wire(id + '-send', trunk.sheetId, tap, { x: tap.x, y: tap.y + (left ? -65 : 65) }, trunk.potential);
    const entry = pin(terminal, left ? '1' : '2');
    const receive = wire(id + '-receive', distributionMonitor.id, { x: edge, y: entry.y }, entry, trunk.potential);
    link(id, 'H9 distribution monitor ' + id, send, receive, sourceRef, terminal.ref, ['right', direction]);
    wire(id + '-lamp', distributionMonitor.id, pin(terminal, left ? '2' : '1'), pin(lamp, lampPin), trunk.potential);
  }
  notes([
    ['title', 108, 'XT58 · SWITCHED DISTRIBUTION BUS INDICATION'],
    ['scope', 190, 'H9 indicates voltage at the downstream bus after X125. The CPU has separate feeds from PS1.'],
    ['return', 460, 'X128 connects H9 to the distribution 0 V return.']
  ]);
});

const ioReport = engine.plcIoList(project);
if (!ioReport.valid) throw new Error(ioReport.errors.join(' '));
for (const schedule of ioSchedules) {
  const channels = ioReport.rows.filter(row => row.type === schedule.channelType);
  author(schedule, ({ notes }) => {
    const table = [
      ['title', 108, schedule.name.toUpperCase()],
      ['revision', 150, 'SITOP revision ' + project.revision + ' · Hardware terminals and modeled connections'],
      ['heading', 201, 'Terminal and channel | Connected pin references']
    ];
    channels.forEach((channel, index) => {
      const y = 230 + 52 * index;
      table.push([channel.terminal + '-channel', y, channel.ref + ' ' + channel.terminal + ' · ' + channel.channel]);
      const refs = channel.connectedPins.length ? channel.connectedPins : ['Unassigned'];
      let line = '', lineNumber = 0;
      for (const ref of refs) {
        const next = line ? line + ' · ' + ref : ref;
        if (next.length > 95 && line) {
          table.push([channel.terminal + '-pins-' + lineNumber, y + 17 + 15 * lineNumber, line]);
          lineNumber++;
          line = ref;
        } else line = next;
      }
      table.push([channel.terminal + '-pins-' + lineNumber, y + 17 + 15 * lineNumber, line]);
    });
    notes(table);
  });
}

const wireReport = engine.wireList(project);
if (!wireReport.valid) throw new Error(wireReport.errors.join(' '));
const numbersBySheet = new Map(project.sheets.map(sheet => [sheet.id, sheet.number]));
for (const schedule of cableSchedules) {
  const rows = wireReport.rows.filter(row => row.cableId === schedule.cableId)
    .sort((a, b) => a.coreId.localeCompare(b.coreId) || a.sheetId.localeCompare(b.sheetId) || a.wireId.localeCompare(b.wireId));
  if (!rows.length) throw new Error('Missing wires for ' + schedule.cableId);
  author(schedule, ({ notes }) => {
    const table = [
      ['title', 108, schedule.name.toUpperCase()],
      ['revision', 150, 'SITOP revision ' + project.revision + ' · Modeled cable assignments'],
      ['heading', 201, 'Core | Drawing | Potential and wire segment']
    ];
    rows.forEach((row, index) => {
      const y = 230 + 45 * index;
      table.push([row.wireId + '-core', y, 'Core ' + row.coreId + ' · ' + numbersBySheet.get(row.sheetId) + ' · ' + row.potential]);
      table.push([row.wireId + '-segment', y + 17, row.wireId]);
      const pins = [...new Set([...row.startPinRefs, ...row.endPinRefs])];
      if (pins.length) table.push([row.wireId + '-terminals', y + 32, 'Terminals · ' + pins.join(' · ')]);
    });
    notes(table);
  });
}

const terminalReport = engine.terminalList(project);
if (!terminalReport.valid) throw new Error(terminalReport.errors.join(' '));
for (const schedule of terminalSchedules) {
  const rows = terminalReport.rows.filter(row => {
    const strip = /^XT(\d+)$/.exec(row.strip);
    return strip && Number(strip[1]) >= schedule.firstStrip && Number(strip[1]) <= schedule.lastStrip;
  }).sort((a, b) => Number(a.strip.slice(2)) - Number(b.strip.slice(2))
    || Number(a.position) - Number(b.position) || a.ref.localeCompare(b.ref) || a.pin.localeCompare(b.pin));
  if (!rows.length) throw new Error('Missing terminals for ' + schedule.name);
  author(schedule, ({ notes }) => notes([
    ['title', 108, schedule.name.toUpperCase()],
    ['revision', 150, 'SITOP revision ' + project.revision + ' · Terminal pins and modeled nets']
  ]));
  const columns = [110, 310, 510, 860];
  const heading = ['Strip / position / pin', 'Drawing and part number', 'Terminal marking', 'Model net'];
  const table = [heading, ...rows.map(row => [
    row.strip + ':' + row.position + ' · ' + row.ref + ':' + row.pin,
    row.sheet + ' · ' + row.partNumber,
    row.marking || '—',
    row.netId || 'Unassigned'
  ])];
  table.forEach((cells, row) => cells.forEach((text, column) => {
    const id = row ? rows[row - 1].ref + '-' + rows[row - 1].pin : 'heading';
    project.objects.push({ id: schedule.id + '-' + id + '-' + column, sheetId: schedule.id,
      kind: 'text', x: columns[column], y: 205 + row * 18, fontSize: 11, text });
  }));
}

const analysis = engine.analyzeProject(project);
const errors = (analysis.findings || []).filter(finding => finding.severity === 'error');
if (!analysis.valid || analysis.openEndpointCount || analysis.geometryErrorCount || errors.length) {
  throw new Error(JSON.stringify({ errors: analysis.errors, findings: errors, open: analysis.openEndpointCount }));
}
const drawingIndex = project.sheets.slice().sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }));
for (const [index, schedule] of releaseSchedules.slice(0, 3).entries()) {
  const drawings = drawingIndex.slice(index * 34, (index + 1) * 34);
  author(schedule, ({ notes }) => notes([
    ['title', 108, schedule.name.toUpperCase()],
    ['revision', 145, 'SITOP revision ' + project.revision + ' · ' + drawingIndex.length + ' authored drawings'],
    ...drawings.map((sheet, row) => [sheet.id, 175 + row * 15, sheet.number + ' · ' + sheet.name])
  ]));
}

const parts = engine.billOfMaterials(project.objects);
if (!parts.valid) throw new Error(parts.errors.join(' '));
author(releaseSchedules[3], ({ notes }) => notes([
  ['title', 108, 'MODELED PARTS LIST'],
  ['heading', 150, 'Quantity · Manufacturer and part number · Model'],
  ...parts.rows.map((part, row) => [part.componentId, 185 + row * 28,
    part.quantity + ' × ' + part.manufacturer + ' ' + part.partNumber + ' · ' + part.model])
]));

const disconnects = project.objects.filter(object => object.properties?.knifePosition === 'closed')
  .sort((a, b) => a.ref.localeCompare(b.ref, 'en', { numeric: true }));
function terminalNet(report, object, pinNumber) {
  return report.globalNets.find(net => net.pins.some(pin => pin.sheetId === object.sheetId && pin.ref === object.ref && pin.number === pinNumber));
}
for (const [index, schedule] of releaseSchedules.slice(4).entries()) {
  const rows = disconnects.slice(index * 12, (index + 1) * 12);
  author(schedule, ({ notes }) => {
    const table = [
      ['title', 108, schedule.name.toUpperCase()],
      ['scope', 150, 'One knife opened at a time. Pin counts include the disconnect terminal itself.']
    ];
    rows.forEach((device, row) => {
      const openProject = { ...project, objects: project.objects.map(object => object !== device ? object :
        { ...device, properties: { ...device.properties, knifePosition: 'open' } }) };
      const opened = engine.analyzeProject(openProject);
      const closed = terminalNet(analysis, device, '1');
      const side1 = terminalNet(opened, device, '1'), side2 = terminalNet(opened, device, '2');
      if (!opened.valid || !closed || closed !== terminalNet(analysis, device, '2') || !side1 || !side2 || side1 === side2) {
        throw new Error('Disconnect verification failed for ' + device.ref);
      }
      const y = 192 + row * 36;
      table.push([device.ref + '-route', y, numbersBySheet.get(device.sheetId) + ' · ' + device.ref + ' · ' + device.properties.marking]);
      table.push([device.ref + '-result', y + 15, 'Closed: ' + closed.pins.length + ' pins · Open: terminal 1 has ' +
        side1.pins.length + ' pins, terminal 2 has ' + side2.pins.length + ' pins']);
    });
    notes(table);
  });
}

if (process.argv.includes('--write')) {
  fs.writeFileSync(file, JSON.stringify(project, null, 2) + '\n');
} else if (!isDeepStrictEqual(project, source)) {
  throw new Error('SITOP authored sheets are out of date. Run node scripts/author-sitop-sheets.js --write.');
}
