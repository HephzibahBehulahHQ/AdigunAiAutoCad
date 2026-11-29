'use strict';

const fs = require('node:fs');
const path = require('node:path');
require('../cad-engine.js');
const engine = globalThis.AdigunCADEngine;
const file = path.join(__dirname, '../examples/real-projects/pneumatic-pick-place.adigun.json');

const cabinet = 'pick-place-plc';
const sensors = 'pick-place-position-sensors';
const retractedSensor = 'pick-place-retracted-sensor';
const extendedSensor = 'pick-place-extended-sensor';
const gripperValve = 'pick-place-gripper-valve-interface';
const slideValve = 'pick-place-slide-valve-interface';
const gripperStatus = 'pick-place-gripper-valve-status';
const slideStatus = 'pick-place-slide-valve-status';
const valveStatusTest = 'pick-place-remote-status-test';
const valveStatusFeed = 'pick-place-remote-status-feed';
const cpuSupplyIndicator = 'pick-place-cpu-supply-indicator';
const outputSupplyIndicator = 'pick-place-output-supply-indicator';
const sensorSupplyIndicators = 'pick-place-sensor-supply-indicators';
const stationEarth = 'pick-place-operator-station-earth';
const gripperEarth = 'pick-place-gripper-enclosure-earth';
const valvePower = 'pick-place-valve-power-boundary';
const valveSupply = 'pick-place-valve-supply-ps2';
const valveIsolation = 'pick-place-valve-power-disconnect';
const valveSupplyIndicators = 'pick-place-valve-supply-indicators';
const valveGroups = [
  ['pick-place-gripper-power-disconnect', 'Gripper', 'XT37', 'X94', 'X95'],
  ['pick-place-slide-power-disconnect', 'Slide', 'XT38', 'X96', 'X97']
];
const valveCoils = [
  ['pick-place-vacuum-coil', 'Vacuum', 'X58', 'X59'],
  ['pick-place-release-coil', 'Release', 'X60', 'X61'],
  ['pick-place-extend-coil', 'Slide extend', 'X62', 'X63'],
  ['pick-place-retract-coil', 'Slide retract', 'X64', 'X65']
];
const vacuum = 'pick-place-vacuum-pilot';
const release = 'pick-place-release-pilot';
const confirmation = 'pick-place-vacuum-confirmation';
const airPressure = 'pick-place-air-pressure-confirmation';
const extend = 'pick-place-slide-extend';
const retract = 'pick-place-slide-retract';
const interlock = 'pick-place-slide-interlock';
const power = 'pick-place-control-supply';
const cabinetEarth = 'pick-place-cabinet-protective-earth';
const fieldEarth = 'pick-place-field-protective-earth';
const station = 'pick-place-local-operator-station';
const sensorTest = 'pick-place-sensor-test-access';
const motionTest = 'pick-place-motion-command-test';
const gripperTest = 'pick-place-gripper-command-test';
const feedbackTest = 'pick-place-pressure-feedback-test';
const outputSupply = 'pick-place-output-supply-disconnect';
const cpuSupply = 'pick-place-cpu-supply-disconnect';
const switchSupply = 'pick-place-field-switch-supply';
const positionSignal = 'pick-place-position-signal-disconnects';
const stationTest = 'pick-place-operator-station-disconnects';
const readyIndicator = 'pick-place-ready-indicator';
const faultIndicator = 'pick-place-fault-indicator';
const ioSchedule = 'pick-place-plc-io-schedule';
const project = {
  product: 'AdigunAiAutoCad',
  project: 'Pneumatic pick-and-place controls',
  revision: '1.45',
  description: 'Native PLC wiring for slide position sensing and isolated vacuum, release, and slide motion pilot interfaces.',
  activeSheet: cabinet,
  sheets: [
    { id: cabinet, number: 'A2/001', name: 'PLC power and I/O', projectSectionId: 'A2' },
    { id: sensors, number: 'A2/002', name: 'Slide sensor supply marshalling', projectSectionId: 'A2' },
    { id: vacuum, number: 'A2/003', name: 'Vacuum pilot interface', projectSectionId: 'A2' },
    { id: release, number: 'A2/004', name: 'Release pilot interface', projectSectionId: 'A2' },
    { id: confirmation, number: 'A2/005', name: 'Vacuum achieved switch interface', projectSectionId: 'A2' },
    { id: airPressure, number: 'A2/006', name: 'Compressed-air pressure switch interface', projectSectionId: 'A2' },
    { id: extend, number: 'A2/007', name: 'Slide extend pilot interface', projectSectionId: 'A2' },
    { id: retract, number: 'A2/008', name: 'Slide retract pilot interface', projectSectionId: 'A2' },
    { id: interlock, number: 'A2/009', name: 'Opposite-command slide inhibit', projectSectionId: 'A2' },
    { id: power, number: 'A2/010', name: 'PS1 control supply and AC inlet', projectSectionId: 'A2' },
    { id: cabinetEarth, number: 'A2/011', name: 'Cabinet protective-earth distribution', projectSectionId: 'A2' },
    { id: fieldEarth, number: 'A2/012', name: 'Remote valve and slide frame PE terminals', projectSectionId: 'A2' },
    { id: station, number: 'A2/013', name: 'Local start and operational stop station', projectSectionId: 'A2' },
    { id: sensorTest, number: 'A2/014', name: 'Position sensor feed disconnect and test terminals', projectSectionId: 'A2' },
    { id: motionTest, number: 'A2/015', name: 'Slide command disconnect and test terminals', projectSectionId: 'A2' },
    { id: gripperTest, number: 'A2/016', name: 'Vacuum and release command disconnect and test terminals', projectSectionId: 'A2' },
    { id: feedbackTest, number: 'A2/017', name: 'Vacuum and air-pressure feedback test terminals', projectSectionId: 'A2' },
    { id: outputSupply, number: 'A2/018', name: 'PLC output group supply disconnect and test access', projectSectionId: 'A2' },
    { id: cpuSupply, number: 'A2/019', name: 'PLC CPU supply disconnect and test access', projectSectionId: 'A2' },
    { id: switchSupply, number: 'A2/020', name: 'Field switch supply disconnects', projectSectionId: 'A2' },
    { id: positionSignal, number: 'A2/021', name: 'Slide position signal disconnects', projectSectionId: 'A2' },
    { id: stationTest, number: 'A2/022', name: 'Operator station cable disconnects', projectSectionId: 'A2' },
    { id: readyIndicator, number: 'A2/023', name: 'Local cycle-ready indicator', projectSectionId: 'A2' },
    { id: faultIndicator, number: 'A2/024', name: 'Local fault-request indicator', projectSectionId: 'A2' },
    { id: retractedSensor, number: 'A2/025', name: 'B1 retracted sensor cable termination', projectSectionId: 'A2' },
    { id: extendedSensor, number: 'A2/026', name: 'B2 extended sensor cable termination', projectSectionId: 'A2' },
    { id: gripperValve, number: 'A2/027', name: 'Remote gripper valve cable termination', projectSectionId: 'A2' },
    { id: slideValve, number: 'A2/028', name: 'Remote slide valve cable termination', projectSectionId: 'A2' },
    { id: gripperStatus, number: 'A2/029', name: 'Remote gripper valve status input', projectSectionId: 'A2' },
    { id: slideStatus, number: 'A2/030', name: 'Remote slide valve status input', projectSectionId: 'A2' },
    { id: valveStatusTest, number: 'A2/031', name: 'Remote valve status disconnects and test points', projectSectionId: 'A2' },
    { id: valveStatusFeed, number: 'A2/032', name: 'Remote valve status feed disconnects', projectSectionId: 'A2' },
    { id: cpuSupplyIndicator, number: 'A2/033', name: 'CPU supply voltage indicator', projectSectionId: 'A2' },
    { id: outputSupplyIndicator, number: 'A2/034', name: 'Output group supply voltage indicator', projectSectionId: 'A2' },
    { id: sensorSupplyIndicators, number: 'A2/035', name: 'Slide sensor supply diagnostic indicators', projectSectionId: 'A2' },
    { id: stationEarth, number: 'A2/036', name: 'Operator station protective-earth boundary', projectSectionId: 'A2' },
    { id: gripperEarth, number: 'A2/037', name: 'Gripper enclosure protective-earth boundary', projectSectionId: 'A2' },
    { id: valvePower, number: 'A2/038', name: '24 V valve power distribution', projectSectionId: 'A2' },
    ...valveCoils.map(([id, name], index) => ({
      id, number: 'A2/' + String(index + 39).padStart(3, '0'), name: name + ' valve coil circuit', projectSectionId: 'A2'
    })),
    { id: valveSupply, number: 'A2/043', name: 'PS2 valve power supply and AC inlet', projectSectionId: 'A2' },
    { id: valveIsolation, number: 'A2/044', name: 'Valve distribution disconnect and test access', projectSectionId: 'A2' },
    ...valveCoils.map(([id, name], index) => ({
      id: id + '-disconnect', number: 'A2/' + String(index + 45).padStart(3, '0'),
      name: name + ' winding disconnect and test point', projectSectionId: 'A2'
    })),
    { id: valveSupplyIndicators, number: 'A2/049', name: 'Valve power diagnostic indicators', projectSectionId: 'A2' },
    ...valveCoils.map(([id, name], index) => ({
      id: id + '-voltage', number: 'A2/' + String(index + 50).padStart(3, '0'),
      name: name + ' winding voltage indication', projectSectionId: 'A2'
    })),
    ...valveGroups.map(([id, name], index) => ({
      id, number: 'A2/' + String(index + 54).padStart(3, '0'), name: name + ' valve group feed isolation', projectSectionId: 'A2'
    })),
    ...valveCoils.map(([id, name], index) => ({
      id: id + '-suppression', number: 'A2/' + String(index + 56).padStart(3, '0'),
      name: name + ' winding suppression', projectSectionId: 'A2'
    })),
    ...valveCoils.map(([id, name], index) => ({
      id: id + '-relay-indicator', number: 'A2/' + String(index + 60).padStart(3, '0'),
      name: name + ' PLC command indication', projectSectionId: 'A2'
    })),
    { id: ioSchedule, number: 'A4/001', name: 'Wired PLC I/O schedule', projectSectionId: 'A4' }
  ],
  objects: [],
  crossSheetConnections: []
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

function connectSheets(id, potential, cabinetEnd, fieldEnd, cable) {
  const endpoints = [cabinetEnd, fieldEnd].map(({ sheet, ref, connection, edge, direction, bends }, index) => {
    const other = index === 0 ? fieldEnd : cabinetEnd;
    const segment = wire(sheet, id + (index === 0 ? '-cabinet' : '-field'), potential, connection, edge, bends);
    if (cable) Object.assign(segment, cable);
    return { sheetId: sheet, wireId: segment.id, point: edge, connector: { direction, targetSheetId: other.sheet, targetRef: other.ref } };
  });
  project.crossSheetConnections.push({ id, name: potential, endpoints });
}

const plc = device(cabinet, 'A1', 'siemens-6es7212-1ae40-0xb0', 730, 360);
const plus = terminal(cabinet, 'X1', 355, 234, 'XT1', '1', 'PS1 control feed');
const zero = terminal(cabinet, 'X2', 355, 280, 'XT1', '2', 'PS1 control return');
const b1 = device(retractedSensor, 'B1', 'ifm-ifs204', 630, 345, { marking: 'Slide retracted' });
const b2 = device(extendedSensor, 'B2', 'ifm-ifs204', 630, 345, { marking: 'Slide extended' });

wire(cabinet, 'control-feed-trunk', '+24 V DC', pin(plus, '2'), { x: 465, y: 234 });
wire(cabinet, 'cpu-return', '0 V', pin(zero, '2'), pin(plc, 'X10:2'), [{ x: 455, y: 280 }, { x: 455, y: 252 }]);
wire(cabinet, 'di-common', '0 V', { x: 510, y: 252 }, pin(plc, 'X10:6'), [{ x: 510, y: 324 }]);
wire(cabinet, 'dq-common', '0 V', { x: 455, y: 280 }, pin(plc, 'X12:2'),
  [{ x: 455, y: 602 }, { x: 935, y: 602 }, { x: 935, y: 368 }]);

const fieldPlus = { x: 390, y: 270 };
const fieldCommon = { x: 435, y: 455 };
const cabinetPort = (ref, connection, x, y, direction, bends) => ({ sheet: cabinet, ref, connection, edge: { x, y }, direction, bends });
const fieldPort = (sheet, ref, connection, x, y, direction) => ({ sheet, ref, connection, edge: { x, y }, direction });
const outputDisconnect = device(outputSupply, 'X41', 'phoenix-contact-3210156', 440, 270,
  { terminalStrip: 'XT16', position: '1', marking: 'PLC output group feed disconnect', knifePosition: 'closed' });
const outputTest = terminal(outputSupply, 'X42', 710, 270, 'XT16', '2', 'PLC output group feed test');
const outputCommonTest = terminal(outputSupply, 'X43', 710, 420, 'XT16', '3', 'PLC output group return test');
connectSheets('dq-feed-source', '+24 V DC',
  cabinetPort('X1', { x: 465, y: 234 }, 1020, 144, 'right', [{ x: 465, y: 144 }]),
  fieldPort(outputSupply, outputDisconnect.ref, pin(outputDisconnect, '1'), 215, 270, 'left'));
wire(cabinet, 'field-switch-supply-drop', '+24 V DC', { x: 960, y: 144 }, { x: 960, y: 260 });
wire(outputSupply, 'dq-feed-test', '+24 V DC', pin(outputDisconnect, '2'), pin(outputTest, '1'));
const dqFeedPin = pin(plc, 'X12:1');
connectSheets('dq-feed', '+24 V DC', cabinetPort(plc.ref, dqFeedPin, 1020, dqFeedPin.y, 'right'),
  fieldPort(outputSupply, outputTest.ref, pin(outputTest, '2'), 960, 270, 'right'));
connectSheets('dq-return-test', '0 V',
  cabinetPort('X2', { x: 935, y: 602 }, 1020, 602, 'right'),
  fieldPort(outputSupply, outputCommonTest.ref, pin(outputCommonTest, '1'), 215, 420, 'left'));

const cpuDisconnect = device(cpuSupply, 'X44', 'phoenix-contact-3210156', 440, 270,
  { terminalStrip: 'XT17', position: '1', marking: 'CPU supply feed disconnect', knifePosition: 'closed' });
const cpuTest = terminal(cpuSupply, 'X45', 710, 270, 'XT17', '2', 'CPU downstream supply test');
const cpuReturnTest = terminal(cpuSupply, 'X46', 710, 420, 'XT17', '3', 'CPU return test');
connectSheets('cpu-feed-source', '+24 V DC',
  cabinetPort(plus.ref, { x: 465, y: 234 }, 215, 165, 'left', [{ x: 465, y: 165 }]),
  fieldPort(cpuSupply, cpuDisconnect.ref, pin(cpuDisconnect, '1'), 215, 270, 'left'));
wire(cpuSupply, 'cpu-feed-test', '+24 V DC', pin(cpuDisconnect, '2'), pin(cpuTest, '1'));
const cpuFeedPin = pin(plc, 'X10:1');
connectSheets('cpu-feed', '+24 V DC',
  cabinetPort(plc.ref, cpuFeedPin, 215, 336, 'left', [{ x: 560, y: cpuFeedPin.y }, { x: 560, y: 336 }]),
  fieldPort(cpuSupply, cpuTest.ref, pin(cpuTest, '2'), 960, 270, 'right'));
connectSheets('cpu-return-test', '0 V',
  cabinetPort(zero.ref, { x: 455, y: 280 }, 215, 370, 'left', [{ x: 455, y: 370 }]),
  fieldPort(cpuSupply, cpuReturnTest.ref, pin(cpuReturnTest, '1'), 215, 420, 'left'));
for (const [sheet, ref, marking, feedTerminal, returnTerminal] of [
  [cpuSupplyIndicator, 'H3', 'CPU supply voltage', cpuTest, cpuReturnTest],
  [outputSupplyIndicator, 'H4', 'Output group supply voltage', outputTest, outputCommonTest]
]) {
  const lamp = device(sheet, ref, 'schneider-electric-xb5avb3', 565, 345, { marking });
  const supplyPin = pin(feedTerminal, '2');
  const lampFeed = pin(lamp, 'X1');
  const lampReturn = pin(lamp, 'X2');
  connectSheets(lamp.id + '-supply', '+24 V DC',
    { ...fieldPort(feedTerminal.sheetId, feedTerminal.ref, supplyPin, 960, 190, 'right'), bends: [{ x: supplyPin.x, y: 190 }] },
    fieldPort(sheet, ref, lampFeed, 215, lampFeed.y, 'left'));
  connectSheets(lamp.id + '-return', '0 V',
    fieldPort(returnTerminal.sheetId, returnTerminal.ref, pin(returnTerminal, '2'), 960, returnTerminal.y, 'right'),
    fieldPort(sheet, ref, lampReturn, 960, lampReturn.y, 'right'));
}
const sensorDisconnect = device(sensorTest, 'X26', 'phoenix-contact-3210156', 440, 290,
  { terminalStrip: 'XT12', position: '1', marking: 'Position sensor feed disconnect', knifePosition: 'closed' });
const sensorTestFeed = terminal(sensorTest, 'X27', 710, 290, 'XT12', '2', 'Switched position sensor feed');
const sensorTestCommon = terminal(sensorTest, 'X28', 710, 420, 'XT12', '3', 'Sensor 0 V test reference');
connectSheets('sensor-feed', '+24 V DC', cabinetPort('X1', pin(plus, '1'), 215, 234, 'left'),
  fieldPort(sensorTest, sensorDisconnect.ref, pin(sensorDisconnect, '1'), 215, 290, 'left'));
wire(sensorTest, 'sensor-test-switched-feed', '+24 V DC', pin(sensorDisconnect, '2'), pin(sensorTestFeed, '1'));
connectSheets('sensor-switched-feed', '+24 V DC',
  fieldPort(sensorTest, sensorTestFeed.ref, pin(sensorTestFeed, '2'), 960, 290, 'right'),
  fieldPort(sensors, 'X54', fieldPlus, 215, 270, 'left'));
connectSheets('sensor-return', '0 V', cabinetPort('X2', pin(zero, '1'), 215, 280, 'left'),
  fieldPort(sensors, 'X55', fieldCommon, 215, 455, 'left'));
connectSheets('sensor-test-reference', '0 V',
  { ...fieldPort(sensors, 'X55', fieldCommon, 215, 520, 'left'), bends: [{ x: 435, y: 520 }] },
  fieldPort(sensorTest, sensorTestCommon.ref, pin(sensorTestCommon, '2'), 960, 420, 'right'));
const sensorIndicatorReturn = { x: 800, y: 265 };
for (const [ref, marking, terminal, pinNumber, y, exitY] of [
  ['H5', 'Sensor supply upstream of X26', sensorDisconnect, '1', 265, 185],
  ['H6', 'Sensor supply downstream of X26', sensorTestFeed, '2', 425, 350]
]) {
  const source = pin(terminal, pinNumber);
  const lamp = device(sensorSupplyIndicators, ref, 'schneider-electric-xb5avb3', 560, y, { marking });
  connectSheets(lamp.id + '-sensor-supply', '+24 V DC',
    { ...fieldPort(sensorTest, terminal.ref, source, 960, exitY, 'right'), bends: [{ x: source.x, y: exitY }] },
    fieldPort(sensorSupplyIndicators, ref, pin(lamp, 'X1'), 215, y, 'left'));
  wire(sensorSupplyIndicators, lamp.id + '-sensor-return', '0 V', pin(lamp, 'X2'), sensorIndicatorReturn,
    y === sensorIndicatorReturn.y ? undefined : [{ x: sensorIndicatorReturn.x, y }]);
}
const sensorReference = pin(sensorTestCommon, '1');
connectSheets('sensor-indicator-common', '0 V',
  { ...fieldPort(sensorTest, sensorTestCommon.ref, sensorReference, 960, 500, 'right'), bends: [{ x: sensorReference.x, y: 500 }] },
  fieldPort(sensorSupplyIndicators, 'H5', sensorIndicatorReturn, 960, sensorIndicatorReturn.y, 'right'));
for (const [probe, ref, position, pinNumber, potential, source, y, cableId, coreId] of [
  [b1, 'X54', '1', '1', '+24 V DC', fieldPlus, 270, 'W-04', '1'],
  [b1, 'X55', '2', '3', '0 V', fieldCommon, 335, 'W-04', '3'],
  [b2, 'X56', '3', '1', '+24 V DC', fieldPlus, 400, 'W-05', '1'],
  [b2, 'X57', '4', '3', '0 V', fieldCommon, 455, 'W-05', '3']
]) {
  const supply = terminal(sensors, ref, 650, y, 'XT21', position, probe.ref + ' ' + potential);
  const anchor = pin(probe, pinNumber);
  wire(sensors, ref.toLowerCase() + '-trunk', potential, source, pin(supply, '1'),
    source.y === y ? undefined : [{ x: source.x, y }]);
  connectSheets(probe.id + '-cable-' + coreId, potential,
    fieldPort(sensors, ref, pin(supply, '2'), 960, y, 'right'),
    fieldPort(probe.sheetId, probe.ref, anchor, 215, anchor.y, 'left'), { cableId, coreId });
}
for (const [probe, terminalNumber, cabinetY, bendX, signal, ref, position, y] of [
  [b1, 'X10:7', 365, 555, 'B1 retracted feedback', 'X49', '1', 265],
  [b2, 'X10:8', 410, 575, 'B2 extended feedback', 'X50', '2', 425]
]) {
  const input = pin(plc, terminalNumber);
  const contact = pin(probe, '4');
  const disconnect = device(positionSignal, ref, 'phoenix-contact-3210156', 530, y,
    { terminalStrip: 'XT19', position, marking: signal, knifePosition: 'closed' });
  connectSheets(probe.id + '-signal-plc', signal,
    cabinetPort('A1', input, 215, cabinetY, 'left', [{ x: bendX, y: input.y }, { x: bendX, y: cabinetY }]),
    fieldPort(positionSignal, ref, pin(disconnect, '2'), 960, y, 'right'));
  connectSheets(probe.id + '-signal', signal,
    fieldPort(positionSignal, ref, pin(disconnect, '1'), 215, y, 'left'),
    fieldPort(probe.sheetId, probe.ref, contact, 960, contact.y, 'right'),
    { cableId: probe === b1 ? 'W-04' : 'W-05', coreId: '2' });
}

const vacuumFeed = terminal(confirmation, 'X7', 470, 265, 'XT4', '1', 'Feed to external vacuum switch');
const vacuumReturn = terminal(confirmation, 'X8', 470, 390, 'XT4', '2', 'Vacuum-achieved contact return');

const airFeed = terminal(airPressure, 'X9', 470, 265, 'XT5', '1', 'Feed to external air-pressure switch');
const airReturn = terminal(airPressure, 'X10', 470, 390, 'XT5', '2', 'Air-pressure-ready contact return');
for (const [target, id, purpose, cableId, ref, position, y, source] of [
  [vacuumFeed, 'vacuum-switch-feed', 'Vacuum switch supply', 'W-01', 'X47', '1', 265,
    cabinetPort(plus.ref, { x: 270, y: 234 }, 215, 190, 'left', [{ x: 270, y: 190 }])],
  [airFeed, 'air-switch-feed', 'Air-pressure switch supply', 'W-02', 'X48', '2', 425,
    cabinetPort(plus.ref, { x: 960, y: 185 }, 1020, 185, 'right')]
]) {
  const disconnect = device(switchSupply, ref, 'phoenix-contact-3210156', 530, y,
    { terminalStrip: 'XT18', position, marking: purpose, knifePosition: 'closed' });
  connectSheets(id + '-source', '+24 V DC', source,
    fieldPort(switchSupply, ref, pin(disconnect, '1'), 215, y, 'left'));
  connectSheets(id, '+24 V DC', fieldPort(switchSupply, ref, pin(disconnect, '2'), 960, y, 'right'),
    fieldPort(target.sheetId, target.ref, pin(target, '1'), 215, target.y, 'left'),
    { cableId, coreId: '1' });
}
for (const [contact, id, signal, input, elbow, edgeY, cableId, disconnectRef, testRef, y, position] of [
  [vacuumReturn, 'vacuum-confirmation', 'Vacuum achieved to DI a.2', 'X10:9', 585, 452, 'W-01', 'X37', 'X39', 255, 1],
  [airReturn, 'air-pressure-confirmation', 'Air pressure ready to DI a.3', 'X10:10', 593, 486, 'W-02', 'X38', 'X40', 425, 3]
]) {
  const disconnect = device(feedbackTest, disconnectRef, 'phoenix-contact-3210156', 440, y,
    { terminalStrip: 'XT15', position: String(position), marking: signal, knifePosition: 'closed' });
  const test = terminal(feedbackTest, testRef, 710, y, 'XT15', String(position + 1), 'Field-side ' + signal);
  const channel = pin(plc, input);
  connectSheets(id + '-plc', signal,
    cabinetPort('A1', channel, 215, edgeY, 'left', [{ x: elbow, y: channel.y }, { x: elbow, y: edgeY }]),
    fieldPort(feedbackTest, disconnect.ref, pin(disconnect, '1'), 215, y, 'left'));
  wire(feedbackTest, id + '-test', signal, pin(disconnect, '2'), pin(test, '1'));
  connectSheets(id, signal,
    fieldPort(feedbackTest, test.ref, pin(test, '2'), 960, y, 'right'),
    fieldPort(contact.sheetId, contact.ref, pin(contact, '1'), 215, contact.y, 'left'),
    { cableId, coreId: '2' });
}

const commandAccess = new Map([
  [extend, motionTest, 'XT13', 'X29', 'X31', 'Extend', 255, '1', '2'],
  [retract, motionTest, 'XT13', 'X30', 'X32', 'Retract', 425, '3', '4'],
  [vacuum, gripperTest, 'XT14', 'X33', 'X35', 'Vacuum', 255, '1', '2'],
  [release, gripperTest, 'XT14', 'X34', 'X36', 'Release', 425, '3', '4']
].map(([sheet, accessSheet, strip, disconnectRef, testRef, direction, y, disconnectPosition, testPosition]) => {
  const disconnect = device(accessSheet, disconnectRef, 'phoenix-contact-3210156', 440, y,
    { terminalStrip: strip, position: disconnectPosition, marking: direction + ' command disconnect', knifePosition: 'closed' });
  const test = terminal(accessSheet, testRef, 710, y, strip, testPosition, direction + ' downstream command test point');
  return [sheet, { accessSheet, disconnect, test }];
}));

for (const [sheet, ref, terminalNumber, strip, commonRef, noRef, role, outputY, returnY, elbow] of [
  [vacuum, 'K1', 'X12:3', 'XT2', 'X3', 'X4', 'Vacuum pilot', 408, 514, 920],
  [release, 'K2', 'X12:4', 'XT3', 'X5', 'X6', 'Release pilot', 442, 538, 905],
  [extend, 'K3', 'X12:5', 'XT6', 'X11', 'X12', 'Slide extend pilot', 466, 562, 895],
  [retract, 'K4', 'X12:6', 'XT7', 'X13', 'X14', 'Slide retract pilot', 490, 586, 885]
]) {
  const relay = device(sheet, ref, 'phoenix-contact-2966171', 600, 345, { marking: role + ' request relay' });
  const common = terminal(sheet, commonRef, 900, 345, strip, '1', role + ' external common');
  const normallyOpen = terminal(sheet, noRef, 900, 415, strip, '2', role + ' external command');
  wire(sheet, ref.toLowerCase() + '-contact-common', 'Valve +24 V DC', pin(relay, '11'), pin(common, '1'));
  wire(sheet, ref.toLowerCase() + '-contact-no', role + ' contact NO', pin(relay, '14'), pin(normallyOpen, '1'),
    [{ x: 765, y: 370 }, { x: 765, y: 415 }]);
  const dq = pin(plc, terminalNumber);
  const coil = pin(relay, 'A1');
  const commonPin = pin(relay, 'A2');
  const signal = role + ' request';
  const plcPort = cabinetPort('A1', dq, 1020, outputY, 'right', [{ x: elbow, y: dq.y }, { x: elbow, y: outputY }]);
  const relayPort = fieldPort(sheet, ref, coil, 215, coil.y, 'left');
  const { accessSheet, disconnect, test } = commandAccess.get(sheet);
  connectSheets(ref.toLowerCase() + '-request', signal, plcPort,
    fieldPort(accessSheet, disconnect.ref, pin(disconnect, '1'), 215, disconnect.y, 'left'));
  wire(accessSheet, ref.toLowerCase() + '-downstream-test', signal, pin(disconnect, '2'), pin(test, '1'));
  connectSheets(ref.toLowerCase() + '-gated-request', signal,
    fieldPort(accessSheet, test.ref, pin(test, '2'), 960, test.y, 'right'), relayPort);

  connectSheets(ref.toLowerCase() + '-return', '0 V',
    cabinetPort('A1', { x: 935, y: returnY }, 1020, returnY, 'right'),
    fieldPort(sheet, ref, commonPin, 215, commonPin.y, 'left'));
  const index = Number(ref.slice(1)) - 1;
  const indicatorSheet = valveCoils[index][0] + '-relay-indicator';
  const lamp = device(indicatorSheet, 'H' + (13 + index), 'schneider-electric-xb5avb3', 565, 325,
    { marking: role + ' relay input voltage' });
  connectSheets(lamp.id + '-relay-input', signal,
    { ...fieldPort(sheet, ref, coil, 215, 470, 'left'), bends: [{ x: coil.x, y: 470 }] },
    fieldPort(indicatorSheet, lamp.ref, pin(lamp, 'X1'), 215, lamp.y, 'left'));
  connectSheets(lamp.id + '-relay-return', '0 V',
    { ...fieldPort(sheet, ref, commonPin, 215, 245, 'left'), bends: [{ x: commonPin.x, y: 245 }] },
    fieldPort(indicatorSheet, lamp.ref, pin(lamp, 'X2'), 960, lamp.y, 'right'));
}

for (const [sheet, request, pilotRef, marker, y, oppositeSheet, oppositeRef, terminalRef, position] of [
  [extend, 'Slide extend pilot', 'K3', 'K5', 260, retract, 'X14', 'X15', '1'],
  [retract, 'Slide retract pilot', 'K4', 'K6', 430, extend, 'X12', 'X16', '2']
]) {
  const direction = sheet === extend ? 'Retract' : 'Extend';
  const monitor = device(interlock, marker, 'phoenix-contact-2966171', 550, y, { marking: direction + ' inhibit relay' });
  const coil = pin(monitor, 'A1');
  const zero = pin(monitor, 'A2');
  const contact = pin(monitor, '11');
  const incoming = project.objects.find(object => object.ref === oppositeRef);
  const outgoing = terminal(interlock, terminalRef, 835, y - 55, 'XT8', position, direction + ' pilot command');
  connectSheets(marker.toLowerCase() + '-monitor', request + ' request',
    { ...fieldPort(sheet, pilotRef, { x: 375, y: 365 }, 215, 405, 'left'), bends: [{ x: 375, y: 405 }] },
    fieldPort(interlock, marker, coil, 215, coil.y, 'left'));
  connectSheets(marker.toLowerCase() + '-return', '0 V',
    { ...fieldPort(sheet, pilotRef, { x: 375, y: 325 }, 215, 285, 'left'), bends: [{ x: 375, y: 285 }] },
    fieldPort(interlock, marker, zero, 215, zero.y, 'left'));
  connectSheets(marker.toLowerCase() + '-contact-feed', 'Slide ' + direction.toLowerCase() + ' pilot contact NO',
    fieldPort(oppositeSheet, oppositeRef, pin(incoming, '2'), 1030, incoming.y, 'right'),
    fieldPort(interlock, marker, contact, 960, contact.y, 'right'));
  wire(interlock, marker.toLowerCase() + '-inhibited-output', direction + ' pilot gated command', pin(monitor, '12'),
    pin(outgoing, '1'), [{ x: 715, y: y - 25 }, { x: 715, y: y - 55 }]);
}

const valveCables = [
  { cableId: 'W-06', sheet: gripperValve, strip: 'XT22', firstRef: 58, destination: 'Remote gripper valves', cores: [
    ['X3', 'Vacuum dry-contact common'], ['X4', 'Vacuum switched lead'],
    ['X5', 'Release dry-contact common'], ['X6', 'Release switched lead']
  ] },
  { cableId: 'W-07', sheet: slideValve, strip: 'XT23', firstRef: 62, destination: 'Remote slide valves', cores: [
    ['X11', 'Extend dry-contact common'], ['X16', 'Extend inhibited command'],
    ['X13', 'Retract dry-contact common'], ['X15', 'Retract inhibited command']
  ] }
];
for (const { cableId, sheet, strip, firstRef, cores } of valveCables) {
  for (const [index, [sourceRef, purpose]] of cores.entries()) {
    const coreId = String(index + 1);
    const source = project.objects.find(object => object.ref === sourceRef);
    const sourcePin = pin(source, '1');
    const sourceWire = project.objects.find(object => object.sheetId === source.sheetId &&
      [object.pinAttachments?.start, object.pinAttachments?.end].some(attachment =>
        attachment?.instanceId === source.id && attachment.pinId === sourcePin.attachment.pinId));
    if (!sourceWire?.potential) throw new Error('Missing valve cable source potential at ' + sourceRef);
    const remote = terminal(sheet, 'X' + (firstRef + index), 550, 190 + index * 93, strip, coreId, purpose);
    connectSheets(cableId.toLowerCase() + '-core-' + coreId, sourceWire.potential,
      fieldPort(source.sheetId, source.ref, pin(source, '2'), 1010, source.y, 'right'),
      fieldPort(sheet, remote.ref, pin(remote, '1'), 215, remote.y, 'left'), { cableId, coreId });
  }
}

const valveStatusCables = [
  { sheet: gripperStatus, cableId: 'W-08', strip: 'XT24', feedRef: 'X66', returnRef: 'X67', name: 'Gripper valve assembly status', terminal: 'X10:13', feedY: 240, edgeY: 577, elbow: 605 },
  { sheet: slideStatus, cableId: 'W-09', strip: 'XT25', feedRef: 'X68', returnRef: 'X69', name: 'Slide valve assembly status', terminal: 'X10:14', feedY: 260, edgeY: 614, elbow: 609 }
];
for (const [index, { sheet, cableId, strip, feedRef, returnRef, name, terminal: channel, feedY, edgeY, elbow }] of valveStatusCables.entries()) {
  const feed = terminal(sheet, feedRef, 550, 260, strip, '1', name + ' feed');
  const status = terminal(sheet, returnRef, 550, 405, strip, '2', name + ' return');
  const input = pin(plc, channel);
  const y = 265 + index * 160;
  const disconnect = device(valveStatusTest, 'X' + (70 + index * 2), 'phoenix-contact-3210156', 440, y,
    { terminalStrip: 'XT26', position: String(index * 2 + 1), marking: name, knifePosition: 'closed' });
  const testPoint = terminal(valveStatusTest, 'X' + (71 + index * 2), 710, y, 'XT26', String(index * 2 + 2), name + ' test');
  const feedDisconnect = device(valveStatusFeed, 'X' + (74 + index), 'phoenix-contact-3210156', 530, y,
    { terminalStrip: 'XT27', position: String(index + 1), marking: name + ' feed', knifePosition: 'closed' });
  connectSheets(cableId.toLowerCase() + '-status-feed-source', '+24 V DC',
    cabinetPort(plus.ref, { x: 960, y: feedY }, 1020, feedY, 'right'),
    fieldPort(valveStatusFeed, feedDisconnect.ref, pin(feedDisconnect, '1'), 215, y, 'left'));
  connectSheets(cableId.toLowerCase() + '-status-feed', '+24 V DC',
    fieldPort(valveStatusFeed, feedDisconnect.ref, pin(feedDisconnect, '2'), 960, y, 'right'),
    fieldPort(sheet, feedRef, pin(feed, '1'), 215, feed.y, 'left'), { cableId, coreId: '1' });
  connectSheets(cableId.toLowerCase() + '-status-input', name,
    cabinetPort(plc.ref, input, 215, edgeY, 'left', [{ x: elbow, y: input.y }, { x: elbow, y: edgeY }]),
    fieldPort(valveStatusTest, disconnect.ref, pin(disconnect, '1'), 215, y, 'left'));
  wire(valveStatusTest, cableId.toLowerCase() + '-status-test', name, pin(disconnect, '2'), pin(testPoint, '1'));
  connectSheets(cableId.toLowerCase() + '-status-return', name,
    fieldPort(valveStatusTest, testPoint.ref, pin(testPoint, '2'), 960, y, 'right'),
    fieldPort(sheet, returnRef, pin(status, '1'), 215, status.y, 'left'), { cableId, coreId: '2' });
}

const psu = device(power, 'PS1', 'siemens-sitop-psu100c-6ep1332-5ba00', 585, 345, { marking: 'Pneumatic cabinet control supply' });
for (const [ref, position, input, y, part] of [
  ['X17', '1', 'L', 230, 'phoenix-contact-3209510'],
  ['X18', '2', 'N', 345, 'phoenix-contact-3209510'],
  ['X19', '3', 'PE', 460, 'phoenix-contact-3209536']
]) {
  const entry = device(power, ref, part, 300, y, { terminalStrip: 'XT9', position, marking: 'Incoming ' + input });
  const end = pin(psu, input);
  const bends = y === end.y ? undefined : [{ x: 405, y }, { x: 405, y: end.y }];
  wire(power, 'ps1-input-' + input.toLowerCase(), input, pin(entry, '2'), end, bends);
}
for (const [id, polarity, potential, boundary, startY, edgeY] of [
  ['ps1-control-feed', '+', '+24 V DC', plus, 234, 258],
  ['ps1-control-return', '-', '0 V', zero, 280, 308]
]) {
  const output = pin(psu, polarity);
  connectSheets(id, potential,
    cabinetPort(boundary.ref, { x: 300, y: startY }, 215, edgeY, 'left', [{ x: 300, y: edgeY }]),
    fieldPort(power, psu.ref, output, 960, output.y, 'right'));
}

const incomingEarth = project.objects.find(object => object.ref === 'X19');
const [earthEntry, cabinetBond, fieldExit, fieldEntry, valveBond, slideBond] = [
  [cabinetEarth, 'X20', 380, 300, 'XT10', '1', 'PE from XT9'],
  [cabinetEarth, 'X21', 785, 300, 'XT10', '2', 'Controller enclosure PE boundary'],
  [cabinetEarth, 'X22', 785, 425, 'XT10', '3', 'PE toward remote valve assembly'],
  [fieldEarth, 'X23', 380, 300, 'XT11', '1', 'PE from cabinet XT10'],
  [fieldEarth, 'X24', 785, 300, 'XT11', '2', 'Valve enclosure PE boundary'],
  [fieldEarth, 'X25', 785, 425, 'XT11', '3', 'Slide frame PE boundary']
].map(([sheet, ref, x, y, terminalStrip, position, marking]) =>
  device(sheet, ref, 'phoenix-contact-3209536', x, y, { terminalStrip, position, marking }));
connectSheets('cabinet-earth-inlet', 'PE',
  fieldPort(power, incomingEarth.ref, pin(incomingEarth, '1'), 215, 460, 'left'),
  fieldPort(cabinetEarth, earthEntry.ref, pin(earthEntry, '1'), 215, 300, 'left'));
connectSheets('remote-earth-feed', 'PE',
  fieldPort(cabinetEarth, fieldExit.ref, pin(fieldExit, '2'), 960, 425, 'right'),
  fieldPort(fieldEarth, fieldEntry.ref, pin(fieldEntry, '1'), 215, 300, 'left'));
for (const [sheet, id, source, ref, strip, marking] of [
  [stationEarth, 'station-earth', cabinetBond, 'X76', 'XT28', 'Operator station enclosure PE'],
  [gripperEarth, 'gripper-earth', valveBond, 'X77', 'XT29', 'Remote gripper enclosure PE']
]) {
  const boundary = device(sheet, ref, 'phoenix-contact-3209536', 565, 325,
    { terminalStrip: strip, position: '1', marking });
  connectSheets(id, 'PE', fieldPort(source.sheetId, source.ref, pin(source, '2'), 960, source.y, 'right'),
    fieldPort(sheet, ref, pin(boundary, '1'), 215, boundary.y, 'left'));
}
const valveFeed = terminal(valvePower, 'X78', 355, 235, 'XT30', '1', 'PS2 valve +24 V DC');
const valveReturn = terminal(valvePower, 'X79', 355, 360, 'XT30', '2', 'PS2 valve 0 V');
const valvePsu = device(valveSupply, 'PS2', 'siemens-sitop-psu100c-6ep1332-5ba00', 585, 345, { marking: 'Valve cabinet supply' });
for (const [ref, position, input, y, part] of [
  ['X80', '1', 'L', 230, 'phoenix-contact-3209510'],
  ['X81', '2', 'N', 345, 'phoenix-contact-3209510'],
  ['X82', '3', 'PE', 460, 'phoenix-contact-3209536']
]) {
  const entry = device(valveSupply, ref, part, 300, y, { terminalStrip: 'XT31', position, marking: 'PS2 ' + input });
  const end = pin(valvePsu, input);
  wire(valveSupply, 'ps2-input-' + input.toLowerCase(), input, pin(entry, '2'), end,
    y === end.y ? undefined : [{ x: 405, y }, { x: 405, y: end.y }]);
  if (input === 'PE') {
    const earth = pin(cabinetBond, '2');
    connectSheets('ps2-protective-earth', 'PE',
      { ...fieldPort(cabinetEarth, cabinetBond.ref, earth, 960, 200, 'right'), bends: [{ x: earth.x, y: 200 }] },
      fieldPort(valveSupply, entry.ref, pin(entry, '1'), 215, y, 'left'));
  }
}
const valveDisconnect = device(valveIsolation, 'X83', 'phoenix-contact-3210156', 440, 265,
  { terminalStrip: 'XT32', position: '1', marking: 'Valve distribution disconnect', knifePosition: 'closed' });
const valveFeedTest = terminal(valveIsolation, 'X84', 710, 265, 'XT32', '2', 'Valve distribution feed test');
const valveReturnTest = terminal(valveIsolation, 'X85', 710, 425, 'XT32', '3', 'Valve distribution return test');
wire(valveIsolation, 'valve-disconnect-to-test', 'Valve +24 V DC', pin(valveDisconnect, '2'), pin(valveFeedTest, '1'));
for (const [id, targetTerminal, output, potential, edgeY, inlet, testPoint] of [
  ['ps2-positive', valveFeed, '+', 'Valve +24 V DC', 175, valveDisconnect, valveFeedTest],
  ['ps2-return', valveReturn, '-', 'Valve 0 V', 410, valveReturnTest, valveReturnTest]
]) {
  const source = pin(valvePsu, output);
  const target = pin(targetTerminal, '1');
  connectSheets(id + '-inlet', potential, fieldPort(valveSupply, valvePsu.ref, source, 960, source.y, 'right'),
    fieldPort(valveIsolation, inlet.ref, pin(inlet, '1'), 215, inlet.y, 'left'));
  connectSheets(id, potential, fieldPort(valveIsolation, testPoint.ref, pin(testPoint, '2'), 960, testPoint.y, 'right'),
    { ...fieldPort(valvePower, targetTerminal.ref, target, 215, edgeY, 'left'),
      bends: [{ x: target.x - 25, y: target.y }, { x: target.x - 25, y: edgeY }] });
}
const valveIndicatorCommon = { x: 800, y: 265 };
for (const [ref, marking, terminal, pinNumber, y, exitY] of [
  ['H7', 'PS2 output before X83', valveDisconnect, '1', 265, 185],
  ['H8', 'Valve distribution after X83', valveFeedTest, '2', 425, 350]
]) {
  const lamp = device(valveSupplyIndicators, ref, 'schneider-electric-xb5avb3', 560, y, { marking });
  const source = pin(terminal, pinNumber);
  connectSheets(lamp.id + '-valve-indicator-feed', 'Valve +24 V DC',
    { ...fieldPort(valveIsolation, terminal.ref, source, 960, exitY, 'right'), bends: [{ x: source.x, y: exitY }] },
    fieldPort(valveSupplyIndicators, ref, pin(lamp, 'X1'), 215, y, 'left'));
  wire(valveSupplyIndicators, lamp.id + '-valve-indicator-return', 'Valve 0 V', pin(lamp, 'X2'), valveIndicatorCommon,
    y === valveIndicatorCommon.y ? undefined : [{ x: valveIndicatorCommon.x, y }]);
}
const valveIndicatorReturn = pin(valveReturnTest, '2');
connectSheets('valve-indicator-common', 'Valve 0 V',
  { ...fieldPort(valveIsolation, valveReturnTest.ref, valveIndicatorReturn, 960, 510, 'right'),
    bends: [{ x: valveIndicatorReturn.x, y: 510 }] },
  fieldPort(valveSupplyIndicators, 'H7', valveIndicatorCommon, 960, valveIndicatorCommon.y, 'right'));

const valveFeedBus = { x: 475, y: 235 }, valveReturnBus = { x: 610, y: 360 };
wire(valvePower, 'valve-feed-bus', 'Valve +24 V DC', valveFeedBus, { x: 475, y: 285 });
wire(valvePower, 'valve-return-bus', 'Valve 0 V', valveReturnBus, { x: 610, y: 480 });
wire(valvePower, 'valve-feed-source', 'Valve +24 V DC', pin(valveFeed, '2'), valveFeedBus);
wire(valvePower, 'valve-return-source', 'Valve 0 V', pin(valveReturn, '2'), valveReturnBus);
const valveGroupFeeds = valveGroups.map(([sheet, name, strip, disconnectRef, testRef], index) => {
  const disconnect = device(sheet, disconnectRef, 'phoenix-contact-3210156', 440, 305,
    { terminalStrip: strip, position: '1', marking: name + ' valve group disconnect', knifePosition: 'closed' });
  const test = terminal(sheet, testRef, 710, 305, strip, '2', name + ' valve group test point');
  const y = valveFeedBus.y + index * 50;
  connectSheets(disconnect.id + '-group-feed', 'Valve +24 V DC',
    fieldPort(valvePower, valveFeed.ref, { x: valveFeedBus.x, y }, 215, y, 'left'),
    fieldPort(sheet, disconnect.ref, pin(disconnect, '1'), 215, disconnect.y, 'left'));
  wire(sheet, test.id + '-group-test', 'Valve +24 V DC', pin(disconnect, '2'), pin(test, '1'));
  return test;
});
for (const [index, [sheet, name, commonRef, commandRef]] of valveCoils.entries()) {
  const ref = 'Y' + (index + 1);
  const coil = device(sheet, ref, 'festo-4527', 620, 325, { marking: name + ' valve winding' });
  const common = project.objects.find(object => object.ref === commonRef);
  const command = project.objects.find(object => object.ref === commandRef);
  const cableCommand = project.objects.find(object => object.sheetId === command.sheetId && object.pinAttachments?.start?.instanceId === command.id);
  const disconnectSheet = sheet + '-disconnect';
  const strip = 'XT' + (33 + index);
  const disconnect = device(disconnectSheet, 'X' + (86 + index * 2), 'phoenix-contact-3210156', 440, 325,
    { terminalStrip: strip, position: '1', marking: name + ' winding disconnect', knifePosition: 'closed' });
  const testPoint = terminal(disconnectSheet, 'X' + (87 + index * 2), 710, 325, strip, '2', name + ' winding test');
  const returnY = 360 + index * 40;
  const groupFeed = valveGroupFeeds[Math.floor(index / 2)];
  const groupPin = pin(groupFeed, '2');
  const groupExitY = groupPin.y + index % 2 * 100;
  connectSheets(coil.id + '-contact-feed', 'Valve +24 V DC',
    { ...fieldPort(groupFeed.sheetId, groupFeed.ref, groupPin, 960, groupExitY, 'right'),
      bends: groupExitY === groupPin.y ? undefined : [{ x: groupPin.x, y: groupExitY }] },
    fieldPort(common.sheetId, commonRef, pin(common, '2'), 960, common.y, 'right'));
  connectSheets(coil.id + '-disconnect-inlet', cableCommand.potential,
    fieldPort(command.sheetId, commandRef, pin(command, '2'), 960, command.y, 'right'),
    fieldPort(disconnectSheet, disconnect.ref, pin(disconnect, '1'), 215, 325, 'left'));
  wire(disconnectSheet, coil.id + '-winding-test', cableCommand.potential, pin(disconnect, '2'), pin(testPoint, '1'));
  connectSheets(coil.id + '-switched-feed', cableCommand.potential,
    fieldPort(disconnectSheet, testPoint.ref, pin(testPoint, '2'), 960, 325, 'right'),
    fieldPort(sheet, ref, pin(coil, '1'), 215, coil.y, 'left'));
  connectSheets(coil.id + '-valve-return', 'Valve 0 V',
    fieldPort(valvePower, valveReturn.ref, { x: valveReturnBus.x, y: returnY }, 960, returnY, 'right'),
    fieldPort(sheet, ref, pin(coil, '2'), 960, coil.y, 'right'));
  const indicatorSheet = sheet + '-voltage';
  const lamp = device(indicatorSheet, 'H' + (9 + index), 'schneider-electric-xb5avb3', 560, 325,
    { marking: name + ' winding voltage' });
  const windingFeed = pin(coil, '1');
  const windingReturn = pin(coil, '2');
  connectSheets(coil.id + '-indicator-feed', cableCommand.potential,
    { ...fieldPort(sheet, coil.ref, windingFeed, 215, 215, 'left'), bends: [{ x: windingFeed.x, y: 215 }] },
    fieldPort(indicatorSheet, lamp.ref, pin(lamp, 'X1'), 215, lamp.y, 'left'));
  connectSheets(coil.id + '-indicator-return', 'Valve 0 V',
    { ...fieldPort(sheet, coil.ref, windingReturn, 960, 215, 'right'), bends: [{ x: windingReturn.x, y: 215 }] },
    fieldPort(indicatorSheet, lamp.ref, pin(lamp, 'X2'), 960, lamp.y, 'right'));
  const suppressionSheet = sheet + '-suppression';
  const diode = device(suppressionSheet, 'V' + (index + 1), 'vishay-1n4007-e3-54', 560, 325,
    { marking: name + ' winding suppression' });
  diode.rotation = 180;
  const cathode = pin(diode, 'K'), anode = pin(diode, 'A');
  connectSheets(coil.id + '-suppression-cathode', cableCommand.potential,
    { ...fieldPort(sheet, ref, windingFeed, 215, 500, 'left'), bends: [{ x: windingFeed.x, y: 500 }] },
    fieldPort(suppressionSheet, diode.ref, cathode, 215, cathode.y, 'left'));
  connectSheets(coil.id + '-suppression-anode', 'Valve 0 V',
    { ...fieldPort(sheet, ref, windingReturn, 960, 500, 'right'), bends: [{ x: windingReturn.x, y: 500 }] },
    fieldPort(suppressionSheet, diode.ref, anode, 960, anode.y, 'right'));
  const earth = index < 2 ? project.objects.find(object => object.ref === 'X77') : valveBond;
  const earthPin = pin(earth, '2');
  const earthY = 440 + index % 2 * 75;
  const earthSource = index % 2 ? { x: earthPin.x, y: 440 } : earthPin;
  connectSheets(coil.id + '-earth', 'PE',
    { ...fieldPort(earth.sheetId, earth.ref, earthSource, 960, earthY, 'right'), bends: [{ x: earthPin.x, y: earthY }] },
    { ...fieldPort(sheet, ref, pin(coil, 'PE'), 960, 460, 'right'), bends: [{ x: coil.x, y: 460 }] });
}

for (const [sheet, entry, first, second] of [
  [cabinetEarth, earthEntry, cabinetBond, fieldExit],
  [fieldEarth, fieldEntry, valveBond, slideBond]
]) {
  const junction = { x: 575, y: 300 };
  wire(sheet, sheet + '-trunk', 'PE', pin(entry, '2'), junction);
  wire(sheet, sheet + '-upper', 'PE', junction, pin(first, '1'));
  wire(sheet, sheet + '-lower', 'PE', junction, pin(second, '1'), [{ x: 575, y: 425 }]);
}

const start = device(station, 'S1', 'schneider-electric-xb5aa31', 605, 270, { marking: 'Local start request' });
const stop = device(station, 'S2', 'schneider-electric-xb5aa42', 605, 410, { marking: 'Local operational stop' });
const stationFeed = { x: 390, y: 270 };
const stationDisconnect = device(stationTest, 'X51', 'phoenix-contact-3210156', 530, 235,
  { terminalStrip: 'XT20', position: '1', marking: 'Operator station common feed', knifePosition: 'closed' });
connectSheets('operator-station-feed-source', '+24 V DC',
  cabinetPort('X1', { x: 960, y: 215 }, 1020, 215, 'right'),
  fieldPort(stationTest, stationDisconnect.ref, pin(stationDisconnect, '1'), 215, 235, 'left'));
connectSheets('operator-station-feed', '+24 V DC',
  fieldPort(stationTest, stationDisconnect.ref, pin(stationDisconnect, '2'), 960, 235, 'right'),
  fieldPort(station, start.ref, stationFeed, 215, 270, 'left'),
  { cableId: 'W-03', coreId: '1' });
wire(station, 'start-switch-feed', '+24 V DC', stationFeed, pin(start, '13'));
wire(station, 'stop-switch-feed', '+24 V DC', stationFeed, pin(stop, '21'), [{ x: 390, y: 410 }]);
for (const [button, terminalNumber, contact, signal, coreId, elbow, edgeY, ref, y] of [
  [start, 'X10:11', '14', 'S1 start request to DI a.4', '2', 595, 520, 'X52', 355],
  [stop, 'X10:12', '22', 'S2 stop request to DI a.5', '3', 598, 555, 'X53', 475]
]) {
  const input = pin(plc, terminalNumber);
  const terminal = pin(button, contact);
  const disconnect = device(stationTest, ref, 'phoenix-contact-3210156', 530, y,
    { terminalStrip: 'XT20', position: coreId, marking: signal, knifePosition: 'closed' });
  connectSheets(button.id + '-operator-input-plc', signal,
    cabinetPort('A1', input, 215, edgeY, 'left', [{ x: elbow, y: input.y }, { x: elbow, y: edgeY }]),
    fieldPort(stationTest, ref, pin(disconnect, '1'), 215, y, 'left'));
  connectSheets(button.id + '-operator-input', signal,
    fieldPort(stationTest, ref, pin(disconnect, '2'), 960, y, 'right'),
    fieldPort(station, button.ref, terminal, 960, terminal.y, 'right'),
    { cableId: 'W-03', coreId });
}

for (const [sheet, ref, terminalNumber, purpose, exitY, returnY] of [
  [readyIndicator, 'H1', 'X12:7', 'Cycle-ready indication', 625, 570],
  [faultIndicator, 'H2', 'X12:8', 'Fault-request indication', 653, 580]
]) {
  const lamp = device(sheet, ref, 'schneider-electric-xb5avb3', 570, 345, { marking: purpose });
  const output = pin(plc, terminalNumber);
  const lampFeed = pin(lamp, 'X1');
  const lampReturn = pin(lamp, 'X2');
  const elbowX = ref === 'H1' ? 870 : 880;
  connectSheets(lamp.id + '-plc-output', purpose,
    cabinetPort(plc.ref, output, 1020, exitY, 'right', [{ x: elbowX, y: output.y }, { x: elbowX, y: exitY }]),
    fieldPort(sheet, ref, lampFeed, 215, lampFeed.y, 'left'));
  connectSheets(lamp.id + '-control-return', '0 V',
    cabinetPort(zero.ref, { x: 935, y: returnY }, 1020, returnY, 'right'),
    fieldPort(sheet, ref, lampReturn, 960, lampReturn.y, 'right'));
}

for (const [sheetId, title, text] of [
  [cabinet, 'PNEUMATIC PICK-AND-PLACE · PLC WIRING', 'XT1 receives 24 V DC from PS1. B1 and B2 report slide position. Four outputs command isolated pilot interfaces.'],
  [sensors, 'SLIDE SENSOR SUPPLY MARSHALLING · XT21', 'XT21 terminates the separately identified W-04 and W-05 sensor feeds and returns. Both feeds are downstream of X26.'],
  [retractedSensor, 'RETRACTED POSITION SENSOR · B1', 'W-04 cores 1, 2 and 3 carry supply, switching output and return. B1 reports to DI a.0 through X49.'],
  [extendedSensor, 'EXTENDED POSITION SENSOR · B2', 'W-05 cores 1, 2 and 3 carry supply, switching output and return. B2 reports to DI a.1 through X50.'],
  [vacuum, 'VACUUM PILOT INTERFACE · K1', 'XT2 exposes the isolated normally open vacuum demand contact. The valve and its electrical supply remain external.'],
  [release, 'RELEASE PILOT INTERFACE · K2', 'XT3 exposes the isolated normally open release demand contact. PLC sequencing and pilot interlocking remain unassigned.'],
  [confirmation, 'VACUUM ACHIEVED SWITCH INTERFACE · XT4', 'W-01 carries the feed and DI a.2 return for an external contact that closes at the required vacuum. Sensor selection and threshold remain unassigned.'],
  [airPressure, 'COMPRESSED-AIR PRESSURE SWITCH · XT5', 'W-02 carries the feed and DI a.3 return for an external air-pressure-ready contact. The switch, pressure threshold and PLC response remain unassigned.'],
  [extend, 'SLIDE EXTEND PILOT INTERFACE · K3', 'XT6 carries the extend contact to the opposite-command inhibit sheet. The directional valve and coil supply remain external.'],
  [retract, 'SLIDE RETRACT PILOT INTERFACE · K4', 'XT7 carries the retract contact to the opposite-command inhibit sheet. Motion sequencing remains unassigned.'],
  [interlock, 'SLIDE OPPOSITE-COMMAND INHIBIT · K5 AND K6', 'Each asserted command opens the opposite pilot path after relay operation. Transition timing and safety functions remain outside this schematic.'],
  [power, 'CONTROL SUPPLY · PS1', 'XT9 marks the incoming L, N and PE boundary. PS1 feeds XT1. Upstream protection, conductor sizing remain unassigned.'],
  [cabinetEarth, 'CABINET PROTECTIVE EARTH · XT10', 'XT10 branches incoming PE to the controller enclosure terminal and the remote assembly. Physical bonds remain unassigned.'],
  [fieldEarth, 'REMOTE VALVE AND SLIDE PROTECTIVE EARTH · XT11', 'XT11 continues the incoming PE to the valve enclosure and slide frame terminals. Physical bonds and conductor sizes remain unassigned.'],
  [station, 'LOCAL START AND OPERATIONAL STOP · S1 AND S2', 'W-03 carries the feed and both request inputs. S1 closes DI a.4 and S2 opens DI a.5 when pressed. Emergency-stop functions remain outside this drawing.'],
  [sensorTest, 'POSITION SENSOR FEED TEST ACCESS · XT12', 'X26 disconnects the B1 and B2 feed. X27 and X28 expose the downstream +24 V and 0 V reference. Test equipment and procedures remain unassigned.'],
  [motionTest, 'SLIDE COMMAND TEST ACCESS · XT13', 'X29 and X30 open the respective extend and retract coil commands. X31 and X32 expose the downstream signals. Physical energy isolation remains outside this drawing.'],
  [gripperTest, 'VACUUM AND RELEASE COMMAND TEST ACCESS · XT14', 'X33 opens the K1 vacuum command and X34 opens the K2 release command. X35 and X36 expose the corresponding relay-side signals.'],
  [feedbackTest, 'VACUUM AND AIR-PRESSURE FEEDBACK TEST ACCESS · XT15', 'X37 and X38 separate DI a.2 and DI a.3 from the field returns at X39 and X40. Both field switch feeds stay connected.'],
  [outputSupply, 'PLC OUTPUT GROUP SUPPLY · XT16', 'X41 opens the output-group +24 V supply. X42 and X43 expose the downstream feed and return. CPU power remains connected.'],
  [cpuSupply, 'PLC CPU SUPPLY · XT17', 'X44 opens CPU supply at X10:1. X45 and X46 expose the CPU-side feed and return. The separate output group feed remains connected.'],
  [switchSupply, 'FIELD SWITCH SUPPLY DISCONNECTS · XT18', 'X47 opens W-01 core 1 and X48 opens W-02 core 1. Each feedback return remains wired to its PLC input.'],
  [positionSignal, 'SLIDE POSITION SIGNAL DISCONNECTS · XT19', 'X49 opens the B1 signal to DI a.0. X50 opens the B2 signal to DI a.1. Both sensors retain their feed and return.'],
  [stationTest, 'OPERATOR STATION CABLE DISCONNECTS · XT20', 'X51 opens the common feed. X52 and X53 open the start and operational stop returns independently.'],
  [readyIndicator, 'LOCAL CYCLE-READY INDICATOR · H1', 'DQ a.4 drives the local cycle-ready indication. The PLC logic that sets the output is unassigned.'],
  [faultIndicator, 'LOCAL FAULT-REQUEST INDICATOR · H2', 'DQ a.5 drives the local fault-request indication. The PLC logic that sets the output is unassigned.'],
  [gripperValve, 'REMOTE GRIPPER VALVE TERMINATIONS · XT22', 'W-06 carries the vacuum and release contact pairs between the cabinet and the Y1 and Y2 winding circuits.'],
  [slideValve, 'REMOTE SLIDE VALVE TERMINATIONS · XT23', 'W-07 carries the extend and retract common and inhibited leads to the Y3 and Y4 winding circuits.'],
  [gripperStatus, 'REMOTE GRIPPER VALVE STATUS · XT24', 'W-08 carries a contact feed and DI a.6 return. The external contact and its feedback meaning remain unassigned.'],
  [slideStatus, 'REMOTE SLIDE VALVE STATUS · XT25', 'W-09 carries a contact feed and DI a.7 return. The external contact and its feedback meaning remain unassigned.'],
  [valveStatusTest, 'REMOTE VALVE STATUS TEST ACCESS · XT26', 'X70 and X72 isolate the two PLC status inputs independently. X71 and X73 expose the field-side returns.'],
  [valveStatusFeed, 'REMOTE VALVE STATUS FEED DISCONNECTS · XT27', 'X74 opens the W-08 feed and X75 opens the W-09 feed. Both PLC return paths remain wired.'],
  [cpuSupplyIndicator, 'CPU SUPPLY VOLTAGE INDICATOR · H3', 'H3 is wired across the CPU-side feed and return downstream of X44.'],
  [outputSupplyIndicator, 'OUTPUT GROUP SUPPLY VOLTAGE INDICATOR · H4', 'H4 is wired across the output supply and common downstream of X41.'],
  [sensorSupplyIndicators, 'SLIDE SENSOR SUPPLY DIAGNOSTICS · H5 AND H6', 'H5 indicates the incoming feed and H6 the switched feed. Both lamps use the XT12 sensor return reference.'],
  [stationEarth, 'OPERATOR STATION PROTECTIVE EARTH · XT28', 'X76 continues incoming PE from XT10. The physical bond and conductor size are unassigned.'],
  [gripperEarth, 'GRIPPER ENCLOSURE PROTECTIVE EARTH · XT29', 'X77 continues incoming PE from XT11 to the enclosure boundary and the gripper coil earth terminals.'],
  [valvePower, 'VALVE POWER DISTRIBUTION · XT30', 'XT30 receives PS2 24 V DC for the valve coils. The DC supply and return remain separate from PS1.'],
  [valveSupply, 'VALVE POWER SUPPLY · PS2 AND XT31', 'XT31 shows the PS2 AC inlet and PE reference. Upstream protection, supply source, and conductor sizing remain unassigned.'],
  [valveIsolation, 'VALVE DISTRIBUTION TEST ACCESS · XT32', 'X83 opens the valve supply feed. X84 and X85 expose the distribution-side feed and return.'],
  [valveSupplyIndicators, 'VALVE POWER DIAGNOSTICS · H7 AND H8', 'H7 indicates PS2 output before X83. H8 indicates the valve feed after X83. Both use the separate valve return.'],
  ...valveCoils.map(([sheet, name, , command], index) => [sheet, name.toUpperCase() + ' VALVE WINDING · Y' + (index + 1),
    command + ' carries the switched feed through XT' + (33 + index) + '. The winding returns to XT30 and its earth terminal connects to PE.']),
  ...valveCoils.map(([sheet, name], index) => [sheet + '-disconnect', name.toUpperCase() + ' WINDING TEST ACCESS · XT' + (33 + index),
    'X' + (86 + index * 2) + ' opens this winding feed. X' + (87 + index * 2) + ' exposes the coil-side switched lead.']),
  ...valveCoils.map(([sheet, name], index) => [sheet + '-voltage', name.toUpperCase() + ' WINDING VOLTAGE · H' + (index + 9),
    'The indicator is wired in parallel with Y' + (index + 1) + '. Its voltage indicates the electrical command at the winding.']),
  ...valveGroups.map(([sheet, name, strip, disconnect, test]) => [sheet, name.toUpperCase() + ' VALVE GROUP FEED · ' + strip,
    disconnect + ' opens the group feed while ' + test + ' exposes the switched side. The other valve group remains connected to PS2.']),
  ...valveCoils.map(([sheet, name], index) => [sheet + '-suppression', name.toUpperCase() + ' WINDING SUPPRESSION · V' + (index + 1),
    'The banded cathode connects to the switched winding feed. The anode connects to valve 0 V. Turn-off timing remains unverified.']),
  ...valveCoils.map(([sheet, name], index) => [sheet + '-relay-indicator', name.toUpperCase() + ' PLC COMMAND · H' + (index + 13),
    'The indicator shares the K' + (index + 1) + ' coil supply and return on the PLC side. Compare it with winding indicator H' + (index + 9) + '.'])
]) {
  [title, text].forEach((label, index) => project.objects.push({
    id: sheetId + '-note-' + index, sheetId, kind: 'text', x: 105, y: index ? 588 : 100, text: label
  }));
}

const signalPurpose = {
  'X10:7': 'Slide retracted position',
  'X10:8': 'Slide extended position',
  'X10:9': 'Vacuum achieved',
  'X10:10': 'Compressed air ready',
  'X10:11': 'Local start request',
  'X10:12': 'Local operational stop',
  'X10:13': 'Gripper valve assembly status',
  'X10:14': 'Slide valve assembly status',
  'X12:3': 'Vacuum pilot request',
  'X12:4': 'Release pilot request',
  'X12:5': 'Slide extend request',
  'X12:6': 'Slide retract request',
  'X12:7': 'Cycle-ready indication',
  'X12:8': 'Fault-request indication'
};
const ioReport = engine.plcIoList(JSON.parse(engine.serializeProject(project)));
if (!ioReport.valid) throw new Error(ioReport.errors.join(' '));
function scheduleText(id, text, x, y) {
  project.objects.push({ id: 'plc-io-' + id, kind: 'text', sheetId: ioSchedule, text, x, y });
}
scheduleText('title', 'PNEUMATIC PICK-AND-PLACE · WIRED PLC I/O SCHEDULE', 105, 105);
scheduleText('revision', 'A1 hardware channel connections · Revision ' + project.revision, 105, 150);
const columns = [105, 250, 345, 640];
['PLC terminal', 'Channel', 'Signal purpose', 'Connected pins'].forEach((text, column) =>
  scheduleText('heading-' + column, text, columns[column], 195));
const channels = ioReport.rows.filter(row => row.connectedPins.length);
channels.forEach((row, index) => {
  const purpose = signalPurpose[row.terminal];
  if (!purpose) throw new Error('Missing signal purpose for ' + row.terminal);
  const y = 231 + index * 27;
  [row.ref + ' ' + row.terminal, row.channel, purpose].forEach((text, column) =>
    scheduleText('row-' + index + '-' + column, text, columns[column], y));
  for (let pinIndex = 0; pinIndex < row.connectedPins.length; pinIndex += 3) {
    scheduleText('row-' + index + '-pins-' + pinIndex, row.connectedPins.slice(pinIndex, pinIndex + 3).join(' · '),
      columns[3], y + pinIndex / 3 * 16);
  }
});
scheduleText('scope', 'Revision snapshot of wired hardware channels. PLC addresses, program logic and timing remain unassigned.', 105, 610);

const commissioningCases = [
  ['X33', 'Vacuum command', 'A1:X12:3', 'X35:1', 'K1:A1', 'A1:X12:4', 'K2:A1'],
  ['X34', 'Release command', 'A1:X12:4', 'X36:1', 'K2:A1', 'A1:X12:3', 'K1:A1'],
  ['X29', 'Slide extend command', 'A1:X12:5', 'X31:1', 'K3:A1', 'A1:X12:6', 'K4:A1'],
  ['X30', 'Slide retract command', 'A1:X12:6', 'X32:1', 'K4:A1', 'A1:X12:5', 'K3:A1'],
  ['X37', 'Vacuum achieved feedback', 'A1:X10:9', 'X39:1', 'X8:1', 'A1:X10:10', 'X10:1'],
  ['X38', 'Air pressure ready feedback', 'A1:X10:10', 'X40:1', 'X10:1', 'A1:X10:9', 'X8:1'],
  ['X41', 'PLC output group supply', 'PS1:+', 'X42:1', 'A1:X12:1', 'PS1:+', 'A1:X10:1', [
    ['Field switch feed', 'PS1:+', 'X9:1', true],
    ['Output group common', 'X43:1', 'A1:X12:2', true]
  ]],
  ['X44', 'PLC CPU supply', 'PS1:+', 'X45:1', 'A1:X10:1', 'PS1:+', 'A1:X12:1', [
    ['CPU return', 'X46:1', 'A1:X10:2', true],
    ['Field switch feed', 'PS1:+', 'X9:1', true]
  ]],
  ['X47', 'Vacuum switch supply', 'PS1:+', 'X47:2', 'X7:1', 'PS1:+', 'X9:1', [
    ['Vacuum feedback return', 'X8:1', 'A1:X10:9', true]
  ]],
  ['X48', 'Air-pressure switch supply', 'PS1:+', 'X48:2', 'X9:1', 'PS1:+', 'X7:1', [
    ['Air-pressure feedback return', 'X10:1', 'A1:X10:10', true]
  ]],
  ['X49', 'Retracted position signal', 'B1:4', 'X49:2', 'A1:X10:7', 'B2:4', 'A1:X10:8', [
    ['Retracted sensor feed', 'PS1:+', 'B1:1', true], ['Retracted sensor return', 'PS1:-', 'B1:3', true]
  ]],
  ['X50', 'Extended position signal', 'B2:4', 'X50:2', 'A1:X10:8', 'B1:4', 'A1:X10:7', [
    ['Extended sensor feed', 'PS1:+', 'B2:1', true], ['Extended sensor return', 'PS1:-', 'B2:3', true]
  ]],
  ['X51', 'Operator station common feed', 'PS1:+', 'X51:2', 'S1:13', 'A1:X10:11', 'S1:14', [
    ['Stop request return', 'A1:X10:12', 'S2:22', true], ['Common feed at both switches', 'S1:13', 'S2:21', true]
  ]],
  ['X52', 'Operator station Start request', 'A1:X10:11', 'X52:2', 'S1:14', 'A1:X10:12', 'S2:22', [
    ['Start switch common feed', 'PS1:+', 'S1:13', true]
  ]],
  ['X53', 'Operator station Stop request', 'A1:X10:12', 'X53:2', 'S2:22', 'A1:X10:11', 'S1:14', [
    ['Stop switch common feed', 'PS1:+', 'S2:21', true]
  ]],
  ['X70', 'Gripper valve status return', 'A1:X10:13', 'X71:1', 'X67:1', 'A1:X10:14', 'X69:1', [
    ['Gripper status supply', 'PS1:+', 'X66:1', true]
  ]],
  ['X72', 'Slide valve status return', 'A1:X10:14', 'X73:1', 'X69:1', 'A1:X10:13', 'X67:1', [
    ['Slide status supply', 'PS1:+', 'X68:1', true]
  ]],
  ['X74', 'Gripper valve status feed', 'PS1:+', 'X74:2', 'X66:1', 'PS1:+', 'X68:1', [
    ['Gripper status return', 'A1:X10:13', 'X67:1', true]
  ]],
  ['X75', 'Slide valve status feed', 'PS1:+', 'X75:2', 'X68:1', 'PS1:+', 'X66:1', [
    ['Slide status return', 'A1:X10:14', 'X69:1', true]
  ]],
  ['X83', 'Valve distribution supply', 'PS2:+', 'X84:1', 'X78:1', 'PS1:+', 'A1:X10:1', [
    ['Valve winding return', 'PS2:-', 'Y4:2', true], ['Valve winding PE', 'PS2:PE', 'Y4:PE', true]
  ]],
  ['X94', 'Gripper valve group supply', 'PS2:+', 'X95:1', 'K1:11', 'PS2:+', 'K3:11', [
    ['Release branch common', 'X95:1', 'K2:11', true], ['Gripper winding return', 'PS2:-', 'Y1:2', true]
  ]],
  ['X96', 'Slide valve group supply', 'PS2:+', 'X97:1', 'K3:11', 'PS2:+', 'K1:11', [
    ['Retract branch common', 'X97:1', 'K4:11', true], ['Slide winding return', 'PS2:-', 'Y3:2', true]
  ]]
];
function pinNetIndex(model) {
  const analysis = engine.analyzeProject(model);
  if (!analysis.valid || analysis.openEndpointCount) {
    throw new Error('Invalid pneumatic commissioning model: ' + JSON.stringify({ errors: analysis.errors, openEndpoints: analysis.openEndpoints }));
  }
  return new Map(analysis.globalNets.flatMap(net => net.pins.map(pin => [pin.ref + ':' + pin.number, net.id])));
}
const wiredProject = JSON.parse(engine.serializeProject(project));
const closedNets = pinNetIndex(wiredProject);
for (const [index, [disconnect, functionName, plcPin, testPin, fieldPin, otherPlcPin, otherFieldPin, extraChecks = []]] of commissioningCases.entries()) {
  const sheetId = 'pick-place-commission-' + disconnect.toLowerCase();
  const sheetNumber = index < 6 ? index + 2 : index < 15 ? index + 12 : index < 19 ? index + 25 : index === 19 ? 45 : index + 29;
  project.sheets.push({ id: sheetId, number: 'A4/' + String(sheetNumber).padStart(3, '0'),
    name: functionName + ' continuity checks', projectSectionId: 'A4' });
  const opened = structuredClone(wiredProject);
  opened.objects.find(object => object.ref === disconnect).properties.knifePosition = 'open';
  const openNets = pinNetIndex(opened);
  const label = (id, text, x, y) => project.objects.push({ id: sheetId + '-' + id, kind: 'text', sheetId, text, x, y });
  label('title', functionName.toUpperCase() + ' · ' + disconnect, 105, 105);
  label('revision', 'Expected CAD continuity · Revision ' + project.revision, 105, 150);
  label('open', disconnect + ' open', 705, 205);
  label('closed', 'All disconnects closed', 480, 205);
  const checks = [
    ['Upstream signal or supply to test point', plcPin, testPin, false],
    ['Test point to downstream pin', testPin, fieldPin, true],
    ['Independent circuit continuity', otherPlcPin, otherFieldPin, true],
    ...extraChecks
  ];
  checks.forEach(([description, from, to, expectedOpen], row) => {
    const y = 250 + row * 60;
    label('check-' + row, description, 105, y);
    label('pins-' + row, from + ' ↔ ' + to, 105, y + 24);
    for (const [state, nets, x, expected] of [['closed', closedNets, 480, true], ['open', openNets, 705, expectedOpen]]) {
      const connected = nets.get(from) === nets.get(to);
      if (!nets.has(from) || !nets.has(to) || connected !== expected) throw new Error('Unexpected continuity for ' + disconnect + ': ' + from + ' ↔ ' + to);
      label('result-' + row + '-' + state, connected ? 'Connected' : 'Separated', x, y);
    }
  });
  label('scope', 'The checks describe the CAD model. They leave field measurements and physical isolation procedures outside this sheet.', 105, 570);
}

const cableDescriptions = {
  'W-01': ['Vacuum switch', ['External switch feed', 'Vacuum achieved return']],
  'W-02': ['Air-pressure switch', ['External switch feed', 'Air pressure ready return']],
  'W-03': ['Local operator station', ['Station common feed', 'Start request', 'Operational stop request']],
  'W-04': ['B1 retracted sensor', ['Sensor supply', 'Switching output', 'Sensor return']],
  'W-05': ['B2 extended sensor', ['Sensor supply', 'Switching output', 'Sensor return']],
  ...Object.fromEntries(valveCables.map(({ cableId, destination, cores }) => [cableId, [destination, cores.map(([, purpose]) => purpose)]])),
  ...Object.fromEntries(valveStatusCables.map(({ cableId, name }) => [cableId, [name, ['Status contact feed', 'Status contact return']]]))
};
const wireReport = engine.wireList(wiredProject);
if (!wireReport.valid) throw new Error(wireReport.errors.join(' '));
const wiresById = new Map(wiredProject.objects.filter(object => object.kind === 'wire').map(object => [object.id, object]));
const partsById = new Map(wiredProject.objects.filter(object => object.componentId).map(object => [object.id, object]));
const cableColumns = [105, 185, 440, 720];
function cableEndLabel(row) {
  const wireObject = wiresById.get(row.wireId);
  const attachment = wireObject.pinAttachments?.start;
  const part = partsById.get(attachment?.instanceId);
  const terminalPin = part && engine.worldPins(part).find(point => point.id === attachment.pinId);
  const sheet = wiredProject.sheets.find(sheet => sheet.id === row.sheetId);
  if (!terminalPin && !wireObject.pinAttachments) return sheet.number + ' · ' + wireObject.potential + ' junction';
  if (!terminalPin) throw new Error('Unresolved cable termination: ' + row.wireId);
  return sheet.number + ' · ' + part.ref + ':' + terminalPin.number;
}
for (const [index, [cableId, [destination, functions]]] of Object.entries(cableDescriptions).entries()) {
  const sheetId = 'pick-place-cable-' + cableId.toLowerCase();
  const sheetNumber = index < 3 ? index + 8 : index < 5 ? index + 25 : index < 7 ? index + 26 : index + 30;
  project.sheets.push({ id: sheetId, number: 'A4/' + String(sheetNumber).padStart(3, '0'),
    name: cableId + ' · ' + destination + ' cable schedule', projectSectionId: 'A4' });
  const label = (id, text, x, y) => project.objects.push({ id: sheetId + '-' + id, kind: 'text', sheetId, text, x, y });
  label('title', cableId + ' · ' + destination.toUpperCase(), 105, 105);
  label('revision', 'Field cable terminations · Revision ' + project.revision, 105, 150);
  ['Core', 'Function', 'Cabinet side', 'Field side'].forEach((heading, column) => label('heading-' + column, heading, cableColumns[column], 215));
  functions.forEach((purpose, coreIndex) => {
    const coreId = String(coreIndex + 1);
    const rows = wireReport.rows.filter(row => row.cableId === cableId && row.coreId === coreId);
    if (rows.length !== 2 || !rows[0].netId || rows[0].netId !== rows[1].netId) {
      throw new Error('Cable core must connect both terminations: ' + cableId + '/' + coreId);
    }
    const cabinetEnd = rows.find(row => row.wireId.endsWith('-cabinet'));
    const fieldEnd = rows.find(row => row.wireId.endsWith('-field'));
    if (!cabinetEnd || !fieldEnd) throw new Error('Cable core needs a cabinet and field segment: ' + cableId + '/' + coreId);
    [coreId, purpose, cableEndLabel(cabinetEnd), cableEndLabel(fieldEnd)].forEach((value, column) => {
      label('core-' + coreId + '-' + column, value, cableColumns[column], 270 + coreIndex * 60);
    });
  });
  label('scope', 'Cable type, conductor size and installed length are unassigned. Export the cable schedule after edits.', 105, 540);
}

const terminalReport = engine.terminalList(wiredProject);
if (!terminalReport.valid) throw new Error(terminalReport.errors.join(' '));
const terminals = Object.values(Object.groupBy(terminalReport.rows, row => row.ref));
const comparePosition = (a, b) => a.localeCompare(b, 'en', { numeric: true });
terminals.sort(([a], [b]) => comparePosition(a.strip, b.strip) || comparePosition(a.position, b.position));
const terminalPositions = terminals.map(([row]) => row.strip + ':' + row.position);
if (terminals.some(([row]) => !row.strip || !row.position) || new Set(terminalPositions).size !== terminals.length) {
  throw new Error('Each pneumatic terminal needs a unique strip position.');
}
const terminalsPerPage = 8;
for (let offset = 0; offset < terminals.length; offset += terminalsPerPage) {
  const page = offset / terminalsPerPage;
  const sheetId = 'pick-place-terminal-index-' + (page + 1);
  const pageRows = terminals.slice(offset, offset + terminalsPerPage);
  const range = terminalPositions[offset] + ' to ' + terminalPositions[offset + pageRows.length - 1];
  const sheetNumber = page < 7 ? page + 11 : page === 7 ? 30 : page === 8 ? 33 : page === 9 ? 39 : page === 10 ? 44 : page === 11 ? 48 : page + 39;
  project.sheets.push({ id: sheetId, number: 'A4/' + String(sheetNumber).padStart(3, '0'),
    name: 'Terminal strip index · ' + range, projectSectionId: 'A4' });
  const label = (id, text, x, y) => project.objects.push({ id: sheetId + '-' + id, kind: 'text', sheetId, text, x, y });
  label('title', 'TERMINAL STRIP INDEX · ' + range, 105, 105);
  label('revision', 'Saved wiring · Revision ' + project.revision, 105, 150);
  for (const [index, rows] of pageRows.entries()) {
    const [terminal] = rows;
    const y = 200 + index * 48;
    label(terminal.ref + '-position', terminal.strip + ':' + terminal.position, 105, y);
    label(terminal.ref + '-drawing', terminal.sheet + ' · ' + terminal.ref + ' · ' + terminal.partNumber, 235, y);
    label(terminal.ref + '-marking', terminal.marking, 530, y);
    label(terminal.ref + '-nets', rows.map(row => 'Pin ' + row.pin + ' · ' + (row.netId || 'Unwired')).join(' / '), 235, y + 18);
  }
  label('scope', 'Export the terminal list after wiring edits to see current net members.', 105, 610);
}

const panelLayouts = [
  ['cabinet', 'Control cabinet mounting zones', [
    ['Supply and voltage indicators', ['PS1', 'XT9', 'XT10', 'H3', 'H4']],
    ['PLC and control distribution', ['A1', 'XT1', 'XT12', 'XT17', 'XT19']],
    ['Gripper interface and test access', ['K1', 'K2', 'XT2', 'XT3', 'XT14']],
    ['Slide interface and inhibit relays', ['K3', 'K4', 'K5', 'K6', 'XT8']],
    ['Slide command and sensor diagnostics', ['XT6', 'XT7', 'XT13', 'H5', 'H6']],
    ['Feedback and output supply test access', ['XT15', 'XT16', 'XT18', 'XT20', 'XT26']],
    ['PLC-controlled indicators and field terminals', ['H1', 'H2', 'XT21', 'XT27']]
  ], 'Conceptual mounting zones. Enclosure size, clearances, rail lengths and heat dissipation are unassigned.'],
  ['field', 'Field equipment and connection zones', [
    ['Local operator station', ['S1', 'S2', 'XT28']],
    ['Slide sensors and windings', ['B1', 'B2', 'Y3', 'Y4']],
    ['Vacuum switch and gripper windings', ['XT4', 'Y1', 'Y2']],
    ['Air-pressure switch and valve indicators', ['XT5', 'H7', 'H8']],
    ['Remote bonding and valve terminals', ['XT11', 'XT22', 'XT23', 'XT29', 'XT30']],
    ['Remote valve status and power supply', ['XT24', 'XT25', 'PS2', 'XT31', 'XT32']]
  ], 'Conceptual field locations. Cable routes, final mounting and valve hardware are unassigned.']
];
const symbolsByRef = new Map(wiredProject.objects.filter(object => object.componentId).map(object => [object.ref, object]));
const drawingNumbers = new Map(wiredProject.sheets.map(sheet => [sheet.id, sheet.number]));
const stripRows = Object.groupBy(terminalReport.rows, row => row.strip);
for (const [index, [id, title, zones, scope]] of panelLayouts.entries()) {
  const sheetId = 'pick-place-layout-' + id;
  const layoutSheet = { id: sheetId, number: 'A3/' + String(index + 1).padStart(3, '0'), name: title, projectSectionId: 'A3' };
  project.sheets.splice(project.sheets.findIndex(sheet => sheet.projectSectionId === 'A4'), 0, layoutSheet);
  const text = (id, text, x, y) => project.objects.push({ id: sheetId + '-' + id, kind: 'text', sheetId, text, x, y });
  const rect = (id, x, y, width, height, stroke) => project.objects.push({ id: sheetId + '-' + id, kind: 'rect',
    sheetId, x, y, x2: x + width, y2: y + height, stroke, strokeWidth: 1.5, fill: 'none' });
  text('title', title.toUpperCase() + ' · NOT TO SCALE', 105, 105);
  text('scope', scope, 105, 600);
  for (const [zoneIndex, [zone, refs]] of zones.entries()) {
    const x = 105 + zoneIndex % 2 * 510;
    const y = 148 + Math.floor(zoneIndex / 2) * 143;
    rect('zone-' + zoneIndex, x, y, 475, 124, '#17324d');
    text('zone-title-' + zoneIndex, zone, x + 12, y + 24);
    for (const [itemIndex, ref] of refs.entries()) {
      const symbol = symbolsByRef.get(ref);
      const strip = stripRows[ref]?.[0];
      if (!symbol && !strip) throw new Error('Layout reference has no schematic source: ' + ref);
      const itemX = x + 12 + itemIndex * 91;
      rect(ref, itemX, y + 42, 84, 61, '#38627c');
      text(ref + '-ref', ref, itemX + 7, y + 65);
      text(ref + '-sheet', symbol ? drawingNumbers.get(symbol.sheetId) : strip.sheet, itemX + 7, y + 87);
    }
  }
}

const bom = engine.billOfMaterials(wiredProject.objects);
if (!bom.valid) throw new Error(bom.errors.join(' '));
const bomSheet = { id: 'pick-place-bill-of-materials', number: 'A4/027', name: 'Modeled hardware bill of materials', projectSectionId: 'A4' };
project.sheets.push(bomSheet);
addDrawingText(bomSheet, 'title', 'MODELED HARDWARE BILL OF MATERIALS', 105, 105);
addDrawingText(bomSheet, 'revision', 'Saved drawing · Revision ' + project.revision, 105, 150);
const bomColumns = [105, 165, 355, 635];
['Qty', 'Manufacturer', 'Catalog part number', 'Model'].forEach((heading, index) =>
  addDrawingText(bomSheet, 'heading-' + index, heading, bomColumns[index], 200));
for (const [index, row] of bom.rows.entries()) {
  const y = 235 + index * 30;
  [String(row.quantity), row.manufacturer, row.partNumber, row.model].forEach((value, column) =>
    addDrawingText(bomSheet, row.componentId + '-' + column, value, bomColumns[column], y));
}
addDrawingText(bomSheet, 'scope', 'Counts cover schematic instances. Cable hardware, enclosures and valve bodies remain unassigned.', 105, 610);

const relayChecks = [
  ['gripper', 'Remote gripper command contacts', [
    ['K1', 'Vacuum command', 'w-06-core-1-field', 'w-06-core-2-field', true, 'XT22:1 ↔ XT22:2'],
    ['K2', 'Release command', 'w-06-core-3-field', 'w-06-core-4-field', true, 'XT22:3 ↔ XT22:4']
  ]],
  ['slide-request', 'Slide request relay contacts', [
    ['K3', 'Extend request', 'w-07-core-1-field', 'k6-contact-feed-field', true, 'XT23:1 ↔ K6:11'],
    ['K4', 'Retract request', 'w-07-core-3-field', 'k5-contact-feed-field', true, 'XT23:3 ↔ K5:11']
  ]],
  ['slide-inhibit', 'Opposite-command inhibit contacts', [
    ['K6', 'Extend path with retract inhibit', 'k6-contact-feed-field', 'w-07-core-2-field', false, 'K6:11 ↔ XT23:2'],
    ['K5', 'Retract path with extend inhibit', 'k5-contact-feed-field', 'w-07-core-4-field', false, 'K5:11 ↔ XT23:4']
  ]]
];
const wireSheetById = new Map(wiredProject.objects.filter(object => object.kind === 'wire').map(wire => [wire.id, wire.sheetId]));
for (const [index, [id, title, cases]] of relayChecks.entries()) {
  const sheet = { id: 'pick-place-relay-check-' + id, number: 'A4/' + String(index + 34).padStart(3, '0'),
    name: title, projectSectionId: 'A4' };
  project.sheets.push(sheet);
  addDrawingText(sheet, 'title', title.toUpperCase(), 105, 105);
  addDrawingText(sheet, 'revision', 'Expected contact continuity · Revision ' + project.revision, 105, 150);
  addDrawingText(sheet, 'deenergized', 'Coil de-energized', 510, 210);
  addDrawingText(sheet, 'energized', 'Coil energized', 750, 210);
  for (const [row, [ref, purpose, from, to, normallyOpen, termination]] of cases.entries()) {
    const timeline = engine.relayCircuitTimeline(wiredProject, ref.toLowerCase(), [
      { timeMs: 0, energized: false }, { timeMs: 100, energized: true }
    ]);
    const wireKeys = [from, to].map(wireId => wireSheetById.get(wireId) + ':' + wireId);
    const y = 275 + row * 105;
    addDrawingText(sheet, ref + '-purpose', ref + ' · ' + purpose, 105, y);
    addDrawingText(sheet, ref + '-terminations', termination, 105, y + 27);
    for (const [state, event, x, expected] of [
      ['off', timeline[0], 510, !normallyOpen], ['on', timeline.at(-1), 750, normallyOpen]
    ]) {
      const connected = event.paths.some(path => wireKeys.every(key => path.wireIds.includes(key)));
      if (connected !== expected) throw new Error('Unexpected pneumatic contact path for ' + ref + ' in ' + state + ' state');
      addDrawingText(sheet, ref + '-' + state, connected ? 'Connected' : 'Separated', x, y);
    }
  }
  addDrawingText(sheet, 'scope', 'Results describe steady-state contact paths in the CAD model. Valve response and field timing are unassigned.', 105, 540);
}

for (const [group, title] of ['Gripper winding isolation checks', 'Slide winding isolation checks'].entries()) {
  const sheet = { id: 'pick-place-winding-isolation-' + group, number: 'A4/0' + (46 + group), name: title, projectSectionId: 'A4' };
  project.sheets.push(sheet);
  addDrawingText(sheet, 'title', title.toUpperCase(), 105, 105);
  addDrawingText(sheet, 'revision', 'Expected CAD continuity · Revision ' + project.revision, 105, 150);
  for (const [row, [, name, , command]] of valveCoils.slice(group * 2, group * 2 + 2).entries()) {
    const index = group * 2 + row;
    const ref = 'X' + (86 + index * 2);
    const testPoint = 'X' + (87 + index * 2);
    const coil = 'Y' + (index + 1);
    const opened = structuredClone(wiredProject);
    opened.objects.find(object => object.ref === ref).properties.knifePosition = 'open';
    const openNets = pinNetIndex(opened);
    const joined = (nets, from, to) => nets.has(from) && nets.has(to) && nets.get(from) === nets.get(to);
    if (!joined(closedNets, command + ':2', coil + ':1') || joined(openNets, command + ':2', coil + ':1')
      || !joined(openNets, testPoint + ':1', coil + ':1') || !joined(openNets, 'H' + (9 + index) + ':X1', coil + ':1')
      || !joined(openNets, 'PS2:-', coil + ':2')
      || !joined(openNets, 'PS2:PE', coil + ':PE')
      || valveCoils.some(([, , , otherCommand], otherIndex) => otherIndex !== index
        && !joined(openNets, otherCommand + ':2', 'Y' + (otherIndex + 1) + ':1'))) {
      throw new Error('Unexpected winding isolation for ' + ref);
    }
    const y = 220 + row * 162;
    addDrawingText(sheet, ref + '-case', name + ' · ' + ref + ' · ' + command + ':2 ↔ ' + coil + ':1', 105, y);
    addDrawingText(sheet, ref + '-expected', 'Closed: connected. Open: separated.', 105, y + 34);
    addDrawingText(sheet, ref + '-retained', testPoint + ' remains wired to ' + coil + '. Other command paths, return and PE remain connected.', 105, y + 68);
  }
  addDrawingText(sheet, 'scope', 'Continuity checks describe the saved CAD model. Physical isolation depends on site procedures.', 105, 570);
}

project.sheets.sort((a, b) => a.number.localeCompare(b.number));
const overview = { id: 'pick-place-overview', number: 'A1/001', name: 'Project overview and design boundary', projectSectionId: 'A1' };
const electricalIndex = { id: 'pick-place-electrical-index', number: 'A1/002', name: 'Electrical drawing index', projectSectionId: 'A1' };
const documentIndex = { id: 'pick-place-document-index', number: 'A1/003', name: 'Layout and documentation index', projectSectionId: 'A1' };
project.sheets.unshift(overview, electricalIndex, documentIndex);
function addDrawingText(sheet, id, text, x, y) {
  project.objects.push({ id: sheet.id + '-' + id, kind: 'text', sheetId: sheet.id, text, x, y });
}
addDrawingText(overview, 'title', project.project.toUpperCase(), 105, 105);
addDrawingText(overview, 'revision', 'Design reference · Revision ' + project.revision, 105, 150);
const overviewNotes = [
  'PS1 supplies the 24 V DC control circuit. A1 reads position, feedback and operator requests.',
  'K1–K4 provide isolated dry-contact pilot requests. K5 and K6 inhibit the opposite slide command.',
  'W-01, W-02 and W-03 carry the external vacuum, air-pressure and operator-station signals.',
  'The electrical register starts at A1/002. The layout and documentation register starts at A1/003.',
  'PLC sequencing, valve bodies and upstream protective device selection are unassigned.',
  'The operational stop is a PLC request. Safety functions and field acceptance are outside this design.'
];
overviewNotes.forEach((note, index) => addDrawingText(overview, 'note-' + index, note, 105, 215 + index * 49));
const indexPageSize = 20;
let nextIndexNumber = 4;
const indexContinuations = [];
for (const [firstPage, sections] of [[electricalIndex, ['A2']], [documentIndex, ['A3', 'A4']]]) {
  const entries = project.sheets.filter(sheet => sections.includes(sheet.projectSectionId));
  const pages = Math.ceil(entries.length / indexPageSize);
  const registerTitle = firstPage.name;
  for (let page = 0; page < pages; page++) {
    const indexSheet = page === 0 ? firstPage : {
      id: firstPage.id + '-' + (page + 1), number: 'A1/' + String(nextIndexNumber++).padStart(3, '0'), projectSectionId: 'A1'
    };
    indexSheet.name = registerTitle + ' (' + (page + 1) + ' of ' + pages + ')';
    if (page > 0) indexContinuations.push(indexSheet);
    const rows = entries.slice(page * indexPageSize, (page + 1) * indexPageSize);
    addDrawingText(indexSheet, 'title', indexSheet.name.toUpperCase(), 105, 105);
    addDrawingText(indexSheet, 'revision', 'Revision ' + project.revision + ' · ' + rows[0].number + ' through ' + rows.at(-1).number, 105, 150);
    for (const [index, sheet] of rows.entries()) {
      const y = 200 + index * 20;
      addDrawingText(indexSheet, sheet.id + '-number', sheet.number, 105, y);
      addDrawingText(indexSheet, sheet.id + '-name', sheet.name, 215, y);
    }
  }
}
project.sheets.splice(3, 0, ...indexContinuations);

const serialized = engine.serializeProject(project);
const report = engine.analyzeProject(JSON.parse(serialized));
if (!report.valid || report.openEndpointCount || report.geometryErrorCount || report.findings.some(finding => finding.severity === 'error')) {
  throw new Error('Pneumatic pick-and-place drawing failed electrical validation: ' + JSON.stringify({
    errors: report.errors, openEndpoints: report.openEndpoints,
    findings: report.findings.filter(finding => finding.severity === 'error')
  }));
}
if (process.argv.includes('--write')) fs.writeFileSync(file, serialized + '\n');
else if (fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== serialized + '\n') {
  throw new Error('Pneumatic pick-and-place drawing is out of date.');
}
