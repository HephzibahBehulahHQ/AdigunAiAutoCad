'use strict';

const fs = require('node:fs');
const path = require('node:path');
require('../cad-engine.js');
const engine = globalThis.AdigunCADEngine;
const file = path.join(__dirname, '../examples/real-projects/water-treatment-dosing.adigun.json');

const cabinet = 'dosing-controller';
const sensing = 'dosing-pressure-monitoring';
const command = 'dosing-enable-interface';
const ready = 'dosing-ready-feedback';
const running = 'dosing-running-feedback';
const fault = 'dosing-fault-feedback';
const power = 'dosing-control-supply';
const earth = 'dosing-protective-earth';
const available = 'dosing-chemical-available';
const stop = 'dosing-operational-stop';
const alarm = 'dosing-alarm-interface';
const service = 'dosing-filter-service-interface';
const indication = 'dosing-local-status-indication';
const inletIsolation = 'dosing-inlet-pressure-isolation';
const outletIsolation = 'dosing-outlet-pressure-isolation';
const sensorSupplyIsolation = 'dosing-transmitter-supply-isolation';
const enableIsolation = 'dosing-enable-command-isolation';
const alarmIsolation = 'dosing-alarm-command-isolation';
const serviceIsolation = 'dosing-service-command-isolation';
const tankHigh = 'dosing-tank-high-input';
const serviceComplete = 'dosing-filter-service-complete';
const leakInput = 'dosing-cabinet-leak-input';
const localAlarm = 'dosing-local-alarm-indication';
const remoteReset = 'dosing-remote-reset-interface';
const resetIsolation = 'dosing-reset-command-isolation';
const inletTest = 'dosing-inlet-pressure-test';
const outletTest = 'dosing-outlet-pressure-test';
const ioSchedules = [
  { id: 'dosing-digital-input-schedule', number: 'A4/001', name: 'Dosing digital input schedule', projectSectionId: 'A4' },
  { id: 'dosing-digital-output-schedule', number: 'A4/002', name: 'Dosing digital output schedule', projectSectionId: 'A4' },
  { id: 'dosing-analog-input-schedule', number: 'A4/003', name: 'Dosing analog input schedule', projectSectionId: 'A4' }
];
const project = {
  product: 'AdigunAiAutoCad', project: 'Water-treatment dosing and pressure monitoring', revision: '1.24',
  description: 'Two independent filter pressure inputs and an isolated dosing-enable contact interface.',
  activeSheet: cabinet,
  sheets: [
    { id: cabinet, number: 'A2/001', name: 'PLC supply, analog inputs and dosing output', projectSectionId: 'A2' },
    { id: sensing, number: 'A2/002', name: 'Filter inlet and outlet pressure transmitters', projectSectionId: 'A2' },
    { id: command, number: 'A2/003', name: 'Isolated chemical dosing enable contact', projectSectionId: 'A2' },
    { id: ready, number: 'A2/004', name: 'External dosing controller ready contact', projectSectionId: 'A2' },
    { id: running, number: 'A2/005', name: 'External dosing controller running contact', projectSectionId: 'A2' },
    { id: fault, number: 'A2/006', name: 'External dosing controller fault contact', projectSectionId: 'A2' },
    { id: power, number: 'A2/007', name: 'PS1 control supply and AC inlet', projectSectionId: 'A2' },
    { id: earth, number: 'A2/008', name: 'Cabinet and dosing enclosure PE terminals', projectSectionId: 'A2' },
    { id: available, number: 'A2/009', name: 'Chemical supply available contact', projectSectionId: 'A2' },
    { id: stop, number: 'A2/010', name: 'Dosing operational stop request', projectSectionId: 'A2' },
    { id: alarm, number: 'A2/011', name: 'Isolated dosing alarm contact', projectSectionId: 'A2' },
    { id: service, number: 'A2/012', name: 'Isolated filter service request contact', projectSectionId: 'A2' },
    { id: indication, number: 'A2/013', name: 'Local dosing status indication', projectSectionId: 'A2' },
    { id: inletIsolation, number: 'A2/014', name: 'Filter inlet analog signal disconnect', projectSectionId: 'A2' },
    { id: outletIsolation, number: 'A2/015', name: 'Filter outlet analog signal disconnect', projectSectionId: 'A2' },
    { id: sensorSupplyIsolation, number: 'A2/016', name: 'Pressure transmitter supply disconnect', projectSectionId: 'A2' },
    { id: enableIsolation, number: 'A2/017', name: 'Dosing-enable command disconnect', projectSectionId: 'A2' },
    { id: alarmIsolation, number: 'A2/018', name: 'Dosing alarm command disconnect', projectSectionId: 'A2' },
    { id: serviceIsolation, number: 'A2/019', name: 'Filter-service command disconnect', projectSectionId: 'A2' },
    { id: tankHigh, number: 'A2/020', name: 'Dosing tank high-level status contact', projectSectionId: 'A2' },
    { id: serviceComplete, number: 'A2/021', name: 'Filter service completion contact', projectSectionId: 'A2' },
    { id: leakInput, number: 'A2/022', name: 'Dosing cabinet leak status contact', projectSectionId: 'A2' },
    { id: localAlarm, number: 'A2/023', name: 'Local dosing alarm indication', projectSectionId: 'A2' },
    { id: remoteReset, number: 'A2/024', name: 'Isolated dosing reset request contact', projectSectionId: 'A2' },
    { id: resetIsolation, number: 'A2/025', name: 'Dosing reset command disconnect', projectSectionId: 'A2' },
    { id: inletTest, number: 'A2/026', name: 'Filter inlet analog voltage test terminals', projectSectionId: 'A2' },
    { id: outletTest, number: 'A2/027', name: 'Filter outlet analog voltage test terminals', projectSectionId: 'A2' },
  ],
  objects: [], crossSheetConnections: []
};

function device(sheetId, ref, part, x, y, properties = {}) {
  const object = engine.createInstance(part, x, y, ref);
  Object.assign(object, { id: ref.toLowerCase(), sheetId });
  Object.assign(object.properties, properties);
  project.objects.push(object);
  return object;
}

function terminal(sheetId, ref, x, y, terminalStrip, position, marking) {
  return device(sheetId, ref, 'phoenix-contact-3209510', x, y, { terminalStrip, position, marking });
}

function pin(object, number) {
  const anchor = engine.worldPins(object).find(point => point.number === number);
  if (!anchor) throw new Error('Missing terminal ' + object.ref + ':' + number);
  return { x: anchor.x, y: anchor.y, attachment: { instanceId: object.id, pinId: anchor.id } };
}

function wire(sheetId, id, potential, start, end, bends) {
  const stroke = potential === '+24 V DC' ? '#b42318' : potential === '0 V' ? '#164eac' : '#38734b';
  const segment = { id, sheetId, kind: 'wire', potential, stroke, strokeWidth: 1.5,
    x: start.x, y: start.y, x1: start.x, y1: start.y, x2: end.x, y2: end.y };
  if (bends) segment.bends = bends;
  if (start.attachment || end.attachment) {
    segment.pinAttachments = { start: start.attachment || null, end: end.attachment || null };
  }
  project.objects.push(segment);
  return segment;
}

function port(sheetId, ref, connection, x, y, direction, bends) {
  return { sheetId, ref, connection, edge: { x, y }, direction, bends };
}

function connect(id, potential, cabinetPort, fieldPort, cable) {
  const endpoints = [cabinetPort, fieldPort].map((source, index) => {
    const target = index === 0 ? fieldPort : cabinetPort;
    const wireId = id + (index === 0 ? '-cabinet' : '-field');
    const segment = wire(source.sheetId, wireId, potential, source.connection, source.edge, source.bends);
    if (cable) Object.assign(segment, cable);
    return { sheetId: source.sheetId, wireId, point: source.edge, connector: {
      direction: source.direction, targetSheetId: target.sheetId, targetRef: target.ref
    } };
  });
  project.crossSheetConnections.push({ id, name: potential, endpoints });
}

const plc = device(cabinet, 'A1', 'siemens-6es7212-1ae40-0xb0', 730, 360);
const source = terminal(cabinet, 'X1', 370, 234, 'XT1', '1', 'PS1 control +24 V DC');
const common = terminal(cabinet, 'X2', 370, 292, 'XT1', '2', 'PS1 control 0 V');
const inlet = device(sensing, 'B1', 'ifm-pn2070', 610, 290, { marking: 'Filter inlet pressure' });
const outlet = device(sensing, 'B2', 'ifm-pn2070', 610, 455, { marking: 'Filter outlet pressure' });
const relay = device(command, 'K1', 'phoenix-contact-2966171', 605, 350, { marking: 'Dosing-enable relay' });
const contactCommon = terminal(command, 'X3', 905, 350, 'XT2', '1', 'External dosing controller common');
const contactEnable = terminal(command, 'X4', 905, 420, 'XT2', '2', 'External dosing enable request');
const dryContactOutputs = [
  [command, 'Dosing enable', contactCommon, contactEnable, 'Dosing contact common', 'Dosing contact enable']
];

wire(cabinet, 'plc-power', '+24 V DC', pin(source, '2'), { x: 490, y: 234 });
wire(cabinet, 'plc-return', '0 V', pin(common, '2'), pin(plc, 'X10:2'), [{ x: 465, y: 292 }, { x: 465, y: 252 }]);
wire(cabinet, 'plc-field-feed-bus', '+24 V DC', { x: 490, y: 234 }, { x: 975, y: 342 },
  [{ x: 490, y: 145 }, { x: 975, y: 145 }]);
wire(cabinet, 'plc-output-reference', '0 V', { x: 465, y: 292 }, pin(plc, 'X12:2'),
  [{ x: 465, y: 535 }, { x: 950, y: 535 }, { x: 950, y: 368 }]);
wire(cabinet, 'plc-analog-reference', '0 V', { x: 510, y: 252 }, pin(plc, 'X11:1'),
  [{ x: 510, y: 175 }, { x: 910, y: 175 }, { x: 910, y: 234 }]);

wire(cabinet, 'plc-input-reference', '0 V', { x: 535, y: 252 }, pin(plc, 'X10:6'),
  [{ x: 535, y: 324 }]);

const fieldFeed = { x: 385, y: 265 };
const fieldReturn = { x: 445, y: 480 };
const supplyDisconnect = device(sensorSupplyIsolation, 'X31', 'phoenix-contact-3210156', 450, 330,
  { terminalStrip: 'XT15', position: '1', marking: 'Pressure transmitter supply', knifePosition: 'closed' });
const switchedSupply = terminal(sensorSupplyIsolation, 'X32', 750, 330, 'XT15', '2', 'Switched B1 and B2 supply');
connect('transmitter-feed', '+24 V DC', port(cabinet, source.ref, pin(source, '1'), 215, 234, 'left'),
  port(sensorSupplyIsolation, supplyDisconnect.ref, pin(supplyDisconnect, '1'), 205, 330, 'left'));
wire(sensorSupplyIsolation, 'transmitter-switched-supply', '+24 V DC', pin(supplyDisconnect, '2'), pin(switchedSupply, '1'));
connect('transmitter-field-feed', '+24 V DC', port(sensorSupplyIsolation, switchedSupply.ref, pin(switchedSupply, '2'), 965, 330, 'right'),
  port(sensing, inlet.ref, fieldFeed, 215, 265, 'left'));
connect('transmitter-return', '0 V', port(cabinet, common.ref, pin(common, '1'), 215, 292, 'left'),
  port(sensing, outlet.ref, fieldReturn, 215, 480, 'left'));
wire(sensing, 'inlet-feed', '+24 V DC', fieldFeed, pin(inlet, '1'));
wire(sensing, 'outlet-feed', '+24 V DC', fieldFeed, pin(outlet, '1'), [{ x: 385, y: 430 }]);
wire(sensing, 'inlet-return', '0 V', fieldReturn, pin(inlet, '3'), [{ x: 445, y: 315 }]);
wire(sensing, 'outlet-return', '0 V', fieldReturn, pin(outlet, '3'));

for (const [sensor, sheet, disconnectRef, terminalRef, strip, channel, signal, testSheet, testStrip, testSignalRef, testReturnRef, returnX, returnY, edgeY, bends] of [
  [inlet, inletIsolation, 'X27', 'X28', 'XT13', 'X11:2', 'B1 inlet pressure to AI 0', inletTest, 'XT25', 'X51', 'X52', 300, 550, 252, undefined],
  [outlet, outletIsolation, 'X29', 'X30', 'XT14', 'X11:3', 'B2 outlet pressure to AI 1', outletTest, 'XT26', 'X53', 'X54', 350, 570, 296,
    [{ x: 935, y: 270 }, { x: 935, y: 296 }]]
]) {
  const disconnect = device(sheet, disconnectRef, 'phoenix-contact-3210156', 450, 330,
    { terminalStrip: strip, position: '1', marking: sensor.ref + ' analog disconnect', knifePosition: 'closed' });
  const downstream = terminal(sheet, terminalRef, 750, 330, strip, '2', 'PLC analog input side');
  const output = pin(sensor, '2');
  connect(sensor.id + '-voltage', signal, port(sensing, sensor.ref, output, 960, output.y, 'right'),
    port(sheet, disconnect.ref, pin(disconnect, '1'), 205, 330, 'left'));
  wire(sheet, sensor.id + '-disconnect-link', signal, pin(disconnect, '2'), pin(downstream, '1'));
  connect(sensor.id + '-plc-analog', signal, port(sheet, downstream.ref, pin(downstream, '2'), 965, 330, 'right'),
    port(cabinet, plc.ref, pin(plc, channel), 1020, edgeY, 'right', bends));
  const testSignal = terminal(testSheet, testSignalRef, 560, 300, testStrip, '1', sensor.ref + ' PLC-side voltage test');
  const testReturn = terminal(testSheet, testReturnRef, 560, 390, testStrip, '2', 'Analog reference test');
  connect(sensor.id + '-analog-test-signal', signal,
    port(sheet, downstream.ref, { x: 850, y: 330 }, 965, 410, 'right', [{ x: 850, y: 410 }]),
    port(testSheet, testSignal.ref, pin(testSignal, '1'), 215, 300, 'left'));
  connect(sensor.id + '-analog-test-reference', '0 V',
    port(sensing, sensor.ref, { x: returnX, y: 480 }, 215, returnY, 'left', [{ x: returnX, y: returnY }]),
    port(testSheet, testReturn.ref, pin(testReturn, '1'), 215, 390, 'left'));
}

function connectRelayCommand(sheet, strip, disconnectRef, terminalRef, outputPin, signal, outputRelay) {
  const disconnect = device(sheet, disconnectRef, 'phoenix-contact-3210156', 450, 330,
    { terminalStrip: strip, position: '1', marking: outputRelay.ref + ' coil command disconnect', knifePosition: 'closed' });
  const downstream = terminal(sheet, terminalRef, 750, 330, strip, '2', outputRelay.ref + ' coil side');
  const output = pin(plc, outputPin);
  connect(sheet + '-plc', signal, port(cabinet, plc.ref, output, 1020, output.y, 'right'),
    port(sheet, disconnect.ref, pin(disconnect, '1'), 205, 330, 'left'));
  wire(sheet, sheet + '-switched-command', signal, pin(disconnect, '2'), pin(downstream, '1'));
  connect(sheet + '-coil', signal, port(sheet, downstream.ref, pin(downstream, '2'), 965, 330, 'right'),
    port(outputRelay.sheetId, outputRelay.ref, pin(outputRelay, 'A1'), 215, 370, 'left'));
  const index = Number(outputRelay.ref.slice(1)) - 1;
  const testSheet = sheet + '-coil-test';
  const testStrip = 'XT' + (66 + index);
  const name = outputRelay.ref + ' coil command voltage test terminals';
  project.sheets.push({ id: testSheet, number: 'A2/0' + (67 + index), name, projectSectionId: 'A2' });
  const commandTest = terminal(testSheet, 'X' + (137 + index * 2), 560, 300, testStrip, '1', outputRelay.ref + ' A1 command test');
  const returnTest = terminal(testSheet, 'X' + (138 + index * 2), 560, 390, testStrip, '2', outputRelay.ref + ' A2 return test');
  connect(testSheet + '-command', signal,
    port(sheet, downstream.ref, { x: 850, y: 330 }, 965, 410, 'right', [{ x: 850, y: 410 }]),
    port(testSheet, commandTest.ref, pin(commandTest, '1'), 215, 300, 'left'));
  connect(testSheet + '-return', '0 V',
    port(outputRelay.sheetId, outputRelay.ref, { x: 400, y: 330 }, 215, 255, 'left', [{ x: 400, y: 255 }]),
    port(testSheet, returnTest.ref, pin(returnTest, '1'), 215, 390, 'left'));
  drawingLabel(testSheet, 'title', name.toUpperCase() + ' · ' + testStrip, 100);
  drawingLabel(testSheet, 'note', commandTest.ref + ' follows the coil side of ' + disconnect.ref
    + '. ' + returnTest.ref + ' follows the coil 0 V return.', 585);
}

connectRelayCommand(enableIsolation, 'XT16', 'X33', 'X34', 'X12:3', 'DQ a.0 dosing enable', relay);
connect('dosing-return', '0 V', port(cabinet, plc.ref, { x: 950, y: 475 }, 1020, 475, 'right'),
  port(command, relay.ref, pin(relay, 'A2'), 215, 330, 'left'));
wire(command, 'dosing-contact-common', 'Dosing contact common', pin(relay, '11'), pin(contactCommon, '1'));
wire(command, 'dosing-contact-no', 'Dosing contact enable', pin(relay, '14'), pin(contactEnable, '1'),
  [{ x: 770, y: 375 }, { x: 770, y: 420 }]);

for (const [sheet, ref, title, channel, pinNumber, strip, commonRef, outputRef, returnY, isolationSheet, isolationStrip, disconnectRef, downstreamRef] of [
  [alarm, 'K2', 'Dosing alarm', 'DQ a.1', 'X12:4', 'XT10', 'X21', 'X22', 493, alarmIsolation, 'XT17', 'X35', 'X36'],
  [service, 'K3', 'Filter service request', 'DQ a.2', 'X12:5', 'XT11', 'X23', 'X24', 512, serviceIsolation, 'XT18', 'X37', 'X38']
]) {
  const outputRelay = device(sheet, ref, 'phoenix-contact-2966171', 605, 350, { marking: title });
  const commonTerminal = terminal(sheet, commonRef, 905, 350, strip, '1', title + ' common');
  const outputTerminal = terminal(sheet, outputRef, 905, 420, strip, '2', title + ' NO');
  dryContactOutputs.push([sheet, title, commonTerminal, outputTerminal, title + ' dry common', title + ' dry NO']);
  connectRelayCommand(isolationSheet, isolationStrip, disconnectRef, downstreamRef, pinNumber, channel + ' ' + title, outputRelay);
  connect(sheet + '-return', '0 V', port(cabinet, plc.ref, { x: 950, y: returnY }, 1020, returnY, 'right'),
    port(sheet, ref, pin(outputRelay, 'A2'), 215, 330, 'left'));
  wire(sheet, sheet + '-common', title + ' dry common', pin(outputRelay, '11'), pin(commonTerminal, '1'));
  wire(sheet, sheet + '-no', title + ' dry NO', pin(outputRelay, '14'), pin(outputTerminal, '1'),
    [{ x: 770, y: 375 }, { x: 770, y: 420 }]);
}

const fieldContacts = [
  [ready, 'Ready', 'X10:7', 'DI a.0', 'XT3', 'W-01', 'X5', 'X6', 168, 545, 365],
  [running, 'Running', 'X10:8', 'DI a.1', 'XT4', 'W-02', 'X7', 'X8', 194, 565, 410],
  [fault, 'Fault', 'X10:9', 'DI a.2', 'XT5', 'W-03', 'X9', 'X10', 220, 585, 455],
  [available, 'Chemical available', 'X10:10', 'DI a.3', 'XT8', 'W-04', 'X17', 'X18', 246, 605, 490],
  [stop, 'Operational stop', 'X10:11', 'DI a.4', 'XT9', 'W-05', 'X19', 'X20', 272, 625, 520],
  [tankHigh, 'Tank high level', 'X10:12', 'DI a.5', 'XT19', 'W-06', 'X39', 'X40', 298, 645, 558],
  [serviceComplete, 'Service complete', 'X10:13', 'DI a.6', 'XT20', 'W-07', 'X41', 'X42', 324, 655, 595],
  [leakInput, 'Cabinet leak', 'X10:14', 'DI a.7', 'XT21', 'W-08', 'X43', 'X44', 342, 515, 628]
];
for (const [index, [sheet, stateLabel, inputPin, channel, strip, cableId, feedRef, returnRef, feedY, elbow, signalY]] of fieldContacts.entries()) {
  const feed = terminal(sheet, feedRef, 470, 265, strip, '1', stateLabel + ' contact feed');
  const feedback = terminal(sheet, returnRef, 470, 390, strip, '2', stateLabel + ' contact return');
  const input = pin(plc, inputPin);
  const feedbackSheet = sheet + '-return-disconnect';
  const feedbackStrip = 'XT' + (35 + index);
  const feedbackName = stateLabel + ' PLC input disconnect';
  const feedbackPotential = strip + ' ' + stateLabel.toLowerCase() + ' feedback to ' + channel;
  project.sheets.push({
    id: feedbackSheet, number: 'A2/' + String(36 + index).padStart(3, '0'),
    name: feedbackName, projectSectionId: 'A2'
  });
  const feedbackDisconnect = device(feedbackSheet, 'X' + (71 + index * 2), 'phoenix-contact-3210156', 450, 330,
    { terminalStrip: feedbackStrip, position: '1', marking: channel + ' input disconnect', knifePosition: 'closed' });
  const fieldReturn = terminal(feedbackSheet, 'X' + (72 + index * 2), 750, 330, feedbackStrip, '2',
    cableId + ' core 2 field return');
  const isolationSheet = sheet + '-feed-disconnect';
  const isolationStrip = 'XT' + (27 + index);
  const name = stateLabel + ' contact feed disconnect';
  project.sheets.splice(27 + index, 0, {
    id: isolationSheet, number: 'A2/' + String(28 + index).padStart(3, '0'), name, projectSectionId: 'A2'
  });
  const disconnect = device(isolationSheet, 'X' + (55 + index * 2), 'phoenix-contact-3210156', 450, 330,
    { terminalStrip: isolationStrip, position: '1', marking: stateLabel + ' contact feed', knifePosition: 'closed' });
  const downstream = terminal(isolationSheet, 'X' + (56 + index * 2), 750, 330, isolationStrip, '2',
    cableId + ' core 1 switched feed');
  connect(sheet + '-isolation-feed', '+24 V DC', port(cabinet, source.ref, { x: 975, y: feedY }, 1020, feedY, 'right'),
    port(isolationSheet, disconnect.ref, pin(disconnect, '1'), 215, 330, 'left'));
  wire(isolationSheet, isolationSheet + '-switched-feed', '+24 V DC', pin(disconnect, '2'), pin(downstream, '1'));
  connect(sheet + '-feed', '+24 V DC', port(isolationSheet, downstream.ref, pin(downstream, '2'), 965, 330, 'right'),
    port(sheet, feed.ref, pin(feed, '1'), 215, 265, 'left'), { cableId, coreId: '1' });
  connect(sheet + '-input-isolation', feedbackPotential,
    port(cabinet, plc.ref, input, 215, signalY, 'left', [{ x: elbow, y: input.y }, { x: elbow, y: signalY }]),
    port(feedbackSheet, feedbackDisconnect.ref, pin(feedbackDisconnect, '1'), 215, 330, 'left'));
  wire(feedbackSheet, feedbackSheet + '-input-link', feedbackPotential, pin(feedbackDisconnect, '2'), pin(fieldReturn, '1'));
  connect(sheet + '-input', feedbackPotential,
    port(feedbackSheet, fieldReturn.ref, pin(fieldReturn, '2'), 965, 330, 'right'),
    port(sheet, feedback.ref, pin(feedback, '1'), 215, 390, 'left'), { cableId, coreId: '2' });
  const testSheet = sheet + '-loop-test';
  const testStrip = 'XT' + (58 + index);
  const testName = stateLabel + ' field loop test terminals';
  project.sheets.push({ id: testSheet, number: 'A2/0' + (59 + index), name: testName, projectSectionId: 'A2' });
  const feedTest = terminal(testSheet, 'X' + (121 + index * 2), 560, 265, testStrip, '1', cableId + ' core 1 feed test');
  const returnTest = terminal(testSheet, 'X' + (122 + index * 2), 560, 390, testStrip, '2', cableId + ' core 2 return test');
  for (const [field, test, potential, y] of [[feed, feedTest, '+24 V DC', 265], [feedback, returnTest, feedbackPotential, 390]]) {
    connect(testSheet + '-' + test.id, potential,
      port(sheet, field.ref, pin(field, '2'), 965, y, 'right'),
      port(testSheet, test.ref, pin(test, '1'), 215, y, 'left'));
  }
  drawingLabel(testSheet, 'title', testName.toUpperCase() + ' · ' + testStrip, 100);
  drawingLabel(testSheet, 'note', feedTest.ref + ' follows ' + cableId + ' core 1 downstream of ' + disconnect.ref
    + '. ' + returnTest.ref + ' follows core 2 on the field side of ' + feedbackDisconnect.ref + '.', 585);
  project.objects.push(
    { id: isolationSheet + '-title', sheetId: isolationSheet, kind: 'text', x: 105, y: 100,
      text: name.toUpperCase() + ' · ' + isolationStrip },
    { id: isolationSheet + '-note', sheetId: isolationSheet, kind: 'text', x: 105, y: 585,
      text: 'Opening ' + disconnect.ref + ' disconnects ' + cableId + ' core 1. The core 2 path is independent.' },
    { id: feedbackSheet + '-title', sheetId: feedbackSheet, kind: 'text', x: 105, y: 100,
      text: feedbackName.toUpperCase() + ' · ' + feedbackStrip },
    { id: feedbackSheet + '-note', sheetId: feedbackSheet, kind: 'text', x: 105, y: 585,
      text: 'Opening ' + feedbackDisconnect.ref + ' separates ' + channel + ' from ' + cableId + ' core 2. Core 1 may remain energized.' }
  );
}

const indicator = device(indication, 'H1', 'schneider-electric-xb5avb3', 620, 330, { marking: 'Dosing status indication' });
const indicatorFeed = terminal(indication, 'X25', 385, 330, 'XT12', '1', 'Dosing status switched feed');
const indicatorReturn = terminal(indication, 'X26', 850, 330, 'XT12', '2', 'Dosing status 0 V return');
const indicatorOutput = pin(plc, 'X12:6');
const statusSignal = 'DQ a.3 dosing status indication';
connect('dosing-status-command', statusSignal, port(cabinet, plc.ref, indicatorOutput, 1020, indicatorOutput.y, 'right'),
  port(indication, indicatorFeed.ref, pin(indicatorFeed, '1'), 215, 330, 'left'));
connect('dosing-status-return', '0 V', port(cabinet, plc.ref, { x: 950, y: 529 }, 1020, 529, 'right'),
  port(indication, indicatorReturn.ref, pin(indicatorReturn, '2'), 1020, 330, 'right'));
wire(indication, 'dosing-status-lamp-return', '0 V', pin(indicator, 'X2'), pin(indicatorReturn, '1'));

const alarmLamp = device(localAlarm, 'H2', 'schneider-electric-xb5avb3', 620, 330, { marking: 'Local alarm indication' });
const alarmFeed = terminal(localAlarm, 'X45', 385, 330, 'XT22', '1', 'Local alarm switched feed');
const alarmReturn = terminal(localAlarm, 'X46', 850, 330, 'XT22', '2', 'Local alarm 0 V return');
const alarmOutput = pin(plc, 'X12:7');
const alarmSignal = 'DQ a.4 local alarm indication';
connect('dosing-local-alarm-command', alarmSignal, port(cabinet, plc.ref, alarmOutput, 1020, alarmOutput.y, 'right'),
  port(localAlarm, alarmFeed.ref, pin(alarmFeed, '1'), 215, 330, 'left'));
connect('dosing-local-alarm-return', '0 V', port(cabinet, plc.ref, { x: 990, y: 529 }, 1020, 560, 'right',
  [{ x: 990, y: 560 }]), port(localAlarm, alarmReturn.ref, pin(alarmReturn, '2'), 1020, 330, 'right'));
wire(localAlarm, 'dosing-local-alarm-lamp-return', '0 V', pin(alarmLamp, 'X2'), pin(alarmReturn, '1'));

const resetRelay = device(remoteReset, 'K4', 'phoenix-contact-2966171', 605, 350, { marking: 'External reset request' });
const resetCommon = terminal(remoteReset, 'X47', 905, 350, 'XT23', '1', 'External reset dry common');
const resetContact = terminal(remoteReset, 'X48', 905, 420, 'XT23', '2', 'External reset dry NO');
connectRelayCommand(resetIsolation, 'XT24', 'X49', 'X50', 'X12:8', 'DQ a.5 reset request', resetRelay);
connect('dosing-reset-return', '0 V', port(cabinet, plc.ref, { x: 990, y: 550 }, 1020, 590, 'right',
  [{ x: 1003, y: 550 }, { x: 1003, y: 590 }]), port(remoteReset, resetRelay.ref, pin(resetRelay, 'A2'), 215, 330, 'left'));
wire(remoteReset, 'dosing-reset-contact-common', 'Reset dry common', pin(resetRelay, '11'), pin(resetCommon, '1'));
wire(remoteReset, 'dosing-reset-contact-no', 'Reset dry NO', pin(resetRelay, '14'), pin(resetContact, '1'),
  [{ x: 770, y: 375 }, { x: 770, y: 420 }]);
dryContactOutputs.push([remoteReset, 'Dosing reset', resetCommon, resetContact, 'Reset dry common', 'Reset dry NO']);

for (const [index, [sourceSheet, title, sourceCommon, sourceNo, commonPotential, noPotential]] of dryContactOutputs.entries()) {
  const sheetId = sourceSheet + '-field-disconnect';
  const strip = 'XT' + (43 + index);
  const name = title + ' field contact disconnect';
  project.sheets.push({
    id: sheetId, number: 'A2/' + String(44 + index).padStart(3, '0'), name, projectSectionId: 'A2'
  });
  const refBase = 87 + index * 3;
  const disconnect = device(sheetId, 'X' + refBase, 'phoenix-contact-3210156', 450, 420,
    { terminalStrip: strip, position: '1', marking: title + ' NO disconnect', knifePosition: 'closed' });
  const fieldNo = terminal(sheetId, 'X' + (refBase + 1), 750, 420, strip, '2', title + ' field NO');
  const fieldCommon = terminal(sheetId, 'X' + (refBase + 2), 750, 300, strip, '3', title + ' field common');
  connect(sheetId + '-common', commonPotential,
    port(sourceSheet, sourceCommon.ref, pin(sourceCommon, '2'), 1020, 350, 'right'),
    port(sheetId, fieldCommon.ref, pin(fieldCommon, '1'), 215, 300, 'left'));
  connect(sheetId + '-no', noPotential,
    port(sourceSheet, sourceNo.ref, pin(sourceNo, '2'), 1020, 420, 'right'),
    port(sheetId, disconnect.ref, pin(disconnect, '1'), 215, 420, 'left'));
  wire(sheetId, sheetId + '-field-no', noPotential, pin(disconnect, '2'), pin(fieldNo, '1'));
  const testSheet = sourceSheet + '-field-test';
  const testStrip = 'XT' + (54 + index);
  const testName = title + ' dry-contact test terminals';
  project.sheets.push({ id: testSheet, number: 'A2/0' + (55 + index), name: testName, projectSectionId: 'A2' });
  const testCommon = terminal(testSheet, 'X' + (113 + index * 2), 560, 300, testStrip, '1', 'Field common test');
  const testNo = terminal(testSheet, 'X' + (114 + index * 2), 560, 420, testStrip, '2', 'Field NO test');
  for (const [field, test, potential, y] of [[fieldCommon, testCommon, commonPotential, 300], [fieldNo, testNo, noPotential, 420]]) {
    connect(testSheet + '-' + test.id, potential,
      port(sheetId, field.ref, pin(field, '2'), 965, y, 'right'),
      port(testSheet, test.ref, pin(test, '1'), 215, y, 'left'));
  }
  drawingLabel(testSheet, 'title', testName.toUpperCase() + ' · ' + testStrip, 100);
  drawingLabel(testSheet, 'note', testNo.ref + ' follows the field side of ' + disconnect.ref + '. '
    + testCommon.ref + ' follows the dry-contact common.', 585);
  project.objects.push(
    { id: sheetId + '-title', sheetId, kind: 'text', x: 105, y: 100, text: name.toUpperCase() + ' · ' + strip },
    { id: sheetId + '-note', sheetId, kind: 'text', x: 105, y: 585,
      text: 'Opening ' + disconnect.ref + ' interrupts the NO path. The field common remains connected.' }
  );
}

const ps1 = device(power, 'PS1', 'siemens-sitop-psu100c-6ep1332-5ba00', 585, 345, { marking: 'Dosing cabinet control supply' });
const earthInlet = device(power, 'X13', 'phoenix-contact-3209536', 300, 460,
  { terminalStrip: 'XT6', position: '3', marking: 'Incoming PE' });
for (const [entry, input, y] of [
  [terminal(power, 'X11', 300, 230, 'XT6', '1', 'Incoming L'), 'L', 230],
  [terminal(power, 'X12', 300, 345, 'XT6', '2', 'Incoming N'), 'N', 345],
  [earthInlet, 'PE', 460]
]) {
  const end = pin(ps1, input);
  const bends = y === end.y ? undefined : [{ x: 405, y }, { x: 405, y: end.y }];
  wire(power, 'ps1-input-' + input.toLowerCase(), input, pin(entry, '2'), end, bends);
}
for (const [id, polarity, potential, boundary, startY, edgeY] of [
  ['control-power-feed', '+', '+24 V DC', source, 234, 260],
  ['control-power-return', '-', '0 V', common, 292, 320]
]) {
  const output = pin(ps1, polarity);
  connect(id, potential, port(cabinet, boundary.ref, { x: 302, y: startY }, 215, edgeY, 'left', [{ x: 302, y: edgeY }]),
    port(power, ps1.ref, output, 960, output.y, 'right'));
}

const [earthEntry, cabinetEarth, dosingEarth] = [
  ['X14', '1', 380, 300, 'PE from XT6'],
  ['X15', '2', 785, 300, 'Control cabinet enclosure PE boundary'],
  ['X16', '3', 785, 425, 'Dosing equipment enclosure PE boundary']
].map(([ref, position, x, y, marking]) => device(earth, ref, 'phoenix-contact-3209536', x, y,
  { terminalStrip: 'XT7', position, marking }));
connect('cabinet-earth-feed', 'PE', port(power, earthInlet.ref, pin(earthInlet, '1'), 215, 460, 'left'),
  port(earth, earthEntry.ref, pin(earthEntry, '1'), 215, 300, 'left'));
const junction = { x: 575, y: 300 };
wire(earth, 'earth-trunk', 'PE', pin(earthEntry, '2'), junction);
wire(earth, 'controller-enclosure-earth', 'PE', junction, pin(cabinetEarth, '1'));
wire(earth, 'dosing-enclosure-earth', 'PE', junction, pin(dosingEarth, '1'), [{ x: 575, y: 425 }]);

for (const [sheetId, title, note] of [
  [cabinet, 'WATER TREATMENT · DOSING AND PRESSURE CONTROL', 'A1 receives two distinct pressure voltages. PS1 feeds the control circuits through XT1.'],
  [sensing, 'FILTER INLET AND OUTLET PRESSURES · B1 AND B2', 'Both OUT2 links assume voltage mode. Sensor suitability, range, scaling and filter differential limits remain unassigned.'],
  [command, 'CHEMICAL DOSING ENABLE INTERFACE · K1', 'XT2 exposes a normally open enable contact. The external dosing controller, dose logic and permissives remain unassigned.'],
  [ready, 'EXTERNAL DOSING READY CONTACT · XT3', 'W-01 connects the external ready contact to DI a.0. Any program use of the ready input remains unassigned.'],
  [running, 'EXTERNAL DOSING RUNNING CONTACT · XT4', 'W-02 connects the external running contact to DI a.1. The input reports the external controller contact, independently of the enable command.'],
  [fault, 'EXTERNAL DOSING FAULT CONTACT · XT5', 'W-03 connects the external contact that closes on fault to DI a.2. Contact selection and fault handling remain unassigned.'],
  [power, 'DOSING CABINET CONTROL SUPPLY · PS1', 'XT6 marks the incoming L, N and PE boundary. PS1 feeds XT1. Incoming protection and conductor sizing remain unassigned.'],
  [earth, 'CABINET AND DOSING ENCLOSURE PROTECTIVE EARTH · XT7', 'XT7 carries PE to the cabinet and dosing equipment enclosure terminal boundaries. Physical bonding and conductor sizing remain unassigned.'],
  [available, 'CHEMICAL SUPPLY AVAILABLE · XT8', 'An external contact closes when chemical supply is available. DI a.3 reports that contact.'],
  [stop, 'DOSING OPERATIONAL STOP REQUEST · XT9', 'An external normally closed contact opens on stop request. DI a.4 reports the contact state.'],
  [alarm, 'DOSING ALARM CONTACT · XT10', 'DQ a.1 drives K2. XT10 exposes an isolated normally open contact for external annunciation.'],
  [service, 'FILTER SERVICE REQUEST CONTACT · XT11', 'DQ a.2 drives K3. The external circuit and PLC filter service logic remain unassigned.'],
  [indication, 'LOCAL DOSING STATUS INDICATION · XT12', 'H1 indicates the DQ a.3 output state. The PLC condition that drives this output remains unassigned.'],
  [inletIsolation, 'FILTER INLET ANALOG DISCONNECT · XT13', 'Opening X27 separates B1 OUT2 from AI 0. Both transmitter supplies and references stay wired.'],
  [outletIsolation, 'FILTER OUTLET ANALOG DISCONNECT · XT14', 'Opening X29 separates B2 OUT2 from AI 1. Both transmitter supplies and references stay wired.'],
  [sensorSupplyIsolation, 'PRESSURE TRANSMITTER SUPPLY DISCONNECT · XT15', 'Opening X31 separates the B1 and B2 +24 V feed. The PLC supply, both signal paths, and the shared reference stay wired.'],
  [enableIsolation, 'DOSING ENABLE COMMAND DISCONNECT · XT16', 'Opening X33 separates DQ a.0 from K1 A1. The K1 return and dry-contact wiring stay connected.'],
  [alarmIsolation, 'DOSING ALARM COMMAND DISCONNECT · XT17', 'Opening X35 separates DQ a.1 from K2 A1. The K2 return and dry-contact wiring stay connected.'],
  [serviceIsolation, 'FILTER SERVICE COMMAND DISCONNECT · XT18', 'Opening X37 separates DQ a.2 from K3 A1. The K3 return and dry-contact wiring stay connected.'],
  [tankHigh, 'DOSING TANK HIGH LEVEL CONTACT · XT19', 'DI a.5 reports an external contact that closes at high tank level. The level device and PLC response remain unassigned.'],
  [serviceComplete, 'FILTER SERVICE COMPLETION CONTACT · XT20', 'DI a.6 reports an external completion contact independently of the K3 filter-service request.'],
  [leakInput, 'DOSING CABINET LEAK STATUS · XT21', 'DI a.7 reports an external leak-status contact. The sensing device and PLC response remain unassigned.'],
  [localAlarm, 'LOCAL DOSING ALARM INDICATION · XT22', 'H2 follows DQ a.4. The program condition for this output remains unassigned.'],
  [remoteReset, 'EXTERNAL RESET REQUEST CONTACT · XT23', 'DQ a.5 drives K4. XT23 exposes a dry normally open contact. PLC timing and external reset handling remain unassigned.'],
  [resetIsolation, 'DOSING RESET COMMAND DISCONNECT · XT24', 'Opening X49 separates DQ a.5 from K4 A1. The coil return and dry-contact wiring stay connected.'],
  [inletTest, 'FILTER INLET ANALOG VOLTAGE TEST · XT25', 'X51 follows AI 0 on the PLC side of X27. X52 provides the analog reference.'],
  [outletTest, 'FILTER OUTLET ANALOG VOLTAGE TEST · XT26', 'X53 follows AI 1 on the PLC side of X29. X54 provides the analog reference.']
]) {
  [title, note].forEach((text, index) => project.objects.push({
    id: sheetId + '-note-' + index, sheetId, kind: 'text', x: 105, y: index ? 585 : 100, text
  }));
}

function drawingLabel(sheetId, id, text, y) {
  project.objects.push({ id: sheetId + '-' + id, sheetId, kind: 'text', x: 105, y, text });
}

const serviceDisconnects = [
  ['dosing-cpu-supply-disconnect', 'CPU supply', '+24 V DC',
    port(cabinet, source.ref, { x: 650, y: 145 }, 1020, 118, 'right', [{ x: 650, y: 118 }]),
    port(cabinet, plc.ref, pin(plc, 'X10:1'), 215, 119, 'left', [{ x: 555, y: 234 }, { x: 555, y: 119 }]),
    'The PLC output-group supply and field feeds remain connected.'],
  ...[[indication, indicatorFeed, indicator, statusSignal], [localAlarm, alarmFeed, alarmLamp, alarmSignal]]
    .map(([sheet, feed, lamp, signal]) => [
      sheet + '-disconnect', lamp.ref + ' lamp feed', signal,
      port(sheet, feed.ref, pin(feed, '2'), 1020, 445, 'right', [{ x: 470, y: 330 }, { x: 470, y: 445 }]),
      port(sheet, lamp.ref, pin(lamp, 'X1'), 215, 225, 'left', [{ x: 525, y: 330 }, { x: 525, y: 225 }]),
      'The lamp return remains connected.'
    ]),
  ['dosing-output-group-disconnect', 'PLC output-group supply', '+24 V DC',
    port(cabinet, source.ref, { x: 975, y: 145 }, 1020, 145, 'right'),
    port(cabinet, plc.ref, pin(plc, 'X12:1'), 1020, 352, 'right'),
    'The CPU supply and field-contact feeds remain connected.']
];
for (const [index, [sheetId, title, potential, upstream, downstream, note]] of serviceDisconnects.entries()) {
  const strip = 'XT' + (47 + index);
  const name = title + ' disconnect';
  project.sheets.push({ id: sheetId, number: 'A2/0' + (48 + index), name, projectSectionId: 'A2' });
  const ref = 99 + index * 2;
  const disconnect = device(sheetId, 'X' + ref, 'phoenix-contact-3210156', 450, 330,
    { terminalStrip: strip, position: '1', marking: name, knifePosition: 'closed' });
  const load = terminal(sheetId, 'X' + (ref + 1), 750, 330, strip, '2', title + ' load');
  connect(sheetId + '-upstream', potential, upstream, port(sheetId, disconnect.ref, pin(disconnect, '1'), 215, 330, 'left'));
  wire(sheetId, sheetId + '-isolated-feed', potential, pin(disconnect, '2'), pin(load, '1'));
  connect(sheetId + '-downstream', potential, downstream, port(sheetId, load.ref, pin(load, '2'), 965, 330, 'right'));
  drawingLabel(sheetId, 'title', name.toUpperCase() + ' · ' + strip, 100);
  drawingLabel(sheetId, 'note', 'Opening ' + disconnect.ref + ' interrupts this feed. ' + note, 585);
}
const supplyTestPoints = [
  ['dosing-cpu-supply', 'CPU supply', 'dosing-cpu-supply-disconnect', 'X100', 'X99'],
  ['dosing-output-group', 'PLC output-group supply', 'dosing-output-group-disconnect', 'X106', 'X105'],
  ['dosing-transmitter-supply', 'Pressure transmitter supply', sensorSupplyIsolation, switchedSupply.ref, supplyDisconnect.ref]
];
for (const [index, [id, title, upstreamSheet, upstreamRef, knifeRef]] of supplyTestPoints.entries()) {
  const sheetId = id + '-test';
  const strip = 'XT' + (51 + index);
  const name = title + ' voltage test terminals';
  project.sheets.push({ id: sheetId, number: 'A2/0' + (52 + index), name, projectSectionId: 'A2' });
  const positive = terminal(sheetId, 'X' + (107 + index * 2), 560, 300, strip, '1', 'Load-side +24 V DC test');
  const reference = terminal(sheetId, 'X' + (108 + index * 2), 560, 390, strip, '2', 'Control 0 V reference test');
  connect(sheetId + '-positive', '+24 V DC',
    port(upstreamSheet, upstreamRef, { x: 850, y: 330 }, 965, 410, 'right', [{ x: 850, y: 410 }]),
    port(sheetId, positive.ref, pin(positive, '1'), 215, 300, 'left'));
  const returnX = 900 - index * 40;
  const returnY = 450 + index * 30;
  connect(sheetId + '-reference', '0 V',
    port(power, ps1.ref, { x: returnX, y: 375 }, 960, returnY, 'right', [{ x: returnX, y: returnY }]),
    port(sheetId, reference.ref, pin(reference, '1'), 215, 390, 'left'));
  drawingLabel(sheetId, 'title', name.toUpperCase() + ' · ' + strip, 100);
  drawingLabel(sheetId, 'note', positive.ref + ' follows the load side of ' + knifeRef
    + '. ' + reference.ref + ' remains on the control 0 V reference.', 585);
}
project.sheets.sort((a, b) => a.number.localeCompare(b.number));
project.sheets.push(...ioSchedules);
const wiredProject = JSON.parse(engine.serializeProject(project));
const ioReport = engine.plcIoList(wiredProject);
if (!ioReport.valid) throw new Error(ioReport.errors.join(' '));
for (const [index, type] of ['DI', 'DQ', 'AI'].entries()) {
  const sheet = ioSchedules[index];
  function label(id, text, y) {
    drawingLabel(sheet.id, id, text, y);
  }
  label('title', sheet.name.toUpperCase(), 100);
  label('revision', 'Revision ' + project.revision + ' · PLC terminal assignments and connected pins', 145);
  const channels = ioReport.rows.filter(row => row.type === type);
  channels.forEach((row, index) => {
    const y = 195 + 52 * index;
    label(row.terminal + '-channel', row.ref + ' ' + row.terminal + ' · ' + row.channel, y);
    const pins = row.connectedPins.length ? row.connectedPins : ['Unassigned'];
    const lines = [];
    for (let offset = 0; offset < pins.length; offset += 5) lines.push(pins.slice(offset, offset + 5).join(' · '));
    lines.forEach((line, lineIndex) => label(row.terminal + '-pins-' + lineIndex, line, y + 17 + 15 * lineIndex));
  });
}

const wireReport = engine.wireList(wiredProject);
const terminalReport = engine.terminalList(wiredProject);
if (!wireReport.valid || !terminalReport.valid) {
  throw new Error([...wireReport.errors, ...terminalReport.errors].join(' '));
}
const sheetNumbers = new Map(wiredProject.sheets.map(sheet => [sheet.id, sheet.number]));
const cableCores = new Map();
for (const row of wireReport.rows.filter(row => row.cableId)) {
  const key = row.cableId + '/' + row.coreId;
  if (!cableCores.has(key)) cableCores.set(key, []);
  cableCores.get(key).push(row);
}
const terminalsByRef = new Map();
for (const row of terminalReport.rows) {
  if (!terminalsByRef.has(row.ref)) terminalsByRef.set(row.ref, []);
  terminalsByRef.get(row.ref).push(row);
}
let scheduleNumber = 4;
function addSchedule(id, title, rows, pageSize, renderRow) {
  const pages = Math.ceil(rows.length / pageSize);
  for (let page = 0; page < pages; page++) {
    const sheetId = id + '-' + (page + 1);
    const name = title + ' (' + (page + 1) + ' of ' + pages + ')';
    project.sheets.push({ id: sheetId, number: 'A4/' + String(scheduleNumber++).padStart(3, '0'), name, projectSectionId: 'A4' });
    drawingLabel(sheetId, 'title', name.toUpperCase(), 100);
    drawingLabel(sheetId, 'revision', 'Revision ' + project.revision + ' · Saved wiring', 145);
    rows.slice(page * pageSize, (page + 1) * pageSize).forEach((row, index) => renderRow(sheetId, row, 185 + index * 33));
  }
}
addSchedule('dosing-field-cable-schedule', 'Dosing field cable terminations', [...cableCores].sort(), 16, (sheetId, [core, segments], y) => {
  const terminations = segments.flatMap(row => [...row.startPinRefs, ...row.endPinRefs]
    .map(pinRef => sheetNumbers.get(row.sheetId) + ' ' + pinRef)).sort();
  drawingLabel(sheetId, core.replace('/', '-'), core + ' · ' + terminations.join(' ↔ ') + ' · ' + segments[0].netId, y);
});
const terminals = [...terminalsByRef.values()].sort((a, b) => a[0].strip.localeCompare(b[0].strip, 'en', { numeric: true })
  || a[0].position.localeCompare(b[0].position, 'en', { numeric: true }));
addSchedule('dosing-terminal-schedule', 'Dosing terminal strip index', terminals, 16, (sheetId, rows, y) => {
  const [terminal] = rows;
  const pins = rows.map(row => row.pin + '=' + (row.netId || 'Unwired'));
  drawingLabel(sheetId, terminal.ref, [terminal.strip + ':' + terminal.position, terminal.sheet + ' ' + terminal.ref,
    terminal.marking, pins.join(' · ')].join(' · '), y);
});

const pinRefs = (ref, pin) => ref + ':' + pin;
const commissioningCases = [
  ...fieldContacts.map(([, title, inputPin], index) => ({
    id: 'field-loop-' + (index + 1), name: title + ' loop continuity',
    knives: ['X' + (55 + index * 2), 'X' + (71 + index * 2)],
    pairs: [
      ['Field feed test to supply', pinRefs('X' + (121 + index * 2), '1'), 'PS1:+'],
      ['Field return test to PLC input', pinRefs('X' + (122 + index * 2), '1'), 'A1:' + inputPin]
    ]
  })),
  ...['X33', 'X35', 'X37', 'X49'].map((knife, index) => ({
    id: 'relay-k' + (index + 1), name: 'K' + (index + 1) + ' coil continuity',
    knives: [knife],
    pairs: [
      ['Coil command test to PLC output', pinRefs('X' + (137 + index * 2), '1'), 'A1:X12:' + [3, 4, 5, 8][index]],
      ['Coil return test to control reference', pinRefs('X' + (138 + index * 2), '1'), 'PS1:-']
    ]
  })),
  ...supplyTestPoints.map(([id, title, , , knife], index) => ({
    id: id.replace(/^dosing-/, '') + '-voltage', name: title + ' voltage continuity', knives: [knife],
    pairs: [
      ['Positive test terminal to supply', pinRefs('X' + (107 + index * 2), '1'), 'PS1:+'],
      ['Reference test terminal to 0 V', pinRefs('X' + (108 + index * 2), '1'), 'PS1:-']
    ]
  })),
  ...[['B1', 'X27', 'X51', 'X52', 'X11:2'], ['B2', 'X29', 'X53', 'X54', 'X11:3']].map(([sensor, knife, signal, reference, channel]) => ({
    id: sensor.toLowerCase() + '-analog', name: sensor + ' pressure signal continuity', knives: [knife],
    pairs: [
      ['Transmitter output to PLC-side test', sensor + ':2', signal + ':1'],
      ['PLC-side test to analog input', signal + ':1', 'A1:' + channel],
      ['Reference test to PLC analog common', reference + ':1', 'A1:X11:1']
    ]
  }))
];
function analyzedPinNets(model) {
  const analysis = engine.analyzeProject(model);
  if (!analysis.valid || analysis.openEndpointCount) throw new Error(analysis.errors.join(' ') || 'Open endpoint in commissioning model');
  return new Map(analysis.globalNets.flatMap(net => net.pins.map(pin => [pinRefs(pin.ref, pin.number), net.id])));
}
const closedPinNets = analyzedPinNets(wiredProject);
for (const check of commissioningCases) {
  const sheetId = 'dosing-commissioning-' + check.id;
  project.sheets.push({ id: sheetId, number: 'A4/' + String(scheduleNumber++).padStart(3, '0'),
    name: check.name, projectSectionId: 'A4' });
  drawingLabel(sheetId, 'title', check.name.toUpperCase(), 100);
  drawingLabel(sheetId, 'revision', 'Revision ' + project.revision + ' · Expected continuity from the wiring model', 145);
  const states = [[null, closedPinNets]];
  for (const knife of check.knives) {
    const modified = structuredClone(wiredProject);
    modified.objects.find(object => object.ref === knife).properties.knifePosition = 'open';
    states.push([knife, analyzedPinNets(modified)]);
  }
  for (const [index, [knife, nets]] of states.entries()) {
    const y = 205 + index * 115;
    drawingLabel(sheetId, 'state-' + index, knife ? knife + ' open, all other disconnects closed' : 'All disconnects closed', y);
    check.pairs.forEach(([label, from, to], row) => {
      if (!nets.has(from) || !nets.has(to)) throw new Error('Missing commissioning pin: ' + from + ' or ' + to);
      const status = nets.get(from) === nets.get(to) ? 'Connected' : 'Separated';
      drawingLabel(sheetId, 'state-' + index + '-pair-' + row, label + ' · ' + from + ' ↔ ' + to + ' · ' + status, y + 25 * (row + 1));
    });
  }
}

const serialized = engine.serializeProject(project);
const report = engine.analyzeProject(JSON.parse(serialized));
if (!report.valid || report.openEndpointCount || report.geometryErrorCount || report.findings.some(row => row.severity === 'error')) {
  const errors = report.findings.filter(row => row.severity === 'error').map(row => row.message);
  throw new Error('Water-treatment controller failed electrical validation: ' + [...new Set([...report.errors, ...errors])].join('; '));
}
if (process.argv.includes('--write')) fs.writeFileSync(file, serialized + '\n');
else if (fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== serialized + '\n') {
  throw new Error('Water-treatment controller drawing is out of date.');
}
