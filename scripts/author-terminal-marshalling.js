'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
require('../cad-engine.js');
const engine = globalThis.AdigunCADEngine;
const file = path.join(__dirname, '../examples/real-projects/terminal-marshalling.adigun.json');
const cabinet = 'marshalling-cabinet';
const field = 'marshalling-field';
const operator = 'marshalling-operator-station';
const protectiveEarth = 'marshalling-protective-earth';
const pressure = 'marshalling-analog-pressure';
const indicator = 'marshalling-field-indicator';
const indicatorEarth = 'marshalling-indicator-earth';
const cableSchedule = 'marshalling-cable-schedule';
const cpuDisconnect = 'marshalling-cpu-disconnect';
const pressureDisconnect = 'marshalling-pressure-disconnect';
const pressureTest = 'marshalling-ai0-test';
const cpuSupplyTest = 'marshalling-cpu-supply-test';
const indicatorTest = 'marshalling-indicator-test';
const operatorTest = 'marshalling-operator-test';
const proximityTest = 'marshalling-proximity-test';
const transmitterTest = 'marshalling-transmitter-test';
const indicatorDisconnect = 'marshalling-indicator-disconnect';
const incomingSupplyTest = 'marshalling-incoming-supply-test';
const stationDisconnect = 'marshalling-station-disconnect';
const stationFeedTest = 'marshalling-station-feed-test';
const project = {
  product: 'AdigunAiAutoCad', project: 'Controller-to-field terminal marshalling', revision: '1.23',
  description: 'Feed-through marshalling for two sensors, operator station requests, a PLC-driven field indicator, and separate protective-earth boundaries.',
  activeSheet: cabinet,
  sheets: [
    { id: cabinet, number: 'A2/001', name: 'Controller and XT1 terminals', projectSectionId: 'A2' },
    { id: field, number: 'A2/002', name: 'Field XT2 and sensor wiring', projectSectionId: 'A2' },
    { id: operator, number: 'A2/003', name: 'XT3 operator station requests', projectSectionId: 'A2' },
    { id: protectiveEarth, number: 'A2/004', name: 'Protective-earth terminal distribution', projectSectionId: 'A2' },
    { id: pressure, number: 'A2/005', name: 'XT5 pressure transducer to AI0', projectSectionId: 'A2' },
    { id: indicator, number: 'A2/006', name: 'XT6 field indicator from DQ a.0', projectSectionId: 'A2' },
    { id: indicatorEarth, number: 'A2/007', name: 'XT7 indicator enclosure protective earth', projectSectionId: 'A2' },
    { id: cpuDisconnect, number: 'A2/008', name: 'XT8 CPU control-supply disconnect', projectSectionId: 'A2' },
    { id: pressureDisconnect, number: 'A2/009', name: 'XT9 pressure signal disconnect', projectSectionId: 'A2' },
    { id: pressureTest, number: 'A2/010', name: 'XT10 PLC-side AI0 voltage test terminals', projectSectionId: 'A2' },
    { id: cpuSupplyTest, number: 'A2/011', name: 'XT11 CPU supply voltage test terminals', projectSectionId: 'A2' },
    { id: indicatorTest, number: 'A2/012', name: 'XT12 field indicator voltage test terminals', projectSectionId: 'A2' },
    { id: operatorTest, number: 'A2/013', name: 'XT13 operator request test terminals', projectSectionId: 'A2' },
    { id: proximityTest, number: 'A2/014', name: 'XT14 proximity sensor test terminals', projectSectionId: 'A2' },
    { id: transmitterTest, number: 'A2/015', name: 'XT15 pressure transmitter field-side test terminals', projectSectionId: 'A2' },
    { id: indicatorDisconnect, number: 'A2/016', name: 'XT16 field indicator command disconnect', projectSectionId: 'A2' },
    { id: incomingSupplyTest, number: 'A2/017', name: 'XT17 incoming 24 V supply test', projectSectionId: 'A2' },
    { id: stationDisconnect, number: 'A2/018', name: 'XT18 operator station feed disconnect', projectSectionId: 'A2' },
    { id: stationFeedTest, number: 'A2/019', name: 'XT19 operator station feed continuity', projectSectionId: 'A2' }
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

function pin(device, number) {
  const point = engine.worldPins(device).find(candidate => candidate.number === number);
  if (!point) throw Error(device.ref + ' has no terminal ' + number);
  return { x: point.x, y: point.y, attachment: { instanceId: device.id, pinId: point.id } };
}

function wire(sheetId, id, potential, points, cableCore) {
  const stroke = potential.includes('return') || potential.includes('0 V') ? '#164eac' : potential.includes('+24 V') ? '#b42318' : '#38734b';
  return points.slice(1).map((end, index) => {
    const start = points[index];
    if (start.x !== end.x && start.y !== end.y) throw Error('Non-orthogonal route: ' + id);
    const object = { id: id + '-' + (index + 1), kind: 'wire', sheetId, x: start.x, y: start.y,
      x1: start.x, y1: start.y, x2: end.x, y2: end.y, potential, stroke, strokeWidth: 1.5 };
    if (start.attachment || end.attachment) object.pinAttachments = { start: start.attachment || null, end: end.attachment || null };
    if (cableCore) Object.assign(object, cableCore);
    project.objects.push(object);
    return object;
  })[0];
}

function point(x, y) { return { x, y }; }
const terminal = (sheetId, ref, x, y, strip, position, marking, part = 'phoenix-contact-3209510') =>
  device(sheetId, ref, part, x, y, { terminalStrip: strip, position, marking });
const cabinetSupply = terminal(cabinet, 'X1', 310, 327, 'XT1', '1', 'Sensor supply and return', 'phoenix-contact-3210567');
const cabinetSignal = terminal(cabinet, 'X2', 310, 440, 'XT1', '2', 'Sensor switching signal');
const externalPlus = terminal(cabinet, 'X3', 495, 195, 'XT0', '1', 'External +24 V DC');
const externalReturn = terminal(cabinet, 'X4', 495, 245, 'XT0', '2', 'External 0 V');
const cpu = device(cabinet, 'A1', 'siemens-6es7212-1ae40-0xb0', 850, 390);
const fieldSupply = terminal(field, 'X5', 325, 360, 'XT2', '1', 'Sensor supply and return', 'phoenix-contact-3210567');
const fieldSignal = terminal(field, 'X6', 325, 470, 'XT2', '2', 'Sensor switching signal');
const sensor = device(field, 'B1', 'ifm-ifs204', 650, 365, { marking: 'Field proximity sensor' });

const sensorPlus = 'Sensor +24 V', sensorReturn = 'Sensor return', switching = 'B1 switching signal';
const cpuKnife = device(cpuDisconnect, 'X31', 'phoenix-contact-3210156', 565, 350,
  { terminalStrip: 'XT8', position: '1', marking: 'CPU L+ disconnect', knifePosition: 'closed' });
for (const [key, title, cabinetRef, cabinetStart, cabinetEnd, terminalNumber, boundaryX] of [
  ['cpu-feed-in', 'External +24 V', externalPlus.ref, pin(externalPlus, '2'), point(645, 195), '1', 235],
  ['cpu-feed-out', 'CPU L+ after X31', cpu.ref, pin(cpu, 'X10:1'), point(650, 264), '2', 920]
]) {
  const cabinetWire = wire(cabinet, key + '-cabinet', 'External +24 V', [cabinetStart, cabinetEnd]);
  const terminal = pin(cpuKnife, terminalNumber);
  const terminalWire = wire(cpuDisconnect, key + '-terminal', 'External +24 V', [terminal, point(boundaryX, terminal.y)]);
  project.crossSheetConnections.push({ id: key, name: title, endpoints: [
    { sheetId: cabinet, wireId: cabinetWire.id, point: cabinetEnd, connector: { direction: cabinetEnd.x > cabinetStart.x ? 'right' : 'left', targetSheetId: cpuDisconnect, targetRef: cpuKnife.ref } },
    { sheetId: cpuDisconnect, wireId: terminalWire.id, point: point(boundaryX, terminal.y), connector: { direction: boundaryX > terminal.x ? 'right' : 'left', targetSheetId: cabinet, targetRef: cabinetRef } }
  ] });
}
wire(cabinet, 'external-return', sensorReturn, [pin(externalReturn, '2'), point(620, 245), point(620, 282), pin(cpu, 'X10:2')]);
wire(cabinet, 'sensor-plus', sensorPlus, [pin(cabinetSupply, '1:2'), point(525, 312), point(525, 318), pin(cpu, 'X10:4')]);
wire(cabinet, 'sensor-return', sensorReturn, [pin(cabinetSupply, '2:2'), point(525, 342), point(525, 336), pin(cpu, 'X10:5')]);
wire(cabinet, 'return-reference', sensorReturn, [point(690, 282), point(690, 336), point(690, 354), pin(cpu, 'X10:6')]);
wire(cabinet, 'sensor-input', switching, [pin(cabinetSignal, '2'), point(560, 440), point(560, 372), pin(cpu, 'X10:7')]);
wire(field, 'sensor-power', sensorPlus, [pin(fieldSupply, '1:2'), pin(sensor, '1')]);
wire(field, 'sensor-ground', sensorReturn, [pin(fieldSupply, '2:2'), point(505, 375), point(505, 385), pin(sensor, '3')]);
wire(field, 'sensor-output', switching, [pin(sensor, '4'), point(805, 365), point(805, 470), pin(fieldSignal, '2')]);

function connectTerminals(key, name, potential, from, fromPin, to, toPin, cableCore, sourceBoundaryX = 190, targetBoundaryX = 190, wireIds = [key + '-source', key + '-target']) {
  const source = pin(from, fromPin), target = pin(to, toPin);
  const send = wire(from.sheetId, wireIds[0], potential, [source, point(sourceBoundaryX, source.y)], cableCore);
  const receive = wire(to.sheetId, wireIds[1], potential, [target, point(targetBoundaryX, target.y)], cableCore);
  project.crossSheetConnections.push({ id: key, name, endpoints: [
    { sheetId: from.sheetId, wireId: send.id, point: point(send.x2, send.y2), connector: { direction: sourceBoundaryX > source.x ? 'right' : 'left', targetSheetId: to.sheetId, targetRef: to.ref } },
    { sheetId: to.sheetId, wireId: receive.id, point: point(receive.x2, receive.y2), connector: { direction: targetBoundaryX > target.x ? 'right' : 'left', targetSheetId: from.sheetId, targetRef: from.ref } }
  ] });
}

function connectCableCore(cableId, coreId, potential, from, fromPin, to, toPin, fieldBoundaryX = 190) {
  const key = cableId.toLowerCase().replace('-', '');
  const wireIds = [key + '-cabinet-' + coreId, key + '-field-' + coreId];
  connectTerminals(key + '-core-' + coreId, cableId + ':' + coreId + ' · ' + potential, potential,
    from, fromPin, to, toPin, { cableId, coreId }, 190, fieldBoundaryX, wireIds);
}

for (const [core, potential, from, fromPin, to, toPin] of [
  ['1', sensorPlus, cabinetSupply, '1:1', fieldSupply, '1:1'],
  ['2', sensorReturn, cabinetSupply, '2:1', fieldSupply, '2:1'],
  ['3', switching, cabinetSignal, '1', fieldSignal, '1']
]) connectCableCore('W-01', core, potential, from, fromPin, to, toPin);

const operatorFeed = terminal(cabinet, 'X7', 310, 274, 'XT1', '3', 'Operator station feed');
const startInput = terminal(cabinet, 'X8', 310, 480, 'XT1', '4', 'Start request');
const stopInput = terminal(cabinet, 'X9', 310, 520, 'XT1', '5', 'Operational stop request');
const stationFeed = terminal(operator, 'X10', 310, 250, 'XT3', '1', 'Operator station feed');
const stationStart = terminal(operator, 'X11', 795, 300, 'XT3', '2', 'Start request');
const stationStop = terminal(operator, 'X12', 795, 420, 'XT3', '3', 'Operational stop request');
const startSwitch = device(operator, 'S1', 'schneider-electric-xb5aa31', 575, 300, { marking: 'Start request' });
const stopSwitch = device(operator, 'S2', 'schneider-electric-xb5aa42', 575, 420, { marking: 'Operational stop request' });
const start = 'Start request', stop = 'Operational stop request';
wire(cabinet, 'station-feed', sensorPlus, [point(500, 312), point(500, 274), pin(operatorFeed, '2')]);
wire(cabinet, 'start-input', start, [pin(startInput, '2'), point(590, 480), point(590, 390), pin(cpu, 'X10:8')]);
wire(cabinet, 'stop-input', stop, [pin(stopInput, '2'), point(615, 520), point(615, 408), pin(cpu, 'X10:9')]);
const stationKnife = device(stationDisconnect, 'X51', 'phoenix-contact-3210156', 565, 350,
  { terminalStrip: 'XT18', position: '1', marking: 'Start and Stop common feed', knifePosition: 'closed' });
const stationSourceEnd = point(505, 170);
wire(operator, 'station-feed-in', sensorPlus, [pin(stationFeed, '2'), point(350, 250), point(350, 170), stationSourceEnd]);
const stationLinePin = pin(stationKnife, '1');
const stationLineEnd = point(235, stationLinePin.y);
const stationLineWire = wire(stationDisconnect, 'station-feed-in-landing', sensorPlus, [stationLinePin, stationLineEnd]);
project.crossSheetConnections.push({ id: 'station-feed-in', name: 'W-02 feed to X51', endpoints: [
  { sheetId: operator, wireId: 'station-feed-in-3', point: stationSourceEnd, connector: { direction: 'right', targetSheetId: stationDisconnect, targetRef: 'X51' } },
  { sheetId: stationDisconnect, wireId: stationLineWire.id, point: stationLineEnd, connector: { direction: 'left', targetSheetId: operator, targetRef: stationFeed.ref } }
] });
const stationOutlet = point(375, 250);
wire(operator, 'station-feed-trunk', sensorPlus, [stationOutlet, point(410, 250), point(410, 300), point(410, 420), pin(stopSwitch, '21')]);
const stationLoadPin = pin(stationKnife, '2');
const stationLoadEnd = point(920, stationLoadPin.y);
const stationLoadWire = wire(stationDisconnect, 'station-feed-out', sensorPlus, [stationLoadPin, stationLoadEnd]);
project.crossSheetConnections.push({ id: 'station-feed-out', name: 'X51 to Start and Stop common', endpoints: [
  { sheetId: stationDisconnect, wireId: stationLoadWire.id, point: stationLoadEnd, connector: { direction: 'right', targetSheetId: operator, targetRef: 'S1' } },
  { sheetId: operator, wireId: 'station-feed-trunk-1', point: stationOutlet, connector: { direction: 'left', targetSheetId: stationDisconnect, targetRef: 'X51' } }
] });
wire(operator, 'station-start-feed', sensorPlus, [point(410, 300), pin(startSwitch, '13')]);
wire(operator, 'station-start-return', start, [pin(startSwitch, '14'), pin(stationStart, '1')]);
wire(operator, 'station-stop-return', stop, [pin(stopSwitch, '22'), pin(stationStop, '1')]);
connectCableCore('W-02', '1', sensorPlus, operatorFeed, '1', stationFeed, '1');
connectCableCore('W-02', '2', start, startInput, '1', stationStart, '2', 920);
connectCableCore('W-02', '3', stop, stopInput, '1', stationStop, '2', 920);

const peTerminal = (sheetId, ref, x, y, strip, position, marking) =>
  terminal(sheetId, ref, x, y, strip, position, marking, 'phoenix-contact-3209536');
const peSource = peTerminal(cabinet, 'X13', 310, 690, 'XT0', '3', 'Incoming PE boundary');
const peEntry = peTerminal(protectiveEarth, 'X14', 310, 275, 'XT4', '1', 'PE entry');
const peField = peTerminal(protectiveEarth, 'X15', 650, 275, 'XT4', '2', 'Field PE branch');
const peOperator = peTerminal(protectiveEarth, 'X16', 650, 410, 'XT4', '3', 'Operator station PE branch');
const fieldPeBoundary = peTerminal(field, 'X17', 410, 690, 'XT2', '3', 'Field equipment PE boundary');
const operatorPeBoundary = peTerminal(operator, 'X18', 410, 715, 'XT3', '4', 'Operator enclosure PE boundary');
wire(protectiveEarth, 'pe-trunk', 'PE', [pin(peEntry, '2'), pin(peField, '1')]);
wire(protectiveEarth, 'pe-operator-branch', 'PE', [point(490, 275), point(490, 410), pin(peOperator, '1')]);
connectTerminals('pe-incoming', 'Incoming PE', 'PE', peSource, '1', peEntry, '1');
connectTerminals('pe-field', 'Field protective conductor', 'PE', peField, '2', fieldPeBoundary, '1', null, 870);
connectTerminals('pe-operator', 'Operator station protective conductor', 'PE', peOperator, '2', operatorPeBoundary, '1', null, 870);

const pressureFeed = terminal(cabinet, 'X19', 1100, 200, 'XT1', '6', 'Pressure sensor supply');
const pressureReturn = terminal(cabinet, 'X20', 1100, 230, 'XT1', '7', 'Pressure sensor and AI0 return');
const pressureInput = terminal(cabinet, 'X21', 1100, 282, 'XT1', '8', 'Pressure signal to AI0');
const remoteFeed = terminal(pressure, 'X22', 325, 300, 'XT5', '1', 'Pressure sensor supply');
const remoteReturn = terminal(pressure, 'X23', 325, 425, 'XT5', '2', 'Pressure sensor return');
const remoteSignal = terminal(pressure, 'X24', 865, 340, 'XT5', '3', 'OUT2 analog voltage');
const pressureSensor = device(pressure, 'B2', 'ifm-pn2070', 650, 365, {
  marking: 'Field pressure transducer',
  signalConfigurationNote: 'Illustrative connection assumes OUT2 configured for 0–10 V.'
});
const pressureSignal = 'B2 analog voltage', externalSupply = 'External +24 V';
wire(cabinet, 'pressure-feed', externalSupply, [point(585, 195), point(585, 126), point(1055, 126), point(1055, 180), point(1055, 200), pin(pressureFeed, '1')]);
wire(cabinet, 'pressure-return', sensorReturn, [point(565, 245), point(565, 155), point(1020, 155), point(1020, 230), pin(pressureReturn, '1')]);
wire(cabinet, 'pressure-reference', sensorReturn, [point(1020, 230), point(1020, 250), point(1020, 264), pin(cpu, 'X11:1')]);
const pressureKnife = device(pressureDisconnect, 'X32', 'phoenix-contact-3210156', 565, 350,
  { terminalStrip: 'XT9', position: '1', marking: 'AI0 signal disconnect', knifePosition: 'closed' });
for (const [key, cabinetRef, points, terminalNumber, boundaryX] of [
  ['pressure-signal-in', pressureInput.ref, [pin(pressureInput, '1'), point(1058, 282), point(1058, 254), point(1160, 254)], '1', 235],
  ['pressure-signal-out', cpu.ref, [pin(cpu, 'X11:2'), point(998, 282), point(998, 313), point(1085, 313)], '2', 920]
]) {
  wire(cabinet, key + '-cabinet', pressureSignal, points);
  const terminal = pin(pressureKnife, terminalNumber);
  const terminalWire = wire(pressureDisconnect, key + '-terminal', pressureSignal, [terminal, point(boundaryX, terminal.y)]);
  project.crossSheetConnections.push({ id: key, name: key.endsWith('in') ? 'XT1 pressure signal' : 'CPU AI0 signal', endpoints: [
    { sheetId: cabinet, wireId: key + '-cabinet-' + (points.length - 1), point: points.at(-1), connector: { direction: 'right', targetSheetId: pressureDisconnect, targetRef: pressureKnife.ref } },
    { sheetId: pressureDisconnect, wireId: terminalWire.id, point: point(boundaryX, terminal.y), connector: { direction: boundaryX > terminal.x ? 'right' : 'left', targetSheetId: cabinet, targetRef: cabinetRef } }
  ] });
}
wire(pressure, 'transducer-feed', externalSupply, [pin(remoteFeed, '2'), point(485, 300), point(485, 340), pin(pressureSensor, '1')]);
wire(pressure, 'transducer-return', sensorReturn, [pin(remoteReturn, '2'), point(485, 425), point(485, 390), pin(pressureSensor, '3')]);
wire(pressure, 'transducer-output', pressureSignal, [pin(pressureSensor, '2'), pin(remoteSignal, '1')]);
for (const [coreId, potential, source, target, targetPin, boundary] of [
  ['1', externalSupply, pressureFeed, remoteFeed, '1', 190],
  ['2', sensorReturn, pressureReturn, remoteReturn, '1', 190],
  ['3', pressureSignal, pressureInput, remoteSignal, '2', 1010]
]) {
  connectTerminals('w03-core-' + coreId, 'W-03:' + coreId + ' · ' + potential, potential,
    source, '2', target, targetPin, { cableId: 'W-03', coreId }, 1220, boundary);
}

const indicatorOutput = terminal(cabinet, 'X25', 1100, 414, 'XT1', '9', 'Field indication output');
const indicatorReturn = terminal(cabinet, 'X26', 1100, 350, 'XT1', '10', 'Field indication return');
const fieldIndicatorInput = terminal(indicator, 'X27', 325, 330, 'XT6', '1', 'Switched +24 V from DQ a.0');
const fieldIndicatorReturn = terminal(indicator, 'X28', 870, 330, 'XT6', '2', 'Indicator 0 V');
const lamp = device(indicator, 'H1', 'schneider-electric-xb5avb3', 610, 330, { marking: 'PLC-controlled field indication' });
const indicatorSignal = 'H1 switched output';
wire(cabinet, 'digital-output-feed', externalSupply, [point(1055, 180), point(1045, 180), point(1045, 382), pin(cpu, 'X12:1')]);
wire(cabinet, 'digital-output-common', sensorReturn, [point(1020, 250), point(1028, 250), point(1028, 350), point(1028, 398), pin(cpu, 'X12:2')]);
wire(cabinet, 'indicator-return', sensorReturn, [point(1028, 350), pin(indicatorReturn, '1')]);
wire(cabinet, 'indicator-output', indicatorSignal, [pin(cpu, 'X12:3'), pin(indicatorOutput, '1')]);
const lampKnife = device(indicatorDisconnect, 'X47', 'phoenix-contact-3210156', 565, 350,
  { terminalStrip: 'XT16', position: '1', marking: 'H1 command disconnect', knifePosition: 'closed' });
connectTerminals('lamp-command-in', 'W-04 command to X47', indicatorSignal,
  fieldIndicatorInput, '2', lampKnife, '1', null, 405, 235);
connectTerminals('lamp-command-out', 'X47 to H1', indicatorSignal,
  lampKnife, '2', lamp, 'X1', null, 920, 493, ['lamp-command-out-source', 'lamp-input']);
wire(indicator, 'lamp-return', sensorReturn, [pin(lamp, 'X2'), pin(fieldIndicatorReturn, '1')]);
connectTerminals('w04-core-1', 'W-04:1 · ' + indicatorSignal, indicatorSignal,
  indicatorOutput, '2', fieldIndicatorInput, '1', { cableId: 'W-04', coreId: '1' }, 1220, 190);
connectTerminals('w04-core-2', 'W-04:2 · Control 0 V', sensorReturn,
  indicatorReturn, '2', fieldIndicatorReturn, '2', { cableId: 'W-04', coreId: '2' }, 1220, 1040);

const peIndicator = peTerminal(protectiveEarth, 'X29', 650, 480, 'XT4', '4', 'Indicator enclosure PE branch');
const indicatorPeBoundary = peTerminal(indicatorEarth, 'X30', 700, 330, 'XT7', '1', 'Indicator enclosure bonding boundary');
wire(protectiveEarth, 'pe-indicator-branch', 'PE', [point(490, 410), point(490, 480), pin(peIndicator, '1')]);
connectTerminals('pe-indicator', 'Indicator enclosure protective conductor', 'PE',
  peIndicator, '2', indicatorPeBoundary, '1', null, 870, 260);

for (const [key, ref, testSheet, strip, position, marking, potential, originSheet, hostId, junction, end, row, targetRef] of [
  ['ai0-test', 'X33', pressureTest, 'XT10', '1', 'AI0 after X32', pressureSignal, pressureDisconnect, 'pressure-signal-out-terminal-1', point(735, 350), point(845, 445), 320, 'X32'],
  ['2m-test', 'X34', pressureTest, 'XT10', '2', '2M analog common', sensorReturn, cabinet, 'pressure-reference-3', point(1000, 264), point(1160, 298), 410, 'A1'],
  ['cpu-plus-test', 'X35', cpuSupplyTest, 'XT11', '1', 'CPU L+ after X31', 'External +24 V', cpuDisconnect, 'cpu-feed-out-terminal-1', point(745, 350), point(855, 445), 320, 'X31'],
  ['cpu-return-test', 'X36', cpuSupplyTest, 'XT11', '2', 'CPU M / control 0 V', sensorReturn, cabinet, 'external-return-1', point(545, 245), point(355, 220), 410, 'X4'],
  ['incoming-plus-test', 'X49', incomingSupplyTest, 'XT17', '1', 'Incoming +24 V before X31', externalSupply, cpuDisconnect, 'cpu-feed-in-terminal-1', point(405, 350), point(300, 445), 320, 'X31'],
  ['incoming-return-test', 'X50', incomingSupplyTest, 'XT17', '2', 'Incoming control 0 V', sensorReturn, cabinet, 'external-return-2', point(620, 260), point(340, 270), 410, 'X4'],
  ['indicator-output-test', 'X37', indicatorTest, 'XT12', '1', 'H1 switched output', indicatorSignal, indicator, 'lamp-input-1', point(540, 330), point(260, 435), 320, 'H1'],
  ['indicator-return-test', 'X38', indicatorTest, 'XT12', '2', 'H1 control 0 V', sensorReturn, indicator, 'lamp-return-1', point(750, 330), point(960, 435), 410, 'H1'],
  ['start-request-test', 'X39', operatorTest, 'XT13', '1', 'Start request to DI a.1', start, operator, 'station-start-return-1', point(710, 300), point(1000, 350), 320, 'S1'],
  ['stop-request-test', 'X40', operatorTest, 'XT13', '2', 'Operational stop request to DI a.2', stop, operator, 'station-stop-return-1', point(710, 420), point(1000, 470), 410, 'S2'],
  ['operator-feed-test', 'X48', operatorTest, 'XT13', '3', 'Operator station common feed', sensorPlus, operator, 'station-feed-trunk-1', point(380, 250), point(215, 200), 230, 'X10'],
  ['station-line-test', 'X52', stationFeedTest, 'XT19', '1', 'W-02 feed before X51', sensorPlus, stationDisconnect, stationLineWire.id, point(405, 350), point(275, 440), 320, 'X51'],
  ['station-load-test', 'X53', stationFeedTest, 'XT19', '2', 'Start and Stop feed after X51', sensorPlus, stationDisconnect, stationLoadWire.id, point(745, 350), point(900, 440), 410, 'X51'],
  ['proximity-feed-test', 'X41', proximityTest, 'XT14', '1', 'B1 sensor +24 V', sensorPlus, field, 'sensor-power-1', point(465, 345), point(250, 275), 270, 'B1'],
  ['proximity-return-test', 'X42', proximityTest, 'XT14', '2', 'B1 sensor return', sensorReturn, field, 'sensor-ground-1', point(455, 375), point(230, 418), 360, 'B1'],
  ['proximity-output-test', 'X43', proximityTest, 'XT14', '3', 'B1 output to DI a.0', switching, field, 'sensor-output-1', point(765, 365), point(970, 405), 450, 'B1'],
  ['transmitter-feed-test', 'X44', transmitterTest, 'XT15', '1', 'B2 supply', externalSupply, pressure, 'transducer-feed-1', point(430, 300), point(235, 255), 270, 'B2'],
  ['transmitter-return-test', 'X45', transmitterTest, 'XT15', '2', 'B2 return', sensorReturn, pressure, 'transducer-return-1', point(430, 425), point(235, 485), 360, 'B2'],
  ['transmitter-output-test', 'X46', transmitterTest, 'XT15', '3', 'B2 OUT2 before X32', pressureSignal, pressure, 'transducer-output-1', point(775, 340), point(1020, 405), 450, 'B2']
]) {
  const host = project.objects.find(object => object.id === hostId);
  host.bends = [{ ...junction, junction: true }];
  wire(originSheet, key + '-branch', potential, [junction, point(junction.x, end.y), end]);
  const testPoint = terminal(testSheet, ref, 560, row, strip, position, marking);
  const landing = wire(testSheet, key + '-landing', potential, [pin(testPoint, '1'), point(240, row)]);
  project.crossSheetConnections.push({ id: key, name: marking, endpoints: [
    { sheetId: originSheet, wireId: key + '-branch-2', point: end, connector: { direction: end.x > junction.x ? 'right' : 'left', targetSheetId: testSheet, targetRef: ref } },
    { sheetId: testSheet, wireId: landing.id, point: point(240, row), connector: { direction: 'left', targetSheetId: originSheet, targetRef } }
  ] });
}

for (const [sheetId, title, note] of [
  [cabinet, 'XT1 · CONTROLLER MARSHALLING', 'XT0 is the external supply boundary. A1 sensor supply feeds XT1; X10:7 receives the PNP switching signal.'],
  [field, 'XT2 · FIELD SENSOR MARSHALLING', 'W-01 cores 1, 2 and 3 carry sensor supply, return and switching signal through XT2.'],
  [operator, 'XT3 · OPERATOR STATION MARSHALLING', 'W-02 carries a common feed, a normally open Start request and a normally closed operational Stop request.'],
  [protectiveEarth, 'XT4 · PROTECTIVE-EARTH DISTRIBUTION', 'Incoming PE is routed separately to the field equipment and operator enclosure terminal boundaries.'],
  [pressure, 'XT5 · FIELD PRESSURE INPUT', 'W-03 carries external +24 V, the shared 0 V reference and B2 OUT2 to A1 AI0.'],
  [indicator, 'XT6 · PLC FIELD INDICATION', 'W-04 carries DQ a.0 switched power and 0 V to the H1 indicator.'],
  [indicatorEarth, 'XT7 · INDICATOR ENCLOSURE PE', 'X30 records the enclosure bonding boundary on the separate XT4 protective-earth net.'],
  [cpuDisconnect, 'XT8 · CPU CONTROL-SUPPLY DISCONNECT', 'Open X31 to separate CPU L+ from XT0. The pressure transmitter and DQ output-group feed retain continuity to XT0.'],
  [pressureDisconnect, 'XT9 · PRESSURE SIGNAL DISCONNECT', 'Open X32 to separate B2 OUT2 from AI0. B2 supply and analog common retain continuity.'],
  [pressureTest, 'XT10 · PLC-SIDE AI0 VOLTAGE TEST', 'X33 follows AI0 downstream of X32. X34 provides the separate 2M reference.'],
  [cpuSupplyTest, 'XT11 · CPU SUPPLY VOLTAGE TEST', 'X35 follows CPU L+ downstream of X31. X36 connects to CPU M and the control 0 V net.'],
  [indicatorTest, 'XT12 · FIELD INDICATOR VOLTAGE TEST', 'X37 follows the DQ a.0 signal at H1:X1. X38 follows the 0 V return at H1:X2.'],
  [operatorTest, 'XT13 · OPERATOR REQUEST TEST TERMINALS', 'X48 traces the common feed. X39 traces Start to DI a.1 and X40 traces operational Stop to DI a.2.'],
  [proximityTest, 'XT14 · PROXIMITY SENSOR TEST TERMINALS', 'X41 traces B1 supply, X42 traces sensor return, and X43 traces B1 OUT to DI a.0.'],
  [transmitterTest, 'XT15 · PRESSURE TRANSMITTER FIELD TEST', 'X44 and X45 trace B2 supply and return. X46 stays with B2 OUT2 when X32 disconnects the PLC input.'],
  [indicatorDisconnect, 'XT16 · FIELD INDICATOR COMMAND DISCONNECT', 'Open X47 to separate H1 and X37 from DQ a.0. H1 and X38 retain their 0 V return.'],
  [incomingSupplyTest, 'XT17 · INCOMING CONTROL SUPPLY TEST', 'X49 traces incoming +24 V before X31. X50 traces the incoming 0 V boundary.'],
  [stationDisconnect, 'XT18 · OPERATOR STATION FEED DISCONNECT', 'Open X51 to isolate the Start and Stop common feed without changing their PLC input wiring.'],
  [stationFeedTest, 'XT19 · OPERATOR STATION FEED CONTINUITY', 'X52 traces the W-02 feed before X51. X53 traces the shared Start and Stop feed after X51.']
]) {
  project.objects.push({ id: sheetId + '-title', sheetId, kind: 'text', x: 105, y: 97, text: title });
  project.objects.push({ id: sheetId + '-note', sheetId, kind: 'text', x: 105, y: 565, text: note });
  project.objects.push({ id: sheetId + '-scope', sheetId, kind: 'text', x: 105, y: 602,
    text: 'Reference drawing. External supply hardware, cable construction, conductor sizing and PLC logic remain unassigned.' });
}
project.objects.push({ id: operator + '-operational-scope', sheetId: operator, kind: 'text', x: 105, y: 640,
  text: 'The Stop contact documents a PLC input request. Emergency-stop and safety functions are outside this drawing.' });
project.objects.push({ id: protectiveEarth + '-scope-review', sheetId: protectiveEarth, kind: 'text', x: 105, y: 640,
  text: 'The drawing defines terminal connectivity. Physical bonding paths, rail mounting and protective-conductor sizing require review.' });
project.objects.push({ id: pressure + '-configuration', sheetId: pressure, kind: 'text', x: 105, y: 640,
  text: 'Set OUT2 to voltage mode and verify load and scaling against actual equipment. OUT1 is unused; no process range is assigned.' });
project.objects.push({ id: indicator + '-function', sheetId: indicator, kind: 'text', x: 105, y: 640,
  text: 'H1 indicates an energized output. The drawing leaves its PLC command and process meaning unassigned.' });

const wiredProject = JSON.parse(engine.serializeProject(project));
const report = engine.analyzeProject(wiredProject);
const errors = (report.findings || []).filter(finding => finding.severity === 'error');
if (!report.valid || report.openEndpointCount || report.geometryErrorCount || errors.length) throw Error(JSON.stringify({ errors, report: report.errors, open: report.openEndpoints }));
const wireReport = engine.wireList(wiredProject);
if (!wireReport.valid) throw Error(wireReport.errors.join(' '));
const cores = new Map();
for (const row of wireReport.rows.filter(row => row.cableId)) {
  const key = row.cableId + ':' + row.coreId;
  if (!cores.has(key)) cores.set(key, []);
  cores.get(key).push(row);
}
const sheetNumbers = new Map(project.sheets.map(sheet => [sheet.id, sheet.number]));
project.sheets.push({ id: cableSchedule, number: 'A4/001', name: 'Field cable core terminations', projectSectionId: 'A4' });
const scheduleText = (id, y, text) =>
  project.objects.push({ id, sheetId: cableSchedule, kind: 'text', x: 105, y, text });
scheduleText(cableSchedule + '-title', 96, 'FIELD CABLE CORE TERMINATIONS');
scheduleText(cableSchedule + '-columns', 140, 'Cable and core | Signal | Drawing and terminal at each end');
[...cores].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).forEach(([key, rows], index) => {
  const ends = rows.flatMap(row => [...row.startPinRefs, ...row.endPinRefs].map(pinRef => sheetNumbers.get(row.sheetId) + ' ' + pinRef));
  if (ends.length !== 2) throw Error('Expected two terminations for ' + key);
  scheduleText(cableSchedule + '-' + key, 180 + 43 * index, [key, rows[0].potential, ...ends].join(' | '));
});
scheduleText(cableSchedule + '-scope', 690, 'Export the Cable Schedule after editing to get the current cable assignments.');

const ioSchedule = 'marshalling-io-schedule';
const ioReport = engine.plcIoList(wiredProject);
if (!ioReport.valid) throw Error(ioReport.errors.join(' '));
project.sheets.push({ id: ioSchedule, number: 'A4/002', name: 'PLC I/O and connected terminals', projectSectionId: 'A4' });
const ioText = (id, x, y, text) =>
  project.objects.push({ id: ioSchedule + '-' + id, sheetId: ioSchedule, kind: 'text', x, y, text });
ioText('title', 105, 96, 'WIRED PLC CHANNELS AND CONNECTED TERMINALS');
let rowY = 146;
for (const row of ioReport.rows.filter(row => row.netId)) {
  const key = row.ref.toLowerCase() + '-' + row.terminal.replace(':', '-').toLowerCase();
  ioText(key, 105, rowY, [row.sheet, row.ref, row.partNumber, row.terminal, row.channel].join(' | '));
  for (let index = 0; index < row.connectedPins.length; index += 4) {
    rowY += 25;
    ioText(key + '-pins-' + index, 135, rowY, row.connectedPins.slice(index, index + 4).join(' · '));
  }
  rowY += 46;
}
ioText('scope', 105, rowY, 'Export the PLC I/O list after editing to get the current channel assignments.');

const terminalReport = engine.terminalList(wiredProject);
if (!terminalReport.valid) throw Error(terminalReport.errors.join(' '));
const positions = [...new Map(terminalReport.rows.map(row => [row.ref, row])).values()]
  .sort((a, b) => a.strip.localeCompare(b.strip, undefined, { numeric: true })
    || a.position.localeCompare(b.position, undefined, { numeric: true }));
for (const [page, first, last] of [[3, 0, 2], [4, 3, 8], [5, 9, 19]]) {
  const sheetId = 'marshalling-terminal-index-' + page;
  const title = 'Terminal index XT' + first + '–XT' + last;
  project.sheets.push({ id: sheetId, number: 'A4/00' + page, name: title, projectSectionId: 'A4' });
  const label = (id, y, text) => project.objects.push({ id: sheetId + '-' + id, sheetId, kind: 'text', x: 105, y, text });
  label('title', 96, title.toUpperCase());
  label('columns', 135, 'Strip:Position | Tag | Drawing | Part number | Marking');
  positions.filter(row => {
    const stripNumber = Number(row.strip.slice(2));
    return stripNumber >= first && stripNumber <= last;
  }).forEach((row, index) => {
    label(row.ref.toLowerCase(), 165 + 28 * index, [row.strip + ':' + row.position, row.ref, row.sheet, row.partNumber, row.marking].join(' | '));
  });
  label('scope', 715, 'Export the Terminal List after editing for current positions and pin connectivity.');
}
const continuity = 'marshalling-isolation-continuity';
project.sheets.push({ id: continuity, number: 'A4/006', name: 'X31, X32 and X47 continuity checks', projectSectionId: 'A4' });
const continuityText = (id, y, text) =>
  project.objects.push({ id: continuity + '-' + id, sheetId: continuity, kind: 'text', x: 105, y, text });
continuityText('title', 96, 'CPU SUPPLY, PRESSURE SIGNAL AND INDICATOR CONTINUITY');
continuityText('columns', 144, 'Terminal pair | Knife closed | Knife open');
const pinNet = (analysis, ref, number) => analysis.globalNets.find(net =>
  net.pins.some(pin => pin.ref === ref && pin.number === number));
let checkY = 194;
for (const [ref, label, pairs] of [
  ['X31', 'CPU supply disconnect', [
    ['X3', '2', 'X35', '1', false], ['X35', '1', 'A1', 'X10:1', true], ['X36', '1', 'A1', 'X10:2', true]
  ]],
  ['X32', 'Pressure signal disconnect', [
    ['X46', '1', 'X33', '1', false], ['X33', '1', 'A1', 'X11:2', true], ['X34', '1', 'A1', 'X11:1', true]
  ]],
  ['X47', 'Field indicator command disconnect', [
    ['A1', 'X12:3', 'X37', '1', false], ['X37', '1', 'H1', 'X1', true], ['X38', '1', 'H1', 'X2', true]
  ]]
]) {
  const openProject = structuredClone(wiredProject);
  openProject.objects.find(object => object.ref === ref).properties.knifePosition = 'open';
  const openReport = engine.analyzeProject(openProject);
  if (!openReport.valid || openReport.openEndpointCount) throw Error('Invalid isolation case for ' + ref);
  continuityText(ref + '-title', checkY, ref + ' · ' + label);
  checkY += 32;
  for (const [from, fromPin, to, toPin, shouldStayConnected] of pairs) {
    const closedFrom = pinNet(report, from, fromPin), closedTo = pinNet(report, to, toPin);
    const openFrom = pinNet(openReport, from, fromPin), openTo = pinNet(openReport, to, toPin);
    if (!closedFrom || closedFrom !== closedTo || !openFrom || !openTo || (openFrom === openTo) !== shouldStayConnected) {
      throw Error('Unexpected continuity in ' + ref + ' case: ' + from + ' to ' + to);
    }
    continuityText(ref + '-' + from, checkY, from + ':' + fromPin + ' to ' + to + ':' + toPin
      + ' | Connected | ' + (openFrom === openTo ? 'Connected' : 'Separated'));
    checkY += 32;
  }
  checkY += 24;
}
continuityText('scope', checkY, 'Expected connectivity from the CAD model. Field measurement results are unassigned.');
const serialized = engine.serializeProject(project);
if (process.argv.includes('--write')) fs.writeFileSync(file, serialized + '\n');
else if (!isDeepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(serialized))) throw Error('Terminal-marshalling drawing is out of date.');
