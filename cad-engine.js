/* Versioned, source-backed component and connectivity model for Adigun AI AutoCAD. */
(function (root) {
  'use strict';

  const terminalCatalog = typeof module === 'object' && module.exports
    ? require('./terminal-catalog.js')
    : root.AdigunTerminalCatalog;
  const COMPONENT_SCHEMA_VERSION = 1;
  const MAX_SYMBOL_SCALE = 16;
  function readableSymbolScale(symbol, pixelsPerUnit, snapInterval) {
    if (!symbol || !(pixelsPerUnit > 0)) return 1;
    const distances = [];
    for (const [index, pin] of symbol.pins.entries()) {
      for (const other of symbol.pins.slice(index + 1)) {
        const distance = Math.hypot(pin.x - other.x, pin.y - other.y);
        if (distance > 0) distances.push(distance);
      }
    }
    const extent = Math.max(symbol.width, symbol.height, ...distances);
    if (!(extent > 0)) return 1;
    const pinScale = distances.length ? (symbol.pins.length === 2 ? 96 : 20) / Math.min(...distances) : 0;
    const required = Math.max(120 / extent, pinScale);
    const minimum = Math.max(1, required / pixelsPerUnit);
    if (snapInterval > 0) {
      // Find the common increment of the authored offsets in thousandths of a drawing unit.
      const offsets = symbol.pins.flatMap(pin => [pin.x, pin.y]).map(offset => Math.abs(offset) * 1000);
      if (offsets.every(offset => Math.abs(offset - Math.round(offset)) < EPSILON)) {
        let common = 0;
        for (const offset of offsets) {
          let next = Math.round(offset);
          while (next) [common, next] = [next, common % next];
        }
        if (common) {
          const increment = common / 1000;
          const alignedScale = Math.ceil(minimum * increment / snapInterval) * snapInterval / increment;
          if (alignedScale <= MAX_SYMBOL_SCALE) return alignedScale;
        }
      }
    }
    return Math.min(MAX_SYMBOL_SCALE, Math.ceil(minimum * 1000) / 1000);
  }
  const PROJECT_FORMAT = 'adigun-ai-autocad-workspace';
  const PROJECT_VERSION = 2;
  const EPSILON = 1e-7;
  const DEFAULT_PROJECT_SECTIONS = deepFreeze([
    { id: 'A1', name: 'General information', purpose: 'Overview, title page, devices, symbols, abbreviations, and design basis.', order: 1, collapsed: false },
    { id: 'A2', name: 'Electrical design', purpose: 'Connected schematics, power and control circuits, terminals, cables, protection, and earthing.', order: 2, collapsed: false },
    { id: 'A3', name: 'Panel layout and installation', purpose: 'Physical arrangement, mounting, cable routing, and installation details.', order: 3, collapsed: false },
    { id: 'A4', name: 'Final documentation', purpose: 'Material lists, connection reports, inspections, commissioning, and handover.', order: 4, collapsed: false }
  ]);
  const PAPER_SIZES_MM = deepFreeze({ A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] });

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
    return Object.freeze(value);
  }
  function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
  function viewportViewBox(view, width, height) {
    if (!(width > 0 && height > 0)) return { ...view };
    const aspect = width / height;
    const w = Math.max(view.w, view.h * aspect);
    const h = Math.max(view.h, view.w / aspect);
    return { x: view.x + (view.w - w) / 2, y: view.y + (view.h - h) / 2, w, h };
  }

  function zoomViewAt(view, point, scale) {
    return { x: point.x + (view.x - point.x) * scale, y: point.y + (view.y - point.y) * scale,
      w: view.w * scale, h: view.h * scale };
  }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function fitDrawingToPage(bounds, pageWidth, pageHeight, margin, titleBlockHeight) {
    if (!bounds || ![bounds.left, bounds.top, bounds.right, bounds.bottom, pageWidth, pageHeight].every(finite) || bounds.right < bounds.left || bounds.bottom < bounds.top || pageWidth <= 0 || pageHeight <= 0) {
      throw new Error('Drawing bounds must be ordered and page dimensions must be positive finite values.');
    }
    const inset = finite(margin) && margin >= 0 ? margin : 10;
    const titleHeight = finite(titleBlockHeight) && titleBlockHeight >= 0 ? titleBlockHeight : 60;
    const availableWidth = pageWidth - inset * 2;
    const availableHeight = pageHeight - inset * 2 - titleHeight;
    if (availableWidth <= 0 || availableHeight <= 0) throw new Error('The title block leaves no drawable sheet area.');
    const width = bounds.right - bounds.left, height = bounds.bottom - bounds.top;
    const scale = width || height ? Math.min(availableWidth / width, availableHeight / height) : 1;
    return {
      scale: scale,
      x: inset + (availableWidth - (bounds.right - bounds.left) * scale) / 2 - bounds.left * scale,
      y: inset + (availableHeight - (bounds.bottom - bounds.top) * scale) / 2 - bounds.top * scale
    };
  }

  function invertDrawingTransform(point, transform) {
    if (!point || ![point.x, point.y].every(finite) || !transform || ![transform.scale, transform.x, transform.y].every(finite) || transform.scale <= 0) {
      throw new Error('Drawing point and transform must contain finite coordinates and a positive scale.');
    }
    return { x: (point.x - transform.x) / transform.scale, y: (point.y - transform.y) / transform.scale };
  }

  function createProjectModel(projectId, projectName) {
    if (typeof projectId !== 'string' || !projectId.trim()) throw new Error('Project needs a stable internal ID.');
    const name = String(projectName || '').trim().slice(0, 80);
    if (!name) throw new Error('Project needs a name.');
    return {
      id: projectId,
      name: name,
      metadata: { title: name, jobNumber: '', manager: '', customer: '', site: '', drawnBy: '', designer: '', checkedBy: '', approvedBy: '', drawingDate: '', notes: '', issueStatus: '' },
      sections: clone(DEFAULT_PROJECT_SECTIONS),
      sheets: [],
      activeSheetId: null,
      openTabs: [],
      crossSheetConnections: [],
      diagnostics: []
    };
  }

  function copyExampleProject(source, projectId, projectName) {
    const validation = validateProject(source);
    if (!validation.valid) throw new Error('Example project cannot be copied: ' + validation.errors.join(' '));
    if (typeof projectId !== 'string' || !projectId.trim()) throw new Error('Editable copy needs a unique project ID.');
    const name = String(projectName || '').trim().slice(0, 80);
    if (!name) throw new Error('Editable copy needs a project name.');
    const copy = clone(source);
    let model = copy.projectModel && Array.isArray(copy.projectModel.sections) && Array.isArray(copy.projectModel.sheets)
      ? copy.projectModel
      : null;
    if (!model) {
      copy.id = projectId;
      copy.project = name;
      model = createProjectModel(projectId, name);
      const activeSheetId = copy.sheets.some(function (sheet) { return sheet.id === copy.activeSheet; }) ? copy.activeSheet : (copy.sheets[0]?.id || null);
      const previousNumbers = new Map();
      copy.sheets.forEach(function (sourceSheet) {
        previousNumbers.set(sourceSheet.id, sourceSheet.number);
        const legacySection = /^A([1-4])\//.exec(String(sourceSheet.number || ''));
        const sectionId = sourceSheet.sectionId || sourceSheet.projectSectionId || (copy.sheets.length === 1 ? 'A2' : (legacySection ? 'A' + legacySection[1] : 'A2'));
        const sheet = addProjectSheet(model, sectionId, sourceSheet.name, sourceSheet.id);
        Object.assign(sheet, sourceSheet, { id: sourceSheet.id, projectId: projectId, sectionId: sectionId, drawingFitToPage: true });
      });
      renumberProjectSheets(model);
      copy.sheetViews = clone(copy.sheetViews || {});
      model.sheets.forEach(function (sheet) {
        copy.sheetViews[sheet.id] = { x: 0, y: 0, w: sheet.paperWidthMm || 420, h: sheet.paperHeightMm || 297 };
      });
      copy.view = { x: 0, y: 0, w: 420, h: 297 };
      copy.zoom = 100;
      const numberChanges = Array.from(previousNumbers.entries()).map(function (entry) {
        const sheet = model.sheets.find(function (item) { return item.id === entry[0]; });
        return [entry[1], sheet && sheet.number];
      }).filter(function (entry) { return entry[0] && entry[1] && entry[0] !== entry[1]; }).sort(function (a, b) { return b[0].length - a[0].length; });
      const replacements = new Map(numberChanges);
      const numberPattern = numberChanges.length ? new RegExp('(?:' + numberChanges.map(function (entry) {
        return entry[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }).join('|') + ')(?!\\d)', 'g') : null;
      model.activeSheetId = activeSheetId;
      model.openTabs = activeSheetId ? [activeSheetId] : [];
      model.crossSheetConnections = clone(copy.crossSheetConnections || []);
      model.metadata.notes = [model.metadata.notes, 'Editable copy of AdigunAiAutoCad example: ' + String(source.project || 'Source-backed project') + '. Legacy drawing coordinates remain editable and are fitted to the paper at display time; manufacturer records remain separate from instance settings.'].filter(Boolean).join('\n');
      copy.projectModel = model;
      copy.sheets = model.sheets;
      copy.activeSheet = activeSheetId;
      copy.crossSheetConnections = model.crossSheetConnections;
      copy.objects = clone(copy.objects || []);
      copy.objects.forEach(function (object) {
        if (!numberPattern || !object || typeof object.text !== 'string') return;
        object.text = object.text.replace(numberPattern, function (number) { return replacements.get(number); });
      });
      copy.sheetLabels = clone(copy.sheetLabels || {});
      copy.sheetViews = clone(copy.sheetViews || {});
      return copy;
    }
    if (model) {
      model.id = projectId;
      model.name = name;
      model.sheets.forEach(function (sheet) { sheet.projectId = projectId; });
      model.metadata = Object.assign(createProjectModel(projectId, name).metadata, model.metadata || {});
      model.metadata.title = name;
    }
    model.crossSheetConnections = clone(copy.crossSheetConnections || model.crossSheetConnections || []);
    model.openTabs = Array.isArray(model.openTabs) ? model.openTabs.filter(function (id) { return model.sheets.some(function (sheet) { return sheet.id === id; }); }) : [];
    model.activeSheetId = model.sheets.some(function (sheet) { return sheet.id === model.activeSheetId; })
      ? model.activeSheetId
      : (model.openTabs[0] || model.sheets[0]?.id || null);
    if (model.activeSheetId && !model.openTabs.includes(model.activeSheetId)) model.openTabs.push(model.activeSheetId);
    model.metadata.notes = [model.metadata.notes, 'Editable copy of AdigunAiAutoCad example: ' + String(source.project || source.projectModel?.name || 'Source-backed project') + '. Instance settings remain separate from source-backed manufacturer records.'].filter(Boolean).join('\n');
    copy.projectModel = model;
    copy.project = name;
    copy.sheets = model.sheets;
    copy.activeSheet = model.activeSheetId;
    copy.crossSheetConnections = model.crossSheetConnections;
    copy.objects = clone(copy.objects || []);
    copy.sheetLabels = clone(copy.sheetLabels || {});
    copy.sheetViews = clone(copy.sheetViews || {});
    return copy;
  }

  function addProjectSection(project, name, purpose) {
    if (!project || !Array.isArray(project.sections) || !Array.isArray(project.sheets)) throw new Error('Project sections are unavailable.');
    const sectionNumber = project.sections.reduce(function (highest, section) {
      const match = /^A(\d+)$/.exec(section && section.id || '');
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0) + 1;
    const section = {
      id: 'A' + sectionNumber,
      name: String(name || '').trim().slice(0, 80) || 'New section',
      purpose: String(purpose || '').trim().slice(0, 240),
      order: project.sections.length + 1,
      collapsed: false
    };
    project.sections.push(section);
    return section;
  }

  function renameProjectSection(project, sectionId, name) {
    if (!project || !Array.isArray(project.sections)) throw new Error('Project sections are unavailable.');
    const section = project.sections.find(function (item) { return item.id === sectionId; });
    const value = String(name || '').trim().slice(0, 80);
    if (!section || !value) throw new Error('Choose a section and enter a name.');
    section.name = value;
    return section;
  }

  function renumberProjectSheets(project) {
    if (!project || !Array.isArray(project.sections) || !Array.isArray(project.sheets)) throw new Error('Project sheet structure is unavailable.');
    const sections = new Map(project.sections.map(function (section, index) { return [section.id, section.order || index + 1]; }));
    project.sheets.sort(function (left, right) {
      return (sections.get(left.sectionId) || Number.MAX_SAFE_INTEGER) - (sections.get(right.sectionId) || Number.MAX_SAFE_INTEGER)
        || (left.sectionOrder || 0) - (right.sectionOrder || 0);
    });
    project.sheets.forEach(function (sheet, index) {
      sheet.order = index + 1;
      sheet.number = sheet.sectionId + '/' + String(index + 1).padStart(4, '0');
    });
    return project.sheets;
  }

  function addProjectSheet(project, sectionId, name, sheetId) {
    if (!project || typeof project.id !== 'string' || !Array.isArray(project.sections) || !Array.isArray(project.sheets)) throw new Error('Project sheet structure is unavailable.');
    if (!project.sections.some(function (section) { return section.id === sectionId; })) throw new Error('Choose a section in this project.');
    if (typeof sheetId !== 'string' || !sheetId.trim() || project.sheets.some(function (sheet) { return sheet.id === sheetId; })) throw new Error('Sheet needs a unique stable internal ID.');
    const sectionOrder = project.sheets.filter(function (sheet) { return sheet.sectionId === sectionId; }).reduce(function (highest, sheet) { return Math.max(highest, sheet.sectionOrder || 0); }, 0) + 1;
    const sheet = {
      id: sheetId,
      projectId: project.id,
      sectionId: sectionId,
      sectionOrder: sectionOrder,
      order: 0,
      number: '',
      name: String(name || '').trim().slice(0, 80) || 'New sheet',
      customName: Boolean(String(name || '').trim()),
      revision: '',
      revisionDate: '',
      contentType: 'drawing',
      scope: '',
      description: '',
      drawnBy: '',
      checkedBy: '',
      approvedBy: '',
      scale: '1:1',
      paperSize: 'A3',
      orientation: 'landscape',
      paperWidthMm: 420,
      paperHeightMm: 297,
      issueStatus: '',
      notes: '',
      devices: [],
      terminals: [],
      connections: [],
      crossReferences: []
    };
    project.sheets.push(sheet);
    renumberProjectSheets(project);
    return sheet;
  }

  function projectSheetMargins(sheet) {
    return { top: 10, right: 10, bottom: 10, left: 10, ...sheet?.paperMargins };
  }

  function checkPaperMargins(margins, width, height) {
    if (['top', 'right', 'bottom', 'left'].some(edge => !finite(margins[edge]) || margins[edge] < 0)
      || margins.left + margins.right >= width || margins.top + margins.bottom >= height) {
      throw new Error('Paper margins must be nonnegative and leave a positive drawing area.');
    }
  }

  function setProjectSheetMargin(sheet, edge, value) {
    if (!['top', 'right', 'bottom', 'left'].includes(edge)) throw new Error('Unknown paper margin.');
    const margins = { ...projectSheetMargins(sheet), [edge]: value };
    checkPaperMargins(margins, sheet.paperWidthMm || 420, sheet.paperHeightMm || 297);
    sheet.paperMargins = margins;
    return margins;
  }

  function setProjectSheetPaperFormat(sheet, paperSize, orientation, customSize) {
    if (!sheet || (paperSize !== 'Custom' && !Object.prototype.hasOwnProperty.call(PAPER_SIZES_MM, paperSize))) throw new Error('Choose a standard or custom paper size.');
    let [width, height] = paperSize === 'Custom'
      ? [customSize?.width ?? sheet.paperWidthMm ?? 420, customSize?.height ?? sheet.paperHeightMm ?? 297]
      : PAPER_SIZES_MM[paperSize];
    if (!finite(width) || !finite(height) || width <= 0 || height <= 0) throw new Error('Paper width and height must be positive numbers.');
    if (customSize && paperSize === 'Custom') orientation = width >= height ? 'landscape' : 'portrait';
    if (orientation !== 'landscape' && orientation !== 'portrait') throw new Error('Choose landscape or portrait orientation.');
    if (orientation === 'portrait' && width > height || orientation === 'landscape' && height > width) {
      const swap = width; width = height; height = swap;
    }
    checkPaperMargins(projectSheetMargins(sheet), width, height);
    sheet.paperSize = paperSize;
    sheet.orientation = orientation;
    sheet.paperWidthMm = width;
    sheet.paperHeightMm = height;
    return { width: width, height: height };
  }

  function drawingScaleRatio(value) {
    const match = /^(\d+)\s*:\s*(\d+)$/.exec(String(value ?? '').trim());
    if (!match) return null;
    const drawing = Number(match[1]), world = Number(match[2]);
    return Number.isSafeInteger(drawing) && Number.isSafeInteger(world) && drawing > 0 && world > 0
      ? { label: drawing + ':' + world, factor: drawing / world }
      : null;
  }

  function setProjectSheetDrawingScale(sheet, value) {
    const fit = /^fit to page$/i.test(String(value ?? '').trim());
    const ratio = drawingScaleRatio(value);
    if (!sheet || (!fit && !ratio)) throw new Error('Enter a positive ratio such as 1:2, or Fit to page.');
    sheet.scale = fit ? 'Fit to page' : ratio.label;
    sheet.drawingFitToPage = fit;
    delete sheet.drawingTransform;
    return sheet.scale;
  }

  function projectSheetDrawingScaleFactor(sheet) {
    return sheet?.drawingFitToPage === false ? (drawingScaleRatio(sheet.scale)?.factor ?? 1) : 1;
  }

  function renameProjectSheet(project, sheetId, name) {
    if (!project || !Array.isArray(project.sheets)) throw new Error('Project sheets are unavailable.');
    const sheet = project.sheets.find(function (item) { return item.id === sheetId; });
    const value = String(name || '').trim().slice(0, 80);
    if (!sheet || !value) throw new Error('Choose a sheet and enter a name.');
    sheet.name = value;
    sheet.customName = true;
    return sheet;
  }

  function moveProjectSheet(project, sheetId, sectionId, sectionPosition) {
    if (!project || !Array.isArray(project.sections) || !Array.isArray(project.sheets)) throw new Error('Project sheet structure is unavailable.');
    if (!project.sections.some(function (section) { return section.id === sectionId; })) throw new Error('Choose a section in this project.');
    const sourceIndex = project.sheets.findIndex(function (sheet) { return sheet.id === sheetId; });
    if (sourceIndex < 0) throw new Error('The selected sheet no longer exists.');
    const moved = project.sheets.splice(sourceIndex, 1)[0];
    const previousSectionId = moved.sectionId;
    const targetSheets = project.sheets.filter(function (sheet) { return sheet.sectionId === sectionId; }).sort(function (a, b) { return a.sectionOrder - b.sectionOrder; });
    const targetIndex = Math.max(0, Math.min(targetSheets.length, Number.isInteger(sectionPosition) ? sectionPosition : targetSheets.length));
    moved.sectionId = sectionId;
    targetSheets.splice(targetIndex, 0, moved);
    targetSheets.forEach(function (sheet, index) { sheet.sectionOrder = index + 1; });
    const oldSectionSheets = project.sheets.filter(function (sheet) { return sheet.sectionId === previousSectionId && sheet.sectionId !== sectionId; });
    oldSectionSheets.forEach(function (sheet, index) { sheet.sectionOrder = index + 1; });
    project.sheets.push(moved);
    renumberProjectSheets(project);
    return moved;
  }

  function retireCrossSheetConnections(project, sheetId, isAffected, message) {
    if (!Array.isArray(project.crossSheetConnections)) return 0;
    const linked = project.crossSheetConnections.filter(function (connection) {
      return Array.isArray(connection.endpoints) && connection.endpoints.some(isAffected);
    });
    if (!linked.length) return 0;
    if (!Array.isArray(project.diagnostics)) project.diagnostics = [];
    linked.forEach(function (connection) {
      project.diagnostics.push({
        type: 'unresolved-cross-sheet-reference',
        sheetId: sheetId,
        connectionId: connection.id,
        connection: clone(connection),
        message: 'Connection ' + connection.id + ' ' + message
      });
    });
    const affected = new Set(linked);
    project.crossSheetConnections = project.crossSheetConnections.filter(function (connection) { return !affected.has(connection); });
    return linked.length;
  }

  function detachDeletedDrawingObjects(project, sheetId, objects) {
    const wires = new Set(), components = new Set();
    objects.forEach(function (object) {
      if (object.kind === 'wire') wires.add(object.id);
      if (object.kind === 'component-instance') components.add(object.ref);
    });
    const sheet = project.sheets.find(function (item) { return item.id === sheetId; });
    if (!sheet || (!wires.size && !components.size)) return 0;
    return retireCrossSheetConnections(project, sheetId, function (endpoint) {
      const target = endpoint.connector;
      return (endpoint.sheetId === sheetId && wires.has(endpoint.wireId)) ||
        (target?.targetSheetId === sheetId && components.has(target.targetRef));
    }, 'references a deleted wire or component on sheet ' + (sheet.number || sheetId) + '.');
  }

  function deleteProjectSheet(project, sheetId) {
    if (!project || !Array.isArray(project.sheets)) throw new Error('Project sheets are unavailable.');
    const index = project.sheets.findIndex(function (sheet) { return sheet.id === sheetId; });
    if (index < 0) throw new Error('The selected sheet no longer exists.');
    const removed = project.sheets.splice(index, 1)[0];
    retireCrossSheetConnections(project, sheetId, function (endpoint) {
      return endpoint.sheetId === sheetId || endpoint.connector?.targetSheetId === sheetId;
    }, 'references deleted sheet ' + removed.number + ' (' + removed.name + ').');
    if (Array.isArray(project.openTabs)) project.openTabs = project.openTabs.filter(function (id) { return id !== sheetId; });
    if (project.activeSheetId === sheetId) project.activeSheetId = null;
    const siblings = project.sheets.filter(function (sheet) { return sheet.sectionId === removed.sectionId; }).sort(function (a, b) { return a.sectionOrder - b.sectionOrder; });
    siblings.forEach(function (sheet, siblingIndex) { sheet.sectionOrder = siblingIndex + 1; });
    renumberProjectSheets(project);
    return removed;
  }

  const terminalDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'phoenix-contact-3212144',
    manufacturer: 'Phoenix Contact',
    manufacturerPartNumber: '3212144',
    model: 'PT 16 N OG',
    name: 'Feed-through terminal block',
    family: 'feedthrough-terminal',
    referencePrefix: 'X',
    category: 'Electrical · Verified DIN-rail terminal',
    symbol: {
      id: 'terminal.feedthrough.2-connection.v1',
      view: 'schematic',
      unit: 'mm',
      width: 70,
      height: 26,
      pins: [
        { id: 'connection-1', localNumber: '1', name: 'Connection 1', x: -35, y: 0, electricalType: 'passive', connectionType: 'push-in' },
        { id: 'connection-2', localNumber: '2', name: 'Connection 2', x: 35, y: 0, electricalType: 'passive', connectionType: 'push-in' }
      ],
      internalConnections: [['connection-1', 'connection-2']],
      numberingNote: 'Terminal numbers 1 and 2 are stable model-local connection IDs. The manufacturer page specifies two connections but does not assign these numbers.'
    },
    specifications: {
      nominalVoltage: { value: 1000, unit: 'V' },
      nominalCurrent: { value: 76, unit: 'A' },
      ratedCrossSection: { value: 16, unit: 'mm²' },
      rigidConductorRange: { minimum: 0.5, maximum: 25, unit: 'mm²' },
      flexibleConductorRange: { minimum: 0.5, maximum: 25, unit: 'mm²' },
      connectionCount: { value: 2, unit: 'connections' },
      connectionMethod: { value: 'Push-in' },
      productStandard: { value: 'IEC 60947-7-1' },
      mountingRails: { value: ['NS 35/7.5', 'NS 35/15'] },
      dimensions: {
        width: { value: 12.2, unit: 'mm' },
        height: { value: 75.4, unit: 'mm' },
        depthOnNS35_7_5: { value: 52.6, unit: 'mm' },
        depthOnNS35_15: { value: 60.1, unit: 'mm' }
      },
      color: { value: 'Orange (RAL 2003)' }
    },
    instanceProperties: {
      terminalStrip: { type: 'string', default: '', maximumLength: 40 },
      position: { type: 'string', default: '', maximumLength: 24 },
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    sources: [{
      publisher: 'Phoenix Contact',
      title: 'PT 16 N OG · Feed-through terminal block · Item 3212144',
      url: 'https://www.phoenixcontact.com/en-lt/products/feed-through-terminal-block-pt-16-n-og-3212144',
      documentRevision: null,
      revisionNote: 'Live manufacturer product page; no document revision was displayed.',
      retrievedAt: '2026-11-12'
    }]
  });
  function terminalPanelEnvelope(partNumber, width, height, railDepths = []) {
    return {
      id: 'terminal.panel-envelope.' + partNumber + '.v1',
      view: 'panel-front-envelope',
      unit: 'mm',
      width,
      height,
      railDepths: { ...(railDepths.length ? { 'NS 35/7.5': railDepths[0], 'NS 35/15': railDepths[1] } : {}),
        ...(railDepths[2] !== undefined ? { 'NS 32': railDepths[2] } : {}) },
      sourceIndex: 0,
      scope: 'Manufacturer width and height only. Clearances, terminal locations, and rail mounting datums are unspecified.'
    };
  }

  function terminalPinMap(levels, connectionsPerLevel, connectionType) {
    const pins = [], internalConnections = [];
    const terminalPatterns = {
      2: [['left', -35, 0], ['right', 35, 0]],
      3: [['upper-left', -35, -13], ['right', 35, 0], ['lower-left', -35, 13]],
      4: [['upper-left', -35, -13], ['upper-right', 35, -13], ['lower-left', -35, 13], ['lower-right', 35, 13]]
    };
    const pattern = terminalPatterns[connectionsPerLevel];
    for (let level = 1; level <= levels; level += 1) {
      const y = (level - (levels + 1) / 2) * 30;
      const prefix = levels > 1 ? level + ':' : '';
      const group = pattern.map(function ([position, x, offset], index) {
        const id = 'level-' + level + '-' + position;
        pins.push({ id: id, localNumber: prefix + (index + 1), name: 'Level ' + level + ', connection ' + (index + 1),
          x: x, y: y + offset, electricalType: 'passive', connectionType: connectionType });
        return id;
      });
      internalConnections.push(group);
    }
    return { pins, internalConnections };
  }

  function compactTerminal(partNumber, model, url, levels, voltage, current, height, railDepths, disconnect = false, variant = {}) {
    const connectionsPerLevel = variant.connectionsPerLevel ?? 2;
    const pinMap = terminalPinMap(levels, connectionsPerLevel, variant.connectionType ?? 'push-in');
    const name = disconnect ? 'Knife-disconnect terminal block' : levels === 3 ? 'Triple-level terminal block' : levels === 2 ? 'Double-level terminal block' : connectionsPerLevel > 2 ? 'Multi-conductor feed-through terminal block' : 'Feed-through terminal block';
    const width = variant.width ?? 5.2;
    const panelEnvelope = terminalPanelEnvelope(partNumber, width, height, railDepths);
    const family = disconnect ? 'disconnect-terminal' : 'feedthrough-terminal';
    return deepFreeze({
      schemaVersion: COMPONENT_SCHEMA_VERSION,
      id: 'phoenix-contact-' + partNumber,
      manufacturer: 'Phoenix Contact',
      manufacturerPartNumber: partNumber,
      model: model,
      ...(variant.color ? { aliases: [variant.color] } : {}),
      name: name,
      family: family,
      referencePrefix: 'X',
      category: disconnect ? 'Electrical · Verified disconnect terminal' : terminalDefinition.category,
      physicalRepresentations: [panelEnvelope],
      symbol: {
        id: 'terminal.' + (disconnect ? 'disconnect' : 'feedthrough') + '.' + partNumber + '.v1', view: 'schematic', unit: 'mm',
        width: 70, height: connectionsPerLevel > 2 ? 70 : 26 + (levels - 1) * 30, ...pinMap,
        numberingNote: 'Connection numbers and level prefixes are model-local identifiers.'
      },
      specifications: {
        nominalVoltage: { value: voltage, unit: 'V' },
        nominalCurrent: { value: current, unit: 'A' },
        ratedCrossSection: { value: variant.crossSection ?? 2.5, unit: 'mm²' },
        rigidConductorRange: { minimum: variant.minimumConductor ?? 0.14, maximum: variant.maximumConductor ?? 4, unit: 'mm²' },
        flexibleConductorRange: { minimum: variant.minimumFlexibleConductor ?? variant.minimumConductor ?? 0.14, maximum: variant.maximumFlexibleConductor ?? variant.maximumConductor ?? 4, unit: 'mm²' },
        ...(variant.color ? { color: { value: variant.color } } : {}),
        connectionCount: { value: levels * connectionsPerLevel, unit: 'connections' },
        connectionMethod: { value: variant.connectionMethod ?? 'Push-in' },
        productStandard: { value: 'IEC 60947-7-1' },
        mountingRails: { value: Object.keys(panelEnvelope.railDepths) },
        dimensions: {
          width: { value: width, unit: 'mm' },
          height: { value: height, unit: 'mm' },
          depthOnNS35_7_5: { value: railDepths[0], unit: 'mm' },
          depthOnNS35_15: { value: railDepths[1], unit: 'mm' },
          ...(railDepths[2] !== undefined ? { depthOnNS32: { value: railDepths[2], unit: 'mm' } } : {})
        }
      },
      instanceProperties: disconnect ? {
        ...terminalDefinition.instanceProperties,
        knifePosition: { type: 'choice', default: 'open', choices: { open: 'Open', closed: 'Closed' } }
      } : terminalDefinition.instanceProperties,
      sources: [{
        publisher: 'Phoenix Contact', title: model + ' · ' + name + ' · Item ' + partNumber, url: url,
        documentRevision: disconnect ? 'Catalog PDF · 2026-11-09' : null,
        revisionNote: disconnect ? 'Manufacturer data for two push-in connections, rated values and DIN-rail dimensions.' : 'Live manufacturer product catalog.',
        retrievedAt: variant.retrievedAt || (disconnect ? '2026-11-22' : '2026-11-21')
      }]
    });
  }

  const pt25Terminal = compactTerminal('3209510', 'PT 2,5',
    'https://www.phoenixcontact.com/en-pc/products/feed-through-terminal-block-pt-25-3209510', 1, 800, 24, 48.6, [36.8, 44.3]);
  const pt25ColorVariants = terminalCatalog.pt25ColorVariants.map(([partNumber, suffix, color, height]) => compactTerminal(
    partNumber, 'PT 2,5 ' + suffix,
    'https://www.phoenixcontact.com/en-us/products/feed-through-terminal-block-pt-25-' + suffix.toLowerCase() + '-' + partNumber,
    1, 800, 24, height, [36.8, 44.3], false, { color, retrievedAt: '2026-11-22' }
  ));
  const ptPowerTerminals = terminalCatalog.ptPowerTerminals.map(([id, model, sourcePath, color, crossSection, voltage, current, width, height, minimumConductor, maximumConductor, railDepths]) =>
    compactTerminal(id, model,
      'https://www.phoenixcontact.com/en-us/products/feed-through-terminal-block-pt-' + sourcePath,
      1, voltage, current, height, railDepths, false,
      { color, crossSection, width, minimumConductor, maximumConductor, retrievedAt: '2026-11-22' }));
  const ptQuattroTerminals = terminalCatalog.ptQuattroTerminals.map(([id, model, sourcePath, color, crossSection, voltage, current, width, height, minimumConductor, maximumConductor, railDepths]) =>
    compactTerminal(id, model,
      'https://www.phoenixcontact.com/en-us/products/multi-conductor-terminal-block-pt-' + sourcePath,
      1, voltage, current, height, railDepths, false,
      { color, crossSection, width, minimumConductor, maximumConductor, connectionsPerLevel: 4, retrievedAt: '2026-11-22' }));
  const ptTwinTerminals = terminalCatalog.ptTwinTerminals.map(([id, model, sourcePath, color, crossSection, current, width, height, minimumConductor, maximumConductor, railDepths]) =>
    compactTerminal(id, model, 'https://www.phoenixcontact.com/en-us/products/' + sourcePath,
      1, 800, current, height, railDepths, false,
      { color, crossSection, width, minimumConductor, maximumConductor, connectionsPerLevel: 3, retrievedAt: '2026-11-22' }));
  const pttb25Terminal = compactTerminal('3210567', 'PTTB 2,5',
    'https://www.phoenixcontact.com/en-us/products/multi-level-terminal-block-pttb-25-3210567', 2, 500, 22, 68.2, [47.4, 54.9]);
  const pttbTerminals = terminalCatalog.pttbTerminals.map(([id, model, sourcePath, color, crossSection, current, width, height, minimumConductor, maximumConductor, railDepths]) =>
    compactTerminal(id, model, 'https://www.phoenixcontact.com/en-us/products/multi-level-terminal-block-pttb-' + sourcePath,
      2, 500, current, height, railDepths, false,
      { color, crossSection, width, minimumConductor, maximumConductor, retrievedAt: '2026-11-22' }));
  const tripleLevelTerminalSeries = {
    PT: { railDepths: [58, 65.5], connectionType: 'push-in', connectionMethod: 'Push-in' },
    UT: { railDepths: [77.5, 85], connectionType: 'screw', connectionMethod: 'Screw' },
    ST: { railDepths: [58, 65.5], connectionType: 'spring-cage', connectionMethod: 'Spring-cage',
      minimumConductor: 0.08, maximumFlexibleConductor: 2.5 }
  };
  const tripleLevelTerminals = terminalCatalog.tripleLevelTerminals.map(([id, series, suffix, current, height]) => {
    const model = series + ' 2,5-3L' + suffix;
    const path = series.toLowerCase() + '-25-3l' + (suffix ? '-bu' : '') + '-' + id;
    const { railDepths, ...variant } = tripleLevelTerminalSeries[series];
    return compactTerminal(id, model, 'https://www.phoenixcontact.com/en-us/products/multi-level-terminal-block-' + path,
      3, 500, current, height, railDepths, false,
      { ...variant, color: suffix ? 'Blue (RAL 5015)' : 'Gray (RAL 7042)', retrievedAt: '2026-11-22' });
  });
  const screwAndSpringTerminals = terminalCatalog.screwAndSpringTerminals.map(([id, model, slug, color, crossSection, current, width, height, minimumConductor, maximumConductor, maximumFlexibleConductor, voltage, railDepths]) => {
    const screw = model.startsWith('UT ');
    return compactTerminal(id, model, 'https://www.phoenixcontact.com/en-us/products/feed-through-terminal-block-' + slug + '-' + id,
      1, voltage ?? (screw ? 1000 : 800), current, height, railDepths ?? (screw ? [47.5, 55] : [36.5, 44]), false,
      { color, crossSection, width, minimumConductor, maximumConductor, maximumFlexibleConductor,
        connectionType: screw ? 'screw' : 'spring-cage', connectionMethod: screw ? 'Screw' : 'Spring-cage', retrievedAt: '2026-11-22' });
  });
  const screwAndSpringMultiConductorTerminals = terminalCatalog.screwAndSpringMultiConductorTerminals
    .concat(terminalCatalog.screwAndSpringDoubleLevelTerminals).map(
    ([id, model, path, color, crossSection, voltage, current, width, height,
      minimumConductor, maximumConductor, maximumFlexibleConductor, connectionsPerLevel, railDepths, levels = 1]) => {
      const screw = model.startsWith('UT ') || model.startsWith('UTTB ');
      const type = levels === 1 ? 'multi-conductor' : 'multi-level';
      return compactTerminal(id, model, 'https://www.phoenixcontact.com/en-us/products/' + type + '-terminal-block-' + path + '-' + id,
        levels, voltage, current, height, railDepths, false,
        { color, crossSection, width, minimumConductor, maximumConductor, maximumFlexibleConductor, connectionsPerLevel,
          connectionType: screw ? 'screw' : 'spring-cage', connectionMethod: screw ? 'Screw' : 'Spring-cage', retrievedAt: '2026-11-22' });
    });
  const ukTerminals = terminalCatalog.ukTerminals.map(([id, model, slug, color, crossSection, current, width, height, minimumConductor, maximumConductor,
    minimumFlexibleConductor, maximumFlexibleConductor, voltage, railDepths]) =>
    compactTerminal(id, model, 'https://www.phoenixcontact.com/en-us/products/feed-through-terminal-block-' + slug + '-' + id,
      1, voltage, current, height, railDepths, false,
      { color, crossSection, width, minimumConductor, maximumConductor, minimumFlexibleConductor, maximumFlexibleConductor,
        connectionType: 'screw', connectionMethod: 'Screw', retrievedAt: '2026-11-22' }));
  const pt25DisconnectTerminal = compactTerminal('3210156', 'PT 2,5-MT',
    'https://www.phoenixcontact.com/en-us/products/disconnect-terminal-block-pt-25-mt-3210156?type=pdf',
    1, 400, 20, 62.2, [36.7, 44.2], true);

  const relayDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'phoenix-contact-2966171',
    manufacturer: 'Phoenix Contact',
    manufacturerPartNumber: '2966171',
    model: 'PLC-RSC- 24DC/21',
    name: 'PLC-INTERFACE relay module',
    family: 'relay-module',
    referencePrefix: 'K',
    category: 'Electrical · Verified interface relay',
    symbol: {
      id: 'relay.interface.changeover.24vdc.v1',
      view: 'schematic',
      unit: 'mm',
      width: 140,
      height: 60,
      pins: [
        { id: 'coil-a2', localNumber: 'A2', name: 'Coil return', x: -70, y: -20, electricalType: 'passive', connectionType: 'screw' },
        { id: 'coil-a1', localNumber: 'A1', name: 'Coil supply', x: -70, y: 20, electricalType: 'passive', connectionType: 'screw' },
        { id: 'contact-11', localNumber: '11', name: 'Changeover common', x: 70, y: 0, electricalType: 'passive', connectionType: 'screw' },
        { id: 'contact-12', localNumber: '12', name: 'Normally closed', x: 70, y: -25, electricalType: 'passive', connectionType: 'screw' },
        { id: 'contact-14', localNumber: '14', name: 'Normally open', x: 70, y: 25, electricalType: 'passive', connectionType: 'screw' }
      ],
      internalConnections: [],
      numberingNote: 'External terminal designations A1, A2, 11, 12 and 14 follow the manufacturer circuit diagram. Pin coordinates are schematic connection points, not a physical relay footprint.'
    },
    electricalFunctions: {
      coil: { pins: ['coil-a1', 'coil-a2'], nominalVoltage: { value: 24, unit: 'V DC' }, polarity: { positive: 'A1', negative: 'A2' }, suppression: 'Integrated polarity/freewheeling diode and input circuit; preserve A1/A2 polarity.' },
      changeoverContact: { common: 'contact-11', normallyClosed: 'contact-12', normallyOpen: 'contact-14', deenergizedConnections: [['contact-11', 'contact-12']], energizedConnections: [['contact-11', 'contact-14']], actuation: 'coil-a1/coil-a2', simulation: 'Not simulated; static connectivity reports only user-authored wires and does not assume a relay state.' }
    },
    specifications: {
      nominalCoilVoltage: { value: 24, unit: 'V DC' },
      coilInputRangeAt20C: { minimum: 18.5, maximum: 33.6, unit: 'V DC' },
      typicalInputCurrent: { value: 9, unit: 'mA' },
      responseTime: { value: 5, unit: 'ms' },
      releaseTime: { value: 8, unit: 'ms' },
      changeoverContactCount: { value: 1, unit: 'changeover contact' },
      maximumSwitchingVoltage: { value: 250, unit: 'V AC/DC', note: 'Manufacturer installation note applies above 250 V between adjacent identical modules.' },
      limitingContinuousCurrent: { value: 6, unit: 'A', note: 'Manufacturer parameter; temperature and mounting derating apply.' },
      ratedImpulseWithstandVoltage: { value: 6, unit: 'kV' },
      windingContactTestVoltage: { value: 4, unit: 'kV AC' },
      contactStandard: { value: 'IEC 60947-5-1' },
      connectionMethod: { value: 'Screw connection · M3 · 0.6–0.8 Nm' },
      rigidConductorRange: { minimum: 0.14, maximum: 2.5, unit: 'mm²' },
      flexibleConductorRange: { minimum: 0.14, maximum: 2.5, unit: 'mm²' },
      connectionCount: { value: 5, unit: 'external electrical terminals' },
      dimensions: { width: { value: 6.2, unit: 'mm' }, height: { value: 80, unit: 'mm' }, depth: { value: 94, unit: 'mm' } },
      mountingRail: { value: 'NS 35/7.5' }
    },
    instanceProperties: {
      terminalStrip: { type: 'string', default: '', maximumLength: 40 },
      position: { type: 'string', default: '', maximumLength: 24 },
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    sources: [{
      publisher: 'Phoenix Contact',
      title: 'PLC-RSC- 24DC/21 · Relay module · Item 2966171, online catalog PDF',
      url: 'https://www.phoenixcontact.com/en-pc/products/relay-module-plc-rsc-24dc-21-2966171?type=pdf',
      documentRevision: 'Manufacturer catalog PDF generated May 19, 2026 · circuit diagram page 9 of 12',
      revisionNote: 'Manufacturer online catalog PDF; retrieved from Phoenix Contact product page. Circuit diagram supplies external pin identifiers and functional arrangement.',
      retrievedAt: '2026-11-12'
    }]
  });
  const contactorDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'schneider-electric-lc1d09bd',
    manufacturer: 'Schneider Electric',
    manufacturerPartNumber: 'LC1D09BD',
    model: 'TeSys D LC1D09BD',
    name: '3-pole contactor with 24 V DC coil',
    family: 'contactor',
    referencePrefix: 'KM',
    category: 'Electrical · Verified motor-control contactor',
    symbol: {
      id: 'contactor.tesys-d.lc1d09bd.v1',
      view: 'schematic',
      unit: 'mm',
      width: 280,
      height: 130,
      pins: [
        { id: 'coil-a1', localNumber: 'A1', name: 'DC coil terminal A1', x: -120, y: -25, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'coil-a2', localNumber: 'A2', name: 'DC coil terminal A2', x: -120, y: 25, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'power-l1', localNumber: '1/L1', name: 'Main pole 1 line terminal', x: -50, y: -55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'power-t1', localNumber: '2/T1', name: 'Main pole 1 load terminal', x: -50, y: 55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'power-l2', localNumber: '3/L2', name: 'Main pole 2 line terminal', x: 0, y: -55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'power-t2', localNumber: '4/T2', name: 'Main pole 2 load terminal', x: 0, y: 55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'power-l3', localNumber: '5/L3', name: 'Main pole 3 line terminal', x: 50, y: -55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'power-t3', localNumber: '6/T3', name: 'Main pole 3 load terminal', x: 50, y: 55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'aux-13', localNumber: '13', name: 'Auxiliary normally-open contact terminal', x: 100, y: -55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'aux-14', localNumber: '14', name: 'Auxiliary normally-open contact terminal', x: 100, y: 55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'aux-21', localNumber: '21', name: 'Auxiliary normally-closed contact terminal', x: 145, y: -55, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'aux-22', localNumber: '22', name: 'Auxiliary normally-closed contact terminal', x: 145, y: 55, electricalType: 'passive', connectionType: 'screw-clamp' }
      ],
      internalConnections: [],
      numberingNote: 'A1/A2, 1/L1–6/T3, 13/14 and 21/22 are the manufacturer wiring-diagram terminal designations. The schematic pins are electrical connection points, not the contactor physical footprint. Main and auxiliary contacts remain separate nets; contactor state is not simulated.'
    },
    electricalFunctions: {
      contactor: {
        coil: { pins: ['coil-a1', 'coil-a2'], nominalVoltage: { value: 24, unit: 'V DC' }, suppression: 'Built-in bidirectional peak-limiting diode suppressor' },
        mainPoles: [
          { line: 'power-l1', load: 'power-t1', normalState: 'open' },
          { line: 'power-l2', load: 'power-t2', normalState: 'open' },
          { line: 'power-l3', load: 'power-t3', normalState: 'open' }
        ],
        auxiliaryContacts: [
          { first: 'aux-13', second: 'aux-14', normalState: 'open', type: 'mechanically-linked NO' },
          { first: 'aux-21', second: 'aux-22', normalState: 'closed', type: 'mechanically-linked NC' }
        ],
        simulationNote: 'Three main poles and the mechanically-linked auxiliary NO/NC contacts are represented as separate external terminal pairs. Contact actuation and coil-state simulation are not implemented; only user-authored wires establish nets.'
      }
    },
    specifications: {
      poles: { value: '3P, 3 normally-open main poles' },
      ac3RatedCurrent: { value: 9, unit: 'A at ≤440 V AC' },
      ac3RatedOperationalVoltage: { value: 440, unit: 'V AC maximum for 9 A AC-3 rating' },
      ratedOperationalVoltage: { value: 690, unit: 'V AC maximum' },
      nominalCoilVoltage: { value: 24, unit: 'V DC' },
      averageCoilConsumptionAtNominalUc: { value: 2.4, unit: 'W', conditions: 'Average at 20 °C and nominal control voltage (Uc)' },
      averageCoilCurrentAt24V: { value: 100, unit: 'mA', conditions: 'Schneider Electric FAQ states 100 mA at 24 V DC' },
      coilOperationalRangeAt60C: { minimum: 0.7, maximum: 1.25, unit: '× Uc' },
      coilDropOutRangeAt60C: { minimum: 0.1, maximum: 0.25, unit: '× Uc' },
      electricalDurabilityAc3: { value: 2, unit: 'Mcycles', conditions: '9 A AC-3 at Ue ≤440 V AC' },
      operatingRate: { value: 3600, unit: 'cycles/h', conditions: 'At ambient temperature ≤60 °C' },
      ratedInsulationVoltage: {
        iecPowerCircuit: { value: 690, unit: 'V', standard: 'IEC 60947-4-1' },
        iecSignallingCircuit: { value: 690, unit: 'V', standard: 'IEC 60947-1' },
        csaPowerCircuit: { value: 600, unit: 'V' },
        ulPowerCircuit: { value: 600, unit: 'V' },
        csaSignallingCircuit: { value: 600, unit: 'V' },
        ulSignallingCircuit: { value: 600, unit: 'V' }
      },
      ratedImpulseWithstandVoltage: { value: 6, unit: 'kV', standard: 'IEC 60947' },
      auxiliaryContactComposition: { value: '1 mechanically-linked NO + 1 mechanically-linked NC' },
      coilSuppressor: { value: 'Built-in bidirectional peak-limiting diode' },
      standards: { value: ['IEC 60947-4-1', 'IEC 60947-5-1', 'UL 508'] },
      terminalConnection: { value: 'Screw clamp; manufacturer torque 1.7 N·m for power and control terminals; flat Ø6 mm or Philips No. 2 screwdriver' },
      terminalConductorOptions: [{"circuit":"power","cableCount":1,"cableStiffness":"flexible","cableEnd":"with cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"power","cableCount":1,"cableStiffness":"flexible","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"power","cableCount":2,"cableStiffness":"flexible","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"power","cableCount":2,"cableStiffness":"flexible","cableEnd":"with cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":2.5},{"circuit":"power","cableCount":1,"cableStiffness":"solid","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"power","cableCount":2,"cableStiffness":"solid","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"control","cableCount":2,"cableStiffness":"flexible","cableEnd":"with cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":2.5},{"circuit":"control","cableCount":1,"cableStiffness":"flexible","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"control","cableCount":2,"cableStiffness":"flexible","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"control","cableCount":1,"cableStiffness":"flexible","cableEnd":"with cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"control","cableCount":1,"cableStiffness":"solid","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4},{"circuit":"control","cableCount":2,"cableStiffness":"solid","cableEnd":"without cable end","minimumCrossSectionMm2":1,"maximumCrossSectionMm2":4}],
      dimensions: { width: { value: 45, unit: 'mm' }, height: { value: 77, unit: 'mm' }, depth: { value: 95, unit: 'mm' } },
      mountingSupport: { value: ['Rail', 'Plate'] }
    },
    instanceProperties: {
      terminalStrip: { type: 'string', default: '', maximumLength: 40 },
      position: { type: 'string', default: '', maximumLength: 24 },
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    sources: [{
      publisher: 'Schneider Electric',
      title: 'LC1D09BD · TeSys D contactor · Product data sheet',
      url: 'https://iportal.se.com/Contents/docs/SQD-LC1D09BD.PDF',
      productUrl: 'https://www.se.com/us/en/product/LC1D09BD/iec-contactor-tesys-deca-nonreversing-9a-5hp-at-480vac-up-to-100ka-sccr-3-phase-3-no-24vdc-coil-open-style/',
      documentRevision: 'Manufacturer product data sheet; wiring diagram page 6; source document dated September 8, 2017.',
      revisionNote: 'Manufacturer sheet supplies coil, main and auxiliary terminal identities, contact composition, ratings and dimensions. Verify the exact product and application limits against the current manufacturer documentation before engineering use.',
      retrievedAt: '2026-11-12'
    }, {
      publisher: 'Schneider Electric',
      title: 'FAQ FA33405 · Low-consumption LC1D09–D38 coil current at 24 V DC',
      url: 'https://www.se.com/es/es/faqs/FA33405/',
      modifiedAt: '2025-04-09',
      retrievedAt: '2026-11-14',
      note: 'Average consumption is 2.4 W at 20 °C and nominal Uc; the FAQ states 100 mA at 24 V DC.'
    }]
  });
  const createHarmonyPushButtonDefinition = function (partNumber, color, contactType, terminalA, terminalB, positiveOpening) {
    const normallyOpen = contactType === 'normally-open';
    const id = 'schneider-electric-' + partNumber.toLowerCase();
    return deepFreeze({
      schemaVersion: COMPONENT_SCHEMA_VERSION,
      id: id,
      manufacturer: 'Schneider Electric',
      manufacturerPartNumber: partNumber,
      model: 'Harmony XB5 ' + partNumber,
      name: color + ' spring-return push-button, ' + (normallyOpen ? '1 NO' : '1 NC'),
      family: 'pushbutton',
      referencePrefix: 'S',
      category: 'Electrical · Verified control-station push-button',
      symbol: {
        id: 'pushbutton.harmony-xb5.' + partNumber.toLowerCase() + '.v1',
        view: 'schematic',
        unit: 'mm',
        width: 150,
        height: 90,
        representation: { standard: 'IEC-style functional representation', text: 'S', symbolType: 'momentary spring-return push-button contact; not manufacturer CAD geometry' },
        pins: [
          { id: 'contact-' + terminalA.toLowerCase().replace(/[^a-z0-9]+/g, '-'), localNumber: terminalA, name: 'Push-button contact terminal ' + terminalA, x: -55, y: 0, electricalType: 'passive', connectionType: 'screw-clamp' },
          { id: 'contact-' + terminalB.toLowerCase().replace(/[^a-z0-9]+/g, '-'), localNumber: terminalB, name: 'Push-button contact terminal ' + terminalB, x: 55, y: 0, electricalType: 'passive', connectionType: 'screw-clamp' }
        ],
        internalConnections: [],
        numberingNote: 'Terminal designations and normal contact type follow the exact Schneider Electric product data sheet. The static CAD net model does not change continuity when an operator is pressed.'
      },
      electricalFunctions: {
        pushButton: {
          actuation: 'momentary spring-return',
          normalContactState: normallyOpen ? 'open' : 'closed',
          pressedContactState: normallyOpen ? 'closed' : 'open',
          terminalPair: [terminalA, terminalB],
          simulationNote: 'The model documents momentary contact behavior but does not simulate actuation; pin continuity remains unmodeled and authored wires define nets.'
        }
      },
      specifications: {
        productFamily: { value: 'Harmony XB5' },
        operatorProfile: { value: color + ' flush, unmarked' },
        operatorType: { value: 'Spring return' },
        contactComposition: { value: normallyOpen ? '1 NO' : '1 NC' },
        contactOperation: { value: 'Slow-break' },
        terminalDesignation: { value: '(' + terminalA + '-' + terminalB + ')' + (normallyOpen ? 'NO' : 'NC') },
        terminalConnection: { value: 'Screw clamp' },
        mountingDiameter: { value: 22, unit: 'mm' },
        dimensions: { height: { value: 42, unit: 'mm' }, width: { value: 30, unit: 'mm' }, depth: { value: 52, unit: 'mm' } },
        positiveOpening: { value: positiveOpening }
      },
      instanceProperties: {
        terminalStrip: { type: 'string', default: '', maximumLength: 40 },
        position: { type: 'string', default: '', maximumLength: 24 },
        marking: { type: 'string', default: '', maximumLength: 40 },
        comment: { type: 'string', default: '', maximumLength: 160 }
      },
      sources: [{
        publisher: 'Schneider Electric',
        title: partNumber + ' · product data sheet',
        url: partNumber === 'XB5AA31'
          ? 'https://iportal.se.com/Contents/docs/SQD-XB5AA31_DATA%20SHEET.PDF'
          : 'https://www.se.com/id/id/product/XB5AA42/red-flush-complete-pushbutton-%C3%B822-spring-return-1nc-unmarked/',
        documentRevision: partNumber === 'XB5AA31' ? 'Schneider Electric product data sheet, 09-Jan-2019; retrieved 2026-11-12.' : 'Schneider Electric product page and product data; retrieved 2026-11-12.',
        revisionNote: partNumber === 'XB5AA31'
          ? 'Confirms complete green flush Ø22 spring-return push-button, one slow-break normally-open contact, screw-clamp terminals 13-14, and 42 × 30 × 52 mm overall dimensions.'
          : 'Confirms complete red flush Ø22 spring-return push-button, one slow-break normally-closed contact, screw-clamp terminals 21-22, positive opening per EN/IEC 60947-5-1 Appendix K, and 42 × 30 × 52 mm overall dimensions.',
        retrievedAt: '2026-11-12'
      }]
    });
  };
  const schneiderStartPushButtonDefinition = createHarmonyPushButtonDefinition('XB5AA31', 'Green', 'normally-open', '13', '14', false);
  const schneiderStopPushButtonDefinition = createHarmonyPushButtonDefinition('XB5AA42', 'Red', 'normally-closed', '21', '22', true);
  const schneiderPilotLightDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'schneider-electric-xb5avb3',
    manufacturer: 'Schneider Electric',
    manufacturerPartNumber: 'XB5AVB3',
    model: 'Harmony XB5 XB5AVB3',
    name: 'Green 24 V AC/DC pilot light',
    family: 'lamp',
    referencePrefix: 'H',
    category: 'Electrical · Verified panel signaling',
    symbol: {
      id: 'lamp.harmony-xb5.xb5avb3.v1', view: 'schematic', unit: 'mm', width: 70, height: 60,
      representation: { standard: 'IEC-style functional representation', text: 'H', symbolType: 'pilot light' },
      pins: [
        { id: 'x1', localNumber: 'X1', name: 'Pilot light terminal X1', x: -27, y: 0, electricalType: 'passive', connectionType: 'screw-clamp' },
        { id: 'x2', localNumber: 'X2', name: 'Pilot light terminal X2', x: 27, y: 0, electricalType: 'passive', connectionType: 'screw-clamp' }
      ],
      internalConnections: [],
      numberingNote: 'Schneider Electric identifies the pilot light terminal pair as X1–X2.'
    },
    electricalFunctions: { simulationNote: 'The CAD model preserves both terminal nets and does not simulate illumination or current draw.' },
    specifications: {
      ratedSupplyVoltage: { value: 24, unit: 'V AC/DC' },
      mountingDiameter: { value: 22, unit: 'mm' },
      lightSource: { value: 'Integral green LED' },
      terminalConnection: { value: 'Screw clamp' }
    },
    instanceProperties: {
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    sources: [{ publisher: 'Schneider Electric', title: 'XB5AVB3 product data sheet',
      url: 'https://iportal.se.com/Contents/docs/SQD-XB5AVB3.PDF', documentRevision: '13-Mar-2018',
      revisionNote: 'Identifies the X1–X2 terminals, 24 V AC/DC rating, mounting diameter and green integral LED.', retrievedAt: '2026-11-21' }]
  });
  const motorStarterDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'siemens-3rm1201-1aa04',
    manufacturer: 'Siemens',
    manufacturerPartNumber: '3RM1201-1AA04',
    model: 'SIRIUS 3RM1 3RM1201-1AA04',
    name: '24 V DC reversing motor starter',
    family: 'motor-starter-reversing',
    referencePrefix: 'Q',
    category: 'Electrical · Verified reversing motor starter',
    symbol: {
      id: 'motor-starter.sirius-3rm12.3rm1201-1aa04.v1',
      view: 'schematic',
      unit: 'mm',
      width: 240,
      height: 220,
      pins: [
        { id: 'power-l1', localNumber: '1/L1', name: 'Phase L1 line terminal', x: -50, y: -110, electricalType: 'passive', connectionType: 'screw' },
        { id: 'power-l2', localNumber: '3/L2', name: 'Phase L2 line terminal', x: 0, y: -110, electricalType: 'passive', connectionType: 'screw' },
        { id: 'power-l3', localNumber: '5/L3', name: 'Phase L3 line terminal', x: 50, y: -110, electricalType: 'passive', connectionType: 'screw' },
        { id: 'power-t1', localNumber: '2/T1', name: 'Motor phase T1 output', x: -50, y: 110, electricalType: 'passive', connectionType: 'screw' },
        { id: 'power-t2', localNumber: '4/T2', name: 'Motor phase T2 output', x: 0, y: 110, electricalType: 'passive', connectionType: 'screw' },
        { id: 'power-t3', localNumber: '6/T3', name: 'Motor phase T3 output', x: 50, y: 110, electricalType: 'passive', connectionType: 'screw' },
        { id: 'control-a1', localNumber: 'A1', name: '24 V DC control supply positive', x: -120, y: -75, electricalType: 'passive', connectionType: 'screw' },
        { id: 'control-in1', localNumber: 'IN1', name: 'Start input, direction 1', x: -120, y: -45, electricalType: 'passive', connectionType: 'screw' },
        { id: 'control-in2', localNumber: 'IN2', name: 'Start input, direction 2', x: -120, y: -15, electricalType: 'passive', connectionType: 'screw' },
        { id: 'control-in3', localNumber: 'IN3', name: 'Reset input', x: -120, y: 15, electricalType: 'passive', connectionType: 'screw' },
        { id: 'control-a2', localNumber: 'A2', name: '24 V DC control supply return', x: -120, y: 45, electricalType: 'passive', connectionType: 'screw' },
        { id: 'signal-out', localNumber: 'OUT', name: 'Run signaling output, 24 V DC version', x: 120, y: -60, electricalType: 'passive', connectionType: 'screw' },
        { id: 'signal-95', localNumber: '95', name: 'Fault signaling contact common', x: 120, y: -20, electricalType: 'passive', connectionType: 'screw' },
        { id: 'signal-96', localNumber: '96', name: 'Fault signaling contact terminal 96', x: 120, y: 20, electricalType: 'passive', connectionType: 'screw' },
        { id: 'signal-98', localNumber: '98', name: 'Fault signaling contact terminal 98', x: 120, y: 60, electricalType: 'passive', connectionType: 'screw' }
      ],
      internalConnections: [],
      numberingNote: 'Terminal designations and positions follow Siemens SIRIUS 3RM1 equipment manual circuit diagrams. The model preserves each external connection independently; direction switching, protection and signal-contact state are not simulated.'
    },
    electricalFunctions: {
      reversingStarter: {
        lineTerminals: ['power-l1', 'power-l2', 'power-l3'],
        motorTerminals: ['power-t1', 'power-t2', 'power-t3'],
        directionInputs: ['control-in1', 'control-in2'],
        controlSupply: ['control-a1', 'control-a2'],
        resetInput: 'control-in3',
        runSignalOutput: 'signal-out',
        faultSignalContacts: ['signal-95', 'signal-96', 'signal-98'],
        simulationNote: 'The 3RM12 contains a reversing starter. Internal power switching, motor protection response, direction interlocking and signal-contact behavior are not simulated or included as phantom nets.'
      }
    },
    specifications: {
      maximumRatedOperationalVoltage: { value: 500, unit: 'V' },
      ratedMotorPowerAt400V: { value: 0.12, unit: 'kW', note: 'Maximum motor power at 400 V AC per Siemens catalog.' },
      adjustableRatedOperationalCurrent: { minimum: 0.1, maximum: 0.5, unit: 'A' },
      controlSupplyVoltage: { value: 24, unit: 'V DC' },
      connectionMethod: { value: 'Screw terminals' },
      starterType: { value: 'Standard reversing starter, 3RM12' },
      mainCircuitTerminals: { value: ['1/L1', '3/L2', '5/L3', '2/T1', '4/T2', '6/T3'] },
      controlCircuitTerminals: { value: ['A1', 'A2', 'IN1', 'IN2', 'IN3', 'OUT'] },
      faultSignalTerminals: { value: ['95', '96', '98'] }
    },
    instanceProperties: {
      terminalStrip: { type: 'string', default: '', maximumLength: 40 },
      position: { type: 'string', default: '', maximumLength: 24 },
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    sources: [
      {
        publisher: 'Siemens',
        title: '3RM1201-1AA04 · SIRIUS 3RM1 reversing starter · Industry Mall',
        url: 'https://mall.industry.siemens.com/mall/en/en/Catalog/Product/?mlfb=3RM1201-1AA04',
        documentRevision: 'Live manufacturer product catalog; retrieved 2026-11-12.',
        revisionNote: 'Confirms exact active article number, reversing-starter family, 500 V, 0–0.12 kW, 0.1–0.5 A, 24 V DC and screw terminals.',
        retrievedAt: '2026-11-12'
      },
      {
        publisher: 'Siemens',
        title: 'SIRIUS 3RM1 Motor Starter · Equipment Manual',
        url: 'https://cache.industry.siemens.com/dl/files/730/66295730/att_919653/v3/manual_motorstarter_SIRIUS_3RM1_en-US.pdf',
        documentRevision: 'Equipment Manual, 09/2024, A5E0345285095020A/RS-AJ/009.',
        revisionNote: 'Circuit diagrams and terminal-cover layout identify phase, motor, supply, direction, reset, run-signal and fault-signal terminals for the standard 24 V DC 3RM12 reversing starter.',
        retrievedAt: '2026-11-12'
      }
    ]
  });
  const motorProtectionBreakerDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'siemens-3rv2011-1ja10',
    manufacturer: 'Siemens',
    manufacturerPartNumber: '3RV2011-1JA10',
    model: 'SIRIUS 3RV2 size S00',
    name: 'Motor-protection circuit breaker',
    family: 'motor-protection-breaker',
    referencePrefix: 'Q',
    category: 'Electrical · Verified motor-protection breaker',
    symbol: {
      id: 'breaker.sirius-3rv2.3rv2011-1ja10.v1',
      view: 'schematic',
      unit: 'mm',
      width: 180,
      height: 220,
      representation: { standard: 'IEC-style functional representation', text: 'Q', symbolType: 'three-pole motor-protection circuit breaker; not manufacturer CAD geometry' },
      pins: [
        { id: 'line-l1', localNumber: '1/L1', name: 'Phase L1 line terminal', x: -50, y: -90, electricalType: 'passive', connectionType: 'screw' },
        { id: 'line-l2', localNumber: '3/L2', name: 'Phase L2 line terminal', x: 0, y: -90, electricalType: 'passive', connectionType: 'screw' },
        { id: 'line-l3', localNumber: '5/L3', name: 'Phase L3 line terminal', x: 50, y: -90, electricalType: 'passive', connectionType: 'screw' },
        { id: 'load-t1', localNumber: '2/T1', name: 'Phase T1 load terminal', x: -50, y: 90, electricalType: 'passive', connectionType: 'screw' },
        { id: 'load-t2', localNumber: '4/T2', name: 'Phase T2 load terminal', x: 0, y: 90, electricalType: 'passive', connectionType: 'screw' },
        { id: 'load-t3', localNumber: '6/T3', name: 'Phase T3 load terminal', x: 50, y: 90, electricalType: 'passive', connectionType: 'screw' }
      ],
      internalConnections: [],
      numberingNote: 'Main terminals follow the Siemens SIRIUS 3RV2 equipment manual: 1/L1, 3/L2, 5/L3 line side and 2/T1, 4/T2, 6/T3 load side. The static drawing model does not assume a contact state, trip response, protection coordination or an electrical bridge between poles.'
    },
    electricalFunctions: {
      motorProtection: {
        lineTerminals: ['line-l1', 'line-l2', 'line-l3'],
        loadTerminals: ['load-t1', 'load-t2', 'load-t3'],
        poles: [['line-l1', 'load-t1'], ['line-l2', 'load-t2'], ['line-l3', 'load-t3']],
        simulationNote: 'Three-pole motor-protection function is documented. Set the overload release against the actual motor nameplate and application review; the adjustment range alone does not establish suitability. Switching state, thermal/magnetic trip behavior, fault interruption and coordination are not simulated; connect only the external terminals with authored wires.'
      }
    },
    specifications: {
      productFamily: { value: 'SIRIUS 3RV2' },
      frameSize: { value: 'S00' },
      overloadTripClass: { value: 10, unit: 'Class' },
      adjustableOverloadRelease: { minimum: 7, maximum: 10, unit: 'A' },
      instantaneousShortCircuitRelease: { value: 130, unit: 'A' },
      mainPoleCount: { value: 3 },
      ratedOperationalVoltage: { minimum: 20, maximum: 690, unit: 'V AC' },
      connectionMethod: { value: 'Screw terminals' },
      referenceCode: { value: 'Q' }
    },
    instanceProperties: {
      overloadSettingA: { type: 'number', default: null, minimum: 7, maximum: 10, step: 'any' },
      terminalStrip: { type: 'string', default: '', maximumLength: 40 },
      position: { type: 'string', default: '', maximumLength: 24 },
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    sources: [
      {
        publisher: 'Siemens',
        title: '3RV2011-1JA10 · product data sheet',
        url: 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=3RV2011-1JA10',
        documentRevision: 'Siemens product data sheet, 6 pages; retrieved 2026-11-12.',
        revisionNote: 'Confirms S00 size, Class 10, adjustable overload release 7–10 A, instantaneous N-release 130 A, three main poles and screw terminals.',
        retrievedAt: '2026-11-12'
      },
      {
        publisher: 'Siemens',
        title: 'SIRIUS 3RV Motor Starter Protectors · Equipment Manual',
        url: 'https://support.industry.siemens.com/cs/attachments/60279172/manual_SIRIUS_circuit_breaker_3RV_en-US.pdf',
        documentRevision: 'Equipment Manual, 05/2025, A5E03656507320A/RS-AM/013.',
        revisionNote: 'Identifies the 3RV2 main terminal designations and line/load sides; explains the S00 motor-setting control and connection guidance.',
        retrievedAt: '2026-11-12'
      }
    ]
  });
  const lowRangeMotorProtectionBreakerDefinition = deepFreeze(Object.assign({}, motorProtectionBreakerDefinition, {
    id: 'siemens-3rv2011-0fa10',
    manufacturerPartNumber: '3RV2011-0FA10',
    model: 'SIRIUS 3RV2 size S00',
    name: 'Low-range motor-protection circuit breaker',
    category: 'Electrical · Verified motor-protection breaker',
    symbol: Object.assign({}, motorProtectionBreakerDefinition.symbol, {
      id: 'breaker.sirius-3rv2.3rv2011-0fa10.v1'
    }),
    specifications: Object.assign({}, motorProtectionBreakerDefinition.specifications, {
      adjustableOverloadRelease: { minimum: 0.35, maximum: 0.5, unit: 'A' },
      instantaneousShortCircuitRelease: { value: 6.5, unit: 'A' },
      ratedOperationalCurrent: { value: 0.5, unit: 'A' },
      ratedMotorPower400V: { value: 0.12, unit: 'kW' }
    }),
    instanceProperties: Object.assign({}, motorProtectionBreakerDefinition.instanceProperties, {
      overloadSettingA: { type: 'number', default: null, minimum: 0.35, maximum: 0.5, step: 'any' }
    }),
    sources: [
      {
        publisher: 'Siemens',
        title: '3RV2011-0FA10 · product data sheet',
        url: 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=3RV2011-0FA10',
        documentRevision: 'Siemens product data sheet, 6 pages; retrieved 2026-11-12.',
        revisionNote: 'Confirms S00 size, Class 10, adjustable overload release 0.35–0.5 A, instantaneous magnetic release 6.5 A, three main poles, 0.5 A rated operational current, 0.12 kW at 400 V and screw terminals.',
        retrievedAt: '2026-11-12'
      },
      motorProtectionBreakerDefinition.sources[1]
    ]
  }));
  const motorDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'sew-eurodrive-drn63ms4',
    manufacturer: 'SEW-EURODRIVE',
    manufacturerPartNumber: 'DRN63MS4',
    model: 'DRN63MS4',
    name: 'Three-phase AC induction motor',
    family: 'motor-induction',
    referencePrefix: 'M',
    category: 'Electrical · Verified 3-phase motor',
    symbol: {
      id: 'motor.induction.drn63ms4.v1',
      view: 'schematic',
      unit: 'mm',
      width: 120,
      height: 120,
      representation: { standard: 'IEC', text: 'M 3~', symbolType: 'three-phase induction motor' },
      pins: [
        { id: 'winding-u1', localNumber: 'U1', name: 'Winding U line end', x: -50, y: -60, electricalType: 'passive', connectionType: 'terminal-block' },
        { id: 'winding-v1', localNumber: 'V1', name: 'Winding V line end', x: 0, y: -60, electricalType: 'passive', connectionType: 'terminal-block' },
        { id: 'winding-w1', localNumber: 'W1', name: 'Winding W line end', x: 50, y: -60, electricalType: 'passive', connectionType: 'terminal-block' },
        { id: 'winding-u2', localNumber: 'U2', name: 'Winding U star end', x: -50, y: 60, electricalType: 'passive', connectionType: 'terminal-block' },
        { id: 'winding-v2', localNumber: 'V2', name: 'Winding V star end', x: 0, y: 60, electricalType: 'passive', connectionType: 'terminal-block' },
        { id: 'winding-w2', localNumber: 'W2', name: 'Winding W star end', x: 50, y: 60, electricalType: 'passive', connectionType: 'terminal-block' },
        { id: 'protective-earth', localNumber: 'PE', name: 'Protective earth connection', x: 60, y: 0, electricalType: 'passive', connectionType: 'protective-earth' }
      ],
      internalConnections: [],
      numberingNote: 'U1/V1/W1 and U2/V2/W2 are the manufacturer winding-terminal designations; PE is the motor protective-earth terminal. Winding pairs are electrical coils, not galvanically shorted nets. The example wires the high-voltage star point externally.'
    },
    electricalFunctions: {
      statorWindings: [
        { lineEnd: 'winding-u1', starEnd: 'winding-u2', nominalPower: { value: 0.12, unit: 'kW' } },
        { lineEnd: 'winding-v1', starEnd: 'winding-v2', nominalPower: { value: 0.12, unit: 'kW' } },
        { lineEnd: 'winding-w1', starEnd: 'winding-w2', nominalPower: { value: 0.12, unit: 'kW' } }
      ],
      terminalBoard: {
        connection: 'Star (Y) for 400 V, 50 Hz operation',
        phaseInputs: ['winding-u1', 'winding-v1', 'winding-w1'],
        starPoint: ['winding-u2', 'winding-v2', 'winding-w2'],
        protectiveEarth: 'protective-earth'
      },
      simulationNote: 'This component records source-backed winding and PE terminals. Motor torque, speed, rotation, load, thermal behavior and electrical dynamics are not simulated.'
    },
    specifications: {
      frame: { value: '63M' },
      ratedOutputPower: { value: 0.12, unit: 'kW' },
      ratedLineCurrentAt400V50Hz: { value: 0.405, unit: 'A' },
      ratedVoltage: { value: '230 V Δ / 400 V Y' },
      ratedFrequency: { value: 50, unit: 'Hz' },
      ratedSpeed: { value: 1380, unit: 'rpm' },
      ratedTorque: { value: 0.83, unit: 'Nm' },
      powerFactor: { value: 0.64 },
      phaseCount: { value: 3 },
      mountingMethod: { value: 'IEC foot-mounted IM B3' },
      connectionMethod: { value: 'Six-terminal motor board; bolted winding connections' },
      supplyConnectionAt400V: { value: 'Star (Y); U2/V2/W2 linked together' }
    },
    instanceProperties: {
      terminalStrip: { type: 'string', default: '', maximumLength: 40 },
      position: { type: 'string', default: '', maximumLength: 24 },
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    documentation: {
      manufacturerCatalog: 'https://download.sew-eurodrive.com/download/pdf/30590116.pdf',
      installationManual: 'https://download.sew-eurodrive.com/download/pdf/25957074.pdf',
      wiringDiagram: 'https://download.sew-eurodrive.com/download/pdf/25957074.pdf',
      connectionDiagram: 'https://download.sew-eurodrive.com/download/pdf/25957074.pdf',
      diagramReference: 'Star connection for high voltage: U2/V2/W2 linked; L1/L2/L3 on U1/V1/W1.',
      ansiNfpaRepresentation: 'Not included in this IEC-oriented component record; no ANSI/NFPA-specific source representation was verified.',
      compatibleAccessories: [],
      compatibilityNote: 'No motor-specific accessory list is recorded; do not infer accessories from this base motor record.'
    },
    sources: [
      {
        publisher: 'SEW-EURODRIVE',
        title: 'DRN.. AC motors · motor data table, 400 V, 50 Hz, 4-pole',
        url: 'https://download.sew-eurodrive.com/download/pdf/30590116.pdf',
        documentRevision: 'Manufacturer catalog/document 30590116/EN, 03/2023.',
        revisionNote: 'Manufacturer table identifies DRN63MS4, 0.12 kW, 0.405 A, 1380 rpm, 0.83 Nm and power factor 0.64 for 400 V / 50 Hz operation.',
        retrievedAt: '2026-11-12'
      },
      {
        publisher: 'SEW-EURODRIVE',
        title: 'Operating Instructions · AC Motors DR..71–315, DRN63–315, DR2..56–80',
        url: 'https://download.sew-eurodrive.com/download/pdf/25957074.pdf',
        documentRevision: 'Manufacturer operating instructions 25957074/EN, 06/2019.',
        revisionNote: 'Manufacturer wiring diagrams identify U1/V1/W1, U2/V2/W2, the 400 V star connection, terminal-board wiring and PE connection.',
        retrievedAt: '2026-11-12'
      }
    ]
  });
  const siemensPowerContactorDefinition = deepFreeze(Object.assign({}, contactorDefinition, {
    id: 'siemens-3rt2026-2kb40', manufacturer: 'Siemens', manufacturerPartNumber: '3RT2026-2KB40',
    model: 'SIRIUS 3RT2026-2KB40', name: 'Three-pole power contactor · 24 V DC coil', category: 'Electrical · Verified Siemens motor-control contactor',
    symbol: Object.assign({}, contactorDefinition.symbol, { id: 'contactor.siemens-3rt2.3rt2026-2kb40.v1', numberingNote: 'A1+/A2−, 1/L1–6/T3, 13/14 (NO), and 21/22 (NC) follow the Siemens model-specific circuit diagram. Schematic terminal coordinates are connection points, not a physical footprint; contact and coil states are not simulated.' }),
    electricalFunctions: Object.assign({}, contactorDefinition.electricalFunctions, { contactor: Object.assign({}, contactorDefinition.electricalFunctions.contactor, {
      coil: { pins: ['coil-a1','coil-a2'], nominalVoltage: { value: 24, unit: 'V DC' }, polarity: { positive: 'A1', negative: 'A2' }, suppression: 'Plug-in varistor per Siemens product data sheet' },
      simulationNote: 'Main poles, auxiliary contacts, coil actuation and interlocking are not simulated. Only explicitly wired external terminals are joined in the static net model.'
    }) }),
    specifications: Object.assign({}, contactorDefinition.specifications, { ac3RatedCurrent: { value: 25, unit: 'A' }, ratedOperationalCurrentAC3At400V: { value: 25, unit: 'A' }, ratedMotorPowerAt400V: { value: 11, unit: 'kW' }, auxiliaryContactComposition: { value: '1 NO + 1 NC' }, frameSize: { value: 'S0' }, connectionMethod: { value: 'Spring-loaded terminal' }, coilSuppression: { value: 'Plugged-in varistor' } }),
    sources: [{ publisher: 'Siemens', title: 'SIRIUS 3RT2026-2KB40 product data sheet', url: 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=3RT2026-2KB40', documentRevision: 'Data sheet, 8 pages; retrieved 2026-11-12.', revisionNote: 'Confirms 25 A AC-3, 11 kW at 400 V, 24 V DC coil, 1 NO + 1 NC auxiliary contacts, spring terminals, S0 frame, and circuit diagram terminal labels A1+/A2−, 1/L1–6/T3, 13/14 and 21/22.', retrievedAt: '2026-11-12' }]
  }));
  const siemensOverloadRelayDefinition = deepFreeze(Object.assign({}, motorProtectionBreakerDefinition, {
    id: 'siemens-3ru2126-4ab0', manufacturerPartNumber: '3RU2126-4AB0', model: 'SIRIUS 3RU2126-4AB0',
    name: 'Thermal overload relay · 11–16 A', family: 'motor-overload-relay', category: 'Electrical · Verified thermal overload relay',
    symbol: Object.assign({}, motorProtectionBreakerDefinition.symbol, { id: 'overload.siemens-3ru2.3ru2126-4ab0.v1', width: 280,
      pins: motorProtectionBreakerDefinition.symbol.pins.concat([
        { id: 'aux-95', localNumber: '95', name: 'Normally-closed trip contact common', x: 90, y: -20, electricalType: 'passive', connectionType: 'screw' },
        { id: 'aux-96', localNumber: '96', name: 'Normally-closed trip contact output', x: 90, y: -5, electricalType: 'passive', connectionType: 'screw' },
        { id: 'aux-97', localNumber: '97', name: 'Normally-open trip contact common', x: 90, y: 15, electricalType: 'passive', connectionType: 'screw' },
        { id: 'aux-98', localNumber: '98', name: 'Normally-open trip contact output', x: 90, y: 30, electricalType: 'passive', connectionType: 'screw' }
      ]),
      numberingNote: 'Main circuit terminals 1/L1, 3/L2, 5/L3 and 2/T1, 4/T2, 6/T3; auxiliary trip contact 95/96 (NC) and 97/98 (NO) follow Siemens SIRIUS 3RU2 wiring diagrams. The model does not infer internal conductive links or trip state.'
    }),
    electricalFunctions: { motorOverloadProtection: { lineTerminals: ['line-l1','line-l2','line-l3'], loadTerminals: ['load-t1','load-t2','load-t3'], tripContacts: [{ pins: ['aux-95','aux-96'], type: 'NC' }, { pins: ['aux-97','aux-98'], type: 'NO' }], simulationNote: 'Thermal response, reset, trip timing and motor protection are not simulated. The adjustable range alone does not establish application suitability or a selected setting.' } },
    specifications: { productFamily: { value: 'SIRIUS 3RU2' }, frameSize: { value: 'S0' }, overloadTripClass: { value: 10, unit: 'Class' }, adjustableOverloadRelease: { minimum: 11, maximum: 16, unit: 'A' }, mainPoleCount: { value: 3 }, ratedOperationalVoltage: { minimum: 20, maximum: 690, unit: 'V AC' }, connectionMethod: { value: 'Screw terminals' }, resetMode: { value: 'Manual / automatic selectable' }, referenceCode: { value: 'F' } },
    instanceProperties: Object.assign({}, motorProtectionBreakerDefinition.instanceProperties, { overloadSettingA: { type: 'number', default: null, minimum: 11, maximum: 16, step: 'any' } }),
    sources: [
      { publisher: 'Siemens', title: 'SIRIUS 3RU2126-4AB0 product data sheet', url: 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=3RU2126-4AB0', documentRevision: 'Data sheet, 5 pages; retrieved 2026-11-12.', revisionNote: 'Confirms thermal overload relay, 11–16 A adjustable range, three poles, S0, Class 10, screw terminals, contactor mounting and manual/automatic reset.', retrievedAt: '2026-11-12' },
      { publisher: 'Siemens', title: 'SIRIUS 3RU / 3RB overload relays · Equipment Manual', url: 'https://support.industry.siemens.com/cs/attachments/60298164/manual_SIRIUS_overload_relay_3RU_3RB_en-US.pdf', documentRevision: 'Equipment Manual, 07/2024, A5E03656507420A/RS-AF/007.', revisionNote: 'Figure 13-3 identifies the S0 3RU2 main terminals and 95/96 and 97/98 auxiliary contacts.', retrievedAt: '2026-11-12' }
    ]
  }));
  const starDeltaMotorProtectionBreakerDefinition = deepFreeze(Object.assign({}, motorProtectionBreakerDefinition, {
    id: 'siemens-3rv2021-4aa10', manufacturerPartNumber: '3RV2021-4AA10', model: 'SIRIUS 3RV2021-4AA10', name: 'Motor-protection circuit breaker · 10–16 A',
    symbol: Object.assign({}, motorProtectionBreakerDefinition.symbol, { id: 'breaker.sirius-3rv2.3rv2021-4aa10.v1' }),
    specifications: Object.assign({}, motorProtectionBreakerDefinition.specifications, { adjustableOverloadRelease: { minimum: 10, maximum: 16, unit: 'A' }, instantaneousShortCircuitRelease: { value: 208, unit: 'A' }, ratedOperationalCurrent: { value: 16, unit: 'A' } }),
    instanceProperties: Object.assign({}, motorProtectionBreakerDefinition.instanceProperties, { overloadSettingA: { type: 'number', default: null, minimum: 10, maximum: 16, step: 'any' } }),
    sources: [
      { publisher: 'Siemens', title: 'SIRIUS 3RV2021-4AA10 product data sheet', url: 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=3RV2021-4AA10', documentRevision: 'Product data sheet, 6 pages; retrieved 2026-11-12.', revisionNote: 'Confirms size S0, Class 10, 10–16 A adjustable overload release, 208 A instantaneous N-release, three poles and 690 V rated insulation.', retrievedAt: '2026-11-12' },
      motorProtectionBreakerDefinition.sources[1]
    ]
  }));
  const sewStarDeltaMotorDefinition = deepFreeze(Object.assign({}, motorDefinition, {
    id: 'sew-eurodrive-drn132m4', manufacturerPartNumber: 'DRN132M4', model: 'DRN132M4', name: 'Three-phase AC induction motor · 400 V Δ / 690 V Y',
    category: 'Electrical · Verified 3-phase star-delta motor',
    symbol: Object.assign({}, motorDefinition.symbol, { id: 'motor.induction.drn132m4.v1', numberingNote: 'U1/V1/W1 and U2/V2/W2 are the six winding ends; PE is protective earth. SEW standard-voltage table specifies 400 V Δ / 690 V Y for DRN132M–DRN315 at 50 Hz.' }),
    electricalFunctions: Object.assign({}, motorDefinition.electricalFunctions, {
      statorWindings: [{ lineEnd: 'winding-u1', starEnd: 'winding-u2' }, { lineEnd: 'winding-v1', starEnd: 'winding-v2' }, { lineEnd: 'winding-w1', starEnd: 'winding-w2' }],
      terminalBoard: { connection: '400 V Δ / 690 V Y at 50 Hz', phaseInputs: ['winding-u1','winding-v1','winding-w1'], starPoint: ['winding-u2','winding-v2','winding-w2'], protectiveEarth: 'protective-earth' }
    }),
    specifications: { frame: { value: '132M' }, ratedOutputPower: { value: 7.5, unit: 'kW' }, ratedLineCurrentAt400V50Hz: { value: 15.2, unit: 'A' }, ratedVoltage: { value: '400 V Δ / 690 V Y' }, ratedFrequency: { value: 50, unit: 'Hz' }, ratedSpeed: { value: 1468, unit: 'rpm' }, ratedTorque: { value: 49, unit: 'Nm' }, powerFactor: { value: 0.78 }, phaseCount: { value: 3 }, mountingMethod: { value: 'IEC frame 132M; mounting variant not specified' }, connectionMethod: { value: 'Six-terminal motor board; bolted winding connections' }, supplyConnectionAt400V: { value: 'Delta (Δ) after star-delta transition' } },
    sources: [
      { publisher: 'SEW-EURODRIVE', title: 'DRN.. motor data table · 400 V / 50 Hz / 4-pole', url: 'https://download.sew-eurodrive.com/download/pdf/30590116.pdf', documentRevision: 'Manufacturer document 30590116/EN, 03/2023.', revisionNote: 'Motor table records DRN132M4, 7.5 kW, 15.2 A, 1468 rpm, 49 Nm and power factor 0.78 at 400 V / 50 Hz.', retrievedAt: '2026-11-12' },
      { publisher: 'SEW-EURODRIVE', title: 'DRN.. AC motors · standard-voltage table', url: 'https://download.sew-eurodrive.com/download/pdf/30590116.pdf', documentRevision: 'Manufacturer document 30590116/EN, 03/2023.', revisionNote: 'Standard voltage table assigns 400 V Δ / 690 V Y at 50 Hz to DRN132M–DRN315 (7.5–200 kW).', retrievedAt: '2026-11-12' },
      { publisher: 'SEW-EURODRIVE', title: 'AC Motors DR..71–315, DRN63–315 · Operating Instructions', url: 'https://download.sew-eurodrive.com/download/pdf/25957074.pdf', documentRevision: 'Manufacturer operating instructions 25957074/EN, 06/2019.', revisionNote: 'Wiring diagrams identify the six winding ends U1/V1/W1, U2/V2/W2 and PE.', retrievedAt: '2026-11-12' }
    ]
  }));
  const siemensStarDeltaTimerDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION, id: 'siemens-3rp2576-2nw30', manufacturer: 'Siemens', manufacturerPartNumber: '3RP2576-2NW30',
    model: 'SIRIUS 3RP2576-2NW30', name: 'Star-delta timing relay · 3–60 s', family: 'star-delta-timer', referencePrefix: 'K', category: 'Electrical · Verified star-delta timing relay',
    symbol: { id: 'timer.siemens.3rp2576-2nw30.v1', view: 'schematic', unit: 'mm', width: 150, height: 90, representation: { standard: 'IEC functional relay diagram', text: 'Y / Δ', symbolType: 'star-delta timing relay with shared output common' }, pins: [
      { id: 'supply-a1', localNumber: 'A1', name: 'Control supply A1', x: -75, y: -25, electricalType: 'passive', connectionType: 'push-in' },
      { id: 'supply-a2', localNumber: 'A2', name: 'Control supply A2', x: -75, y: 25, electricalType: 'passive', connectionType: 'push-in' },
      { id: 'contact-common-17', localNumber: '17', name: 'Shared output contact common', x: 75, y: -25, electricalType: 'passive', connectionType: 'push-in' },
      { id: 'star-output-18', localNumber: '18', name: 'Instantaneous star output', x: 75, y: 0, electricalType: 'passive', connectionType: 'push-in' },
      { id: 'delta-output-28', localNumber: '28', name: 'Time-delayed delta output', x: 75, y: 25, electricalType: 'passive', connectionType: 'push-in' }
    ], internalConnections: [], numberingNote: 'A1/A2 supply and 17 shared common with 18 instantaneous star and 28 delayed delta follow the Siemens model-specific data sheet. These external pins do not imply simulated contact state.' },
    electricalFunctions: { starDeltaTiming: { supplyPins: ['supply-a1','supply-a2'], sharedOutputCommon: 'contact-common-17', instantaneousStarOutput: 'star-output-18', delayedDeltaOutput: 'delta-output-28', timeRangeSeconds: { minimum: 3, maximum: 60 }, changeoverDelayMilliseconds: 50, note: 'Siemens specifies a 50 ms star-to-delta changeover delay to prevent phase-to-phase shorts. Relay switching is not simulated.' } },
    specifications: { function: { value: 'Star-delta (wye-delta) timing relay' }, outputContacts: { value: '2 NO with shared root' }, timeRangeSeconds: { minimum: 3, maximum: 60, unit: 's' }, controlSupply: { minimum: 12, maximum: 240, unit: 'V AC/DC' }, changeoverDelay: { value: 50, unit: 'ms' }, connectionMethod: { value: 'Spring-type push-in terminal' } },
    instanceProperties: { delaySeconds: { type: 'number', default: null, minimum: 3, maximum: 60, step: 'any' }, terminalStrip: { type: 'string', default: '', maximumLength: 40 }, position: { type: 'string', default: '', maximumLength: 24 }, marking: { type: 'string', default: '', maximumLength: 40 }, comment: { type: 'string', default: '', maximumLength: 160 } },
    sources: [
      { publisher: 'Siemens', title: 'SIRIUS 3RP2576-2NW30 product data sheet', url: 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=3RP25762NW30', documentRevision: 'Data sheet, 6 pages; retrieved 2026-11-12.', revisionNote: 'Confirms 3–60 s star-delta function, 12–240 V AC/DC supply, two NO contacts and terminal identifiers A1, A2, 17, 18 and 28.', retrievedAt: '2026-11-12' },
      { publisher: 'Siemens', title: 'SIRIUS 3RP25 Time Relays · Equipment Manual', url: 'https://support.industry.siemens.com/cs/attachments/103532830/manual_3RP25_time_relay_en-US.pdf', documentRevision: 'Equipment Manual, 09/2019, A5E31947765002A/RS-AC/003.', revisionNote: 'Section 6.6 documents shared-root instantaneous star and delayed delta outputs and the 50 ms transition pause.', retrievedAt: '2026-11-12' }
    ]
  });
  const siemensCpuPinRows = [
    ['X10', '1', 'L+ / 24 V DC'], ['X10', '2', 'M / 24 V DC'], ['X10', '3', 'Functional Earth'],
    ['X10', '4', 'L+ / 24 V DC Sensor Out'], ['X10', '5', 'M / 24 V DC Sensor Out'], ['X10', '6', '1M'],
    ['X10', '7', 'DI a.0'], ['X10', '8', 'DI a.1'], ['X10', '9', 'DI a.2'], ['X10', '10', 'DI a.3'],
    ['X10', '11', 'DI a.4'], ['X10', '12', 'DI a.5'], ['X10', '13', 'DI a.6'], ['X10', '14', 'DI a.7'],
    ['X11', '1', '2M'], ['X11', '2', 'AI 0'], ['X11', '3', 'AI 1'],
    ['X12', '1', '3L+'], ['X12', '2', '3M'], ['X12', '3', 'DQ a.0'], ['X12', '4', 'DQ a.1'],
    ['X12', '5', 'DQ a.2'], ['X12', '6', 'DQ a.3'], ['X12', '7', 'DQ a.4'], ['X12', '8', 'DQ a.5']
  ];
  const siemensCpuPins = siemensCpuPinRows.map(function (row, index) {
    const group = row[0], groupIndex = siemensCpuPinRows.slice(0, index).filter(function (item) { return item[0] === group; }).length;
    const y = group === 'X10' ? -126 + groupIndex * 18 : group === 'X11' ? -126 + groupIndex * 18 : -8 + groupIndex * 16;
    return { id: group.toLowerCase() + '-' + row[1], localNumber: group + ':' + row[1], name: row[2], x: group === 'X10' ? -130 : 130, y: y, electricalType: 'passive', connectionType: 'plug-in terminal' };
  });
  const siemensCpuDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION, id: 'siemens-6es7212-1ae40-0xb0', manufacturer: 'Siemens', manufacturerPartNumber: '6ES7212-1AE40-0XB0',
    model: 'SIMATIC S7-1200 CPU 1212C DC/DC/DC', name: 'Compact PLC CPU', family: 'plc-cpu', referencePrefix: 'A', category: 'Automation · Verified PLC CPU',
    plc: { series: 'S7-1200', type: 'CPU' },
    symbol: { id: 'plc.siemens.cpu-1212c.dcdcdc.v2', view: 'schematic', unit: 'mm', width: 260, height: 290, pins: siemensCpuPins, internalConnections: [], numberingNote: 'Terminal group and pin identities X10, X11 and X12 match Siemens System Manual V4.7, Table A-50. Pin coordinates are schematic connection points, not physical connector geometry.' },
    specifications: {
      onboardDigitalInputs: { value: 8, unit: '24 V DC DI' }, onboardDigitalOutputs: { value: 6, unit: '24 V DC transistor DQ' }, onboardAnalogInputs: { value: 2, unit: '0–10 V DC AI' },
      supplyVoltage: { minimum: 20.4, maximum: 28.8, unit: 'V DC' }, programDataMemory: { value: 100, unit: 'KB' },
      terminalGroups: { value: ['X10 · power, sensor supply and 8 DI', 'X11 · 2 AI and 2M', 'X12 · 6 DQ and load supplies'] }
    },
    instanceProperties: { marking: { type: 'string', default: '', maximumLength: 40 }, position: { type: 'string', default: '', maximumLength: 24 }, comment: { type: 'string', default: '', maximumLength: 160 } },
    sources: [
      { publisher: 'Siemens', title: 'SIMATIC S7-1200 System Manual V4.7 · CPU 1212C DC/DC/DC · Tables A-49 and A-50', url: 'https://support.industry.siemens.com/cs/attachments/109977302/s71200_system_manual_en-US.pdf', documentRevision: 'V4.7 · 12/2024 · A5E02486680-AQ', revisionNote: 'Manufacturer manual supplies exact connector pin assignments for X10, X11 and X12.' , retrievedAt: '2026-11-12' },
      { publisher: 'Siemens', title: 'SIMATIC S7-1200 CPU 1212C product record', url: 'https://mall.industry.siemens.com/mall/en/gb/Catalog/Product/6ES72121AE400XB0', documentRevision: 'Live manufacturer product record', revisionNote: 'Confirms onboard I/O counts and DC supply range.', retrievedAt: '2026-11-12' }
    ]
  });
  const ifmInductiveSensorDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION, id: 'ifm-ifs204', manufacturer: 'ifm', manufacturerPartNumber: 'IFB3004BBPKG/US-104', model: 'IFS204', name: 'Inductive proximity sensor · PNP NO · 4 mm', family: 'sensor-inductive-pnp', referencePrefix: 'B', category: 'Automation · Verified inductive sensor',
    symbol: { id: 'sensor.ifm.ifs204.pnp-no.v1', view: 'schematic', unit: 'mm', width: 100, height: 70, pins: [
      { id: 'pin-1-lplus', localNumber: '1', name: 'L+ · brown', x: -50, y: -20, electricalType: 'passive', connectionType: 'M12 A-coded' },
      { id: 'pin-3-lminus', localNumber: '3', name: 'L− · blue', x: -50, y: 20, electricalType: 'passive', connectionType: 'M12 A-coded' },
      { id: 'pin-4-output', localNumber: '4', name: 'Switching output · black', x: 50, y: 0, electricalType: 'passive', connectionType: 'M12 A-coded' }
    ], internalConnections: [], numberingNote: 'Pin numbers and wire colors follow the ifm connection diagram. Pin 2 is not a populated contact on this 3-contact connector.' },
    electricalFunctions: { output: { type: 'PNP', normalState: 'open', outputPin: 'pin-4-output', positiveSupplyPin: 'pin-1-lplus', returnPin: 'pin-3-lminus', actuation: 'Object detection within the specified sensing range', simulation: 'Sensor actuation and PLC logic are not simulated; the drawing represents wiring and published device behavior only.' } },
    specifications: { operatingVoltage: { minimum: 10, maximum: 30, unit: 'V DC' }, nominalSensingRange: { value: 4, unit: 'mm' }, outputFunction: { value: 'PNP normally open' }, maximumOutputCurrent: { value: 100, unit: 'mA' }, maximumSwitchingFrequency: { value: 700, unit: 'Hz' }, connection: { value: 'M12 × 1 · A-coded · 3 gold-plated contacts' }, protection: { value: 'IP67' } },
    instanceProperties: { marking: { type: 'string', default: '', maximumLength: 40 }, position: { type: 'string', default: '', maximumLength: 24 }, sensingTarget: { type: 'string', default: '', maximumLength: 60 }, comment: { type: 'string', default: '', maximumLength: 160 } },
    sources: [{ publisher: 'ifm electronic', title: 'IFS204 inductive sensor data sheet · IFB3004BBPKG/US-104', url: 'https://media.ifm.com/dam/546f88cf-4cdf-47ac-b6ee-bee685c33458/Original/IFS204-02_EN-GB.pdf', documentRevision: 'EN-GB · IFS204-02 · 26.06.2025', revisionNote: 'Manufacturer data sheet verifies PNP normally-open output, 4 mm nominal sensing range, 10–30 V DC and the 3-contact M12 connection. Pin 1=L+, pin 3=L−, pin 4=output per manufacturer connection drawing.', retrievedAt: '2026-11-12' }]
  });
  const ifmPressureSensorDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION, id: 'ifm-pn2070', manufacturer: 'ifm electronic', manufacturerPartNumber: 'PN-400-SER14-MFRKG/US/ /V', model: 'PN2070', name: 'Pressure sensor · 0–400 bar · configurable analog output', family: 'sensor-pressure-analog', referencePrefix: 'B', category: 'Automation · Verified pressure sensor',
    symbol: { id: 'sensor.ifm.pn2070.analog.v1', view: 'schematic', unit: 'mm', width: 130, height: 100, pins: [
      { id: 'pin-1-lplus', localNumber: '1', name: 'L+ · BN brown', x: -65, y: -25, electricalType: 'passive', connectionType: 'M12 × 1 · A-coded · 4-pin' },
      { id: 'pin-2-out2', localNumber: '2', name: 'OUT2 · WH white · analog output', x: 65, y: -25, electricalType: 'passive', connectionType: 'M12 × 1 · A-coded · 4-pin' },
      { id: 'pin-3-lminus', localNumber: '3', name: 'L− · BU blue', x: -65, y: 25, electricalType: 'passive', connectionType: 'M12 × 1 · A-coded · 4-pin' },
      { id: 'pin-4-out1', localNumber: '4', name: 'OUT1 · BK black · switching / IO-Link', x: 65, y: 25, electricalType: 'passive', connectionType: 'M12 × 1 · A-coded · 4-pin' }
    ], internalConnections: [], numberingNote: 'ifm connection diagram: pin 1 BN=L+, pin 2 WH=OUT2, pin 4 BK=OUT1, pin 3 BU=L−. OUT2 is configurable as 4–20 mA or 0–10 V; ifm lists 4–20 mA as factory default. Pin coordinates are schematic points, not physical connector geometry.' },
    electricalFunctions: { analogOutput: { outputPin: 'pin-2-out2', supplyPin: 'pin-1-lplus', returnPin: 'pin-3-lminus', digitalOutputPin: 'pin-4-out1', factoryConfiguration: '4–20 mA; verify actual device setting', voltageRange: '0–10 V DC · scalable 1:5', currentRange: '4–20 mA · scalable 1:5', simulation: 'Pressure sensing, analog conversion, calibration and device configuration are not simulated.' } },
    specifications: {
      measuringRange: { minimum: 0, maximum: 400, unit: 'bar relative pressure' }, operatingVoltage: { minimum: 18, maximum: 30, unit: 'V DC' },
      analogVoltageOutput: { minimum: 0, maximum: 10, unit: 'V DC · scalable 1:5' }, analogCurrentOutput: { minimum: 4, maximum: 20, unit: 'mA · scalable 1:5' },
      voltageOutputMinimumLoad: { value: 2000, unit: 'Ω' }, currentOutputMaximumLoad: { value: 500, unit: 'Ω' }, processConnection: { value: 'G 1/4 internal thread' },
      electricalConnection: { value: 'M12 × 1 · A-coded · 4-pin' }, currentConsumption: { value: '<35', unit: 'mA' }
    },
    instanceProperties: { marking: { type: 'string', default: '', maximumLength: 40 }, position: { type: 'string', default: '', maximumLength: 24 }, processPoint: { type: 'string', default: '', maximumLength: 60 }, signalConfigurationNote: { type: 'string', default: '', maximumLength: 100 }, comment: { type: 'string', default: '', maximumLength: 160 } },
    sources: [
      { publisher: 'ifm electronic', title: 'PN2070 · PN-400-SER14-MFRKG/US/ /V product data', url: 'https://www.ifm.com/ae/en/product/PN2070', documentRevision: 'PN2070-02 · 2024-03-01', revisionNote: 'Manufacturer lists the exact product variant, 0–400 bar relative range, 18–30 V DC supply, configurable 0–10 V / 4–20 mA output, G 1/4 process connection and M12 connector.', retrievedAt: '2026-11-12' },
      { publisher: 'ifm electronic', title: 'PN2070 data sheet and connection diagram', url: 'https://media.ifm.com/dam/d61b3c6f-dc2b-4fe0-af49-278f0521b2d6/Original/PN2070-02_EN-GB.pdf', documentRevision: 'PN2070-02 · 2024-03-01', revisionNote: 'Connection diagram maps pins 1/BN=L+, 2/WH=OUT2, 4/BK=OUT1 and 3/BU=L−. Voltage output minimum load is 2000 Ω; current output maximum load is 500 Ω.', retrievedAt: '2026-11-12' },
      { publisher: 'ifm electronic', title: 'PN pressure sensor programming guide', url: 'https://www.ifm.com/us/en/us/learn-more/pressure/pn/programming', documentRevision: 'Current manufacturer web guide', revisionNote: 'ifm states OUT2 is factory-configured for current; output mode and analog endpoints require device configuration.', retrievedAt: '2026-11-12' }
    ]
  });
  const siemensSitopPsuDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION, id: 'siemens-sitop-psu100c-6ep1332-5ba00', manufacturer: 'Siemens', manufacturerPartNumber: '6EP1332-5BA00',
    model: 'SITOP PSU100C · 24 V/2.5 A', name: 'Single-phase AC/DC power supply', family: 'power-supply-ac-dc', referencePrefix: 'PS', category: 'Power · Verified supply',
    symbol: { id: 'power.siemens.sitop-psu100c.v1', view: 'schematic', unit: 'mm', width: 180, height: 160, pins: [
      { id: 'line-l', localNumber: 'L', name: 'Line input L', x: -90, y: -30, electricalType: 'passive', connectionType: 'screw terminal' },
      { id: 'line-n', localNumber: 'N', name: 'Line input N', x: -90, y: 0, electricalType: 'passive', connectionType: 'screw terminal' },
      { id: 'line-pe', localNumber: 'PE', name: 'Protective earth input', x: -90, y: 30, electricalType: 'passive', connectionType: 'screw terminal' },
      { id: 'output-positive', localNumber: '+', name: '24 V DC positive output', x: 90, y: -30, electricalType: 'passive', connectionType: 'screw terminal' },
      { id: 'output-negative', localNumber: '-', name: 'DC return output', x: 90, y: 30, electricalType: 'passive', connectionType: 'screw terminal' }
    ], internalConnections: [], numberingNote: 'Manufacturer terminal designations L, N, PE, + and − are retained. Siemens specifies two physical − output screw terminals; this schematic symbol represents their shared return as one functional pin. Pin coordinates are schematic connection points, not physical terminal geometry.' },
    electricalFunctions: { supply: { input: 'Single-phase AC or DC', output: '24 V DC', ratedOutputCurrent: '2.5 A', simulation: 'Power conversion, startup, protection response and isolation behavior are not simulated; input and output pins remain separate electrical endpoints.' } },
    specifications: {
      acInputVoltage: { minimum: 85, maximum: 264, unit: 'V AC' }, dcInputVoltage: { minimum: 110, maximum: 300, unit: 'V DC' },
      outputVoltage: { value: 24, unit: 'V DC' }, ratedOutputCurrent: { value: 2.5, unit: 'A' },
      inputConnections: { value: 'L, N, PE · one screw terminal each' }, outputConnections: { value: '+ · one screw terminal; − · two screw terminals' },
      connectionSystem: { value: 'Screw terminal' }, mounting: { value: 'EN 60715 35 × 7.5/15 mm rail' }, degreeOfProtection: { value: 'IP20' }
    },
    instanceProperties: { marking: { type: 'string', default: '', maximumLength: 40 }, position: { type: 'string', default: '', maximumLength: 24 }, comment: { type: 'string', default: '', maximumLength: 160 } },
    sources: [{ publisher: 'Siemens', title: 'SITOP PSU100C operating instructions · 6EP1332-5BA00', url: 'https://support.industry.siemens.com/cs/attachments/65647808/PSU100C_Handbuch_englisch_en-US.pdf', documentRevision: 'C98130-A7599-A1-2-762937 · 06/2013', revisionNote: 'Manufacturer sections 2.2 and 6.1–6.7 identify L/N/PE line input, + and − DC output, 85–264 V AC / 110–300 V DC input ranges, 24 V/2.5 A output and two physical − output screw terminals. Schematic coordinates are not physical geometry.', retrievedAt: '2026-11-12' }]
  });
  const phoenixProtectiveEarthTerminalDefinition = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION, id: 'phoenix-contact-3212147', manufacturer: 'Phoenix Contact', manufacturerPartNumber: '3212147',
    model: 'PT 16 N-PE', name: 'Protective-conductor terminal block', family: 'protective-earth-terminal', referencePrefix: 'X', category: 'Electrical · Verified protective-earth terminal',
    symbol: { id: 'terminal.phoenix.pt16npe.2-connection.v1', view: 'schematic', unit: 'mm', width: 70, height: 36, pins: [
      { id: 'connection-1', localNumber: '1', name: 'PE connection 1 · model-local index', x: -35, y: 0, electricalType: 'passive', connectionType: 'push-in' },
      { id: 'connection-2', localNumber: '2', name: 'PE connection 2 · model-local index', x: 35, y: 0, electricalType: 'passive', connectionType: 'push-in' }
    ], internalConnections: [['connection-1', 'connection-2']], numberingNote: 'Phoenix Contact specifies two connections and a grounding foot but does not assign terminal numbers; 1 and 2 are model-local connection indexes. The rail bonding foot is not modeled as a separate pin.' },
    specifications: {
      ratedCrossSection: { value: 16, unit: 'mm²' }, rigidConductorRange: { minimum: 0.5, maximum: 25, unit: 'mm²' },
      flexibleConductorRange: { minimum: 0.5, maximum: 25, unit: 'mm²' }, connectionCount: { value: 2, unit: 'connections' },
      connectionMethod: { value: 'Push-in' }, productStandard: { value: 'IEC 60947-7-2' }, groundingFoot: { value: true },
      mountingRails: { value: ['NS 35/7.5', 'NS 35/15'] }, color: { value: 'Green-yellow' }
    },
    instanceProperties: { terminalStrip: { type: 'string', default: '', maximumLength: 40 }, position: { type: 'string', default: '', maximumLength: 24 }, marking: { type: 'string', default: '', maximumLength: 40 }, comment: { type: 'string', default: '', maximumLength: 160 } },
    sources: [{ publisher: 'Phoenix Contact', title: 'PT 16 N-PE · Protective conductor terminal block · Item 3212147', url: 'https://www.phoenixcontact.com/en-nl/products/ground-terminal-pt-16-n-pe-3212147', documentRevision: 'Live manufacturer product data · retrieved 2026-11-12', revisionNote: 'Manufacturer specifies two push-in connections, 16 mm² rated cross-section, 0.5–25 mm² conductor range, IEC 60947-7-2, green-yellow color and a grounding foot. It does not number the connection points.' , retrievedAt: '2026-11-12' }]
  });
  const pt25ProtectiveEarthTerminal = deepFreeze({
    ...phoenixProtectiveEarthTerminalDefinition,
    id: 'phoenix-contact-3209536', manufacturerPartNumber: '3209536', model: 'PT 2,5-PE',
    symbol: { ...phoenixProtectiveEarthTerminalDefinition.symbol, id: 'terminal.phoenix.pt25pe.2-connection.v1' },
    specifications: {
      ...phoenixProtectiveEarthTerminalDefinition.specifications,
      ratedCrossSection: { value: 2.5, unit: 'mm²' },
      rigidConductorRange: { minimum: 0.14, maximum: 4, unit: 'mm²' },
      flexibleConductorRange: { minimum: 0.14, maximum: 4, unit: 'mm²' },
      strippingLength: { minimum: 8, maximum: 10, unit: 'mm' },
      dimensions: {
        width: { value: 5.2, unit: 'mm' }, height: { value: 48.5, unit: 'mm' },
        depthOnNS35_7_5: { value: 36.8, unit: 'mm' }, depthOnNS35_15: { value: 44.3, unit: 'mm' }
      }
    },
    sources: [{
      publisher: 'Phoenix Contact', title: 'PT 2,5-PE · Protective conductor terminal block · Item 3209536',
      url: 'https://www.phoenixcontact.com/en-be/products/ground-terminal-pt-25-pe-3209536',
      documentRevision: null, revisionNote: 'Live manufacturer product catalog and connection data.', retrievedAt: '2026-11-21'
    }]
  });
  const protectiveEarthVariants = terminalCatalog.protectiveEarthVariants.map(([id, model, slug, connectionType, connectionMethod, area, minimum, maximumRigid, maximumFlexible,
    width, height, depthOnLowRail, depthOnHighRail, mountingScrew, connectionCount = 2]) => {
    const base = phoenixProtectiveEarthTerminalDefinition;
    const positions = connectionCount === 2 ? [[-35, 0], [35, 0]] :
      [[-35, -8], [35, connectionCount === 3 ? 0 : -8], [-35, 8], [35, 8]].slice(0, connectionCount);
    const pins = positions.map(([x, y], index) => {
      const number = String(index + 1);
      return { id: 'connection-' + number, localNumber: number, name: 'PE connection ' + number + ' · model-local index',
        x, y, electricalType: 'passive', connectionType };
    });
    return deepFreeze({
      ...base,
      id: 'phoenix-contact-' + id,
      manufacturerPartNumber: id,
      model,
      aliases: ['Green-yellow'],
      symbol: {
        ...base.symbol,
        id: 'terminal.protective-earth.' + id + '.v1',
        pins,
        internalConnections: [pins.map(pin => pin.id)],
        numberingNote: connectionCount === 2 ? base.symbol.numberingNote : 'Connection numbers are model-local. The documented grounding foot bonds the block to the rail and has no separate wire terminal.'
      },
      specifications: {
        ...base.specifications,
        ratedCrossSection: { value: area, unit: 'mm²' },
        rigidConductorRange: { minimum, maximum: maximumRigid, unit: 'mm²' },
        flexibleConductorRange: { minimum, maximum: maximumFlexible, unit: 'mm²' },
        connectionMethod: { value: connectionMethod },
        connectionCount: { value: connectionCount, unit: 'connections' },
        ...(mountingScrew ? { groundingFootMountingScrew: { value: mountingScrew } } : {}),
        dimensions: {
          width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' },
          depthOnNS35_7_5: { value: depthOnLowRail, unit: 'mm' }, depthOnNS35_15: { value: depthOnHighRail, unit: 'mm' }
        }
      },
      physicalRepresentations: [terminalPanelEnvelope(id, width, height, [depthOnLowRail, depthOnHighRail])],
      sources: [{
        publisher: 'Phoenix Contact', title: model + ' · Protective conductor terminal block · Item ' + id,
        url: 'https://www.phoenixcontact.com/en-us/products/ground-terminal-block-' + slug + '-' + id,
        documentRevision: null, revisionNote: connectionCount === 2
          ? 'Manufacturer connection and dimension tables list two connections and a grounding foot.'
          : 'Manufacturer connection and dimension tables specify the connection count and grounding foot.',
        retrievedAt: '2026-11-22'
      }]
    });
  });
  const weidmullerFeedThroughTerminals = terminalCatalog.weidmullerWduTerminals
    .concat(terminalCatalog.weidmullerA2cTerminals, terminalCatalog.weidmullerA3cA4cTerminals, terminalCatalog.weidmullerZduTerminals,
      terminalCatalog.weidmullerDoubleLevelTerminals).map(
    ([id, model, slug, color, area, voltage, current, width, height, depth, minimumRigid, maximumRigid,
      minimumFlexible, maximumFlexible, depthIncludingDINRail, connectionsPerLevel = 2, endCoverRequired = true, levels = 1, mountingRails = ['TS 35']]) => {
      const partId = 'weidmuller-' + id;
      const connectionCount = levels * connectionsPerLevel;
      const connectionType = /^(WDU|WDK) /.test(model) ? 'screw' : model.startsWith('ZDU ') ? 'tension-clamp' : 'push-in';
      const connectionMethod = { screw: 'Screw', 'tension-clamp': 'Tension-clamp', 'push-in': 'Push-in' }[connectionType];
      const mm = value => ({ value, unit: 'mm' });
      const mountedDepth = Number.isFinite(depthIncludingDINRail) ? { depthIncludingDINRail } : {};
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION,
        id: partId,
        manufacturer: 'Weidmüller',
        manufacturerPartNumber: id,
        model,
        aliases: ['Weidmueller', color],
        name: levels === 2 ? 'Double-level terminal block' : connectionCount > 2 ? 'Multi-conductor feed-through terminal block' : 'Feed-through terminal block',
        family: 'feedthrough-terminal',
        referencePrefix: 'X',
        category: terminalDefinition.category,
        symbol: {
          ...pt25Terminal.symbol,
          id: 'terminal.feedthrough.' + partId + '.v1',
          height: connectionsPerLevel > 2 ? 70 : 26 + (levels - 1) * 30,
          ...terminalPinMap(levels, connectionsPerLevel, connectionType)
        },
        specifications: {
          nominalVoltage: { value: voltage, unit: 'V' },
          nominalCurrent: { value: current, unit: 'A' },
          ratedCrossSection: { value: area, unit: 'mm²' },
          rigidConductorRange: { minimum: minimumRigid, maximum: maximumRigid, unit: 'mm²' },
          flexibleConductorRange: { minimum: minimumFlexible, maximum: maximumFlexible, unit: 'mm²' },
          connectionMethod: { value: connectionMethod },
          connectionCount: { value: connectionCount, unit: 'connections' },
          mountingRails: { value: mountingRails },
          endCoverRequired: { value: endCoverRequired },
          color: { value: color },
          dimensions: { width: mm(width), height: mm(height), depth: mm(depth),
            ...(Number.isFinite(depthIncludingDINRail) ? { depthIncludingDINRail: mm(depthIncludingDINRail) } : {}) }
        },
        physicalRepresentations: [{ ...terminalPanelEnvelope(partId, width, height), depth, ...mountedDepth }],
        instanceProperties: terminalDefinition.instanceProperties,
        sources: [{
          publisher: 'Weidmüller', title: model + ' · Feed-through terminal block · Item ' + id,
          url: 'https://eshop.weidmueller.com/en/' + slug + '/p/' + id,
          documentRevision: null, retrievedAt: '2026-11-23',
          revisionNote: levels === 2 ? 'Manufacturer product data for two independent potentials, two clamping points per level and TS 35 mounting.'
            : 'Manufacturer product data for one potential and ' + (connectionCount === 2 ? 'two' : connectionCount) +
            ' clamping points, solid-core and finely stranded wire ranges, and ' + mountingRails.join(' or ') + ' mounting.'
        }]
      });
    });
  const etiEtimatBreakers = terminalCatalog.etiEtimat6Breakers.concat(
    terminalCatalog.etiEtimatPBreakers, terminalCatalog.etiEtimat10Breakers, terminalCatalog.etiEtimatAstiBreakers
  ).map(([code, topology, curve, current, voltage, width, series = '6', catalogCapacity, exact]) => {
    const id = 'eti-' + code;
    const pSeries = series.startsWith('P');
    const dc = series === 'P10-DC';
    const quickConnect = series === 'P10-QC';
    const highCurrent = series === '10' && current >= 80;
    const protectedPoles = Number(topology[0]);
    const compact = series === '1N';
    const terminalPairs = Array.from({ length: protectedPoles }, (_, index) => [String(2 * index + 2), String(2 * index + 1)]);
    if (compact) terminalPairs.unshift(['N-upper', 'N-lower']);
    else if (topology.endsWith('+N')) terminalPairs.push(['02', '01']);
    if (compact) terminalPairs[1].reverse();
    if (pSeries && !quickConnect) terminalPairs.forEach(pair => pair.reverse());
    const switchedPolePairs = terminalPairs.map(pair => pair.map(number => 'terminal-' + number));
    const asti = 'https://www.etigroup.eu/images/product_db/documents/en-GB/Asti.pdf#page=';
    const terminalHardware = quickConnect ? {} : { connectionType: 'screw' };
    const pins = terminalPairs.flatMap(([top, bottom], index) => {
      const x = (index - (terminalPairs.length - 1) / 2) * 36;
      const topPolarity = index ? '+' : '−';
      const bottomPolarity = index ? '−' : '+';
      return [
        { id: 'terminal-' + top, localNumber: top, ...(top === 'N-upper' ? { manufacturerMarking: 'N' } : {}), name: 'Upper terminal' + (dc ? ' (' + topPolarity + ')' : ''), ...(dc ? { polarity: topPolarity } : {}), x, y: -42, electricalType: 'passive', ...terminalHardware },
        { id: 'terminal-' + bottom, localNumber: bottom, ...(bottom === 'N-lower' ? { manufacturerMarking: 'N' } : {}), name: 'Lower terminal' + (dc ? ' (' + bottomPolarity + ')' : ''), ...(dc ? { polarity: bottomPolarity } : {}), x, y: 42, electricalType: 'passive', ...terminalHardware }
      ];
    });
    const model = 'ETIMAT ' + series + ' ' + topology + ' ' + curve + current;
    const height = exact?.height ?? (quickConnect ? 90.1 : dc ? 89 : highCurrent ? 90 : pSeries ? 88 : 85);
    const depth = exact?.depth ?? (quickConnect ? 74.47 : dc ? 74.74 : pSeries ? 69.5 : 67.7);
    const depthSpec = highCurrent ? {} : { depth: { value: depth, unit: 'mm' } };
    return deepFreeze({
      schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code, model,
      name: 'Miniature circuit breaker', aliases: ['ETIMAT ' + series, 'MCB', curve + current],
      family: 'miniature-circuit-breaker', referencePrefix: 'Q', category: 'Electrical · Verified circuit breaker',
      symbol: { id: 'breaker.etimat' + series.toLowerCase() + '.' + topology.toLowerCase() + '.v1', view: 'schematic', unit: 'mm',
        width: Math.max(42, terminalPairs.length * 36), height: 84, pins, internalConnections: [],
        numberingNote: 'Terminal numbers and switched-neutral positions follow the ETIMAT ' + series + ' connection diagrams.' },
      electricalFunctions: {
        switchedPolePairs,
        ...(exact ? { switchingSequence: [[], switchedPolePairs] } : {}),
        simulationNote: exact ? 'The selected breaker position determines pole continuity. The model does not simulate automatic tripping.'
          : 'Static connectivity reports the attached wires and does not assume that the breaker is closed.'
      },
      specifications: {
        protectedPoles: { value: protectedPoles }, switchedNeutral: { value: topology.endsWith('+N') },
        nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: dc ? 'V DC' : 'V AC' },
        tripCurve: { value: curve },
        ratedBreakingCapacity: { value: catalogCapacity ?? (dc || quickConnect || series === 'P10' || (series === '10' && current <= 40) ? 10 : 6), unit: 'kA' },
        ...(quickConnect ? { connectionMethod: { value: 'Quick Connect' } } : {}),
        ...(dc ? { terminalPolarity: { value: protectedPoles === 1 ? '1− / 2+' : '1− / 2+ / 3+ / 4−' } } : {}),
        ...(highCurrent ? { breakingCapacityStandard: { value: 'EN 60947-2' } } : {}),
        mountingMethod: { value: 'DIN rail' },
        dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, ...depthSpec }
      },
      physicalRepresentations: [{ ...terminalPanelEnvelope(id, width, height), sourceIndex: exact ? 0 : dc || quickConnect ? 2 : 1, ...(highCurrent ? {} : { depth }),
        scope: highCurrent ? 'Catalog front outline. Depth and installation clearances are outside this view.'
          : 'Catalog breaker envelope. Rail, busbar, terminal clearances and accessories are separate.' }],
      instanceProperties: {
        ...(exact ? { switchingStep: { type: 'choice', default: '1', choices: { 1: 'Open', 2: 'Closed' } } } : {}),
        comment: { type: 'string', default: '', maximumLength: 160 }
      },
      sources: exact ? [
        { publisher: 'ETI', title: 'ETI product record · Order ' + code, url: 'https://www.etigroup.eu/products-services/' + code,
          documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Exact order code, electrical ratings and net product dimensions.' },
        { publisher: 'ETI', title: 'ASTI · Order table', url: asti + exact.page, documentRevision: null,
          retrievedAt: '2026-11-23', revisionNote: 'Exact catalogue order code, pole count and operating curve.' },
        { publisher: 'ETI', title: 'ASTI · ETIMAT terminal diagrams',
          url: asti + ({ '6': 4, '1N': 11, P6: 17, P10: 27, 'P10-DC': 43 })[series], documentRevision: null,
          retrievedAt: '2026-11-23', revisionNote: 'Terminal order, protected poles and switched neutral; polarity for DC variants.' }
      ] : [
        { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
          documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact order code with trip curve, current and pole configuration.' },
        { publisher: 'ETI', title: 'ASTI catalog · ETIMAT ' + series,
          url: highCurrent ? 'https://www.eplan.etigroup.eu/images/product_db/documents/en-GB/Asti.pdf' : {
            '6': 'https://www.eplan.etigroup.eu/images/product_db/documents/en-GB/Asti.pdf',
            '10': 'https://etiprom.nt-rt.ru/images/manuals/ASTI%20ETIMAT%20ST-68%2C%20ETIMAT%206%2C%20ETIMAT%2010.pdf#page=7',
            P6: 'https://www.etigroup.eu/images/product_db/levels/en-GB/7678_TD.pdf',
            P10: 'https://www.etigroup.eu/images/product_db/levels/en-GB/6929_TD.pdf',
            'P10-QC': 'https://www.etigroup.eu/images/product_db/idents/en-GB/002061866_TD.pdf#page=11',
            'P10-DC': 'https://www.etigroup.eu/images/product_db/idents/en-GB/002061866_TD.pdf#page=12'
          }[series],
          documentRevision: null, retrievedAt: '2026-11-23', revisionNote: dc ? 'Polarity, connection diagrams and rating table.' : 'ETIMAT ' + series + ' connection diagrams, dimensions and rating tables.' },
        ...(dc || quickConnect ? [{ publisher: 'ETI', title: 'ETIMAT ' + series + ' net product dimensions',
          url: 'https://www.etigroup.eu/products-services/' + (quickConnect ? '291042103' : protectedPoles === 1 ? '001903010' : '001903228'),
          documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Manufacturer net dimensions for the ' + topology + ' housing.' }] : [])
      ]
    });
  });

  const etiSinglePhaseTransformers = terminalCatalog.etiSinglePhaseTransformers.map(
    ([code, model, page, thermal, euro, din, insulating, secondary, power, width, height, depth, ip]) => {
      const id = 'eti-' + code;
      const primaryVoltages = euro ? [-15, 0, 15, 230, 400] : [0, 230, 400];
      const secondaryWindings = secondary.split(' ').map(group => group.split('-').map(Number));
      const dualSecondary = secondaryWindings.length === 2;
      const centerTap = secondaryWindings[0].length === 3;
      const arrangement = dualSecondary ? 'Two independent secondary windings' : centerTap ? 'Center-tapped secondary' : 'Single secondary winding';
      const primaryPins = primaryVoltages.map((voltage, index) => {
        const correction = voltage === -15 || voltage === 15;
        const label = voltage === -15 ? '−15' : voltage === 15 ? '+15' : String(voltage);
        return {
          id: 'primary-' + (voltage === -15 ? 'minus15' : voltage === 15 ? 'plus15' : voltage),
          localNumber: 'P:' + label, manufacturerMarking: label,
          name: 'Primary ' + label + ' V' + (correction ? ' correction tap' : ' terminal'),
          x: (index - (primaryVoltages.length - 1) / 2) * 32, y: -46, electricalType: 'passive'
        };
      });
      const secondaryPins = secondaryWindings.map((taps, winding) => taps.map((voltage, index) => {
        const center = dualSecondary ? (winding === 0 ? -32 : 32) : 0;
        const spacing = dualSecondary ? 32 : centerTap ? 48 : 96;
        return {
          id: 'secondary-' + (winding + 1) + '-' + (index + 1),
          localNumber: 'S' + (dualSecondary ? winding + 1 : '') + ':' + (index + 1), manufacturerMarking: String(voltage),
          name: 'Secondary' + (dualSecondary ? ' winding ' + (winding + 1) : '') + ' terminal ' + (index + 1) + ' (' + voltage + ' V)',
          x: center + (index - (taps.length - 1) / 2) * spacing, y: 46, electricalType: 'passive'
        };
      }));
      const classification = insulating ? 'Insulating transformer' : 'Safety transformer';
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model, name: 'ETITRAFO single-phase transformer', aliases: ['ETITRAFO', classification, ...(euro ? ['EURO transformer'] : [])],
        family: 'single-phase-transformer', referencePrefix: 'T', category: 'Electrical · Verified transformer',
        symbol: {
          id: 'transformer.eti.' + (euro ? 'euro' : 'standard') + '.' + (dualSecondary ? 'dual' : centerTap ? 'center-tap' : 'single') + '.v1',
          view: 'schematic', unit: 'mm', width: euro ? 160 : 128, height: 92,
          pins: [...primaryPins, ...secondaryPins.flat()], internalConnections: [],
          numberingNote: 'The catalog voltage markings are shown on the windings. Repeated markings have distinct CAD terminal IDs.'
        },
        electricalFunctions: {
          primaryWinding: primaryPins.map(pin => pin.id),
          secondaryWindings: secondaryPins.map(group => group.map(pin => pin.id)),
          simulationNote: 'Windings transfer energy magnetically. Static wiring reports preserve the distinct terminals and the primary-to-secondary isolation.'
        },
        specifications: {
          transformerClassification: { value: classification },
          primaryVoltage: { value: '230 / 400', unit: 'V AC' },
          ...(euro ? { primaryCorrectionTaps: { value: '−15 / +15', unit: 'V' } } : {}),
          secondaryVoltage: { value: dualSecondary ? '2 × ' + secondaryWindings[0][1] : secondary.replaceAll('-', '–'), unit: 'V AC' },
          secondaryWindingArrangement: { value: arrangement },
          apparentPower: { value: power, unit: 'VA' },
          insulationThermalClass: { value: thermal }, enclosureRating: { value: ip },
          mountingMethod: { value: din ? 'DIN rail' : 'Mounting plate' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth, sourceIndex: 1,
          scope: 'Catalog front envelope. Mounting clearance and terminal access are separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact model, VA rating, voltage and enclosure designation.' },
          { publisher: 'ETI', title: 'ETITRAFO · Order table and winding diagram',
            url: 'https://www.etigroup.eu/images/product_db/documents/en-GB/ETITRAFO.pdf#page=' + page,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Documents the primary taps, secondary winding terminals, mounting and order-specific outline.' }
        ]
      });
    }
  );

  const etiMoldedCaseBreakers = terminalCatalog.etiEb2Breakers.concat(terminalCatalog.etiEb2sBreakers).map(
    ([code, model, frame, poleCount, current, voltage, icu, ics, width, height, depth, connection, dcVoltage, tripOption, capacityAt415]) => {
      const id = 'eti-' + code;
      const series = tripOption ? 'EB2S' : 'EB2';
      const capacityUnit = tripOption ? 'kA at 400 V AC' : 'kA at 415 V AC';
      const pins = Array.from({ length: poleCount }, (_, index) => {
        const pole = index + 1;
        const x = (index - (poleCount - 1) / 2) * 36;
        return [
          { id: 'line-' + pole, localNumber: 'L' + pole, name: 'Pole ' + pole + ' line terminal', x, y: -42, electricalType: 'passive' },
          { id: 'load-' + pole, localNumber: 'T' + pole, name: 'Pole ' + pole + ' load terminal', x, y: 42, electricalType: 'passive' }
        ];
      }).flat();
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model, name: 'ETIBREAK ' + series + ' molded-case circuit breaker', aliases: ['MCCB', 'ETIBREAK', series + ' ' + frame],
        family: 'molded-case-circuit-breaker', referencePrefix: 'Q', category: 'Electrical · Verified circuit breaker',
        symbol: {
          id: 'breaker.eti.' + series.toLowerCase() + '.' + poleCount + 'p.v1', view: 'schematic', unit: 'mm', width: poleCount * 36, height: 84,
          pins, internalConnections: [], numberingNote: 'L and T are CAD labels for the line and load positions of each documented pole.'
        },
        electricalFunctions: {
          switchedPolePairs: Array.from({ length: poleCount }, (_, index) => ['line-' + (index + 1), 'load-' + (index + 1)]),
          simulationNote: 'The contacts are drawn open. Static wiring reports keep both sides of each pole separate.'
        },
        specifications: {
          poleCount: { value: poleCount },
          ratedFrameCurrent: { value: frame, unit: 'A' },
          nominalCurrent: { value: current, unit: 'A' },
          nominalVoltage: { value: voltage, unit: 'V AC' },
          ...(dcVoltage ? { ratedDcVoltage: { value: dcVoltage, unit: 'V DC' } } : {}),
          ratedBreakingCapacity: { value: icu, unit: capacityUnit },
          ratedServiceBreakingCapacity: { value: ics, unit: capacityUnit },
          ...(capacityAt415 ? { ratedBreakingCapacityAt415: { value: capacityAt415.join('/'), unit: 'kA at 415 V AC' } } : {}),
          ...(tripOption ? {
            thermalAdjustment: { value: tripOption === 'A' ? '0.63–1 × In' : 'Fixed' },
            magneticAdjustment: { value: tripOption === 'A' && frame === 250 ? '5–11 × In' : 'Fixed' }
          } : {}),
          ...(connection ? { connectionMethod: { value: connection } } : {}),
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth, sourceIndex: 1,
          scope: 'Manufacturer net product dimensions for this order code. Panel cutouts and installation clearances are separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact model, poles, current and Icu/Ics at 415 V AC.' },
          { publisher: 'ETI', title: 'ETIBREAK ' + series + ' · Order ' + code, url: 'https://www.etigroup.eu/products-services/' + code,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Corroborates the order-code electrical ratings and supplies its net product envelope.' },
          { publisher: 'ETI', title: 'ETIBREAK · Frame diagrams and terminal arrangements',
            url: tripOption ? 'https://www.eplan.etigroup.eu/images/product_db/documents/en-GB/ETIBREAK_ENG.pdf'
              : 'https://www.eti.si/images/userfiles/en-GB/documents/products/building_industry/ETIBREAK_TD_2019.pdf',
            documentRevision: tripOption ? null : '2019', retrievedAt: '2026-11-23', revisionNote: tripOption
              ? 'Shows frame terminal arrangements, Icu/Ics at 400 V AC and thermal and magnetic trip settings.'
              : 'Shows distinct line and load contacts for each of the three- and four-pole frame layouts.' }
        ]
      });
    }
  );

  const etiFuseDimensions = {
    '8x32': [31.5, 8.5], '10x38': [38, 10.3], '14x51': [51, 14.3], '22x58': [58, 22.2],
    NH000: [78.6, 51.9, 21], NH00C: [79, 52, 21], NH00: [79, 56, 28], NH0: [125, 56, 28],
    NH1C: [135, 61, 28], NH1: [135, 65, 46], NH2C: [150, 73, 46], NH2: [150, 73, 54],
    NH3C: [150, 84, 54], NH3: [150, 84, 65], NH4a: [200, 121, 95],
    'NH000/I': [78.6, 52, 21], 'NH3/I': [150.4, 83.4, 65],
    NH1XL: [192, 67, 51], NH2XL: [208, 71, 61], NH3L: [208, 87, 73],
    NHS1XL: [200, 51, 51], NHS2XL: [200, 61, 61], NHS3L: [200, 73, 73],
    NHU1XL: [200, 51, 51], NHU2XL: [200, 61, 61], NHU3L: [200, 73, 73]
  };
  const nhFuseDimensionSources = {
    NH000: 'https://www.etigroup.eu/products-and-solutions/fuse-links-nh/gg-characteristic/004181101-nh000-gg-2a-400v',
    'NH000 aM 690': 'https://www.etigroup.eu/products-and-solutions/fuse-links-nh/am-characteristic/004181401-nh000-am-2a-690v',
    'NH000 aM 500': 'https://www.fuse.etigroup.eu/products-and-solutions/fuse-links-nh/am-characteristic/004181414-nh000-am-100a-500v',
    'NH000/I': 'https://www.etigroup.eu/products-and-solutions/fuse-links-nh/gg-characteristic/004191101-nh000-i-gg-2a-400v',
    'NH3/I': 'https://www.etigroup.eu/products-and-solutions/fuse-links-nh/gg-characteristic/004196125-nh3-i-gg-250a-400v'
  };
  const etiPvCartridges = {
    '10x38': { dimensions: [38.2, 10.2], source: '002625085' },
    '10x85': { dimensions: [85, 10], source: '002625200' },
    '14x51': { dimensions: [51, 14.3], source: '002637109' }
  };
  // Overall longitudinal span, end-view height and end-view width from ETI's battery fuse drawings.
  const nhBatteryDimensions = {
    NH000: [79, 52, 21], NH00: [79, 56, 28], NH1C: [135, 61, 28],
    NH1: [135, 52, 46], NH2: [150, 61, 54], NH3: [150, 74, 64],
    'NHS1/110': [140, 51, 46], 'NHS2/110': [140, 59, 54], 'NHS3/110': [140, 70, 64]
  };
  const etiCylindricalGrDimensions = {
    '10x38': [38, 10.3], '10x38SU': [60, 10.3, 11],
    '10x85': [85, 10.3], '10x85SU': [108, 10.3, 11]
  };
  const etiFuseLinks = terminalCatalog.etiCylindricalFuseLinks.concat(
    terminalCatalog.etiKnifeBladeFuseLinks, terminalCatalog.etiNhBatteryFuseLinks,
    terminalCatalog.etiCylindricalArFuseLinks, terminalCatalog.etiCylindricalGrFuseLinks,
    terminalCatalog.etiMiniatureFuseLinks.map(([code, size, curve, current, voltage, capacity, page, exactProduct]) =>
      [code, size, curve, current, voltage, capacity, null, null, null, page, exactProduct ? { exactProduct } : null]),
    terminalCatalog.etiNhSpecialtyFuseLinks.map(([code, size, curve, current, voltage, capacity, transformerPower, indicator]) =>
      [code, size, curve, current, voltage, capacity, null, null, null, null, { transformerPower, indicator }]),
    terminalCatalog.etiNhCatalogFuseLinks.map(([code, size, curve, current, voltage, capacity, indicator, length, height, depth, page]) =>
      [code, size, curve, current, voltage, capacity, null, null, null, null, { nhPage: page, nhEnvelope: [length, height, depth], indicator }]),
    terminalCatalog.etiNhSteelCoverFuseLinks.map(([code, size, curve, current, capacity, ...dimensions]) =>
      [code, size, curve, current, 500, capacity, null, null, null, null, { steelCoverDimensions: dimensions, indicator: 'Combined indicator' }])
  ).map(([code, size, utilization, current, voltage, capacity, certification, timeConstant, dcCapacity, miniaturePage, specialty]) => {
    const id = 'eti-' + code;
    const knifeBlade = size.startsWith('NH');
    const insulated = size.endsWith('/I');
    const cylindricalAr = !knifeBlade && utilization === 'aR';
    const cylindricalGr = !knifeBlade && utilization === 'gR';
    const slottedCartridge = cylindricalGr && size.endsWith('SU');
    const striker = cylindricalAr && size.endsWith('/P');
    const caseSize = insulated || striker ? size.slice(0, -2) : size;
    const photovoltaic = utilization === 'gPV';
    const battery = utilization === 'gBat';
    const directCurrent = photovoltaic || battery || (cylindricalGr && voltage === 1200);
    const cartridge = photovoltaic && !knifeBlade ? etiPvCartridges[size] : null;
    const slottedBlade = size === 'NH4' || (directCurrent && knifeBlade && /^NH[SU]/.test(size));
    const batterySize = battery ? size.replace(/\/K$/, '') : null;
    const batteryDimensions = battery && voltage === 80 && size === 'NH1' ? [135, 65, 46] : nhBatteryDimensions[batterySize];
    const arDimensions = cylindricalAr && caseSize === '22x58' ? [58, 22.3] : null;
    const grDimensions = cylindricalGr ? etiCylindricalGrDimensions[size] : null;
    const miniatureDimensions = miniaturePage ? size.split('x').map(Number).reverse() : null;
    const steelCoverDimensions = specialty?.steelCoverDimensions;
    const [length, height, depth = height] = specialty?.nhEnvelope ?? steelCoverDimensions ?? miniatureDimensions ?? grDimensions ?? arDimensions ?? batteryDimensions ?? cartridge?.dimensions ?? etiFuseDimensions[size] ?? etiFuseDimensions[caseSize];
    const format = knifeBlade ? size : 'CH' + size;
    const contactName = slottedCartridge ? 'slotted tab' : slottedBlade ? 'slotted blade contact' : knifeBlade ? 'blade contact' : 'end cap';
    const contactType = slottedCartridge || slottedBlade ? 'slotted-blade' : knifeBlade ? 'knife-blade' : 'end-cap';
    const terminalPrefix = slottedCartridge ? 'tab-' : knifeBlade ? 'blade-' : 'cap-';
    const batteryDrawingPage = voltage === 80 ? 70 : voltage === 440 ? 72 : slottedBlade ? 77 : 76;
    const dimensionalSource = steelCoverDimensions
      ? 'https://www.etipolam.com.pl/katalog-elektroniczny/wkladki-topikowe-nh/wkladki-bezpiecznikowe-nh-charakterystyka-'
        + utilization.toLowerCase() + '/' + code + '-' + size.toLowerCase() + '-' + utilization.toLowerCase() + '-' + current + 'a-500v-g'
      : specialty?.nhPage
      ? 'https://www.etigroup.eu/images/product_db/documents/en-GB/NV.pdf#page=' + (utilization === 'gF' ? 44 : 13)
      : miniaturePage
      ? (specialty?.exactProduct ? 'https://storage-api-pim.etigroup.eu/product_db/levels/3228/en-GB/TD/3228_TD.pdf#page='
        : 'https://storage-api-pim.etigroup.eu/api/asset-storage/asset/4ca01aa9-77fb-4c6b-a45f-64267dae64d2#page=') + miniaturePage
      : battery
      ? 'https://www.etigroup.eu/images/product_db/idents/en-GB/004184465_TD.pdf#page=' + batteryDrawingPage
      : cylindricalAr ? 'https://www.etigroup.eu/images/product_db/documents/en-GB/UltraQuick.pdf#page=12'
      : cylindricalGr ? 'https://www.etigroup.eu/images/product_db/documents/en-GB/UltraQuick.pdf#page=' + (directCurrent ? 14 : 13)
      : cartridge ? 'https://www.etigroup.eu/products-services/' + cartridge.source
      : photovoltaic ? 'https://www.eti.si/images/userfiles/en-GB/documents/products/building_industry/Green_Protect.pdf#page=50' : knifeBlade
      ? nhFuseDimensionSources[size + ' ' + utilization + ' ' + voltage] ?? nhFuseDimensionSources[size]
        ?? 'https://www.etigroup.eu/images/userfiles/en-GB/documents/products/building_industry/TD-NV.pdf#page=1'
      : 'https://www.etigroup.eu/images/product_db/documents/en-GB/C_ENG.pdf#page=2';
    const pins = [
      { id: terminalPrefix + 'left', localNumber: 'L', name: 'Left ' + contactName, x: -36, y: 0, electricalType: 'passive', connectionType: contactType },
      { id: terminalPrefix + 'right', localNumber: 'R', name: 'Right ' + contactName, x: 36, y: 0, electricalType: 'passive', connectionType: contactType }
    ];
    return deepFreeze({
      schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
      model: format + ' ' + utilization + ' ' + current + 'A/' + voltage + 'V' + (directCurrent ? ' DC' : cylindricalGr ? ' AC/DC' : '')
        + (steelCoverDimensions ? ' G' : '') + (specialty?.transformerPower ? '/' + specialty.transformerPower + 'kVA' : '')
        + (certification ? ' ' + certification : ''),
      name: miniaturePage ? 'Miniature fuse link' : knifeBlade ? 'Knife-blade fuse link' : 'Cylindrical fuse link',
      aliases: [format, knifeBlade ? 'NH fuse' : 'fuse cartridge', utilization,
        ...(miniaturePage ? ['miniature fuse', 'minifuse'] : []), ...(battery ? ['battery protection fuse'] : []),
        ...(specialty?.transformerPower ? ['transformer protection fuse'] : []),
        ...(steelCoverDimensions ? ['NH-Fe', 'steel cover'] : [])],
      family: cylindricalAr || cylindricalGr ? 'semiconductor-fuse-link' : knifeBlade ? 'knife-blade-fuse-link' : 'cylindrical-fuse-link', referencePrefix: 'F', category: 'Electrical · Verified fuse link',
      symbol: {
        id: 'fuse.eti.' + (battery ? size : knifeBlade ? caseSize : format).toLowerCase() + '.v1', view: 'schematic', unit: 'mm', width: 72, height: 32, pins,
        internalConnections: [],
        numberingNote: slottedCartridge ? 'L and R identify the two slotted SU terminal tabs in the CAD symbol.'
          : knifeBlade ? 'L and R identify the two blade contacts in the CAD symbol.' : 'L and R identify the two interchangeable metal end caps in the CAD symbol.'
      },
      electricalFunctions: {
        protectedTerminalPair: pins.map(pin => pin.id),
        continuityNote: 'An intact fuse conducts through its fusible element. Connectivity reports preserve separate nets on the two sides of the protection device.'
      },
      specifications: {
        utilizationCategory: { value: utilization }, nominalCurrent: { value: current, unit: 'A' },
        nominalVoltage: { value: voltage, unit: directCurrent ? 'V DC' : 'V AC' }, ratedBreakingCapacity: { value: capacity, unit: 'kA' },
        ...(cylindricalGr && !directCurrent ? {
          ratedDcVoltage: { value: voltage, unit: 'V DC' }, ratedDcBreakingCapacity: { value: dcCapacity, unit: 'kA' }
        } : {}),
        cartridgeSize: knifeBlade ? { value: size } : { value: size, unit: 'mm' },
        ...(striker || (battery && size.endsWith('/K')) ? { indicator: { value: 'Striker pin' } } : {}),
        ...(specialty?.indicator ? { indicator: { value: specialty.indicator } } : {}),
        ...(steelCoverDimensions ? { coverMaterial: { value: 'Steel' } } : {}),
        ...(specialty?.transformerPower ? { ratedTransformerPower: { value: specialty.transformerPower, unit: 'kVA' } } : {}),
        ...(insulated ? { insulatedGrippingLugs: { value: true } } : {}),
        ...(timeConstant ? { ratedDcTimeConstant: { value: timeConstant, unit: 'ms' } } : {}),
        dimensions: { width: { value: length, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
      },
      physicalRepresentations: [{
        ...terminalPanelEnvelope(id, length, height), sourceIndex: 1, depth,
        scope: (steelCoverDimensions || specialty?.nhEnvelope)
            ? 'Net product envelope. The longitudinal dimension spans the two blade contacts.'
          : miniaturePage ? 'Nominal length and diameter from the manufacturer cartridge size. Holder clearances and part-specific tolerances are separate.'
          : striker ? 'Nominal cartridge outline excluding actuated striker projection.'
          : slottedCartridge && directCurrent ? 'Cartridge envelope including slotted terminals at the maximum overall length. The drawing specifies a range of 105.6–108 mm.'
          : slottedCartridge ? 'Nominal cartridge envelope including both slotted terminals.'
          : 'Nominal cartridge outline. Fuse holder dimensions, installation clearances and dimensional tolerances are separate.'
      }],
      instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
      sources: [
        specialty?.exactProduct || specialty?.nhPage ? {
          publisher: 'ETI', title: 'ETI product record · Order ' + code,
          url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
          retrievedAt: '2026-11-23', revisionNote: 'Exact order code, ratings and product dimensions. The lower published rating is used where the sources differ.'
        } : { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
          documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact order code with utilization category and ratings.' },
        { publisher: 'ETI', title: steelCoverDimensions ? 'ETI Polam · NH-Fe order ' + code
          : miniaturePage ? 'Minifuses · CH miniature fuse links' : cylindricalAr ? 'Ultra Quick · CH cylindrical aR fuse links'
          : cylindricalGr ? 'Ultra Quick · CH cylindrical gR fuse links'
          : battery ? 'NH battery fuse · mechanical drawing' : cartridge ? 'CH photovoltaic cartridge dimensions'
          : photovoltaic ? 'Green Protect · NH photovoltaic fuse-link dimensions' : knifeBlade ? 'NV/NH knife-blade fuse-link dimensions' : 'C / Cylindrical fuse-links',
          url: dimensionalSource,
          documentRevision: null, retrievedAt: '2026-11-23', revisionNote: steelCoverDimensions
            ? 'Identifies the exact order code, steel covers, combination indicator, AC ratings and net product dimensions.' : miniaturePage
            ? 'Exact order-code table with cartridge size, operating characteristic, rated current, AC voltage and breaking capacity.' : cylindricalGr
            ? 'Exact order-code table, AC and DC ratings, and dimensioned drawings for standard end caps and SU slotted terminals.' : cartridge
            ? 'Net product dimensions for the corresponding photovoltaic cartridge size.' : knifeBlade
            ? 'Nominal blade-to-blade length and end-view envelope for the listed NH fuse size.'
            : 'CH mechanical drawing identifies both end caps and nominal envelope dimensions.' },
        ...(specialty && !steelCoverDimensions && !miniaturePage ? [{ publisher: 'ETI', title: 'NV/NH · Order-code and rating table',
          url: specialty.nhPage ? 'https://www.etigroup.eu/images/product_db/documents/en-GB/NV.pdf#page=' + specialty.nhPage
            : 'https://www.etigroup.eu/images/userfiles/en-GB/documents/products/building_industry/NV_ENG.pdf#page=' + (utilization === 'aM' ? 10 : 11),
          documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Corroborates the exact order code and application-specific ratings.' }] : [])
      ]
    });
  });


  const etiSurgeProtectors = terminalCatalog.etiEtitecV.concat(terminalCatalog.etiEtitecC).map(([code, series, voltage, topology, alarm]) => {
    const id = 'eti-' + code;
    const neutralOnly = topology === 'G';
    const gasTube = neutralOnly || topology.endsWith('+1');
    const groupC = series === 'C T2';
    const groupCM = series === 'CM T23';
    const groupV = !groupC && !groupCM;
    const compact = groupCM || series.startsWith('2');
    const powerLabels = {
      G: ['N'], '1+0': ['L/N'], '2+0': ['L', 'N'], '1+1': ['L', 'N'],
      '3+0': ['L1', 'L2', 'L3'], '4+0': ['L1', 'L2', 'L3', 'N'], '3+1': ['L1', 'L2', 'L3', 'N']
    }[topology];
    const hasSecondEarth = groupV && (compact ? powerLabels.length === 4 : powerLabels.length > 1);
    const pen = groupC && topology === '3+0';
    const power = powerLabels.map((label, index) => ({
      id: 'power-' + label.toLowerCase().replace('/', '-'), localNumber: label, name: 'Power terminal ' + label,
      x: (index - (powerLabels.length - 1) / 2) * 28, y: -42, electricalType: 'passive', connectionType: 'screw'
    }));
    const earth = (hasSecondEarth ? ['PE-1', 'PE-2'] : [pen ? 'PEN' : 'PE']).map((label, index) => ({
      id: label.toLowerCase(), localNumber: label, manufacturerMarking: pen ? 'PEN' : '⏚', name: pen ? 'Combined protective earth and neutral terminal' : 'Protective earth terminal',
      x: hasSecondEarth ? (index * 2 - 1) * 14 : 0, y: 42, electricalType: 'passive', connectionType: 'screw'
    }));
    const contacts = alarm ? [['12', 'Remote contact NC'], ['11', 'Remote contact common'], ['14', 'Remote contact NO']].map(([number, name], index) => ({
      id: 'alarm-' + number, localNumber: number, name, x: 66, y: (index - 1) * 20,
      electricalType: 'passive', connectionType: 'screw'
    })) : [];
    const n = power.find(pin => pin.localNumber === 'N');
    const branches = power.map(pin => ({
      from: pin.id,
      to: gasTube && pin !== n ? n.id : earth[0].id,
      technology: gasTube && pin === n ? 'Gas discharge tube' : 'MOV'
    }));
    const nominalWidth = groupC ? 17.8 : 18;
    const width = Number((nominalWidth * (compact ? power.length / 2 : power.length)).toFixed(1));
    const depth = groupCM ? 70 : groupC ? 72.7 : series === 'T12' && gasTube ? 82 : 67;
    const height = groupCM && power.length === 2 ? (alarm ? 105 : 97) : !groupV && alarm ? 99 : 90;
    const catalog = 'https://www.etigroup.eu/images/userfiles/en-GB/documents/products/New_catalogue/ETITEC.pdf';
    const diagramPage = { 'C T2': 30, 'CM T23': topology === '2+0' ? 33 : 34, T12: power.length === 1 ? 4 : 5, T2: power.length === 1 ? 6 : 7, '2T2': 9, '2T3': 11 }[series];
    const rating = series === 'T12' ? '12,5' : series === '2T3' ? '5' : '20';
    const nominalDischarge = series === '2T3' ? 5 : 20;
    const maxDischarge = { 'C T2': 40, 'CM T23': 40, T12: 50, T2: 40, '2T2': 40, '2T3': 15 }[series];
    return deepFreeze({
      schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
      model: (groupV ? 'ETITEC V ' : 'ETITEC ') + series + ' ' + voltage + '/' + rating + ' ' + topology + (alarm ? ' RC' : ''),
      name: 'AC surge protective device', aliases: ['SPD', 'surge arrester', groupV ? 'ETITEC V' : 'ETITEC ' + series],
      family: 'surge-protective-device', referencePrefix: 'FV', category: 'Electrical · Verified protection device',
      symbol: {
        id: 'spd.eti.' + (groupV ? 'v' : groupC ? 'c' : 'cm') + '.' + topology.toLowerCase().replace('+', '-') + (alarm ? '.rc' : '') + (hasSecondEarth ? '.dual-pe' : '') + '.v1',
        view: 'schematic', unit: 'mm', width: alarm ? 150 : Math.max(56, power.length * 28), height: 84,
        pins: [...power, ...earth, ...contacts], internalConnections: hasSecondEarth ? [earth.map(pin => pin.id)] : [],
        numberingNote: 'Two PE screws share the earth bus where fitted. PE-1 and PE-2 distinguish CAD anchors.'
      },
      electricalFunctions: {
        surgeBranches: branches,
        ...(alarm ? { remoteChangeover: { common: 'alarm-11', normallyClosed: 'alarm-12', normallyOpen: 'alarm-14' } } : {}),
        simulationNote: 'Static net reports join the earth bus and preserve the surge branches and alarm contacts as separate nets.'
      },
      specifications: {
        protectionClass: { value: { 'C T2': 'Type 2', 'CM T23': 'Type 2 + 3', T12: 'Type 1 + 2', T2: 'Type 2', '2T2': 'Type 2', '2T3': 'Type 2 + 3' }[series] },
        protectionConfiguration: { value: topology },
        continuousAcVoltage: { value: voltage, unit: 'V AC' },
        nominalDischargeCurrent: { value: nominalDischarge, unit: 'kA (8/20 µs)' },
        maximumDischargeCurrent: { value: maxDischarge, unit: 'kA (8/20 µs)' },
        ...(series === 'T12' ? { impulseCurrent: { value: 12.5, unit: 'kA (10/350 µs)' } } : {}),
        remoteSignalling: { value: alarm }, mountingMethod: { value: '35 mm DIN rail' },
        dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
      },
      physicalRepresentations: [{
        ...terminalPanelEnvelope(id, width, height), depth, sourceIndex: 1,
        scope: groupV ? 'Main housing envelope. The optional remote terminal projects another 9 mm in the height direction.'
          : 'Manufacturer outline for the specified housing and remote-contact option.'
      }],
      instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
      sources: [
        { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
          documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact ETI order code, model and Uc.' },
        { publisher: 'ETI', title: (groupV ? 'ETITEC V ' : 'ETITEC ') + series + ' · Wiring and dimensions', url: catalog + '#page=' + diagramPage,
          documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Manufacturer schematic, terminal positions and housing dimensions. The published RC suffix identifies the fitted contact.' }
      ]
    });
  });






  const etiModularSurgeProfiles = {
    'ML T123 300/12,5': { page: 11, type: 'Type 1 + 2 + 3', voltage: 300, nominal: 20, maximum: 40, impulse: 12.5, depth: 70, main: 'MOV', dualEarth: true },
    'MF T23 300/20': { page: 31, type: 'Type 2 + 3', voltage: 300, nominal: 20, maximum: 40, depth: 70, main: 'Fused MOV', dualEarth: true },
    'SM T2 300/20': { page: 29, type: 'Type 2', voltage: 300, nominal: 20, maximum: 50, depth: 70, main: 'GDT and MOV in series', dualEarth: true },
    'SM T12 300/12,5': { page: 13, type: 'Type 1 + 2', voltage: 300, nominal: 20, maximum: 65, impulse: 12.5, depth: 86, main: 'GDT and MOV in series' },
    'SM T12 300/25': { page: 15, type: 'Type 1 + 2', voltage: 300, nominal: 25, maximum: 65, impulse: 25, depth: 86, main: 'GDT and parallel MOVs in series', twin: true },
    'GSM T12 275/25': { page: 17, type: 'Type 1 + 2', voltage: 275, nominal: 25, maximum: 65, impulse: 25, depth: 86, main: 'Gas discharge tube', dualEarth: true }
  };
  const etiModularSurgeProtectors = terminalCatalog.etiEtitecModularAc.map(
    ([code, model, topology, alarm, netWidth, netHeight, netDepth]) => {
      const id = 'eti-' + code;
      const profile = etiModularSurgeProfiles[model];
      const splitNeutral = topology.endsWith('+1');
      const neutralBelow = profile.twin && splitNeutral;
      const labels = {
        '1+0': ['L/N'], '2+0': ['L', 'N'], '1+1': ['L', 'N'],
        '3+0': ['L1', 'L2', 'L3'], '4+0': ['L1', 'L2', 'L3', 'N'],
        '3+1': ['L1', 'L2', 'L3', neutralBelow ? 'PE' : 'N']
      }[topology];
      const pins = [];
      const buses = [];
      const addTerminals = (label, x, y, pair) => {
        const base = label === 'PE' ? 'pe' : 'power-' + label.toLowerCase().replace('/', '-');
        const members = (pair ? [-8, 8] : [0]).map((offset, index) => {
          const terminalId = base + (pair ? '-' + (index + 1) : '');
          pins.push({
            id: terminalId, localNumber: label + (pair ? '-' + (index + 1) : ''), manufacturerMarking: label,
            name: (label === 'PE' ? 'Protective earth' : label === 'N' ? 'Neutral' : 'Line ' + label) + ' terminal' + (pair ? ' ' + (index + 1) : ''),
            x: x + offset, y, electricalType: 'passive', connectionType: 'screw'
          });
          return terminalId;
        });
        if (pair) buses.push(members);
        return members[0];
      };
      const top = labels.map((label, index) => addTerminals(label, (index - (labels.length - 1) / 2) * 42, -56, profile.twin));
      const lowerLabel = neutralBelow ? 'N' : 'PE';
      const lower = addTerminals(lowerLabel, 0, 56, profile.twin || (profile.dualEarth && labels.length > 1));
      const neutral = splitNeutral ? top.at(-1) : null;
      const surgeBranches = top.map(from => ({
        from, to: neutral && from !== neutral && !neutralBelow ? neutral : lower,
        technology: from === neutral ? 'Gas discharge tube' : profile.main
      }));
      const alarmX = (labels.length - 1) * 21 + 38;
      if (alarm) {
        for (const [index, number] of ['12', '11', '14'].entries()) {
          pins.push({ id: 'alarm-' + number, localNumber: number, name: 'Remote alarm terminal ' + number,
            x: alarmX, y: (index - 1) * 20, electricalType: 'passive', connectionType: 'screw' });
        }
      }
      const width = netWidth ?? (profile.twin && labels.length === 3 ? 108.3 : labels.length * (profile.twin ? 36 : 18));
      const height = netHeight ?? (profile.twin ? (labels.length === 1 ? 105 : 110.5) : 90);
      const depth = netDepth ?? profile.depth;
      const catalog = 'https://www.etipolam.com.pl/images/product_db/documents/pl-PL/05_ETITEC_PL_2021_2022.pdf';
      const installation = 'https://storage-api-pim.etigroup.eu/product_db/levels/6393/en-GB/Instruction/6393_Instruction.pdf';
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: 'ETITEC ' + model + ' ' + topology + (alarm ? ' RC' : ''),
        name: 'Modular AC surge protective device', aliases: ['ETITEC ' + model.split(' ')[0], 'modular AC SPD'],
        family: 'surge-protective-device', referencePrefix: 'FV', category: 'Electrical · Verified protection device',
        symbol: {
          id: 'spd.eti.modular.' + model.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.' + topology.replace('+', '-') + (alarm ? '.rc' : '') + '.v1',
          view: 'schematic', unit: 'mm', width: alarm ? (alarmX + 12) * 2 : Math.max(56, labels.length * 42), height: 112,
          pins, internalConnections: buses, numberingNote: 'When the manufacturer shows paired screw terminals on a bus, the CAD anchors use -1 and -2.'
        },
        electricalFunctions: {
          surgeBranches,
          ...(alarm ? { remoteChangeover: { common: 'alarm-11', normallyClosed: 'alarm-12', normallyOpen: 'alarm-14' } } : {}),
          simulationNote: 'The wired nets join only at the documented terminal buses. Surge branches and the alarm changeover remain separate.'
        },
        specifications: {
          protectionClass: { value: profile.type }, protectionConfiguration: { value: topology },
          continuousAcVoltage: { value: profile.voltage, unit: 'V AC' },
          nominalDischargeCurrent: { value: profile.nominal, unit: 'kA (8/20 µs)' },
          maximumDischargeCurrent: { value: profile.maximum, unit: 'kA (8/20 µs)' },
          ...(profile.impulse ? { impulseCurrent: { value: profile.impulse, unit: 'kA (10/350 µs)' } } : {}),
          surgeTechnology: { value: profile.main },
          remoteSignalling: { value: alarm }, mountingMethod: { value: '35 mm DIN rail' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth, sourceIndex: netWidth ? 1 : profile.twin ? 3 : 2,
          scope: netWidth ? 'Manufacturer net product envelope.' : profile.twin ? 'Manufacturer installation outline.'
            : 'Main DIN-rail housing outline. Projecting terminal hardware and installation clearances are separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact model and line-branch ratings.' },
          { publisher: 'ETI', title: 'ETITEC · Order ' + code, url: 'https://www.etigroup.eu/products-services/' + code,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Corroborates the specific order code and case dimensions when listed.' },
          { publisher: 'ETI Polam', title: 'ETITEC ' + model + ' · Wiring and dimensions', url: catalog + '#page=' + profile.page,
            documentRevision: '2021–2022', retrievedAt: '2026-11-23', revisionNote: 'Wiring diagrams show surge branches, terminal buses, and the optional RC contact.' },
          ...(profile.twin ? [{ publisher: 'ETI', title: 'SM T12 300/25 · Installation drawings', url: installation,
            documentRevision: 'A/220322', retrievedAt: '2026-11-23', revisionNote: 'Confirms the paired screw terminals, sizes and voltage ratings.' }] : [])
        ]
      });
    }
  );

  const etiOverheadLineTerminals = {
    A: ['Bare-line clamp', 'clamp'], B: ['Double-sided insulation-piercing clamp', 'insulation-piercing'],
    C: ['Single-sided insulation-piercing clamp', 'insulation-piercing'], D: ['Insulated flying lead', 'pigtail'],
    E: ['M8 threaded stud', 'threaded-stud'], F: ['Double-sided ENSTO insulation-piercing clamp', 'insulation-piercing'],
    F1: ['Single-sided ENSTO branching clamp', 'insulation-piercing'],
    S: ['ENSTO insulation-piercing clamp with shear head', 'insulation-piercing'],
    T: ['Insulated arm for TOGA clamp', 'extension-arm']
  };
  const etiOverheadSurgeProtectors = terminalCatalog.etiEtitecA.map(
    ([code, voltage, discharge, line, earth, disconnector, maximum, protectionLevel]) => {
      const id = 'eti-' + code;
      const lineLead = etiOverheadLineTerminals[line];
      const earthLead = earth === 'K';
      const width = 49.8, height = 50.1, depth = 49.8;
      const catalog = 'https://www.etipolam.com.pl/images/product_db/documents/pl-PL/05_ETITEC_PL_2021_2022.pdf';
      const tablePage = { 280: 4, 440: 5, 500: 6, 660: 7 }[voltage];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: 'ETITEC A ' + voltage + '/' + discharge + '/' + line + (earthLead ? 'K' : '') + (disconnector ? '-NO' : '-N'),
        name: 'Overhead-line surge arrester', aliases: ['ETITEC A', 'Overhead line SPD', lineLead[0]],
        family: 'surge-protective-device', referencePrefix: 'FV', category: 'Electrical · Verified protection device',
        symbol: {
          id: 'spd.eti.a.' + line.toLowerCase() + '.' + earth.toLowerCase() + (disconnector ? '.no' : '.n') + '.v1',
          view: 'schematic', unit: 'mm', width: 56, height: 84, internalConnections: [],
          pins: [
            { id: 'power-l', localNumber: 'L', name: 'Line: ' + lineLead[0], x: 0, y: -42, electricalType: 'passive', connectionType: lineLead[1] },
            { id: 'pe', localNumber: 'PE', name: earthLead ? 'Protective earth lead' : 'Protective earth terminal',
              x: 0, y: 42, electricalType: 'passive', connectionType: earthLead ? 'pigtail' : 'bolted-lug' }
          ],
          numberingNote: 'L identifies the overhead line connection. PE identifies the lower terminal or factory-fitted earth lead.'
        },
        electricalFunctions: {
          surgeBranches: [{ from: 'power-l', to: 'pe', technology: 'MOV' }],
          simulationNote: 'The MOV limits transient voltage. Static wiring reports keep the line and earth on separate nets.'
        },
        specifications: {
          protectionClass: { value: 'Type 2' }, protectionConfiguration: { value: 'L–PE' },
          continuousAcVoltage: { value: voltage, unit: 'V AC' },
          nominalDischargeCurrent: { value: discharge, unit: 'kA (8/20 µs)' },
          maximumDischargeCurrent: { value: maximum, unit: 'kA (8/20 µs)' },
          voltageProtectionLevel: { value: protectionLevel, unit: 'kV' },
          lineConnection: { value: lineLead[0] }, earthConnection: { value: earthLead ? 'Factory-fitted earth lead' : 'PE lug terminal' },
          ...(earthLead ? { earthLeadLength: { value: 700, unit: 'mm' } } : {}),
          localDisconnector: { value: disconnector }, remoteSignalling: { value: false },
          mountingMethod: { value: 'Direct mounting' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth, sourceIndex: 2,
          scope: 'Main arrester body and threaded line stud. Connector clamps, the earth tab and flexible leads are outside this envelope.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact ETITEC A order code, model, MOV technology and electrical ratings.' },
          { publisher: 'ETI Polam', title: 'ETITEC A · Order codes and upper/lower connection variants', url: catalog + '#page=' + tablePage,
            documentRevision: '2021–2022', retrievedAt: '2026-11-23', revisionNote: 'Confirms the line and earth connector options and the order-code disconnector variant.' },
          { publisher: 'ETI Polam', title: 'ETITEC A · Main body drawing', url: catalog + '#page=6',
            documentRevision: '2021–2022', retrievedAt: '2026-11-23', revisionNote: 'The drawing identifies the body radius and height with the threaded stud.' }
        ]
      });
    }
  );

  const ultraQuickProfiles = {
    21: { contacts: 'knife-blade', sizes: { '00': [78, 51, 30] } },
    22: { contacts: 'knife-blade', sizes: { 1: [135, 62, 46], 2: [150, 71, 54], 3: [150, 84, 74] } },
    23: { contacts: 'slotted-blade', sizes: { '000': [101, 40, 21], '00': [105, 51, 30] } },
    24: { contacts: 'slotted-blade', sizes: { 1: [110, 51, 51], 2: [110, 60, 60], 3: [110, 75, 75] } },
    25: { contacts: 'slotted-blade', sizes: { 1: [140, 51, 51], 2: [140, 60, 60], 3: [140, 75, 75] } },
    26: { contacts: 'threaded-stud', sizes: { 1: [53, 51, 51], 2: [53, 60, 60], 3: [53, 75, 75] } },
    27: { contacts: 'threaded-stud', sizes: { 1: [53, 56, 51], 2: [53, 65, 60], 3: [53, 80, 75] } },
    28: { contacts: 'knife-blade', sizes: { 0: [125, 59.5, 30] } },
    29: { contacts: 'knife-blade', sizes: { 1: [135, 62, 51], 2: [150, 71, 54], 3: [150, 84, 74] } },
    31: { contacts: 'slotted-blade', sizes: { '00': [105, 51, 30] } },
    32: { contacts: 'bolted-lug', sizes: { 0: [128, 44, 27] } },
    33: { contacts: 'slotted-blade', sizes: { 1: [140, 51, 51], 2: [140, 60, 60], 3: [140, 75, 75] } },
    34: { contacts: 'threaded-stud', sizes: { 1: [75, 51, 51], 2: [75, 60, 60], 3: [75, 75, 75] } },
    40: { contacts: 'knife-blade', sizes: { '000': [78, 42, 21] } },
    41: { contacts: 'knife-blade', sizes: { 1: [135, 52, 46], 2: [150, 61, 54], 3: [150, 74, 64] } },
    42: { contacts: 'knife-blade', sizes: { 4: [200, 122, 95], '4a': [200, 122, 95] } },
    43: { contacts: 'knife-blade', sizes: { 0: [125, 60, 30], '1C': [135, 65, 30] } },
    44: { contacts: 'knife-blade', sizes: { '1XL': [194, 52, 46], '2XL': [209, 61, 54], '3L': [209, 74, 64] },
      striker: { '1XL': [194, 61.5, 46], '2XL': [209, 71, 54], '3L': [209, 82, 64] } },
    45: { contacts: 'slotted-blade', sizes: { '000': [101, 40, 21] } },
    46: { contacts: 'slotted-blade', sizes: { 1: [140, 51, 46], 2: [140, 59, 54], 3: [140, 70, 64] } },
    47: { contacts: 'threaded-stud', sizes: { 1: [85, 50, 46], 2: [72, 59, 54], 3: [83, 70, 64] } },
    48: { contacts: 'knife-blade', sizes: { '000': [78, 52, 21], '00': [78, 52, 30] } },
    49: { contacts: 'knife-blade', sizes: { 1: [135, 62, 46], 2: [150, 71, 54], 3: [150, 84, 64] },
      combined: { 1: [135, 65, 46], 3: [150, 84, 65] } },
    50: { contacts: 'slotted-blade', sizes: { 1: [140, 51, 51], 2: [140, 60, 60], 3: [140, 75, 75] } },
    75: { contacts: 'knife-blade', sizes: { '00': [79, 56, 28], 1: [135, 62, 51], 2: [150, 71, 61], 3: [150, 84, 73] },
      combined: { 1: [135, 65, 46], 3: [150, 84, 65] } }
  };
  const etiGreenProtectCartridges = terminalCatalog.etiGreenProtectCartridges.map(
    ([code, size, form, curve, current, voltage, capacity, timeConstant, width, height, depth, page]) => {
      const id = 'eti-' + code;
      const { contactType, contactName, prefix } = {
        CH: { contactType: 'end-cap', contactName: 'end cap', prefix: 'cap' },
        'CH-SU': { contactType: 'slotted-blade', contactName: 'slotted tab', prefix: 'tab' },
        'CH-IN': { contactType: 'crimp', contactName: 'in-line crimp barrel', prefix: 'crimp' }
      }[form];
      const pins = ['left', 'right'].map((side, index) => ({
        id: prefix + '-' + side, localNumber: index ? 'R' : 'L', name: contactName + ' (' + side + ')',
        x: index ? 36 : -36, y: 0, electricalType: 'passive', connectionType: contactType
      }));
      const catalog = 'https://www.etigroup.eu/images/product_db/documents/en-GB/Green-Protect.pdf#page=';
      const drawing = { 7: 7, 10: 11, 13: 13, 21: 21, 22: 22, 24: 24 }[page];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: form + ' ' + size + ' ' + curve + ' ' + current + 'A/' + voltage + 'V DC',
        name: curve === 'gPV' ? 'Green Protect photovoltaic cartridge fuse' : 'Green Protect battery cartridge fuse',
        aliases: ['ETI Green Protect', form, size, contactName],
        family: 'cylindrical-fuse-link', referencePrefix: 'F', category: 'Electrical · Verified fuse link',
        symbol: { id: 'fuse.eti.green-protect.' + form.toLowerCase() + '.v1', view: 'schematic', unit: 'mm',
          width: 72, height: 32, pins, internalConnections: [],
          numberingNote: 'L and R distinguish the two interchangeable power terminals.' },
        electricalFunctions: { protectedTerminalPair: pins.map(pin => pin.id),
          continuityNote: 'The connection report preserves separate nets across the fuse.' },
        specifications: {
          cartridgeSize: { value: size, unit: 'mm' }, utilizationCategory: { value: curve },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: 'V DC' },
          ratedBreakingCapacity: { value: capacity, unit: 'kA' }, ratedDcTimeConstant: { value: timeConstant, unit: 'ms' },
          terminationStyle: { value: contactName },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth,
          scope: 'Net envelope including end contacts. Wire and holder clearances are separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code,
            url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact order code, contact type, DC ratings and net envelope. The lower published rating is used where sources differ.' },
          { publisher: 'ETI', title: 'Green Protect · Cartridge order table and ratings',
            url: catalog + page, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact order code, time constant and voltage class.' },
          ...(drawing !== page ? [{ publisher: 'ETI', title: 'Green Protect · Cartridge terminal drawings',
            url: catalog + drawing, documentRevision: null, retrievedAt: '2026-11-23',
            revisionNote: 'End caps, slotted tabs and in-line crimp barrels.' }] : [])
        ]
      });
    });

  const etiGreenProtectNhFuseLinks = terminalCatalog.etiGreenProtectNhFuseLinks.map(
    ([code, size, form, curve, current, voltage, capacity, timeConstant, indicator, width, height, depth, page, microswitch]) => {
      const id = 'eti-' + code;
      const contactType = form === 'NH' ? 'knife-blade' : form === 'NH-G' ? 'threaded-terminal' : 'slotted-blade';
      const contacts = ['contact-left', 'contact-right'];
      const pins = contacts.map((pinId, index) => ({
        id: pinId, localNumber: index ? 'R' : 'L', name: (index ? 'Right ' : 'Left ') +
          ({ 'knife-blade': 'knife blade', 'threaded-terminal': 'flush threaded terminal', 'slotted-blade': 'slotted bolted tab' }[contactType]),
        x: index ? 36 : -36, y: 0, electricalType: 'passive', connectionType: contactType
      }));
      const indicatorContacts = { common: 'indicator-c', normallyClosed: 'indicator-nc', normallyOpen: 'indicator-no' };
      if (microswitch) pins.push(
        { id: indicatorContacts.common, localNumber: 'C', name: 'Microswitch common', x: 0, y: 46,
          electricalType: 'passive', connectionType: 'faston' },
        { id: indicatorContacts.normallyClosed, localNumber: 'NC', name: 'Microswitch normally closed', x: -26, y: 46,
          electricalType: 'passive', connectionType: 'faston' },
        { id: indicatorContacts.normallyOpen, localNumber: 'NO', name: 'Microswitch normally open', x: 26, y: 46,
          electricalType: 'passive', connectionType: 'faston' }
      );
      const catalog = 'https://www.etigroup.eu/images/product_db/documents/en-GB/Green-Protect.pdf#page=';
      const drawings = { 45: 46, 53: 54, 56: 57, 65: 66, 82: 83, 95: 96, 99: 100, 105: 106, 110: 111, 116: 117, 122: 123, 124: 125 };
      const formLabel = { NH: 'Knife blades', 'NH-G': 'Flush threaded ends',
        'NH-S': 'Axial and transverse slots', 'NH-U': 'Two axial slots', 'NH-E': 'Two transverse slots' }[form];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: [size, form === 'NH' ? null : form, curve, current + 'A/' + voltage + 'V', microswitch ? 'with microswitch' : null].filter(Boolean).join(' '),
        name: curve === 'gPV' ? 'Green Protect photovoltaic fuse link'
          : /Bat/.test(curve) ? 'Green Protect battery fuse link' : 'Green Protect NH fuse link',
        aliases: ['ETI Green Protect', size, form, curve, formLabel],
        family: ['aR', 'gS', 'aBat'].includes(curve) ? 'semiconductor-fuse-link' : 'knife-blade-fuse-link',
        referencePrefix: 'F', category: 'Electrical · Verified fuse link',
        symbol: {
          id: 'fuse.eti.green-protect.' + form.toLowerCase() + (microswitch ? '.indicator' : '') + '.v1',
          view: 'schematic', unit: 'mm', width: 72, height: microswitch ? 112 : 32, pins, internalConnections: [],
          numberingNote: 'L and R identify the power terminals. C, NC and NO, where fitted, identify the indicator microswitch.'
        },
        electricalFunctions: {
          protectedTerminalPair: contacts,
          ...(microswitch ? { indicatorContacts, switchingSequence: [
            [[indicatorContacts.common, indicatorContacts.normallyClosed]],
            [[indicatorContacts.common, indicatorContacts.normallyOpen]]
          ] } : {}),
          continuityNote: 'The power terminals remain separate in the connection report. The fitted indicator switch follows the selected state.'
        },
        specifications: {
          cartridgeSize: { value: size }, utilizationCategory: { value: curve },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: timeConstant ? 'V DC' : 'V AC' },
          ratedBreakingCapacity: { value: capacity, unit: 'kA' },
          ...(timeConstant ? { ratedDcTimeConstant: { value: timeConstant, unit: 'ms' } } : {}),
          indicator: { value: indicator }, terminationStyle: { value: formLabel },
          ...(microswitch ? { indicatorContactCurrent: { value: 5, unit: 'A' }, indicatorContactVoltage: { value: 250, unit: 'V AC' } } : {}),
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth,
          scope: 'Exact net envelope. Holder, mounting and wire clearances are separate.'
        }],
        instanceProperties: {
          ...(microswitch ? { switchingStep: { type: 'choice', default: '1', choices: { 1: 'Fuse intact', 2: 'Fuse operated' } } } : {}),
          comment: { type: 'string', default: '', maximumLength: 160 }
        },
        sources: [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code, url: 'https://www.etigroup.eu/products-services/' + code,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Exact order code, electrical ratings and net envelope.' },
          { publisher: 'ETI', title: 'Green Protect · Order table and ratings', url: catalog + page,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Mounting type, application ratings and availability of fitted indicator contacts.' },
          { publisher: 'ETI', title: 'Green Protect · End contact drawings', url: catalog + drawings[page],
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Mechanical contact style and mounting orientation.' }
        ]
      });
    });
  const etiUltraQuickFuses = terminalCatalog.etiUltraQuickFuses.concat(
    terminalCatalog.etiUltraQuickFullRangeFuses,
    terminalCatalog.etiUltraQuickBsFuseLinks.map(
      ([code, size, model, current, voltage, capacity, dcVoltage, dcCapacity, width, height, depth, page]) =>
        [code, size, '', current, voltage, page, 'aR', capacity, null, null,
          { model, brand: 'Italweber', envelope: [width, height, depth], dcVoltage, dcCapacity }]
    ),
    terminalCatalog.etiUltraQuickNhCatalogVariants.map(
      ([code, size, model, category, current, voltage, capacity, indicator, width, height, depth, page, dcVoltage, dcCapacity]) =>
        [code, size, '', current, voltage, page, category, capacity, null, null,
          { model, indicator, envelope: [width, height, depth], dcVoltage, dcCapacity }]
    )
  ).map(
    ([code, format, series, current, voltage, page, category = 'aR', capacity = 200, timeConstant, indicator, exact]) => {
    const id = 'eti-' + code;
    const size = exact?.brand ? format : /^NH[SG]?([^/]+)/.exec(format)[1];
    const profile = ultraQuickProfiles[page];
    const [width, bodyHeight, depth] = exact?.envelope ?? profile[indicator]?.[size] ?? profile.sizes[size];
    const centreIndicator = format.endsWith('/M');
    const height = centreIndicator && page !== 27 ? bodyHeight + 5 : bodyHeight;
    const contacts = exact ? (exact.brand ? 'bolted-lug' : page === 36 ? 'threaded-terminal'
      : [19, 20, 35, 37, 39].includes(page) ? 'slotted-blade' : 'knife-blade')
      : page === 42 && size === '4' ? 'slotted-blade' : profile.contacts;
    const contact = { 'slotted-blade': 'slotted blade', 'knife-blade': 'blade', 'threaded-stud': 'threaded contact',
      'threaded-terminal': 'threaded contact', 'bolted-lug': 'bolted lug' }[contacts];
    const pins = ['left', 'right'].map((side, index) => ({
      id: 'contact-' + side, localNumber: index ? 'R' : 'L', name: contact + (index ? ' (right)' : ' (left)'),
      x: index ? 36 : -36, y: 0, electricalType: 'passive', connectionType: contacts
    }));
    return deepFreeze({
      schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
      model: exact?.model ? (exact.brand ? [exact.model, category] : [format, exact.model, category]).join(' ')
        : [format, series, category, current + 'A/' + voltage + 'V' + (timeConstant ? ' DC' : '')].filter(Boolean).join(' '),
      name: 'Ultra Quick semiconductor fuse link', aliases: ['ETI Ultra Quick', 'semiconductor fuse', format, series, exact?.brand].filter(Boolean),
      family: 'semiconductor-fuse-link', referencePrefix: 'F', category: 'Electrical · Verified fuse link',
      symbol: {
        id: 'fuse.eti.ultraquick.' + contacts + '.v1', view: 'schematic', unit: 'mm', width: 72, height: 32,
        pins, internalConnections: [], numberingNote: 'L and R distinguish the two electrical ends in the CAD symbol.'
      },
      electricalFunctions: {
        protectedTerminalPair: pins.map(pin => pin.id),
        continuityNote: 'An intact fuse conducts through its fusible element. Static connectivity reports preserve each side of the protection device.'
      },
      specifications: {
        utilizationCategory: { value: category }, cartridgeSize: { value: format },
        nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: timeConstant ? 'V DC' : 'V AC' },
        ratedBreakingCapacity: { value: capacity, unit: 'kA' },
        ...(timeConstant ? { ratedDcTimeConstant: { value: timeConstant, unit: 'ms' } } : {}),
        ...(indicator === 'striker' ? { indicator: { value: 'Striker pin' } } : {}),
        ...(indicator === 'combined' ? { indicator: { value: 'Combined visual trip indication' } } : {}),
        ...(centreIndicator ? { indicator: { value: 'Centre trip indicator for optional MK microswitch' } } : {}),
        ...(contacts === 'threaded-stud' || contacts === 'threaded-terminal'
          ? { contactThread: { value: page === 47 ? 'M10' : { 1: 'M8', 2: 'M10', 3: 'M12' }[size] } } : {}),
        ...(exact ? {
          ...(exact.indicator ? { indicator: { value: exact.indicator } } : {}),
          ...(exact.brand ? { productBrand: { value: exact.brand } } : {}),
          ...(exact.dcVoltage ? { ratedDcVoltage: { value: exact.dcVoltage, unit: 'V DC' },
            ratedDcBreakingCapacity: { value: exact.dcCapacity, unit: 'kA' } } : {})
        } : {}),
        dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
      },
      physicalRepresentations: [{
        ...terminalPanelEnvelope(id, width, height), sourceIndex: exact ? 0 : 1, depth,
        scope: exact ? 'Net manufacturer envelope. Mounting hardware and optional microswitch clearances are separate.'
          : 'Nominal fuse outline including end contacts. Optional microswitch housing and installation clearances are separate.'
      }],
      instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
      sources: [
        exact ? { publisher: 'ETI', title: 'ETI product record · Order ' + code,
          url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
          retrievedAt: '2026-11-23', revisionNote: 'Exact electrical ratings and net product dimensions.' }
        : { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
          documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: category === 'aR' ? 'Exact order code, current, AC voltage and utilization category.' : 'Exact order code, voltage type, current and utilization category.' },
        { publisher: 'ETI', title: 'Ultra Quick · ' + format + ' mechanical drawing',
          url: page === 75 ? 'https://www.etigroup.eu/images/product_db/documents/en-GB/Green-Protect.pdf#page=75'
            : 'https://www.etigroup.eu/images/product_db/documents/en-GB/UltraQuick.pdf#page=' + page,
          documentRevision: null, retrievedAt: '2026-11-23',
          revisionNote: exact?.brand ? 'ETI order table and bolted-lug outline. The catalogue identifies the Italweber brand.'
            : 'Terminal style, nominal envelope dimensions and indicator projection.' }
      ]
    });
  });

  const finderInterfaceModules = terminalCatalog.finderInterfaceModules.map(
    ([code, type, voltage, supply, options, poles, current]) => {
      const id = 'finder-' + code.toLowerCase();
      const modelType = type.slice(0, 2) + '.' + type.slice(2);
      const order = code.replace(/^(\d{2})([\dP]{2})(\d)(\d{3})(\d{4})([A-Z]+)$/, '$1.$2.$3.$4.$5$6');
      const series58 = type.startsWith('58');
      const pushIn = type[2] === 'P';
      const paired = ['4861','48P6'].includes(type);
      const safetyRelay = ['4812','48P2'].includes(type);
      const polarized = options[2] === '5';
      const connectionType = pushIn ? 'push-in' : 'box-clamp';
      const contactNumbers = poles === 2 && series58 ? [1, 4] : [1, 2, 3, 4].slice(0, paired ? 2 : poles);
      const socketPositions = !series58 ? null : poles === 3
        ? { A1: 11, A2: 14, 11: 7, 12: 1, 14: 4, 21: 8, 22: 2, 24: 5, 31: 9, 32: 3, 34: 6 }
        : { A1: 13, A2: 14, 11: 9, 12: 1, 14: 5, 21: 10, 22: 2, 24: 6, 31: 11, 32: 3, 34: 7, 41: 12, 42: 4, 44: 8 };
      const pins = [
        ...relayDefinition.symbol.pins.slice(0, 2).map(pin => ({
          ...pin, connectionType, ...(socketPositions ? { socketPosition: socketPositions[pin.localNumber] } : {}),
          ...(polarized ? { polarity: pin.id === 'coil-a1' ? '+' : '−' } : {})
        })),
        ...contactNumbers.flatMap((pole, index) => relayDefinition.symbol.pins.slice(2).map(pin => {
          const role = pin.localNumber[1];
          const localNumber = pole + role;
          return {
            ...pin, id: 'contact-' + localNumber, localNumber, connectionType,
            x: paired ? { 1: 45, 2: 23, 4: 67 }[role] : pin.x,
            y: paired ? (index ? 60 : -60) : pin.y + (index - (poles - 1) / 2) * 70,
            ...(socketPositions ? { socketPosition: socketPositions[localNumber] } : {})
          };
        }))
      ];
      const contacts = contactNumbers.slice(0, poles).map(number => ({
        common: 'contact-' + number + '1', normallyClosed: 'contact-' + number + '2', normallyOpen: 'contact-' + number + '4'
      }));
      const internalConnections = paired ? [1, 2, 4].map(role => ['contact-1' + role, 'contact-2' + role]) : [];
      const [width, height, depth] = series58 ? (pushIn ? [31, 98.9, 86.3] : [27, 78.4, 87.8])
        : safetyRelay ? (pushIn ? [15.8, 95.5, 61.7] : [15.8, 78.6, 64.5])
          : pushIn ? [15.8, 95.5, 75.3] : [15.8, 78.6, 75.3];
      const nominalCoilVoltage = { value: voltage, unit: 'V ' + supply };
      const manual = 'https://cdn.findernet.com/app/uploads/S' + type.slice(0, 2) + 'EN.pdf';
      const schematicPage = series58 ? (pushIn ? 3 : 4) : { '12': 3, P2: 3, '32': 3, '31': 4, P3: 4, '52': 5, P5: 5, '61': 6, P6: 6, '62': 7, P8: 7 }[type.slice(2)];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'Finder', manufacturerPartNumber: order,
        model: modelType + ' · ' + voltage + ' V ' + supply, name: 'Relay interface module',
        aliases: [code, 'Finder Series ' + type.slice(0, 2), modelType, 'DIN relay interface'],
        family: 'relay-module', referencePrefix: 'K', category: 'Electrical · Verified interface relay',
        symbol: {
          id: 'relay.interface.finder.' + type.toLowerCase() + (polarized ? '.polarized' : '') + '.v1',
          view: 'schematic', unit: 'mm', width: 140, height: paired ? 140 : poles * 70, pins, internalConnections,
          numberingNote: series58 ? 'IEC terminal designations identify wiring anchors. Socket position numbers are stored with the terminal map.'
            : 'A1/A2 and contact designations follow the assembly wiring diagram.'
        },
        electricalFunctions: {
          coil: { pins: ['coil-a1', 'coil-a2'], nominalVoltage: nominalCoilVoltage,
            ...(polarized ? { polarity: { positive: 'A1', negative: 'A2' } } : {}) },
          ...(paired ? { changeoverContact: contacts[0] } : { changeoverContacts: contacts })
        },
        specifications: {
          nominalCoilVoltage, ratedContactCurrent: { value: current, unit: 'A' },
          changeoverContactCount: { value: poles, unit: poles === 1 ? 'changeover contact' : 'changeover contacts' },
          contactMaterial: { value: { 0: 'AgNi', 1: 'AgNi', 4: 'AgSnO₂', 5: 'AgNi + Au' }[options[0]] },
          options: { value: safetyRelay ? 'Forcibly guided contact arrangement' : polarized ? 'Green LED + diode' : 'Green LED + varistor' },
          mountingMethod: { value: '35 mm DIN rail · ' + (pushIn ? 'push-in' : 'box clamp') },
          ...(polarized ? { coilPolarity: { value: 'A1 positive / A2 negative' } } : {}),
          ...(paired ? { socketWiringAbove10A: { value: 'Manufacturer ratings above 10 A require all corresponding terminal pairs wired in parallel.' } } : {}),
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), sourceIndex: 2, depth,
          scope: 'Manufacturer outline for the assembled socket and relay. Rail and conductor clearances are separate.'
        }],
        instanceProperties: relayDefinition.instanceProperties,
        sources: [
          { publisher: 'Finder', title: 'Finder BMEcat · Order ' + order, url: 'https://cdn.findernet.com/app/uploads/FINBMECAT_ENG_20260824_3996421788343213.zip',
            documentRevision: '2026-08-24', retrievedAt: '2026-11-23', revisionNote: 'Exact assembly order code, coil and contact ratings.' },
          { publisher: 'Finder', title: 'Finder ' + modelType + ' · Contact diagram', url: manual + '#page=' + schematicPage,
            documentRevision: series58 ? '2025-12' : '2026-07', retrievedAt: '2026-11-23', revisionNote: 'External socket connections and suppression circuit orientation.' },
          { publisher: 'Finder', title: 'Finder ' + modelType + ' · Outline drawing', url: manual + '#page=' + (series58 ? 10 : 11),
            documentRevision: series58 ? '2025-12' : '2026-07', retrievedAt: '2026-11-23', revisionNote: 'Manufacturer assembly dimensions.' }
        ]
      });
    });

  const finderStepRelays = terminalCatalog.finderSeries20Relays.map(([code, type, supply, voltage, material]) => {
    const id = 'finder-' + code;
    const order = code.replace(/^(\d{2})(\d{2})(\d)(\d{3})(\d{4})$/, '$1.$2.$3.$4.$5');
    // Each character describes whether that pole is closed at the documented step.
    const sequence = {
      '21': ['0','1'], '22': ['00','11'], '23': ['01','10'], '24': ['00','11','01','10'],
      '26': ['00','10','11'], '27': ['00','11','10'], '28': ['00','10','00','01']
    }[type];
    const count = sequence[0].length;
    const pins = [];
    const makePair = (ids, labels, x, coil = false) => ids.map((pinId, index) => {
      pins.push({
        id: pinId, localNumber: labels[index], name: coil ? 'Coil ' + labels[index] : 'Switch contact ' + labels[index],
        x, y: index ? 34 : -34, electricalType: coil ? 'coil' : 'passive', connectionType: 'box-clamp'
      });
      return pinId;
    });
    const coil = makePair(['coil-a1','coil-a2'], ['A1','A2'], -16 * count, true);
    const contactPoles = Array.from({ length: count }, (_, index) => {
      const labels = [String(2 * index + 1), String(2 * index + 2)];
      return {
        terminals: makePair(labels.map(label => 'terminal-' + label), labels, (index + 1 - count / 2) * 32),
        normallyClosed: sequence[0][index] === '1'
      };
    });
    const switchingSequence = sequence.map(state => contactPoles.flatMap((pole, index) => state[index] === '1' ? [pole.terminals] : []));
    const choices = Object.fromEntries(sequence.map((state, index) => [
      String(index + 1), 'Step ' + (index + 1) + ' · ' + Array.from(state, digit => digit === '1' ? 'Closed' : 'Open').join(' / ')
    ]));
    const catalog = 'https://cdn.findernet.com/app/uploads/S20EN.pdf';
    return deepFreeze({
      schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'Finder', manufacturerPartNumber: order,
      model: '20.' + type + ' · ' + voltage + ' V ' + supply, name: 'Series 20 modular step relay',
      aliases: ['Finder Series 20', '20.' + type, 'impulse relay', 'step relay'],
      family: 'modular-step-relay', referencePrefix: 'K', category: 'Electrical · Verified step relay',
      symbol: {
        id: 'relay.finder.20.' + type + '.v1', view: 'schematic', unit: 'mm', width: (count + 1) * 32, height: 68,
        pins, internalConnections: [], numberingNote: 'A1 and A2 are coil terminals. Numbered contact terminals follow the Finder diagram.'
      },
      electricalFunctions: {
        coilTerminals: coil, contactPoles, switchingSequence,
        simulationNote: 'The selected drawing step determines the depicted continuity. The model does not apply coil pulses automatically.'
      },
      specifications: {
        nominalCoilVoltage: { value: voltage, unit: 'V ' + supply }, ratedContactCurrent: { value: 16, unit: 'A' },
        stepCount: { value: sequence.length }, contactMaterial: { value: material === '0' ? 'AgNi' : 'AgSnO₂' },
        mountingMethod: { value: '35 mm DIN rail' },
        dimensions: { width: { value: 17.5, unit: 'mm' }, height: { value: 87.5, unit: 'mm' } }
      },
      physicalRepresentations: [{
        ...terminalPanelEnvelope(id, 17.5, 87.5), sourceIndex: 2,
        scope: 'Manufacturer front outline. Mounting and wiring clearances are separate.'
      }],
      instanceProperties: {
        switchingStep: { type: 'choice', default: '1', choices },
        comment: { type: 'string', default: '', maximumLength: 160 }
      },
      sources: [
        { publisher: 'Finder', title: 'Finder BMEcat · Order ' + order,
          url: 'https://cdn.findernet.com/app/uploads/FINBMECAT_ENG_20260824_3996421788343213.zip',
          documentRevision: '2026-08-24', retrievedAt: '2026-11-23', revisionNote: 'Exact order code, coil supply type and contact count.' },
        { publisher: 'Finder', title: 'Series 20 · Ordering and switching sequences', url: catalog + '#page=4',
          documentRevision: '2026-04', retrievedAt: '2026-11-23', revisionNote: 'Coil ratings, order-code contact material and terminal closure sequence.' },
        { publisher: 'Finder', title: 'Series 20 · Wiring and outline drawings', url: catalog + '#page=5',
          documentRevision: '2026-04', retrievedAt: '2026-11-23', revisionNote: 'Terminal designations and front dimensions.' }
      ]
    });
  });

  const etiCamSwitches = terminalCatalog.etiCamSwitches.map(
    ([code, program, poles, lockable, current, voltage, width, height, depth, page]) => {
      const id = 'eti-' + code;
      const model = 'CS ' + current + ' ' + program + ' U' + (lockable ? ' LK' : '');
      const multistep = ['107', '123', '135'].includes(program);
      const centerOff = ['51', '52', '53'].includes(program);
      const changeover = multistep || centerOff;
      const count = changeover ? poles * 2 : poles;
      const pins = [];
      const contactPairs = Array.from({ length: count }, (_, index) => {
        const x = (index - (count - 1) / 2) * 26;
        const numbers = changeover && index % 2 ? [index * 2 + 2, index * 2 + 1] : [index * 2 + 1, index * 2 + 2];
        return [-36, 36].map((y, side) => {
          const localNumber = String(numbers[side]);
          const pinId = 'terminal-' + localNumber;
          pins.push({ id: pinId, localNumber, name: 'Terminal ' + localNumber, x, y,
            electricalType: 'passive', connectionType: 'screw' });
          return pinId;
        });
      });
      const commonLinks = changeover
        ? Array.from({ length: poles }, (_, index) => [contactPairs[index * 2][1], contactPairs[index * 2 + 1][1]])
        : [];
      const switchingSequence = changeover ? [
        [], contactPairs.filter((_, index) => index % 2 === 0), contactPairs.filter((_, index) => index % 2 === 1)
      ] : [[], contactPairs];
      const choices = changeover ? { 1: '0 · Off', 2: '1', 3: '2' } : { 1: '0 · Off', 2: '1 · On' };
      const schemePage = centerOff ? 71 : 69;
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model, name: 'ETISWITCH rotary cam switch', aliases: [changeover ? 'Changeover switch' : 'ON-OFF switch', 'Panel selector', model,
          ...(lockable ? ['OFF-position padlocking'] : [])],
        family: 'rotary-cam-switch', referencePrefix: 'S', category: 'Electrical · Verified cam switch',
        symbol: {
          id: 'switch.eti.cs.' + program + '.v1', view: 'schematic', unit: 'mm',
          width: count * 26, height: 86, pins, internalConnections: commonLinks,
          numberingNote: changeover
            ? 'Numbered screw terminals and common links follow the ETI connection diagram.'
            : 'Each pole uses one numbered screw-terminal pair. All poles open at 0 and close at 1.'
        },
        electricalFunctions: { contactPairs, switchingSequence },
        specifications: {
          poleCount: { value: poles }, ratedCurrent: { value: current, unit: 'A' },
          maximumOperatingVoltage: { value: voltage, unit: 'V AC' },
          mountingMethod: { value: 'Front mounting' }, lockableOff: { value: lockable },
          selectorPositions: { value: centerOff ? '1–0–2' : multistep ? '0–1–2' : '0–1' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' },
            depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth,
          scope: 'Manufacturer product envelope. Panel cutout and wiring clearances are separate.'
        }],
        instanceProperties: {
          switchingStep: { type: 'choice', default: '1', choices },
          comment: { type: 'string', default: '', maximumLength: 160 }
        },
        sources: [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code,
            url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact part number, pole count, electrical ratings and net dimensions.' },
          { publisher: 'ETI', title: 'ETISWITCH · CS order tables',
            url: 'https://www.etigroup.eu/images/product_db/documents/en-GB/ETISWITCH.pdf#page=' + page,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Order code, housing variant and switch program.' },
          { publisher: 'ETI', title: 'ETISWITCH · Contact matrix and wiring diagram',
            url: 'https://www.etigroup.eu/images/product_db/documents/en-GB/ETISWITCH.pdf#page=' + schemePage,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Numbered contacts, selector positions and common links.' }
        ]
      });
    });

  const etiMotorContactors = terminalCatalog.etiCemMotorContactors.concat(
    terminalCatalog.etiMiniatureMotorContactors, terminalCatalog.etiCesMotorContactors
  ).map(
    ([code, frame, auxiliary, voltage, dc, ac1, ac3, power, operatingVoltage, ces]) => {
      const id = 'eti-' + code;
      const miniature = typeof frame === 'string';
      const frameName = ces ? 'CES ' + frame : miniature ? frame : 'CEM' + frame;
      const frequency = ces?.frequency ?? '50/60';
      const propertyChoices = { 1: 'De-energized', 2: 'Energized' };
      const catalogUrl = 'https://www.etigroup.eu/images/product_db/documents/en-GB/ETICON_ENG.pdf#page=';
      const fourPole = auxiliary === '4P' || auxiliary === 'PR';
      const mixedMainContacts = auxiliary === 'PR';
      const mainPoleCount = fourPole ? 4 : 3;
      const coilSupply = dc ? 'DC' : 'AC';
      const pins = [];
      const addPair = (x, labels, kind) => labels.map((label, index) => {
        const localNumber = label.split('/')[0];
        const pin = {
          id: (kind === 'Coil' ? 'coil-' : 'terminal-') + localNumber.toLowerCase(),
          localNumber, manufacturerMarking: label, name: kind + ' terminal ' + label,
          x, y: index ? 34 : -34, electricalType: kind === 'Coil' ? 'coil' : 'passive', connectionType: 'screw'
        };
        pins.push(pin);
        return pin.id;
      });
      const mainLabels = mixedMainContacts ? [['1', '2'], ['3', '4'], ['R1', 'R2'], ['R3', 'R4']]
        : fourPole ? [['1', '2'], ['3', '4'], ['5', '6'], ['7', '8']]
          : [['1/L1', '2/T1'], ['3/L2', '4/T2'], ['5/L3', '6/T3']];
      const pairs = mainLabels.map((labels, index) => ({
        labels, kind: 'Main pole ' + (index + 1), normallyClosed: mixedMainContacts && index >= 2
      }));
      if (auxiliary === '10') pairs.push({ labels: ['13', '14'], kind: 'Auxiliary NO', normallyClosed: false });
      if (auxiliary === '01') pairs.push({ labels: ['21', '22'], kind: 'Auxiliary NC', normallyClosed: true });
      if (auxiliary === '22') pairs.push(
        { labels: ['13', '14'], kind: 'Auxiliary NO', normallyClosed: false },
        { labels: ['21', '22'], kind: 'Auxiliary NC', normallyClosed: true },
        { labels: ['31', '32'], kind: 'Auxiliary NC', normallyClosed: true },
        { labels: ['43', '44'], kind: 'Auxiliary NO', normallyClosed: false }
      );
      const coil = addPair(-pairs.length * 16, ['A1', 'A2'], 'Coil');
      const poles = pairs.map(({ labels, kind, normallyClosed }, index) => ({
        terminals: addPair((index + 1 - pairs.length / 2) * 32, labels, kind), normallyClosed
      }));
      const [width, height, depth] = ces ? ces.dimensions
        : miniature ? (frame === 'CE07' ? [45, 42, 44] : [45, 58, 52])
        : frame <= 25 ? [45, 81, (frame === 25 ? 87 : 85) + (dc ? 30 : 0)]
        : frame <= 40 ? [55, 87, dc ? 134 : 98]
        : frame <= 80 ? [67.9, 117.3, 116] : [75.4, 117, 126];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: frameName + '.' + auxiliary + '-' + voltage + 'V-' + (dc ? 'DC' : frequency + 'Hz'),
        name: ces ? 'CES motor contactor' : miniature ? 'Miniature motor contactor' : 'CEM motor contactor',
        aliases: ['ETICON', frameName, fourPole ? 'four-pole motor contactor' : 'three-pole motor contactor'],
        family: 'industrial-motor-contactor', referencePrefix: 'K', category: 'Electrical · Verified contactor',
        symbol: {
          id: 'contactor.eti.' + (ces ? 'ces.' : miniature ? 'miniature.' : 'cem.') + auxiliary.toLowerCase() + '.v1', view: 'schematic', unit: 'mm',
          width: (pairs.length + 1) * 32, height: 68, pins, internalConnections: [],
          numberingNote: fourPole ? 'A1 and A2 identify the coil. All four main contact pairs have distinct terminal IDs.'
            : 'A1 and A2 identify the coil. Three main line/load pairs and any built-in auxiliary pair have distinct terminal IDs.'
        },
        electricalFunctions: {
          coilTerminals: coil, contactPoles: poles,
          ...(ces ? {
            switchingSequence: [true, false].map(normallyClosed =>
              poles.filter(pole => pole.normallyClosed === normallyClosed).map(pole => pole.terminals))
          } : {}),
          simulationNote: ces ? 'The selected coil state determines contact continuity. Coil voltage is not simulated.'
            : 'Contacts are drawn in the normal state. Static wiring reports keep both sides of each contact separate.'
        },
        specifications: {
          poleCount: { value: mainPoleCount },
          contactConfiguration: { value: auxiliary === '10' ? '3 main NO + 1 auxiliary NO'
            : auxiliary === '01' ? '3 main NO + 1 auxiliary NC'
              : auxiliary === '22' ? '3 main NO + 2 auxiliary NO + 2 auxiliary NC'
                : mixedMainContacts ? '2 main NO + 2 main NC'
              : mainPoleCount + ' main NO' },
          nominalCoilVoltage: { value: voltage, unit: 'V ' + coilSupply },
          ...(!dc ? { coilFrequency: { value: frequency, unit: 'Hz' } } : {}),
          ac1RatedCurrent: { value: ac1, unit: 'A' },
          ac3RatedCurrent: { value: ac3, unit: 'A at 400 V AC' },
          ac3RatedPower: { value: power, unit: 'kW at 400 V AC' },
          ratedOperationalVoltage: { value: operatingVoltage, unit: 'V AC' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth, sourceIndex: ces && !dc ? 0 : 2,
          scope: 'Nominal contactor envelope without optional contact blocks, rail or wiring clearances.'
        }],
        instanceProperties: {
          ...(ces ? { switchingStep: { type: 'choice', default: '1', choices: propertyChoices } } : {}),
          comment: { type: 'string', default: '', maximumLength: 160 }
        },
        sources: ces ? [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code,
            url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact order code and variant-specific specifications and net dimensions.' },
          { publisher: 'ETI', title: 'ETICON · CES ordering tables and wiring',
            url: catalogUrl + ces.page, documentRevision: null, retrievedAt: '2026-11-23',
            revisionNote: 'Exact order code, coil supply frequency, published AC-1/AC-3 ratings, and numbered contact pairs.' },
          ...(dc ? [{ publisher: 'ETI', title: 'ETICON · CES DC-coil dimensional profiles',
            url: catalogUrl + '74', documentRevision: null, retrievedAt: '2026-11-23',
            revisionNote: 'DC coil body and rear mounting allowance for the bare contactor.' }] : [])
        ] : [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact order code, coil, main ratings and auxiliary contact counts.' },
          { publisher: 'ETI', title: miniature ? 'ETICON · Miniature contactor tables and wiring diagrams' : 'ETICON motor contactors · CEM tables and wiring diagrams',
            url: miniature ? 'https://www.etigroup.eu/images/userfiles/en-GB/documents/products/New_catalogue/ETICON.pdf'
              : 'https://www.etigroup.eu/images/userfiles/en-GB/documents/products/building_industry/Motor_contactors_2020.pdf',
            documentRevision: miniature ? null : '2020', retrievedAt: '2026-11-23',
            revisionNote: 'Identifies the coil, main poles and model-specific auxiliary circuit.' },
          { publisher: 'ETI', title: miniature ? 'ETICON · CE and CEC dimensional drawings' : 'ETICON · CEM technical data and dimensional drawings',
            url: miniature ? 'https://files.eti.si/levels/uk-UA/693_TD.pdf' : 'https://files.eti.si/levels/en-GB/741_TD.pdf', documentRevision: null, retrievedAt: '2026-11-23',
            revisionNote: 'Dimensioned contactor profiles for the listed frames and coil supply types.' }
        ]
      });
    }
  );

  const etiModularContactors = terminalCatalog.etiModularContactors.map(
    ([code, series, current, config, voltage, operatingVoltage, manual, width, height, depth, page]) => {
      const id = 'eti-' + code;
      const model = series + ' ' + current + '-' + config + (manual ? '-R' : '') + '-' + voltage + 'V';
      const noCount = Number(config[0]), ncCount = Number(config[1]);
      const count = noCount + ncCount;
      const ncColumns = { '01': [0], '11': [1], '02': [0, 1], '31': [3], '13': [0, 1, 2],
        '22': [1, 2], '04': [0, 1, 2, 3] }[config] ?? [];
      const alternateMarkings = series === 'R' && !manual
        ? { '40': ['13', '14'], '31': ['21', '22'], '13': ['13', '14'] }[config] : null;
      const dcCoil = series === 'RD';
      const polarized = dcCoil && !(current === 32 || (!manual && series === 'RD' && config === '11'));
      const pins = [];
      const addPair = (labels, x, electricalType, mark = labels) => labels.map((localNumber, index) => {
        const pinId = (electricalType === 'coil' ? 'coil-' : 'terminal-') + localNumber.toLowerCase();
        pins.push({
          id: pinId, localNumber, manufacturerMarking: mark[index],
          name: (electricalType === 'coil' ? 'Coil ' : 'Contact ') + mark[index],
          x, y: index ? 34 : -34, electricalType, connectionType: 'screw'
        });
        return pinId;
      });
      const coilTerminals = addPair(['A1', 'A2'], -count * 16, 'coil', polarized ? ['A1 (+)', 'A2 (−)'] : ['A1', 'A2']);
      const contactPoles = Array.from({ length: count }, (_, index) => {
        const normallyClosed = ncColumns.includes(index);
        const labels = [1, 2].map(offset => (normallyClosed ? 'R' : '') + (index * 2 + offset));
        const markings = index === 3 && alternateMarkings
          ? labels.map((label, side) => label + ' / ' + alternateMarkings[side]) : labels;
        return { normallyClosed, terminals: addPair(labels, (index + 1 - count / 2) * 32, 'passive', markings) };
      });
      const [released, pulledIn] = [true, false].map(closed =>
        contactPoles.filter(pole => pole.normallyClosed === closed).map(pole => pole.terminals));
      const switchingSequence = manual ? [released, pulledIn, released, pulledIn] : [released, pulledIn];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model, name: series + ' modular contactor', aliases: ['ETICON', 'DIN rail contactor', ...(manual ? ['Manual override'] : [])],
        family: 'modular-contactor', referencePrefix: 'K', category: 'Electrical · Verified contactor',
        symbol: {
          id: 'contactor.eti.modular.' + series.toLowerCase() + '.' + config + '.v1', view: 'schematic', unit: 'mm',
          width: (count + 1) * 32, height: 68, pins, internalConnections: [],
          numberingNote: 'NC contacts carry the R terminal prefix. Alternate markings identify the same screw terminal.'
        },
        electricalFunctions: {
          coilTerminals, contactPoles, switchingSequence,
          ...(polarized ? { coilPolarity: { positive: coilTerminals[0], negative: coilTerminals[1] } } : {})
        },
        specifications: {
          contactConfiguration: { value: noCount + ' NO / ' + ncCount + ' NC' },
          nominalCoilVoltage: { value: voltage, unit: dcCoil ? 'V AC/DC' : 'V AC' },
          ratedOperationalVoltage: { value: operatingVoltage, unit: 'V AC' },
          ratedContactCurrent: { value: current, unit: 'A' },
          manualOverride: { value: manual }, mountingMethod: { value: '35 mm DIN rail' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' },
            depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth,
          scope: 'Manufacturer product envelope. DIN rail, wiring and heat-dissipation clearances are separate.'
        }],
        instanceProperties: {
          switchingStep: { type: 'choice', default: '1', choices: manual
            ? { 1: 'Auto · Coil de-energized', 2: 'Auto · Coil energized', 3: 'Manual Off', 4: 'Manual On' }
            : { 1: 'De-energized', 2: 'Energized' } },
          comment: { type: 'string', default: '', maximumLength: 160 }
        },
        sources: [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code,
            url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact order code, coil specification, ratings and net envelope.' },
          { publisher: 'ETI', title: 'ETICON · Modular contactor tables and diagrams',
            url: 'https://www.etigroup.eu/images/product_db/documents/en-GB/ETICON_ENG.pdf#page=' + page,
            documentRevision: null, retrievedAt: '2026-11-23',
            revisionNote: 'Verifies order code, terminal designations, contact positions and manual control on R suffix variants.' }
        ]
      });
    }
  );

  const finderModularContactors = terminalCatalog.finderSeries22Contactors.map(
    ([code, type, voltage, material, circuit, option, mirror]) => {
      const id = 'finder-' + code;
      const order = code.replace(/^(\d{2})(\d{2})(\d)(\d{3})(\d{4})$/, '$1.$2.$3.$4.$5');
      const count = Number(type[1]);
      const highCurrent = type === '44' || type === '64';
      const compact32A = type === '72' || type === '74';
      const ncIndices = {
        '3': [], '4': Array.from({ length: count }, (_, index) => index),
        '5': [1], '6': type === '34' ? [0, 3] : [1, 2],
        '7': [mirror && highCurrent ? 1 : 3]
      }[circuit];
      const pins = [];
      const addPair = (x, labels, kind, markings = labels) => labels.map((label, index) => {
        const pin = {
          id: (kind === 'Coil' ? 'coil-' : 'terminal-') + label.toLowerCase(),
          localNumber: label, name: kind + ' terminal ' + label,
          ...(markings[index] !== label ? { manufacturerMarking: markings[index] } : {}),
          x, y: index ? 34 : -34, electricalType: kind === 'Coil' ? 'coil' : 'passive', connectionType: 'box-clamp'
        };
        pins.push(pin);
        return pin.id;
      });
      const coil = addPair(-16 * count, ['A1','A2'], 'Coil');
      const poles = Array.from({ length: count }, (_, index) => {
        const normallyClosed = ncIndices.includes(index);
        const labels = mirror && normallyClosed ? ['11','12'] : [String(index * 2 + 1), String(index * 2 + 2)];
        const alternate = index === 3 && circuit === '3' && (highCurrent || type === '74');
        const terminals = addPair((index + 1 - count / 2) * 32, labels,
          normallyClosed ? 'Normally closed' : 'Normally open', alternate ? ['7 (13)','8 (14)'] : labels);
        return { terminals, normallyClosed, ...(mirror && normallyClosed ? { mirror: true } : {}) };
      });
      const width = highCurrent ? 53.5 : count === 2 ? 17.5 : 35;
      const height = highCurrent ? 95.8 : compact32A ? 85 : 88.8;
      const current = type === '64' ? (circuit === '4' ? 50 : 63) : type === '44' ? 40 : compact32A ? 32 : 25;
      const diagramPage = { '32': 3, '34': 4, '44': 5, '64': 5, '72': 6, '74': 6 }[type];
      const options = { '1': 'Mechanical indicator', '2': 'Mechanical indicator + LED', '4': 'Auto-On-Off selector + mechanical indicator + LED' };
      const coilAC = voltage === 230 && !compact32A ? '230–240' : voltage === 120 ? '110–125' : voltage;
      const coilDC = voltage === 230 ? 220 : voltage === 120 && highCurrent ? 110 : coilAC;
      const catalog = 'https://cdn.findernet.com/app/uploads/S22EN.pdf';
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'Finder', manufacturerPartNumber: order,
        model: order, name: 'Series 22 modular contactor', aliases: ['Finder Series 22', '22.' + type, 'modular contactor'],
        family: 'modular-contactor', referencePrefix: 'K', category: 'Electrical · Verified contactor',
        symbol: {
          id: 'contactor.finder.22.' + type + '.' + circuit + (mirror ? '.mirror' : '') + '.v1',
          view: 'schematic', unit: 'mm', width: (count + 1) * 32, height: 68, pins, internalConnections: [],
          numberingNote: 'The schematic groups the coil and contact poles. Alternate contact markings share one pair of physical terminals.'
        },
        electricalFunctions: {
          coilTerminals: coil, contactPoles: poles,
          simulationNote: 'The symbol shows the normal contact state. Static wiring reports keep the two ends of switching contacts separate.'
        },
        specifications: {
          poleCount: { value: count }, contactConfiguration: { value: [count - ncIndices.length ? (count - ncIndices.length) + ' NO' : '', ncIndices.length ? ncIndices.length + ' NC' : ''].filter(Boolean).join(' + ') },
          ratedContactCurrent: { value: current, unit: 'A' }, nominalCoilVoltage: { value: voltage, unit: 'V AC/DC (order code)' },
          coilVoltageAC: { value: coilAC, unit: 'V AC' }, coilVoltageDC: { value: coilDC, unit: 'V DC' },
          contactMaterial: { value: material === '1' ? 'AgNi' : 'AgSnO₂' }, option: { value: options[option] },
          ...(mirror ? { mirrorContact: { value: true } } : {}),
          mountingMethod: { value: '35 mm DIN rail' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), sourceIndex: 2,
          scope: 'Manufacturer front outline without optional auxiliary blocks or wiring clearances.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'Finder', title: 'Finder BMEcat · Order ' + order,
            url: 'https://cdn.findernet.com/app/uploads/FINBMECAT_ENG_20260824_3996421788343213.zip',
            documentRevision: '2026-08-24', retrievedAt: '2026-11-23',
            revisionNote: highCurrent ? 'Exact order code and contact configuration. Use the series datasheet for current ratings because BMEcat transposes the 22.44 and 22.64 ratings.'
              : 'Exact order code, coil type, contact configuration and material.' },
          { publisher: 'Finder', title: 'Series 22 · Type 22.' + type, url: catalog + '#page=' + diagramPage,
            documentRevision: '2026-07', retrievedAt: '2026-11-23', revisionNote: 'Contact and coil terminal maps, contact configuration and operating current.' },
          { publisher: 'Finder', title: 'Series 22 · Outline drawings', url: catalog + '#page=14',
            documentRevision: '2026-07', retrievedAt: '2026-11-23', revisionNote: 'Manufacturer front width and height.' },
          { publisher: 'Finder', title: 'Series 22 · Coil specifications', url: catalog + '#page=11',
            documentRevision: '2026-07', retrievedAt: '2026-11-23', revisionNote: 'Order-code voltages and AC and DC operating variants.' }
        ]
      });
    });

  const etiEfiBreakers = terminalCatalog.etiEfiBreakers.map(
    ([code, series, poles, residualType, current, trip, voltage, capacity, variant, builtInDepth]) => {
      const id = 'eti-' + code;
      const neutralLeft = variant === 'NL';
      const pairs = Array.from({ length: poles - 1 }, (_, index) => [String(2 * index + 2), String(2 * index + 1)]);
      const neutral = ['N-upper', 'N-lower'];
      if (neutralLeft) pairs.unshift(neutral);
      else pairs.push(neutral);
      const pins = pairs.flatMap(([upper, lower], index) => {
        const x = (index - (poles - 1) / 2) * 36;
        return [[upper, -42, 'Upper'], [lower, 42, 'Lower']].map(([number, y, position]) => ({
          id: 'terminal-' + number, localNumber: number, name: position + (number.startsWith('N') ? ' neutral terminal' : ' line terminal'),
          ...(number.startsWith('N') ? { manufacturerMarking: 'N' } : {}),
          x, y, electricalType: 'passive', connectionType: 'screw'
        }));
      });
      const width = poles * 18;
      const height = 87.5;
      const drawing = 'https://files.eti.si/levels/en-GB/6843_TD.pdf';
      const voltageLabel = [...new Set(voltage)].join('/');
      const variantSource = variant === 'X'
        ? 'https://www.etigroup.eu/images/product_db/levels/en-GB/6847_TD.pdf#page=4'
        : series.startsWith('EFI6') ? 'https://www.etigroup.eu/images/product_db/documents/pl-PL/02_ASTI_PL_2022_2023.pdf'
          : variant === '127V' ? 'https://www.eti.si/images/userfiles/en-GB/documents/products/building_industry/Asti_2021.pdf'
            : null;
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: [series, residualType, variant === 'X' ? 'X' : '', current + '/' + trip / 1000, variant === 'X' ? '' : variant].filter(Boolean).join(' '),
        name: 'Residual-current circuit breaker', aliases: [series, 'RCCB', 'RCD'],
        family: 'residual-current-switch', referencePrefix: 'Q', category: 'Electrical · Verified circuit breaker',
        symbol: {
          id: 'rccb.eti.efi.' + poles + (neutralLeft ? '.neutral-left' : '.neutral-right') + '.v1',
          view: 'schematic', unit: 'mm', width: poles * 36, height: 84, pins, internalConnections: [],
          numberingNote: 'Terminal positions follow the manufacturer diagram. Both neutral anchors are marked N and have separate CAD IDs.'
        },
        electricalFunctions: {
          switchedPolePairs: pairs.map(pair => pair.map(number => 'terminal-' + number)),
          simulationNote: 'The poles switch together. Connectivity reports keep line and load nets separate and do not simulate protection or a test-button cycle.'
        },
        specifications: {
          poleCount: { value: poles }, switchedNeutral: { value: true }, neutralPosition: { value: neutralLeft ? 'Left' : 'Right' },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltageLabel, unit: 'V AC' },
          residualCurrentType: { value: residualType }, ratedResidualCurrent: { value: trip, unit: 'mA' },
          conditionalShortCircuitCurrent: { value: capacity, unit: 'kA' },
          ...(series.endsWith('R') ? { tripIndication: { value: 'Reset variant' } } : {}),
          ...(variant === '127V' ? { systemVoltageDesignation: { value: 127, unit: 'V' } } : {}),
          mountingMethod: { value: '35 mm DIN rail' }, builtInDepth: { value: builtInDepth, unit: 'mm' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), sourceIndex: 1,
          scope: 'Nominal manufacturer front outline. Mounting depth is listed separately.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact order code, residual-current rating, voltage and conditional short-circuit current.' },
          { publisher: 'ETI', title: 'ASTI technical data · EFI-P' + poles, url: drawing + '#page=' + (poles === 2 ? 39 : 42),
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Frame dimensions and DIN enclosure outline.' },
          ...(poles === 4 ? [{ publisher: 'ETI', title: 'EFI-P4 terminal order', url: drawing + '#page=41',
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Separate left- and right-neutral wiring diagrams.' }] : []),
          ...(variantSource ? [{ publisher: 'ETI', title: 'ETI · ' + series + (variant ? ' ' + variant : ''), url: variantSource,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Commercial and technical data for the order-code variant.' }] : [])
        ]
      });
    });

  const etiKzsBreakers = terminalCatalog.etiKzs4mBreakers.concat(
    terminalCatalog.etiKzs2mBreakers, terminalCatalog.etiKzsUniBreakers, terminalCatalog.etiKzsFnBreakers,
    terminalCatalog.etiKzsAstiBreakers
  ).map(
    ([code, topology, residualType, curve, current, trip, voltage, capacity, series = '4M', exact]) => {
      const id = 'eti-' + code;
      const uni = series === '1M-UNI';
      const factoryLeads = series === '1M-FN';
      const afdd = series === 'AFDD';
      const [width, height, depth] = exact ? [exact.width, exact.height, exact.depth]
        : uni ? [17.9, 88.2, 73.97] : factoryLeads ? [17.4, 126.4]
        : [{ '4M': 70.4, '2M': 35, '2M2p': 35.6 }[series], series === '2M2p' ? 88.4 : 88];
      const astiReference = 'https://storage-api-pim.etigroup.eu/api/asset-storage/asset/56448a67-7ee8-49ec-934f-f3a2e1dc19bd';
      const diagram = uni ? 'https://storage-api-pim.etigroup.eu/product_db/levels/7605/en-GB/Instruction/7605_Instruction.pdf' : series === '2M'
        ? 'https://www.etigroup.eu/images/product_db/levels/en-GB/159_Instruction_manual.pdf'
        : astiReference + '#page=' + (factoryLeads ? '1' : series === '2M2p' ? '4' : topology === '3p' ? '5' : '6');
      const protectedPoles = Number(topology[0]);
      const neutral = topology.endsWith('+N');
      const pairs = Array.from({ length: protectedPoles }, (_, index) => {
        const pole = afdd ? index + 1 : protectedPoles - index;
        return [String(2 * pole), String(2 * pole - 1)];
      });
      if (neutral && !factoryLeads) pairs.push(['N-upper', 'N-lower']);
      const pins = pairs.flatMap(([upper, lower], index) => {
        const x = factoryLeads ? -36 : (index - (pairs.length - 1) / 2) * 36;
        return [
          { id: 'terminal-' + upper, localNumber: upper, ...(upper === 'N-upper' ? { manufacturerMarking: 'N' } : {}), name: 'Upper terminal', x, y: -42, electricalType: 'passive', connectionType: 'screw' },
          { id: 'terminal-' + lower, localNumber: lower, ...(lower === 'N-lower' ? { manufacturerMarking: 'N' } : {}), name: 'Lower terminal', x, y: 42, electricalType: 'passive', connectionType: 'screw' }
        ];
      });
      if (factoryLeads) pins.push(
        { id: 'terminal-N-upper', localNumber: 'N-upper', manufacturerMarking: 'N', name: 'Load neutral screw', x: 0, y: -42, electricalType: 'passive', connectionType: 'screw' },
        { id: 'lead-N-blue', localNumber: 'N-blue', manufacturerMarking: 'N', name: 'Blue line neutral lead', x: 0, y: 42, electricalType: 'passive', connectionType: 'pigtail' },
        { id: 'lead-FE-white', localNumber: 'FE', manufacturerMarking: 'FE', name: 'White functional earth lead', x: 36, y: 42, electricalType: 'passive', connectionType: 'pigtail' }
      );
      const switchedPolePairs = pairs.map(pair => pair.map(terminal => 'terminal-' + terminal));
      const astisite = 'https://www.etigroup.eu/images/product_db/documents/en-GB/Asti.pdf#page=';
      const exactDiagram = afdd ? 'https://storage-api-pim.etigroup.eu/product_db/levels/6189/en-GB/Instruction/6189_Instruction.pdf' : diagram;
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: 'KZS-' + series + (afdd ? ' 3M2p' : series === '4M' || uni ? ' ' + topology : '') + ' '
          + residualType + (exact?.shortDelay ? ' G/KV ' : ' ') + curve + current + '/' + trip / 1000,
        name: afdd ? 'Arc-fault detection device with residual-current and overcurrent protection'
          : 'Residual-current circuit breaker with overcurrent protection',
        aliases: ['KZS-' + series, 'RCBO', 'RCD', ...(afdd ? ['AFDD', 'Arc-fault detection'] : [])],
        family: 'residual-current-circuit-breaker', referencePrefix: 'Q', category: 'Electrical · Verified circuit breaker',
        symbol: {
          id: 'breaker.eti.kzs' + series.toLowerCase() + '.' + topology.toLowerCase() + '.v1', view: 'schematic', unit: 'mm', width: (factoryLeads ? 3 : pairs.length) * 36, height: 84,
          pins, internalConnections: factoryLeads ? [['terminal-N-upper', 'lead-N-blue']] : [], numberingNote: factoryLeads ? 'N load is continuous with the blue lead. The white FE lead is a separate functional earth connection.' : 'Terminal order is preserved from the ASTI connection diagram. The two neutral anchors have distinct IDs.'
        },
        electricalFunctions: {
          switchedPolePairs,
          ...(exact ? { switchingSequence: [[], switchedPolePairs] } : {}),
          simulationNote: exact ? 'The selected breaker position determines pole continuity. Protective trips and the test button are not simulated.'
            : 'Static connectivity records wiring on each side of the breaker. Its switching and residual-current test functions are not simulated.'
        },
        specifications: {
          protectedPoles: { value: protectedPoles }, switchedNeutral: { value: neutral && !factoryLeads }, tripCurve: { value: curve },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: 'V AC' },
          residualCurrentType: { value: residualType }, ratedResidualCurrent: { value: trip, unit: 'mA' },
          ratedBreakingCapacity: { value: capacity, unit: 'kA' },
          ...(uni || afdd ? { supplyConnection: { value: 'Top or bottom' } } : factoryLeads ? { supplyConnection: { value: 'Bottom' } } : { builtInDepth: { value: 69, unit: 'mm' } }),
          ...(afdd ? { arcFaultDetection: { value: true } } : {}),
          ...(exact?.shortDelay ? { trippingDelay: { value: 'G/KV short time delay' } } : {}),
          mountingMethod: { value: 'DIN rail' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' },
            ...(depth ? { depth: { value: depth, unit: 'mm' } } : {}) }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), sourceIndex: exact ? 0 : uni ? 2 : 1, ...(depth ? { depth } : {}),
          scope: exact ? 'Net product envelope. Factory lead routing and installation clearances are separate.'
            : uni ? 'Net device envelope. Rail and installation clearances are separate.'
            : factoryLeads ? 'Front body outline from the drawing. Factory leads and mounting clearances are excluded.'
            : 'Nominal front outline from the drawing. Allow separately for rail position, operating clearance and connected conductors.'
        }],
        instanceProperties: {
          ...(exact ? { switchingStep: { type: 'choice', default: '1', choices: { 1: 'Open', 2: 'Closed' } } } : {}),
          comment: { type: 'string', default: '', maximumLength: 160 }
        },
        sources: exact ? [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code,
            url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact order code, breaker ratings and net envelope.' },
          { publisher: 'ETI', title: 'ASTI · Residual-current breaker order table',
            url: astisite + exact.page, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact order code and breaker configuration.' },
          { publisher: 'ETI', title: 'KZS · Terminal wiring diagram',
            url: exactDiagram, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Terminal numbers, switching and any auxiliary leads.' }
        ] : [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact order code and ETIM residual current, rating and release type.' },
          { publisher: 'ETI', title: 'ASTI technical data · KZS-' + series + ' ' + topology,
            url: diagram,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Terminal wiring and nominal front dimensions for the pole configuration.' },
          ...(uni ? [{ publisher: 'ETI', title: 'KZS-1M UNI · Net dimensions · Order ' + code,
            url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null, retrievedAt: '2026-11-23',
            revisionNote: 'Exact order code net width, height and depth.' }] : [])
        ]
      });
    });

  const etiEfhDcFuseHolders = terminalCatalog.etiEfhDcFuseHolders.map(
    ([code, model, poles, current, voltage, cartridge, width, height, depth]) => {
      const id = 'eti-' + code;
      const rating = { '10x38': 3, '14x51': 5, '22x58': 9.5 }[cartridge];
      const pins = [];
      const protectedPairs = [];
      for (let pole = 0; pole < poles; pole += 1) {
        const x = (pole - (poles - 1) / 2) * 32;
        const upper = String(2 * pole + 2);
        const lower = String(2 * pole + 1);
        pins.push(
          { id: 'terminal-' + upper, localNumber: upper, name: 'Upper terminal', x, y: -35, electricalType: 'passive', connectionType: 'screw' },
          { id: 'terminal-' + lower, localNumber: lower, name: 'Lower terminal', x, y: 35, electricalType: 'passive', connectionType: 'screw' }
        );
        protectedPairs.push(['terminal-' + upper, 'terminal-' + lower]);
      }
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code, model,
        name: 'Photovoltaic fuse holder', aliases: ['EFH DC', 'fuse base', 'CH' + cartridge],
        family: 'cylindrical-fuse-holder', referencePrefix: 'F', category: 'Electrical · Verified fuse holder',
        symbol: {
          id: 'fuse-holder.eti.efh-dc.' + poles + 'p.v1', view: 'schematic', unit: 'mm', width: poles * 32, height: 70,
          pins, internalConnections: [],
          numberingNote: 'Even numbers identify upper screw terminals and odd numbers identify lower screw terminals in the CAD symbol.'
        },
        electricalFunctions: {
          protectedTerminalPairs: protectedPairs,
          continuityNote: 'The holder requires a separate fuse link for each protected pole. Static connectivity treats each pole as open.'
        },
        specifications: {
          poles: { value: poles }, cartridgeSize: { value: cartridge, unit: 'mm' },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: 'V DC' },
          fusePowerLimit: { value: rating, unit: 'W' }, indicator: { value: /\bLED\b/.test(model) ? 'LED' : 'None' },
          adapter: { value: /\bAD\b/.test(model) }, mountingMethod: { value: 'DIN rail' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), sourceIndex: 1, depth,
          scope: 'Net closed-holder envelope. Allow separately for opening the cartridge carrier and routing conductors.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact holder order code, ratings, pole count and fit.' },
          { publisher: 'ETI', title: model + ' · Net product dimensions', url: 'https://www.etigroup.eu/products-services/' + code,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Width, height and depth from the net product dimensions for this order code.' },
          { publisher: 'ETI', title: 'EFH DC fuse holder technical data', url: 'https://www.etigroup.eu/images/product_db/idents/en-GB/002580006_TD.pdf',
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Cartridge sizes, allowed power dissipation per pole, and fuse holder construction.' }
        ]
      });
    });

  const etiLpcCapacitors = terminalCatalog.etiLpcCapacitors.map(
    ([code, series, voltage, frequency, kvar, microfarads, amps, diameter, height, page]) => {
      const id = 'eti-' + code;
      const terminalType = page === 4 ? 'faston' : 'screw';
      const phases = [
        { id: 'phase-r', localNumber: 'R', x: 0, y: -43 },
        { id: 'phase-s', localNumber: 'S', x: -48, y: 15 },
        { id: 'phase-t', localNumber: 'T', x: 48, y: 15 }
      ];
      const pins = phases.map(pin => ({
        ...pin, name: 'Phase ' + pin.localNumber, electricalType: 'passive', connectionType: terminalType
      }));
      pins.push({ id: 'earth', localNumber: 'PE', name: 'Case earth · M12 mounting stud',
        x: 0, y: 47, electricalType: 'protective-earth', connectionType: 'threaded-stud' });
      const deltaBranches = phases.map((pin, index) => ({
        terminals: [pin.id, phases[(index + 1) % phases.length].id],
        capacitance: { value: microfarads, unit: 'µF' }
      }));
      const catalog = 'https://www.etigroup.eu/images/product_db/documents/en-GB/CP.pdf#page=';
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: series + ' ' + kvar + ' kVAr · ' + voltage + ' V · ' + frequency + ' Hz',
        name: 'Three-phase power-factor correction capacitor',
        aliases: [series, 'Delta capacitor', 'PFC capacitor', 'Reactive power compensation'],
        family: 'three-phase-capacitor', referencePrefix: 'C', category: 'Electrical · Verified capacitor',
        symbol: { id: 'capacitor.eti.lpc.delta.v1', view: 'schematic', unit: 'mm', width: 96, height: 94,
          pins, internalConnections: [],
          numberingNote: 'ETI identifies the three phase contacts as R, S and T. The M12 mounting stud bonds the case to protective earth.' },
        electricalFunctions: {
          deltaBranches, caseEarthTerminal: 'earth', dischargeResistors: true,
          continuityNote: 'Capacitive branches and discharge resistors are impedance paths. The connection report preserves separate phase nets and an isolated PE net.'
        },
        specifications: {
          configuration: { value: 'Three-phase delta' }, winding: { value: series === 'LPC-DW' ? 'Double winding' : 'Single winding' },
          nominalVoltage: { value: voltage, unit: 'V AC' }, frequency: { value: frequency, unit: 'Hz' },
          reactivePower: { value: kvar, unit: 'kVAr' }, phaseCapacitance: { value: microfarads, unit: 'µF per branch' },
          lineCurrent: { value: amps, unit: 'A' }, terminalType: { value: terminalType === 'faston' ? 'Faston 6.3 × 0.8 mm' : 'Screw' },
          dimensions: { width: { value: diameter, unit: 'mm' }, height: { value: height, unit: 'mm' },
            depth: { value: diameter, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, diameter, height), depth: diameter, sourceIndex: 1,
          scope: 'Nominal diameter and overall height from the catalogue drawing and order table. Installation and ventilation clearances are separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code, url: 'https://www.etigroup.eu/products-services/' + code,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Order identity and nominal electrical ratings.' },
          { publisher: 'ETI', title: 'CP · LPC and LPC-DW order tables', url: catalog + page,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Order-specific diameter, height, terminal construction and ratings.' },
          { publisher: 'ETI', title: 'CP · Delta wiring and discharge resistors', url: catalog + '3',
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Three phase terminals and capacitive connections.' },
          { publisher: 'ETI', title: 'LPC/LPC-DW installation instructions',
            url: 'https://storage-api-pim.etigroup.eu/product_db/levels/3824/en-GB/Instruction/3824_Instruction.pdf',
            documentRevision: '1.3', retrievedAt: '2026-11-23', revisionNote: 'Grounding through the case mounting stud and connection construction.' }
        ]
      });
    });

  const etiNhFuseBases = terminalCatalog.etiNhFuseBases.map(
    ([code, series, size, sideA, sideB, poles, current, fusePower, ip, width, height, depth, page]) => {
      const id = 'eti-' + code;
      const ceramic = series.startsWith('PK');
      const pins = [], sharedEntries = [];
      const fuseSockets = Array.from({ length: poles }, (_, index) => {
        const x = (index - (poles - 1) / 2) * 48;
        const socketSides = [sideA, sideB].map((terminalOption, side) => {
          const twice = terminalOption.startsWith('2P');
          const sign = side === 0 ? -1 : 1;
          const entries = Array.from({ length: twice ? 2 : 1 }, (_, entry) => {
            const designation = (side === 0 ? 'A' : 'B') + (index + 1) + (twice ? '.' + (entry + 1) : '');
            const pinId = 'terminal-' + designation.toLowerCase();
            pins.push({
              id: pinId, localNumber: designation, name: 'Pole ' + (index + 1) + ' · Side ' + (side === 0 ? 'A' : 'B') + ' · ' + terminalOption,
              x: x + (twice ? (entry === 0 ? -8 : 8) : 0), y: sign * 36,
              electricalType: 'passive', connectionType: terminalOption.startsWith('M') ? 'bolted' : 'screw'
            });
            return pinId;
          });
          if (twice) sharedEntries.push(entries);
          return entries;
        });
        return { x, sideA: socketSides[0], sideB: socketSides[1] };
      });
      const finish = series.endsWith('IP') ? 'Terminal and fuse covers' : series.endsWith('I') ? 'Terminal covers' : 'Base version';
      const catalog = 'https://www.etigroup.eu/images/product_db/documents/en-GB/NV.pdf#page=';
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: series + ' ' + size + ' ' + sideA + '-' + sideB + ' ' + poles + 'p' + (ceramic ? ' S' : ''),
        name: 'NH knife-blade fuse base', aliases: ['NH fuse holder', 'NV fuse base', 'NH' + size, ceramic ? 'Ceramic base' : 'Plastic base'],
        family: 'nh-fuse-base', referencePrefix: 'F', category: 'Electrical · Verified fuse holder',
        symbol: { id: 'fuse-base.eti.nh.' + poles + 'p.' + sideA.toLowerCase() + '.' + sideB.toLowerCase() + '.v1',
          view: 'schematic', unit: 'mm', width: poles * 48, height: 80, pins, internalConnections: sharedEntries,
          numberingNote: 'A and B identify the two ends shown in the manufacturer drawing. Decimal suffixes identify twin conductor entries.' },
        electricalFunctions: {
          fuseSockets,
          continuityNote: 'Each empty fuse socket separates its two ends. Twin conductor entries on the same end share a terminal.'
        },
        specifications: {
          poles: { value: poles }, cartridgeSize: { value: 'NH' + size },
          terminalOptions: { value: sideA + ' / ' + sideB }, coverConfiguration: { value: finish },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: 690, unit: 'V AC' },
          fusePowerLimit: { value: fusePower, unit: 'W' }, ingressProtection: { value: ip },
          mountingMethod: { value: ceramic ? 'Base plate mounting' : '35 mm DIN rail or screw mounting' },
          dimensions: { width: { value: width, unit: 'mm' }, height: { value: height, unit: 'mm' }, depth: { value: depth, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, width, height), depth,
          scope: 'Order-specific product envelope. Space for fuse removal, wiring and rail clearance is separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI product record · Order ' + code, url: 'https://www.etigroup.eu/products-services/' + code,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Exact order code, electrical ratings, fit, degree of protection and net product dimensions.' },
          { publisher: 'ETI', title: 'NV/NH · Fuse base order table', url: catalog + page,
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Exact order code, cover set, pole count and ordered terminal options.' },
          { publisher: 'ETI', title: 'NV/NH · Terminal connection drawings', url: catalog + (ceramic ? 55 : 62),
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Terminal construction, conductor entries, and twin-clamp arrangements.' }
        ]
      });
    });

  const etiBottleFuseLinks = terminalCatalog.etiBottleFuseLinks.concat(terminalCatalog.etiUltraQuickBottleFuseLinks).map(
    ([code, size, utilization, current, voltage, capacity, dcVoltage, dcCapacity, length, diameter, gauge, fuseBase, page, orderModel]) => {
      const id = 'eti-' + code;
      const envelopeDiameter = Math.max(diameter, gauge ?? 0);
      const d0 = size.startsWith('D0');
      const pins = [
        { id: 'cap-head', localNumber: 'H', name: 'Head contact', x: -36, y: 0, electricalType: 'passive', connectionType: 'end-cap' },
        { id: 'cap-foot', localNumber: 'F', name: 'Foot contact', x: 36, y: 0, electricalType: 'passive', connectionType: 'end-cap' }
      ];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: size + ' ' + utilization + ' ' + current + 'A/' + voltage + 'V',
        name: page ? 'Ultra Quick bottle fuse link' : 'Bottle fuse link',
        aliases: [d0 ? 'Neozed' : 'Diazed', fuseBase, ...(page ? ['Ultra Quick', orderModel] : [])],
        family: 'bottle-fuse-link', referencePrefix: 'F', category: 'Electrical · Verified fuse link',
        symbol: {
          id: 'fuse.eti.' + size.toLowerCase() + '.v1', view: 'schematic', unit: 'mm', width: 72, height: 32, pins, internalConnections: [],
          numberingNote: 'H and F identify the head and foot contacts in the CAD symbol.'
        },
        electricalFunctions: {
          protectedTerminalPair: pins.map(pin => pin.id),
          continuityNote: 'An intact fuse conducts through its fusible element. Connectivity reports preserve separate nets across the fuse.'
        },
        specifications: {
          utilizationCategory: { value: utilization }, cartridgeSize: { value: size }, fuseBase: { value: fuseBase },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: 'V AC' },
          ratedBreakingCapacity: { value: capacity, unit: 'kA' },
          ...(dcVoltage ? { ratedDcVoltage: { value: dcVoltage, unit: 'V DC' } } : {}),
          ...(dcCapacity ? { ratedDcBreakingCapacity: { value: dcCapacity, unit: 'kA' } } : {}),
          ...(gauge ? { gaugeContactDiameter: { value: gauge, unit: 'mm' } } : {}),
          dimensions: { width: { value: length, unit: 'mm' }, height: { value: envelopeDiameter, unit: 'mm' }, depth: { value: envelopeDiameter, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, length, envelopeDiameter), sourceIndex: 1, depth: envelopeDiameter,
          scope: 'Nominal cartridge envelope. Fuse base, carrier and clearances are separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          page ? { publisher: 'ETI', title: 'ETI product record · Order ' + code,
            url: 'https://www.etigroup.eu/products-services/' + code, documentRevision: null,
            retrievedAt: '2026-11-23', revisionNote: 'Exact order code, product dimensions and AC/DC electrical ratings.' }
          : { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact order code, cartridge size and AC and DC ratings.' },
          { publisher: 'ETI', title: page ? 'Ultra Quick · Bottle fuse order table and dimensions' : (d0 ? 'D0' : 'D') + ' low-voltage fuse-link dimensions',
            url: 'https://www.etigroup.eu/images/product_db/documents/en-GB/' +
              (page ? 'UltraQuick.pdf#page=' + page : d0 ? 'D0_ENG.pdf#page=3' : 'D_ENG.pdf#page=' + (size === 'DI' ? '4' : '5')),
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Axial dimensions, head and foot contacts, and corresponding fuse base.' }
        ]
      });
    });

  const etiMediumVoltageFuseLinks = terminalCatalog.etiMediumVoltageFuseLinks.map(
    ([code, series, voltage, current, capacity, fittingLength, tubeDiameter, minimumBreakingCurrent]) => {
      const id = 'eti-' + code;
      const length = fittingLength + 2 * 33;
      const thermalStriker = series === 'VVT-D3';
      const pins = [
        { id: 'cap-left', localNumber: 'L', name: 'Left end cap', x: -36, y: 0, electricalType: 'passive', connectionType: 'end-cap' },
        { id: 'cap-right', localNumber: 'R', name: 'Right end cap', x: 36, y: 0, electricalType: 'passive', connectionType: 'end-cap' }
      ];
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'ETI', manufacturerPartNumber: code,
        model: series + ' ' + voltage + 'kV/' + current + 'A ' + fittingLength,
        name: 'Medium-voltage fuse link', aliases: ['VV fuse', series, 'back-up fuse'],
        family: 'medium-voltage-fuse-link', referencePrefix: 'F', category: 'Electrical · Verified fuse link',
        symbol: {
          id: 'fuse.eti.vv.v1', view: 'schematic', unit: 'mm', width: 72, height: 32, pins, internalConnections: [],
          numberingNote: 'L and R identify the electrical end caps. The striker is a mechanical actuator.'
        },
        electricalFunctions: {
          protectedTerminalPair: pins.map(pin => pin.id),
          continuityNote: 'An intact fuse conducts through its fusible element. Connectivity reports preserve separate nets across the fuse.'
        },
        specifications: {
          utilizationCategory: { value: 'Back-up' }, cartridgeSize: { value: fittingLength, unit: 'mm' },
          nominalCurrent: { value: current, unit: 'A' }, nominalVoltage: { value: voltage, unit: 'kV AC' },
          ratedBreakingCapacity: { value: capacity, unit: 'kA' }, minimumBreakingCurrent: { value: minimumBreakingCurrent, unit: 'A' },
          strikerForce: { value: thermalStriker ? 80 : 50, unit: 'N' }, thermalStriker: { value: thermalStriker },
          dimensions: { width: { value: length, unit: 'mm' }, height: { value: tubeDiameter, unit: 'mm' }, depth: { value: tubeDiameter, unit: 'mm' } }
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(id, length, tubeDiameter), sourceIndex: 1, depth: tubeDiameter,
          scope: 'Nominal end-cap span and ceramic tube diameter. Collar tolerances and striker travel are separate.'
        }],
        instanceProperties: { comment: { type: 'string', default: '', maximumLength: 160 } },
        sources: [
          { publisher: 'ETI', title: 'ETI BMEcat · Order ' + code, url: 'https://files.eti.si/BMECat/Products_BMECat_2025_12_04.xml',
            documentRevision: '2025-12-04', retrievedAt: '2026-11-23', revisionNote: 'Exact order code, ratings, IEC fitting length and tube diameter.' },
          { publisher: 'ETI', title: 'VV fuse dimensional drawing',
            url: 'https://storage-api-pim.etigroup.eu/product_db/levels/2241/en-GB/dimension/2241_dimension.jpg',
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Drawing linked by the exact order code. Both 33 mm end caps extend beyond dimension e.' },
          { publisher: 'ETI', title: 'VV high-voltage fuse links',
            url: 'https://www.etigroup.eu/images/userfiles/en-GB/documents/products/New_catalogue/VV.pdf#page=3',
            documentRevision: null, retrievedAt: '2026-11-23', revisionNote: 'Contact-cap construction and VVC3 and VVT-D3 striker descriptions.' }
        ]
      });
    });

  const finderRelays = terminalCatalog.finderSeries40Relays.concat(
    terminalCatalog.finderSeries41Relays, terminalCatalog.finderSeries43Relays, terminalCatalog.finderSeries45Relays,
    terminalCatalog.finderSeries46Relays, terminalCatalog.finderSeries55Relays,
    terminalCatalog.finderSeries56Relays, terminalCatalog.finderSeries60Relays,
    terminalCatalog.finderSeries62Relays, terminalCatalog.finderSeries66Relays).map(
    ([id, voltage, mode, material, version, current, width, height, depth]) => {
      const code = id.replace(/^(..)(..)(.)(...)(....)$/, '$1.$2.$3.$4.$5');
      const partId = 'finder-' + id;
      const bistable = mode === 'AC/DC';
      const series43 = id.startsWith('43');
      const series45 = id.startsWith('45');
      const mixedMount = series45 && !id.startsWith('4531');
      const lowProfile = id.startsWith('41') || series43;
      const industrial = id.startsWith('46');
      const series56 = id.startsWith('56');
      const series60 = id.startsWith('60');
      const series62 = id.startsWith('62');
      const series66 = id.startsWith('66');
      const generalPurpose = series56 || series60 || series62 || series66 || id.startsWith('55');
      const pcbMount = id.startsWith('551') || id.startsWith('564') || id.startsWith('622') || id.startsWith('662');
      const flange = id.startsWith('606');
      const faston250 = id.startsWith('628') || id.startsWith('668');
      const normallyOpen = (series43 || series45 || series56 || series62 || series66) && ['3', '6'].includes(id[9]);
      const normallyClosed = series45 && id[9] === '4';
      const poleCount = generalPurpose ? Number(id[3]) : 0;
      const pcbTenAmpRelay = id.startsWith('4062');
      const socketCommon21 = id.startsWith('4051');
      const pairedTerminals = id.startsWith('4061') || id.startsWith('4161');
      const doublePole = id.startsWith('4652') || id.startsWith('4052') || id.startsWith('4152') || pcbTenAmpRelay;
      const relayType = code.slice(0, 5);
      const series = id.slice(0, 2);
      const bladePositions = doublePole
        ? { A1: '8', A2: '1', 11: '3', 12: '2', 14: '4', 21: '6', 22: '7', 24: '5' }
        : { A1: '5', A2: '1', 11: '4', 12: '2', 14: '3' };
      const makeContact = (common, normallyClosed, normallyOpen) => {
        const openPath = normallyOpen ? [[common, normallyOpen]] : [];
        const closedPath = normallyClosed ? [[common, normallyClosed]] : [];
        const { actuation, simulation } = relayDefinition.electricalFunctions.changeoverContact;
        return {
          common, normallyClosed, normallyOpen,
          ...(bistable
            ? { resetConnections: closedPath, setConnections: openPath }
            : { deenergizedConnections: closedPath, energizedConnections: openPath }),
          actuation,
          simulation: bistable ? 'Contact state is retained after a set or reset pulse. Static connectivity does not simulate the latched state.' : simulation
        };
      };
      const firstContact = makeContact(socketCommon21 ? 'contact-21' : 'contact-11',
        normallyOpen ? null : 'contact-12', normallyClosed ? null : 'contact-14');
      const secondContact = makeContact('contact-21', 'contact-22', 'contact-24');
      const symbolPins = relayDefinition.symbol.pins;
      const socketPinMap = {
        2: { 11: 9, 12: 1, 14: 5, 41: 12, 42: 4, 44: 8 },
        3: { 11: 7, 12: 1, 14: 4, 21: 8, 22: 2, 24: 5, 31: 9, 32: 3, 34: 6 },
        4: { 11: 9, 12: 1, 14: 5, 21: 10, 22: 2, 24: 6, 31: 11, 32: 3, 34: 7, 41: 12, 42: 4, 44: 8 }
      };
      const series60PinMap = {
        '12': { A1: 2, A2: 7, 11: 1, 12: 4, 14: 3, 21: 8, 22: 5, 24: 6 },
        '13': { A1: 2, A2: 10, 11: 1, 12: 4, 14: 3, 21: 6, 22: 5, 24: 7, 31: 11, 32: 8, 34: 9 },
        '62': { A1: 'A', A2: 'B', 11: 7, 12: 1, 14: 4, 21: 9, 22: 3, 24: 6 },
        '63': { A1: 'A', A2: 'B', 11: 7, 12: 1, 14: 4, 21: 8, 22: 2, 24: 5, 31: 9, 32: 3, 34: 6 }
      };
      const series62PinMap = { A1: 'A', A2: 'B', 11: 7, 12: 1, 14: 4, 21: 8, 22: 2, 24: 5, 31: 9, 32: 3, 34: 6 };
      const contactNumbers = poleCount === 2 && series62 ? [1, 3]
        : poleCount === 2 && !series60 && !series56 && !series66 ? [1, 4] : [1, 2, 3, 4].slice(0, poleCount);
      const generalContacts = contactNumbers.map(n => makeContact('contact-' + n + '1',
        normallyOpen ? null : 'contact-' + n + '2', 'contact-' + n + '4'));
      const contactPins = symbolPins.slice(2).filter(pin => !normallyOpen || pin.localNumber[1] !== '2');
      const generalPins = [
        ...symbolPins.slice(0, 2),
        ...contactNumbers.flatMap((n, index) => contactPins.map(pin => {
          const localNumber = n + pin.localNumber[1];
          return { ...pin, id: 'contact-' + localNumber, localNumber, y: pin.y + (index - (poleCount - 1) / 2) * 70 };
        }))
      ];
      const optionLabel = {
        0: 'Standard', 1: 'Wash tight (RT III)', 10: 'Lockable test button',
        20: 'Mechanical indicator', 30: 'AC LED', 40: 'Lockable test button and mechanical indicator',
        50: 'Lockable test button and AC LED', 54: 'Lockable test button, AC LED and mechanical indicator',
        60: 'Non-polarized DC double LED', 70: 'Lockable test button and non-polarized DC double LED',
        74: 'Lockable test button, non-polarized DC double LED and mechanical indicator',
        80: 'DC LED and diode', 90: 'Lockable test button, DC LED and diode',
        94: 'Lockable test button, DC LED, diode and mechanical indicator'
      };
      const optionCode = series62 && id.endsWith('6') ? version - 6 : series62 && version === 9 ? 0 : version;
      const diode = series60 || series62 ? [60, 70, 74].includes(optionCode) : generalPurpose && [80, 90, 94].includes(version);
      const series60Option = { 60: optionLabel[80], 70: optionLabel[90], 74: optionLabel[94] };
      const doublePolePins = [
        ...symbolPins.slice(0, 2),
        ...symbolPins.slice(2).map(pin => ({ ...pin, y: pin.y - 35 })),
        ...symbolPins.slice(2).map(pin => {
          const localNumber = String(Number(pin.localNumber) + 10);
          return { ...pin, id: 'contact-' + localNumber, localNumber, y: pin.y + 35 };
        })
      ];
      const pairedPins = doublePolePins.map(pin => {
        if (!pin.id.startsWith('contact-')) return pin;
        const mirrored = Number(pin.localNumber) >= 20;
        const x = { 1: 45, 2: 23, 4: 67 }[pin.localNumber[1]];
        return { ...pin, x, y: mirrored ? 60 : -60 };
      });
      const coilVoltage = { value: voltage, unit: 'V ' + mode };
      const dimensions = Object.fromEntries(Object.entries({ width, height, depth })
        .map(([name, value]) => [name, { value, unit: 'mm' }]));
      return deepFreeze({
        schemaVersion: COMPONENT_SCHEMA_VERSION,
        id: partId,
        manufacturer: 'Finder',
        manufacturerPartNumber: code,
        model: code,
        aliases: [id, 'Series ' + series, normallyClosed ? 'SPST-NC' : normallyOpen ? (series43 || series45 ? 'SPST-NO' : poleCount === 2 ? 'DPST-NO' : '3PST-NO')
          : generalPurpose ? ({2:'DPDT',3:'3PDT',4:'4PDT'})[poleCount] : doublePole ? 'DPDT' : 'SPDT', ...(bistable ? ['Latching', 'Bistable'] : [])],
        name: (generalPurpose ? poleCount + '-pole ' : doublePole ? 'Double-pole ' : 'Single-pole ') + (bistable ? 'bistable ' : '')
          + (normallyOpen ? 'normally open relay' : normallyClosed ? 'normally closed relay' : 'changeover relay'),
        family: 'relay-module',
        referencePrefix: 'K',
        category: generalPurpose ? 'Electrical · Verified general purpose relay' : industrial ? 'Electrical · Verified industrial relay' : 'Electrical · Verified interface relay',
        symbol: {
          ...relayDefinition.symbol,
          id: 'relay.series' + series + '.' + partId + '.v1',
          height: generalPurpose ? poleCount * 70 : doublePole || pairedTerminals ? 140 : relayDefinition.symbol.height,
          pins: (generalPurpose ? generalPins : pairedTerminals ? pairedPins : doublePole ? doublePolePins
            : normallyOpen ? symbolPins.filter(pin => pin.id !== 'contact-12')
            : normallyClosed ? symbolPins.filter(pin => pin.id !== 'contact-14') : symbolPins).map(pin => {
            if (socketCommon21 && pin.id === 'contact-11')
              return { ...pin, id: 'contact-21', localNumber: '21', connectionType: 'pcb-pin' };
            const name = pin.id.startsWith('coil-') ? 'Coil terminal ' + pin.localNumber : pin.name;
            if (generalPurpose) {
              const numbers = series66 ? { A1: 0, A2: 1, 11: 4, 12: 3, 14: 2, 21: 8, 22: 7, 24: 6 }
                : series62 ? series62PinMap : series60 ? series60PinMap[id.slice(2, 4)]
                : series56 && poleCount === 2 ? { A1: 7, A2: 8, 11: 5, 12: 1, 14: 3, 21: 6, 22: 2, 24: 4 }
                : { A1: 13, A2: 14, ...socketPinMap[poleCount] };
              const physicalNumber = String(numbers[pin.localNumber]);
              return { ...pin, localNumber: flange && pin.id.startsWith('contact-') ? physicalNumber : pin.localNumber,
                name: name + (flange ? ' (blade ' : ' (pin ') + physicalNumber + ')', physicalNumber,
                connectionType: faston250 ? 'faston-250' : flange || id.startsWith('623') || id.startsWith('563')
                  ? 'faston-187' : pcbMount ? 'pcb-pin' : 'plug-in-pin' };
            }
            const physicalNumber = bladePositions[pin.localNumber];
            return industrial
              ? { ...pin, name: name + ' (blade ' + physicalNumber + ')', connectionType: doublePole ? 'solder-blade' : 'faston-187', physicalNumber }
              : { ...pin, name, connectionType: mixedMount && pin.id.startsWith('contact-') ? 'faston-250' : 'pcb-pin' };
          }),
          internalConnections: pairedTerminals
            ? [['contact-11', 'contact-21'], ['contact-12', 'contact-22'], ['contact-14', 'contact-24']]
            : relayDefinition.symbol.internalConnections,
          numberingNote: series45 ? 'Finder ' + relayType + ' documents coil A1/A2, common 11 and the fitted contact terminal ' +
            (normallyClosed ? '12.' : '14.') : lowProfile
            ? pairedTerminals ? 'Finder 41.61 connects 11–21, 12–22 and 14–24 on a single changeover pole.'
              : 'Finder ' + relayType + ' copper-side circuit diagram gives the terminal designations.'
            : generalPurpose
            ? 'Finder ' + relayType + ' circuit diagram gives the contact designations and physical pin positions.'
            : socketCommon21
            ? 'Finder identifies 21 as common, 12 as normally closed and 14 as normally open in compatible Series 95 sockets.'
            : pairedTerminals
            ? 'Finder 40.61 permanently links 11–21, 12–22 and 14–24 on one changeover pole.'
            : doublePole && industrial
            ? 'Finder 46.52 diagram maps A1/A2/11/12/14/21/22/24 to blade positions 8/1/3/2/4/6/7/5.'
            : doublePole
            ? 'Finder ' + relayType + ' copper-side diagram identifies A1, A2, 11, 12, 14, 21, 22 and 24.'
            : industrial
            ? 'Finder 46.61 diagram maps A1/A2/11/12/14 to blade positions 5/1/4/2/3.'
            : 'Finder Series 40.31/40.51 connection diagram identifies A1, A2, 11, 12 and 14.'
        },
        electricalFunctions: {
          coil: { pins: ['coil-a1', 'coil-a2'], nominalVoltage: coilVoltage,
            ...(bistable ? { polarized: true, minimumSetResetPulseMs: 20 } : {}),
            ...(diode ? { polarity: { positive: 'A1', negative: 'A2' }, suppression: 'Integrated diode' } : {}) },
          ...(generalPurpose ? (normallyOpen ? { normallyOpenContacts: generalContacts } : { changeoverContacts: generalContacts })
            : normallyOpen ? { normallyOpenContacts: [firstContact] }
            : normallyClosed ? { normallyClosedContacts: [firstContact] }
            : doublePole ? { changeoverContacts: [firstContact, secondContact] } : { changeoverContact: firstContact })
        },
        specifications: {
          nominalCoilVoltage: coilVoltage,
          ...(bistable ? {
            coilOperation: { value: 'Single-coil bistable. Set and reset use the external circuit in the manufacturer diagram.' },
            minimumSetResetPulse: { value: 20, unit: 'ms' }
          } : {}),
          ratedContactCurrent: { value: current, unit: 'A' },
          ...(series66 && !normallyOpen ? {
            normallyOpenRatedCurrent: { value: 30, unit: 'A' },
            normallyClosedRatedCurrent: { value: 10, unit: 'A' }
          } : {}),
          ...(socketCommon21 ? { socketContactCurrentLimit: { value: 10, unit: 'A' } } : {}),
          ...(pairedTerminals && !lowProfile ? {
            socketWiringAbove10A: { value: 'For compatible Series 95 sockets, externally parallel 11–21, 12–22 and 14–24 above 10 A.' }
          } : {}),
          ...(normallyOpen ? {
            normallyOpenContactCount: { value: series43 || series45 ? 1 : poleCount, unit: series43 || series45 ? 'normally open contact' : 'normally open contacts' },
            ...(!series43 && (!series66 || id[9] === '6') && !id.startsWith('4571') ? {
              minimumContactGap: { value: series45 && id[9] === '6' ? 3.6 : series56 || series66 ? 1.5 : 3, unit: 'mm' }
            } : {})
          } : normallyClosed ? { normallyClosedContactCount: { value: 1, unit: 'normally closed contact' } }
            : { changeoverContactCount: { value: generalPurpose ? poleCount : doublePole ? 2 : 1, unit: 'changeover contact' } }),
          contactMaterial: { value: material },
          ...(generalPurpose ? {
            mountingMethod: { value: series66 ? (pcbMount ? 'PCB mount' : 'Top flange mount')
              : series62
              ? pcbMount ? 'PCB mount' : faston250 ? (version === 9 ? 'Faston 250, without rear flange' : 'Rear flange mount')
                : (version % 10 === 6 ? 'Rear flange mount or Series 92 socket' : 'Series 92 socket')
              : flange ? 'Flange mount' : pcbMount ? 'PCB mount'
                : series56 ? 'Series 96 socket or Faston 187' : series60 ? 'Series 90 socket' : 'Series 94 socket' },
            environmentalProtection: { value: series66 ? (version === 1 ? 'RT III' : 'RT II')
              : pcbMount && version === 1 ? 'RT III' : 'RT I' },
            options: { value: (series60 || series62) && diode ? series60Option[optionCode] : optionLabel[optionCode] },
            ...(series62 && ['5', '6'].includes(id[9]) ? { coilContactSeparator: { value: 'Additional physical separator' } } : {}),
            ...(faston250 ? { terminalBladeWidth: { value: 6.3, unit: 'mm' }, terminalBladeThickness: { value: 0.8, unit: 'mm' } } : {}),
            ...(series60 && id[9] === '2' ? { contactConstruction: { value: 'Bifurcated contacts' } } : {}),
            ...(flange ? { terminalBladeWidth: { value: 4.8, unit: 'mm' }, terminalBladeThickness: { value: 0.8, unit: 'mm' } } : {}),
            ...(diode ? { coilPolarity: { value: series62 ? 'A1 / terminal A positive, A2 / terminal B negative' : series60
              ? 'A1 / pin 2 positive, A2 / pin ' + (poleCount === 2 ? 7 : 10) + ' negative'
              : series56 ? 'A1 / pin 7 positive, A2 / pin 8 negative' : 'A1 / pin 13 positive, A2 / pin 14 negative' } } : {})
          } : industrial ? {
            terminalBladeWidth: { value: doublePole ? 2.5 : 4.8, unit: 'mm' },
            terminalBladeThickness: { value: 0.5, unit: 'mm' },
            environmentalProtection: { value: 'RT II' },
            options: { value: {
              20: 'Mechanical indicator',
              40: 'Lockable test button and mechanical indicator',
              54: 'Lockable test button, AC LED and mechanical indicator',
              74: 'Lockable test button, non-polarized DC double LED and mechanical indicator'
            }[version] }
          } : series45 ? {
            mountingMethod: { value: mixedMount ? 'PCB mount with Faston 250 contact terminals' : 'PCB mount' },
            enclosureVersion: { value: version === 1 ? 'Wash tight (RT III)' : 'Flux proof (RT II)' },
            ...(mixedMount ? { terminalBladeWidth: { value: 6.3, unit: 'mm' }, terminalBladeThickness: { value: 0.8, unit: 'mm' } } : {})
          } : lowProfile ? {
            mountingMethod: { value: 'PCB mount' },
            contactPinPitch: { value: series43 && !normallyOpen ? 3.2 : id.startsWith('4131') ? 3.5 : 5, unit: 'mm' },
            ...(series43 ? { terminalPinLength: { value: 3.5, unit: 'mm' } } : {}),
            enclosureVersion: { value: version === 11 || (series43 && version === 1) ? 'Wash tight (RT III)' : version === 13
              ? 'Special version (order suffix 3)' : 'Flux proof (RT II)' }
          } : {
            terminalPinLength: { value: id[10] === '2' ? 3.5 : 5.2, unit: 'mm' },
            enclosureVersion: { value: { 0: 'Standard', 1: 'Wash tight', 3: 'High-temperature wash tight' }[version] }
          }),
          dimensions
        },
        physicalRepresentations: [{
          ...terminalPanelEnvelope(partId, width, height), depth,
          ...(series43 ? { sourceIndex: 1 } : {}),
          scope: 'Manufacturer overall relay dimensions. Socket, clearances and mounting datums are unspecified.'
        }],
        instanceProperties: relayDefinition.instanceProperties,
        sources: [
          { publisher: 'Finder', title: 'Finder BMEcat · Order ' + id,
            url: 'https://cdn.findernet.com/app/uploads/FINBMECAT_ENG_20260824_3996421788343213.zip',
            documentRevision: '2026-08-24', retrievedAt: '2026-11-23',
            revisionNote: series43 ? 'Exact supplier identity, coil voltage, contact configuration and rated current. Use the model-specific datasheet for the outline.'
              : 'Exact supplier and manufacturer identity, coil voltage, contact configuration, rated current and dimensions.' },
          series45 ? { publisher: 'Finder', title: 'Series 45 datasheet · ' + relayType,
            url: 'https://cdn.findernet.com/app/uploads/S45EN.pdf',
            documentRevision: 'I-2026', retrievedAt: '2026-11-23',
            revisionNote: 'Pages 3–5 and 7 document the terminal diagram, mounting, ordering and outline.' } :
          series43 ? { publisher: 'Finder', title: 'Series 43 datasheet · ' + relayType,
            url: 'https://cdn.findernet.com/app/uploads/S43EN.pdf',
            documentRevision: 'XI-2026', retrievedAt: '2026-11-23',
            revisionNote: 'Pages 3–5 document the terminal diagram, ordering and outline. The 0300 drawing gives a 28.6 mm body length.' } :
          lowProfile ? { publisher: 'Finder', title: 'Series 41 datasheet · ' + relayType,
            url: 'https://cdn.findernet.com/app/uploads/S41EN.pdf',
            documentRevision: 'XI-2026', retrievedAt: '2026-11-23',
            revisionNote: 'Pages 3, 6 and 9 document the copper-side terminal diagram, ordering and outline.' } :
          generalPurpose ? { publisher: 'Finder', title: 'Series ' + series + ' datasheet · ' + relayType,
            url: 'https://cdn.findernet.com/app/uploads/S' + series + 'EN.pdf',
            documentRevision: series66 ? 'II-2026' : series56 ? 'X-2026' : 'IX-2026', retrievedAt: '2026-11-23',
            revisionNote: series66 ? 'Pages 3–6 and 10 document terminal designations, separate NO and NC ratings, and mounting outlines.'
              : series62 ? 'Pages 3–5, 7 and 12–13 document terminals, mounting, ordering and outline.'
              : series60 ? 'Pages 3–6 and 9 document terminals, mounting, ordering and outline.'
              : series56 ? 'Pages 3–5 and 8 document terminals, mounting, ordering and outline.'
              : 'Pages 3–5 and 7 document the pin positions, rated current, coil options, mounting and outline.' } :
          socketCommon21 ? { publisher: 'Finder', title: 'Series 40 datasheet · 40.51',
            url: 'https://cdn.findernet.com/app/uploads/S40EN.pdf',
            documentRevision: 'VIII-2026', retrievedAt: '2026-11-23',
            revisionNote: 'Pages 3–5 and 9–10 document hardware and coil options. Pages 12 and 14–16 specify the 21–12–14 socket terminal map.' } :
          bistable ? { publisher: 'Finder', title: 'Series 40 datasheet · Bistable ' + relayType,
            url: 'https://cdn.findernet.com/app/uploads/S40EN.pdf',
            documentRevision: 'VIII-2026', retrievedAt: '2026-11-23',
            revisionNote: 'Pages 3–5 and 9–10 document terminals, ordering, polarized coil and separate set/reset behavior.' } :
          industrial ? { publisher: 'Finder', title: 'Series 46 datasheet · ' + code.slice(0, 5),
            url: 'https://cdn.findernet.com/app/uploads/S46EN.pdf',
            documentRevision: 'IX-2026', retrievedAt: '2026-11-23',
            revisionNote: 'Pages 3 and 4 document the blade positions, coil ratings and ordering options.' } :
          doublePole || pairedTerminals ? { publisher: 'Finder', title: 'Series 40 datasheet · ' + relayType,
            url: 'https://cdn.findernet.com/app/uploads/S40EN.pdf',
            documentRevision: 'VIII-2026', retrievedAt: '2026-11-23',
            revisionNote: pairedTerminals
              ? 'Pages 3 and 5 document terminal wiring and order options. Pages 12 and 14–16 specify parallel socket wiring above 10 A.'
              : 'Pages ' + (pcbTenAmpRelay ? '4' : '3') + ' and 5 document the copper-side terminal diagram and ordering options.' } :
          { publisher: 'Finder', title: 'Series 40 datasheet · 40.31/40.51',
            url: 'https://cdn.findernet.com/app/uploads/S40EN.pdf',
            documentRevision: 'VII-2026', retrievedAt: '2026-11-23',
            revisionNote: 'Pages 2 and 5 document the terminal diagram and ordering options.' },
          { publisher: 'Finder', title: code + ' · Manufacturer product record',
            url: 'https://www.findernet.com/en/p/' + id,
            documentRevision: null, retrievedAt: '2026-11-23',
            revisionNote: 'Product link supplied in the manufacturer BMEcat record.' }
        ]
      });
    });
function withPanelEnvelope(definition, measurements, evidence, scope = 'Manufacturer body envelope. Installation clearances and mounting cutouts are unspecified.') {
    const dimensions = measurements
      ? Object.fromEntries(Object.entries(measurements).map(([key, value]) => [key, { value, unit: 'mm' }]))
      : definition.specifications.dimensions;
    const { width, height, depth, depthOnNS35_7_5, depthOnNS35_15 } = dimensions;
    const railDepths = depthOnNS35_7_5 ? [depthOnNS35_7_5.value, depthOnNS35_15.value] : [];
    const sources = evidence ? [...definition.sources, {
      publisher: definition.manufacturer, title: evidence[0], url: evidence[1],
      documentRevision: null, revisionNote: scope, retrievedAt: '2026-11-23'
    }] : definition.sources;
    const envelope = {
      ...terminalPanelEnvelope(definition.id, width.value, height.value, railDepths),
      ...(depth ? { depth: depth.value } : {}),
      sourceIndex: evidence ? sources.length - 1 : 0,
      scope
    };
    return deepFreeze({
      ...definition, sources, specifications: { ...definition.specifications, dimensions },
      physicalRepresentations: [envelope]
    });
  }

  function plcChannels(prefix, count, start = 0) {
    return Array.from({ length: count }, (_, index) => prefix + (index + start));
  }

  function createS7Part(orderCode, model, type, table, mechanicalWidth, connectors, channels) {
    const id = 'siemens-' + orderCode.toLowerCase();
    const family = type === 'CPU' ? 'plc-cpu' : 'plc-' + type.toLowerCase().replaceAll(' ', '-');
    const pins = [];
    const sides = [[], []];
    for (const [connector, names] of Object.entries(connectors)) {
      const side = sides[type === 'CPU' ? Number(connector !== 'X10') : Number(connector.slice(-1)) % 2];
      const x = side === sides[0] ? -118 : 118;
      if (side.length) side.push(null);
      names.forEach((name, index) => {
        if (!name) return;
        const channel = plcChannelType({ name });
        const electricalType = channel === 'DI' || channel === 'AI' ? 'input'
          : channel === 'DQ' || (channel === 'AQ' && !name.endsWith('M')) ? 'output' : 'passive';
        side.push({ id: connector.toLowerCase() + '-' + (index + 1), localNumber: connector + ':' + (index + 1),
          name, x, electricalType, connectionType: 'plug-in terminal' });
      });
    }
    sides.forEach(side => side.forEach((pin, index) => {
      if (pin) pins.push({ ...pin, y: (index - (side.length - 1) / 2) * 14 });
    }));
    const definition = {
      schemaVersion: COMPONENT_SCHEMA_VERSION, id, manufacturer: 'Siemens', manufacturerPartNumber: orderCode,
      model: 'SIMATIC S7-1200 ' + model, name: type === 'CPU' ? 'Compact PLC CPU' : type + ' module',
      category: 'Automation · Verified PLC ' + (type === 'CPU' ? 'CPU' : 'I/O'),
      family, referencePrefix: 'A', plc: { series: 'S7-1200', type, label: model },
      symbol: { id: 'plc.' + id + '.v1', view: 'schematic', unit: 'mm', width: 236,
        height: Math.max(100, Math.max(...sides.map(side => side.length)) * 14 + 24),
        pins, internalConnections: [], numberingNote: 'Connector and position numbers follow Siemens Table ' + table + '. Unassigned positions are omitted.' },
      specifications: { channels: { value: channels } },
      instanceProperties: siemensCpuDefinition.instanceProperties,
      sources: [
        { publisher: 'Siemens', title: 'SIMATIC S7-1200 System Manual V4.7 · Table ' + table,
          url: 'https://cache.industry.siemens.com/dl/files/302/109977302/att_1307432/v1/s71200_system_manual_en-US.pdf',
          documentRevision: 'V4.7 · 12/2024 · A5E02486680-AQ', revisionNote: 'Exact terminal assignment and module specification.',
          retrievedAt: '2026-11-23' }
      ]
    };
    return withPanelEnvelope(definition, { width: mechanicalWidth, height: 100, depth: 75 },
      [orderCode + ' · Siemens technical data', 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=' + orderCode]);
  }

  const cpuDcInput = ['L+ / 24 V DC', 'M / 24 V DC', 'Functional Earth', 'L+ / 24 V DC Sensor Out', 'M / 24 V DC Sensor Out', '1M'];
  const cpuAnalog = ['2M', 'AI 0', 'AI 1'];
  const dcSupply = ['L+ / 24 V DC', 'M / 24 V DC', 'Functional Earth'];
  const siemensS7Parts = [
    createS7Part('6ES7211-1AE40-0XB0', 'CPU 1211C DC/DC/DC', 'CPU', 'A-31', 90, {
      X10: [...cpuDcInput, ...plcChannels('DI a.', 6)], X11: cpuAnalog,
      X12: ['3L+', '3M', ...plcChannels('DQ a.', 4)]
    }, '6 DI · 4 DQ · 2 AI'),
    createS7Part('6ES7214-1AG40-0XB0', 'CPU 1214C DC/DC/DC', 'CPU', 'A-69', 110, {
      X10: [...cpuDcInput, ...plcChannels('DI a.', 8), ...plcChannels('DI b.', 6)], X11: cpuAnalog,
      X12: ['3L+', '3M', ...plcChannels('DQ a.', 8), ...plcChannels('DQ b.', 2)]
    }, '14 DI · 10 DQ · 2 AI'),
    createS7Part('6ES7221-1BF32-0XB0', 'SM 1221 · 8 DI', 'Digital input', 'A-113', 45, {
      X10: ['Functional Earth', null, '1M', ...plcChannels('DI a.', 4)],
      X11: [null, null, '2M', ...plcChannels('DI a.', 4, 4)]
    }, '8 DI · 24 V DC'),
    createS7Part('6ES7221-1BH32-0XB0', 'SM 1221 · 16 DI', 'Digital input', 'A-114', 45, {
      X10: [null, null, '1M', ...plcChannels('DI a.', 4)],
      X11: ['Functional Earth', null, '2M', ...plcChannels('DI a.', 4, 4)],
      X12: [null, null, '3M', ...plcChannels('DI b.', 4)],
      X13: [null, null, '4M', ...plcChannels('DI b.', 4, 4)]
    }, '16 DI · 24 V DC'),
    createS7Part('6ES7222-1HF32-0XB0', 'SM 1222 · 8 relay DQ', 'Digital output', 'A-120', 45, {
      X10: [...dcSupply, '1L', ...plcChannels('DQ a.', 3)],
      X11: [null, '2L', ...plcChannels('DQ a.', 5, 3)]
    }, '8 relay DQ'),
    createS7Part('6ES7222-1BH32-0XB0', 'SM 1222 · 16 transistor DQ', 'Digital output', 'A-126', 45, {
      X10: dcSupply.slice(0, 2).concat(null, plcChannels('DQ a.', 4)),
      X11: ['Functional Earth', null, null, ...plcChannels('DQ a.', 4, 4)],
      X12: [null, null, null, ...plcChannels('DQ b.', 4)],
      X13: [null, null, null, ...plcChannels('DQ b.', 4, 4)]
    }, '16 transistor DQ · 24 V DC'),
    createS7Part('6ES7231-5ND32-0XB0', 'SM 1231 · 4 AI, 16-bit', 'Analog input', 'A-152', 45, {
      X10: [...dcSupply, 'AI 0+', 'AI 0-', 'AI 1+', 'AI 1-'],
      X11: [null, null, null, 'AI 2+', 'AI 2-', 'AI 3+', 'AI 3-']
    }, '4 differential AI'),
    createS7Part('6ES7232-4HB32-0XB0', 'SM 1232 · 2 AQ', 'Analog output', 'A-157', 45, {
      X10: dcSupply, X11: [null, null, null, 'AQ 0M', 'AQ 0', 'AQ 1M', 'AQ 1']
    }, '2 AQ · voltage or current'),
    createS7Part('6ES7211-1HE40-0XB0', 'CPU 1211C DC/DC/Relay', 'CPU', 'A-29', 90, {
      X10: [...cpuDcInput, ...plcChannels('DI a.', 6)], X11: cpuAnalog,
      X12: ['1L', ...plcChannels('DQ a.', 4)]
    }, '6 DI · 4 relay DQ · 2 AI'),
    createS7Part('6ES7212-1HE40-0XB0', 'CPU 1212C DC/DC/Relay', 'CPU', 'A-48', 90, {
      X10: [...cpuDcInput, ...plcChannels('DI a.', 8)], X11: cpuAnalog,
      X12: ['1L', ...plcChannels('DQ a.', 4), '2L', ...plcChannels('DQ a.', 2, 4)]
    }, '8 DI · 6 relay DQ · 2 AI'),
    createS7Part('6ES7214-1HG40-0XB0', 'CPU 1214C DC/DC/Relay', 'CPU', 'A-67', 110, {
      X10: [...cpuDcInput, ...plcChannels('DI a.', 8), ...plcChannels('DI b.', 6)], X11: cpuAnalog,
      X12: ['1L', ...plcChannels('DQ a.', 5), '2L', ...plcChannels('DQ a.', 3, 5), ...plcChannels('DQ b.', 2)]
    }, '14 DI · 10 relay DQ · 2 AI')
  ];

  const breakerBody = { width: 45, height: 97, depth: 92 };
  const breakerBodyEvidence = ['SIRIUS 3RV2 circuit breakers, Figure C-5',
    'https://support.industry.siemens.com/cs/attachments/60279172/manual_SIRIUS_circuit_breaker_3RV_en-US.pdf#page=268'];
  const breakerBodyScope = 'Bare screw-terminal breaker shown in Figure C-5. Accessories and installation clearances are unspecified.';
  const festoSolenoidCoil = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'festo-4527', manufacturer: 'Festo', manufacturerPartNumber: '4527', model: 'MSFG-24/42-50/60',
    name: '24 V DC / 42 V AC pneumatic valve solenoid coil', family: 'solenoid-coil',
    referencePrefix: 'Y', category: 'Electrical · Verified pneumatic actuation',
    symbol: {
      id: 'solenoid-coil.festo.4527.v1', view: 'schematic', unit: 'mm', width: 100, height: 80,
      representation: { standard: 'IEC-style functional representation', text: 'Y', symbolType: 'solenoid coil' },
      pins: [
        { id: 'coil-1', localNumber: '1', name: 'Winding terminal 1', x: -50, y: 0, electricalType: 'passive', connectionType: 'plug' },
        { id: 'coil-2', localNumber: '2', name: 'Winding terminal 2', x: 50, y: 0, electricalType: 'passive', connectionType: 'plug' },
        { id: 'earth', localNumber: 'PE', name: 'Protective earth', x: 0, y: 40, electricalType: 'passive', connectionType: 'plug' }
      ],
      geometry: [
        { kind: 'line', x: -50, y: 0, x2: -22, y2: 0 }, { kind: 'line', x: 22, y: 0, x2: 50, y2: 0 },
        { kind: 'rect', x: -22, y: -12, x2: 22, y2: 12 }, { kind: 'line', x: -22, y: 12, x2: -8, y2: -12 },
        { kind: 'line', x: 0, y: 12, x2: 0, y2: 40 }
      ],
      internalConnections: [],
      numberingNote: 'Terminal numbers and PE follow the matching MSSD-F plug socket diagram.'
    },
    electricalFunctions: { simulationNote: 'The winding terminals and PE are separate nets. Valve motion and coil current are outside this symbol model.' },
    specifications: {
      ratedSupplyVoltageDC: { value: 24, unit: 'V DC' }, ratedSupplyVoltageAC: { value: 42, unit: 'V AC' },
      dcWindingPower: { value: 4.5, unit: 'W' }, dutyCycle: { value: 100, unit: '%' }
    },
    instanceProperties: {
      marking: { type: 'string', default: '', maximumLength: 40 },
      comment: { type: 'string', default: '', maximumLength: 160 }
    },
    sources: [
      { publisher: 'Festo', title: 'MSFG-24/42-50/60 solenoid coil datasheet', url: 'https://ftp.festo.com/Public/PNEUMATIC/SOFTWARE_SERVICE/Datasheet/EN_GB/4527.pdf',
        documentRevision: null, retrievedAt: '2026-11-29', revisionNote: 'Documents the coil rating and the MSSD-F connection pattern.' },
      { publisher: 'Festo', title: 'MSSD-F plug socket datasheet', url: 'https://ftp.festo.com/Public/PNEUMATIC/SOFTWARE_SERVICE/Datasheet/EN_GB/34431.pdf',
        documentRevision: null, retrievedAt: '2026-11-29', revisionNote: 'Identifies the numbered winding contacts and protective earth.' }
    ]
  });
  const vishayRectifier = deepFreeze({
    schemaVersion: COMPONENT_SCHEMA_VERSION,
    id: 'vishay-1n4007-e3-54', manufacturer: 'Vishay', manufacturerPartNumber: '1N4007-E3/54', model: '1N4007',
    name: 'Axial silicon rectifier', family: 'rectifier-diode', referencePrefix: 'V',
    category: 'Electrical · Verified semiconductors', aliases: ['flyback diode', 'DO-41'],
    symbol: {
      id: 'rectifier.vishay.1n4007.v1', view: 'schematic', unit: 'mm', width: 100, height: 40,
      representation: { standard: 'IEC-style functional representation', text: 'V', symbolType: 'rectifier diode' },
      pins: [
        { id: 'anode', localNumber: 'A', name: 'Anode', x: -50, y: 0, electricalType: 'passive', connectionType: 'axial lead' },
        { id: 'cathode', localNumber: 'K', name: 'Cathode (banded lead)', x: 50, y: 0, electricalType: 'passive', connectionType: 'axial lead' }
      ],
      geometry: [
        { kind: 'line', x: -50, y: 0, x2: -15, y2: 0 }, { kind: 'line', x: -15, y: -12, x2: -15, y2: 12 },
        { kind: 'line', x: -15, y: -12, x2: 12, y2: 0 }, { kind: 'line', x: -15, y: 12, x2: 12, y2: 0 },
        { kind: 'line', x: 12, y: -12, x2: 12, y2: 12 }, { kind: 'line', x: 12, y: 0, x2: 50, y2: 0 }
      ],
      internalConnections: [], numberingNote: 'A and K are functional labels. The band identifies K.'
    },
    electricalFunctions: { simulationNote: 'Anode and cathode retain distinct DC nets. The topology model does not calculate transient conduction.' },
    specifications: {
      repetitivePeakReverseVoltage: { value: 1000, unit: 'V' }, averageForwardCurrent: { value: 1, unit: 'A' },
      package: { value: 'DO-41 (DO-204AL)', unit: '' }
    },
    instanceProperties: { marking: { type: 'string', default: '', maximumLength: 40 } },
    sources: [{ publisher: 'Vishay', title: '1N4001–1N4007 general purpose plastic rectifier', url: 'https://www.vishay.com/docs/88503/1n4001.pdf',
      documentRevision: null, retrievedAt: '2026-11-29', revisionNote: '1N4007 ratings, E3/54 ordering option, package and band polarity.' }]
  });
  const catalogPanelParts = [
    festoSolenoidCoil,
    vishayRectifier,
    withPanelEnvelope(terminalDefinition),
    withPanelEnvelope(relayDefinition),
    withPanelEnvelope(contactorDefinition),
    withPanelEnvelope(siemensPowerContactorDefinition, { width: 45, height: 102, depth: 107 }),
    withPanelEnvelope(siemensOverloadRelayDefinition, { width: 45, height: 85, depth: 85 },
      ['3RU2126-4AB0 product dimensions', 'https://simplicityhub.siemens.com/th/en/products/generic-overload-relay-1116-a-thermal-for-motor-protection-size-s0-class-10-prod0000110831']),
    withPanelEnvelope(siemensStarDeltaTimerDefinition, { width: 22.5, height: 100, depth: 90 }),
    withPanelEnvelope(schneiderStartPushButtonDefinition),
    withPanelEnvelope(schneiderStopPushButtonDefinition),
    withPanelEnvelope(schneiderPilotLightDefinition, { width: 30, height: 42, depth: 54 }),
    withPanelEnvelope(motorProtectionBreakerDefinition, breakerBody, breakerBodyEvidence, breakerBodyScope),
    withPanelEnvelope(lowRangeMotorProtectionBreakerDefinition, breakerBody, breakerBodyEvidence, breakerBodyScope),
    withPanelEnvelope(starDeltaMotorProtectionBreakerDefinition, breakerBody, breakerBodyEvidence, breakerBodyScope),
    withPanelEnvelope(motorStarterDefinition, { width: 22.5, height: 100, depth: 141.6 },
      ['3RM1201-1AA04 technical data', 'https://support.industry.siemens.com/teddatasheet/?caller=SIOS&format=pdf&language=en&mlfbs=3RM12011AA04']),
    withPanelEnvelope(siemensCpuDefinition, { width: 90, height: 100, depth: 75 }),
    withPanelEnvelope(ifmInductiveSensorDefinition, { width: 12, height: 45, depth: 12 }, null,
      'Longitudinal outline of the M12 threaded housing. Removable locknuts and mating connector are outside this envelope.'),
    withPanelEnvelope(ifmPressureSensorDefinition, { width: 34, height: 90.7, depth: 34 }, null,
      'Longitudinal outline of the pressure sensor housing. Mating fittings and installation clearances are unspecified.'),
    withPanelEnvelope(siemensSitopPsuDefinition, { width: 45, height: 80, depth: 100 },
      ['SITOP PSU100C 60 W and 100 W operating instructions, A5E41553504-1-XA',
        'https://cache.industry.siemens.com/dl/files/785/55017785/att_919303/v1/A5E41553504-1-XA_OP-INST_SITOP-PSU100C-60W-100W_2017-05-09.pdf?download=true']),
    withPanelEnvelope(phoenixProtectiveEarthTerminalDefinition, {
      width: 12.2, height: 75.4, depthOnNS35_7_5: 52.6, depthOnNS35_15: 60.1
    }),
    withPanelEnvelope(pt25ProtectiveEarthTerminal)
  ];


  const COMPONENTS = Object.freeze({ [terminalDefinition.id]: terminalDefinition, [pt25Terminal.id]: pt25Terminal, ...Object.fromEntries(pt25ColorVariants.concat(ptPowerTerminals, ptQuattroTerminals, ptTwinTerminals).map(part => [part.id, part])), [pttb25Terminal.id]: pttb25Terminal, ...Object.fromEntries(pttbTerminals.concat(tripleLevelTerminals, screwAndSpringTerminals, ukTerminals, screwAndSpringMultiConductorTerminals).map(part => [part.id, part])), [pt25DisconnectTerminal.id]: pt25DisconnectTerminal, [relayDefinition.id]: relayDefinition, [contactorDefinition.id]: contactorDefinition, [siemensPowerContactorDefinition.id]: siemensPowerContactorDefinition, [siemensOverloadRelayDefinition.id]: siemensOverloadRelayDefinition, [siemensStarDeltaTimerDefinition.id]: siemensStarDeltaTimerDefinition, [schneiderStartPushButtonDefinition.id]: schneiderStartPushButtonDefinition, [schneiderStopPushButtonDefinition.id]: schneiderStopPushButtonDefinition, [schneiderPilotLightDefinition.id]: schneiderPilotLightDefinition, [motorProtectionBreakerDefinition.id]: motorProtectionBreakerDefinition, [lowRangeMotorProtectionBreakerDefinition.id]: lowRangeMotorProtectionBreakerDefinition, [starDeltaMotorProtectionBreakerDefinition.id]: starDeltaMotorProtectionBreakerDefinition, [motorStarterDefinition.id]: motorStarterDefinition, [motorDefinition.id]: motorDefinition, [sewStarDeltaMotorDefinition.id]: sewStarDeltaMotorDefinition, [siemensCpuDefinition.id]: siemensCpuDefinition, [ifmInductiveSensorDefinition.id]: ifmInductiveSensorDefinition, [ifmPressureSensorDefinition.id]: ifmPressureSensorDefinition, [siemensSitopPsuDefinition.id]: siemensSitopPsuDefinition, [phoenixProtectiveEarthTerminalDefinition.id]: phoenixProtectiveEarthTerminalDefinition, [pt25ProtectiveEarthTerminal.id]: pt25ProtectiveEarthTerminal, ...Object.fromEntries(protectiveEarthVariants.concat(weidmullerFeedThroughTerminals, finderRelays, etiEtimatBreakers, etiMoldedCaseBreakers, etiSinglePhaseTransformers, etiCamSwitches, etiFuseLinks, etiMediumVoltageFuseLinks, etiBottleFuseLinks, etiEfhDcFuseHolders, etiLpcCapacitors, etiNhFuseBases, etiKzsBreakers, etiEfiBreakers, etiSurgeProtectors, etiModularSurgeProtectors, etiOverheadSurgeProtectors, etiMotorContactors, etiModularContactors, finderModularContactors, finderStepRelays, finderInterfaceModules, etiUltraQuickFuses, etiGreenProtectNhFuseLinks, etiGreenProtectCartridges, siemensS7Parts).map(part => [part.id, part])), ...Object.fromEntries(catalogPanelParts.map(part => [part.id, part])) });

  function reorderObject(objects,id,direction) {
    if (!Array.isArray(objects) || (direction !== 1 && direction !== -1)) return false;
    const index = objects.findIndex(function (object) { return object && object.id === id; });
    const target = index + direction;
    if (index < 0 || target < 0 || target >= objects.length) return false;
    const moved = objects.splice(index, 1)[0];
    objects.splice(target, 0, moved);
    return true;
  }

  function resizeGraphicObject(object, corner, point) {
    if (!object || !['rect', 'ellipse', 'triangle', 'circle'].includes(object.kind) ||
        !['nw', 'ne', 'sw', 'se'].includes(corner) || !point ||
        !finite(point.x) || !finite(point.y) ||
        !finite(object.x) || !finite(object.y) || !finite(object.x2) || !finite(object.y2)) return false;
    const minimum = 8; // 2 mm in the workspace's 4 SVG units per mm.
    if (object.kind === 'circle') {
      const radius = Math.hypot(point.x - object.x, point.y - object.y) / Math.SQRT2;
      if (radius < minimum) return false;
      object.x2 = object.x + radius;
      object.y2 = object.y;
      if (Object.prototype.hasOwnProperty.call(object, 'x1')) {
        object.x1 = object.x;
        object.y1 = object.y;
      }
      return true;
    }
    const left = Math.min(object.x, object.x2);
    const right = Math.max(object.x, object.x2);
    const top = Math.min(object.y, object.y2);
    const bottom = Math.max(object.y, object.y2);
    const fixedX = corner.endsWith('w') ? right : left;
    const fixedY = corner.startsWith('n') ? bottom : top;
    const nextLeft = Math.min(point.x, fixedX);
    const nextRight = Math.max(point.x, fixedX);
    const nextTop = Math.min(point.y, fixedY);
    const nextBottom = Math.max(point.y, fixedY);
    if (nextRight - nextLeft < minimum || nextBottom - nextTop < minimum) return false;
    object.x = nextLeft;
    object.y = nextTop;
    object.x2 = nextRight;
    object.y2 = nextBottom;
    if (Object.prototype.hasOwnProperty.call(object, 'x1')) {
      object.x1 = nextLeft;
      object.y1 = nextTop;
    }
    return true;
  }

  function customSymbolDefinition(symbol) {
    if (!symbol || typeof symbol.id !== 'string' || !/^user-symbol-[a-z0-9-]+$/i.test(symbol.id)
      || typeof symbol.name !== 'string' || !symbol.name.trim() || symbol.name.length > 80
      || !Array.isArray(symbol.geometry) || !symbol.geometry.length || symbol.geometry.length > 500
      || !symbol.geometry.every(shape => shape && ['line', 'rect', 'circle'].includes(shape.kind) && [shape.x, shape.y, shape.x2, shape.y2].every(finite))
      || !Array.isArray(symbol.pins) || !symbol.pins.length || symbol.pins.length > 100
      || !symbol.pins.every(pin => pin && typeof pin.number === 'string' && /^[a-z0-9:/._-]{1,24}$/i.test(pin.number) && finite(pin.x) && finite(pin.y))
      || new Set(symbol.pins.map(pin => pin.number)).size !== symbol.pins.length) return null;
    const points = symbol.geometry.flatMap(shape => [{ x: shape.x, y: shape.y }, { x: shape.x2, y: shape.y2 }]).concat(symbol.pins);
    return {
      id: symbol.id, name: symbol.name, model: symbol.name, manufacturer: '', manufacturerPartNumber: '',
      family: 'user-authored', category: 'Project symbols', referencePrefix: 'X', instanceProperties: {}, sources: [],
      symbol: { internalConnections: [], width: Math.max(...points.map(point => point.x)) - Math.min(...points.map(point => point.x)),
        height: Math.max(...points.map(point => point.y)) - Math.min(...points.map(point => point.y)),
        pins: symbol.pins.map(pin => ({ id: 'terminal-' + pin.number, localNumber: pin.number, name: 'Terminal ' + pin.number,
          electricalType: 'passive', x: pin.x, y: pin.y })) }
    };
  }

  function component(id, customSymbol) {
    return Object.hasOwn(COMPONENTS, id) ? COMPONENTS[id] : customSymbol?.id === id ? customSymbolDefinition(customSymbol) : null;
  }
  function isTerminalDefinition(definition) {
    return ['feedthrough-terminal', 'protective-earth-terminal', 'disconnect-terminal'].includes(definition?.family);
  }

  function selectedStepConnections(definition, instance) {
    const step = Number(instance.properties?.switchingStep ?? 1);
    return definition.electricalFunctions.switchingSequence?.[step - 1] ?? [];
  }

  function coilAndContactGeometry(instance, definition = component(instance.componentId)) {
    const pins = new Map(definition.symbol.pins.map(pin => [pin.id, pin]));
    const { coilTerminals, contactPoles, switchingSequence } = definition.electricalFunctions;
    const [a1, a2] = coilTerminals.map(id => pins.get(id));
    const x = a1.x;
    const segments = [
      [x, a1.y, x, -8], [x, 8, x, a2.y],
      [x-8, -8, x+8, -8], [x+8, -8, x+8, 8], [x+8, 8, x-8, 8], [x-8, 8, x-8, -8]
    ];
    const circles = [];
    const closedTerminals = new Set(selectedStepConnections(definition, instance).map(([terminal]) => terminal));
    for (const pole of contactPoles) {
      const [top, bottom] = pole.terminals.map(id => pins.get(id));
      const closed = switchingSequence ? closedTerminals.has(top.id) : pole.normallyClosed;
      segments.push([top.x, top.y, top.x, -9], [bottom.x, 12, bottom.x, bottom.y]);
      if (closed) {
        segments.push([top.x, -9, top.x+5, -9], [bottom.x, 12, top.x+5, -9]);
        if (pole.mirror) circles.push([top.x+5, -9, 2.6]);
      } else {
        segments.push([bottom.x, 12, bottom.x-7, -5]);
      }
    }
    return { segments, circles };
  }

  function camSwitchGeometry(instance, definition = component(instance.componentId)) {
    const closed = new Set(selectedStepConnections(definition, instance).map(([, lower]) => lower));
    const pins = new Map(definition.symbol.pins.map(pin => [pin.id, pin]));
    const segments = [], circles = [];
    for (const pin of pins.values()) {
      const jointY = Math.sign(pin.y) * 8;
      segments.push([pin.x, pin.y, pin.x, jointY]);
      circles.push([pin.x, jointY, 1.25]);
      if (pin.y > 0) segments.push([pin.x, jointY, pin.x + (closed.has(pin.id) ? 0 : 8), -8]);
    }
    for (const [from, to] of definition.symbol.internalConnections) {
      const left = pins.get(from).x, right = pins.get(to).x;
      segments.push([left, 24, right, 24]);
      circles.push([left, 24, 1.25], [right, 24, 1.25]);
    }
    return { segments, circles };
  }

  function etimatBreakerGeometry(instance, definition = component(instance.componentId)) {
    const segments = [], circles = [];
    const closed = selectedStepConnections(definition, instance).length > 0;
    const pins = new Map(definition.symbol.pins.map(pin => [pin.id, pin]));
    for (const pair of definition.electricalFunctions.switchedPolePairs) {
      const [top, bottom] = pair.map(id => pins.get(id));
      segments.push([top.x, top.y, top.x, -12], [bottom.x, 12, bottom.x, bottom.y],
        [bottom.x, 12, bottom.x + (closed ? 0 : 9), closed ? -12 : -7]);
      circles.push([top.x, top.y, 2.6], [bottom.x, bottom.y, 2.6], [top.x, -12, 2], [bottom.x, 12, 2]);
    }
    const functionalEarth = pins.get('lead-FE-white');
    if (functionalEarth) {
      const neutral = pins.get('terminal-N-upper'), lead = pins.get('lead-N-blue');
      const x = functionalEarth.x;
      segments.push([neutral.x, neutral.y, lead.x, lead.y], [x, 7, x, functionalEarth.y],
        [x-8,-7,x+8,-7], [x+8,-7,x+8,7], [x+8,7,x-8,7], [x-8,7,x-8,-7]);
      for (const pin of [neutral, lead, functionalEarth]) circles.push([pin.x, pin.y, 2.6]);
    }
    return { segments, circles };
  }

  function deltaCapacitorGeometry(definition) {
    const vertices = [[0, -21], [-29, 15], [29, 15]];
    const segments = definition.symbol.pins.slice(0, 3).map((pin, index) =>
      [pin.x, pin.y, ...vertices[index]]);
    for (let index = 0; index < vertices.length; index += 1) {
      const [fromX, fromY] = vertices[index];
      const [toX, toY] = vertices[(index + 1) % vertices.length];
      const length = Math.hypot(toX - fromX, toY - fromY);
      const ux = (toX - fromX) / length, uy = (toY - fromY) / length;
      const middleX = (fromX + toX) / 2, middleY = (fromY + toY) / 2;
      const plate = (offset) => {
        const x = middleX + offset * ux, y = middleY + offset * uy;
        segments.push([x - uy * 6, y + ux * 6, x + uy * 6, y - ux * 6]);
        return [x, y];
      };
      segments.push([fromX, fromY, ...plate(-3)], [...plate(3), toX, toY]);
    }
    const earth = definition.symbol.pins.find(pin => pin.id === definition.electricalFunctions.caseEarthTerminal);
    segments.push([earth.x, earth.y, 0, 30], [-12, 30, 12, 30]);
    return { segments, circles: vertices.map(([x, y]) => [x, y, 1.5]) };
  }

  function transformerGeometry(definition) {
    const { primaryWinding, secondaryWindings } = definition.electricalFunctions;
    const pins = new Map(definition.symbol.pins.map(pin => [pin.id, pin]));
    const segments = [[-42, -2, 42, -2], [-42, 2, 42, 2]];
    const appendWinding = (terminals, baseline, direction) => {
      const windingPins = terminals.map(id => pins.get(id));
      for (const pin of windingPins) segments.push([pin.x, pin.y, pin.x, baseline]);
      for (let index = 1; index < windingPins.length; index++) {
        const start = windingPins[index - 1].x;
        const end = windingPins[index].x;
        const loops = Math.max(2, Math.round((end - start) / 10));
        const steps = loops * 6;
        let x = start, y = baseline;
        for (let step = 1; step <= steps; step++) {
          const nextX = start + (end - start) * step / steps;
          const nextY = baseline + direction * 5 * Math.sin(Math.PI * (step % 6) / 6);
          segments.push([x, y, nextX, nextY]);
          x = nextX;
          y = nextY;
        }
      }
    };
    appendWinding(primaryWinding, -13, 1);
    for (const winding of secondaryWindings) appendWinding(winding, 13, -1);
    return { segments, circles: definition.symbol.pins.map(({ x, y }) => [x, y, 2.6]) };
  }

  function modularSurgeGeometry(definition) {
    const { pins, internalConnections } = definition.symbol;
    const { surgeBranches, remoteChangeover } = definition.electricalFunctions;
    const segments = [];
    const circles = pins.map(({ x, y }) => [x, y, 2.6]);
    const pinsById = new Map(pins.map(pin => [pin.id, pin]));
    const groups = new Map(pins.map(pin => [pin.id, [pin]]));
    for (const bus of internalConnections) {
      const members = bus.map(id => pinsById.get(id));
      for (const pin of members) groups.set(pin.id, members);
    }
    const centers = new Map();
    for (const members of new Set(groups.values())) {
      const { y } = members[0];
      if (Math.abs(y) !== 56) continue;
      const x = members.reduce((sum, pin) => sum + pin.x, 0) / members.length;
      const rail = y < 0 ? -44 : 38;
      for (const pin of members) {
        centers.set(pin.id, x);
        segments.push([pin.x, y, pin.x, rail]);
      }
      if (y < 0 && members.length > 1) segments.push([members[0].x, rail, members.at(-1).x, rail]);
    }
    const rectangle = (left, top, right, bottom) => {
      segments.push([left, top, right, top], [right, top, right, bottom],
        [right, bottom, left, bottom], [left, bottom, left, top]);
    };
    const mov = (x, y, width = 4) => {
      rectangle(x - width, y - 6, x + width, y + 6);
      segments.push([x - width - 2, y + 7, x + width + 2, y - 7]);
    };
    const returnBuses = new Map();
    for (const { from, to, technology } of surgeBranches) {
      const x = centers.get(from);
      const stack = {
        MOV: ['mov'], 'Gas discharge tube': ['gas'], 'Fused MOV': ['fuse', 'mov'],
        'GDT and MOV in series': ['gas', 'mov'], 'GDT and parallel MOVs in series': ['gas', 'parallel']
      }[technology];
      const returnY = pinsById.get(to).y < 0 ? 18 : 38;
      let currentY = -44;
      stack.forEach((element, index) => {
        const y = stack.length === 1 ? -14 : -27 + index * 22;
        const halfHeight = element === 'parallel' ? 9 : 6;
        segments.push([x, currentY, x, y - halfHeight]);
        if (element === 'gas') {
          circles.push([x, y, 6]);
          segments.push([x - 3, y - 2, x + 3, y - 2], [x - 3, y + 2, x + 3, y + 2]);
        } else if (element === 'fuse') {
          rectangle(x - 3, y - 6, x + 3, y + 6);
          segments.push([x, y - 6, x, y + 6]);
        } else if (element === 'parallel') {
          for (const side of [x - 6, x + 6]) {
            mov(side, y, 3);
            segments.push([x, y - 9, side, y - 9], [side, y - 9, side, y - 6],
              [side, y + 6, side, y + 9], [side, y + 9, x, y + 9]);
          }
        } else {
          mov(x, y);
        }
        currentY = y + halfHeight;
      });
      segments.push([x, currentY, x, returnY]);
      if (!returnBuses.has(to)) returnBuses.set(to, []);
      returnBuses.get(to).push(x);
    }
    for (const [to, xs] of returnBuses) {
      const x = centers.get(to);
      if (pinsById.get(to).y < 0) {
        const bend = x - 16;
        segments.push([Math.min(...xs), 18, bend, 18], [bend, 18, bend, -44], [bend, -44, x, -44]);
      } else {
        const terminals = groups.get(to).map(pin => pin.x);
        segments.push([Math.min(...terminals, ...xs), 38, Math.max(...terminals, ...xs), 38]);
      }
    }
    if (remoteChangeover) {
      const { x, y } = pinsById.get(remoteChangeover.common);
      const nc = pinsById.get(remoteChangeover.normallyClosed);
      const no = pinsById.get(remoteChangeover.normallyOpen);
      segments.push([x, y, x - 10, y], [x - 10, y, x - 20, nc.y],
        [x - 20, nc.y, x, nc.y], [x - 20, no.y, x, no.y]);
    }
    return { segments: segments.filter(([x, y, x2, y2]) => x !== x2 || y !== y2), circles };
  }

  function overheadSurgeArresterGeometry(definition) {
    const segments = [
      [0, -42, 0, -24], [0, -10, 0, 42], [-4, -24, 4, -24], [4, -24, 4, -10],
      [4, -10, -4, -10], [-4, -10, -4, -24], [-7, -10, 7, -24]
    ];
    if (definition.specifications.localDisconnector.value) {
      segments.push([-3, -36, 3, -36], [3, -36, 3, -28], [3, -28, -3, -28], [-3, -28, -3, -36]);
    }
    return { segments, circles: [[0, -42, 2.6], [0, 42, 2.6]] };
  }

  function moldedCaseBreakerGeometry(definition) {
    const segments = [];
    const circles = [];
    for (let index = 0; index < definition.symbol.pins.length; index += 2) {
      const [line, load] = definition.symbol.pins.slice(index, index + 2);
      const x = line.x;
      segments.push([x, line.y, x, -12], [x, 12, x, load.y], [x, 12, x + 9, -7]);
      circles.push([x, line.y, 2.6], [x, load.y, 2.6], [x, -12, 2], [x, 12, 2]);
    }
    const first = definition.symbol.pins[0].x;
    const last = definition.symbol.pins.at(-1).x;
    for (let x = first + 10; x < last + 10; x += 6) segments.push([x, 0, x + 3, 0]);
    return { segments, circles };
  }

  function nhFuseBaseGeometry(definition) {
    const pins = new Map(definition.symbol.pins.map(pin => [pin.id, pin]));
    const segments = [], circles = [];
    for (const socket of definition.electricalFunctions.fuseSockets) {
      const x = socket.x;
      segments.push([x - 8, -12, x + 8, -12], [x + 8, -12, x + 8, 12],
        [x + 8, 12, x - 8, 12], [x - 8, 12, x - 8, -12]);
      for (const side of [socket.sideA, socket.sideB]) {
        const direction = Math.sign(pins.get(side[0]).y);
        const contactY = direction * 9;
        circles.push([x, contactY, 1.8]);
        segments.push([x, direction * 23, x, contactY + direction * 1.8]);
        for (const id of side) {
          const pin = pins.get(id);
          segments.push([pin.x, pin.y, pin.x, direction * 23]);
          if (pin.x !== x) segments.push([pin.x, direction * 23, x, direction * 23]);
        }
        if (side.length > 1) circles.push([x, direction * 23, 1.4]);
      }
    }
    return { segments, circles };
  }

  function fuseLinkGeometry(instance, definition) {
    const segments = [[-36, 0, 36, 0], [-15, -6, 15, -6], [15, -6, 15, 6], [15, 6, -15, 6], [-15, 6, -15, -6]];
    const circles = [[-36, 0, 2.6], [36, 0, 2.6]];
    const indicator = definition?.electricalFunctions?.indicatorContacts;
    if (indicator) {
      const [c, nc, no] = [indicator.common, indicator.normallyClosed, indicator.normallyOpen].map(id =>
        definition.symbol.pins.find(pin => pin.id === id));
      const closedId = selectedStepConnections(definition, instance)[0]?.[1] ?? nc.id;
      const closed = closedId === nc.id ? nc : no;
      segments.push([c.x, c.y, c.x, 22], [nc.x, nc.y, nc.x, 16], [no.x, no.y, no.x, 16],
        [c.x, 22, closed.x, 16]);
      circles.push([nc.x, 16, 1.6], [no.x, 16, 1.6]);
    }
    return { segments, circles };
  }

  function disconnectTerminalGeometry(instance) {
    return {
      segments: [[-35, 0, -12, 0], [12, 0, 35, 0], [-12, 0, 12, instance.properties?.knifePosition === 'closed' ? 0 : -11]],
      circles: [[-35, 0, 3], [35, 0, 3], [-12, 0, 2], [12, 0, 2]]
    };
  }
  function plcChannelType(pin) {
    return /^(DI|DQ|AI|AQ) /.exec(pin.name)?.[1];
  }
  function normalizeCatalogText(value) {
    return String(value).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  const catalogIndex = Object.values(COMPONENTS).map(function (def) {
    const item = { id: def.id, componentId: def.id, name: def.model + ' · ' + def.manufacturerPartNumber,
      category: def.category, family: def.family, tag: def.referencePrefix || 'X',
      ...(def.plc ? { manufacturer: def.manufacturer, series: def.plc.series, plcType: def.plc.type } : {}) };
    const fields = [def.id, def.name, def.model, def.manufacturerPartNumber, def.manufacturer,
      def.category, def.family, def.plc?.type || '', ...(def.aliases || [])].map(normalizeCatalogText);
    return { item, fields };
  });
  const catalogItemsById = new Map(catalogIndex.map(({ item }) => [item.id, item]));
  function catalogItem(id) {
    const item = catalogItemsById.get(id);
    return item ? { ...item } : null;
  }
  function catalog(query = '') {
    const terms = String(query).trim().split(/\s+/).map(normalizeCatalogText).filter(Boolean);
    return catalogIndex.filter(entry => terms.every(term => entry.fields.some(field => field.includes(term))))
      .map(entry => ({ ...entry.item }));
  }
  function createPanelEnvelope(componentId, id, x, y) {
    const part = component(componentId);
    const envelope = part?.physicalRepresentations?.find(view => view.view === 'panel-front-envelope');
    if (!envelope || typeof id !== 'string' || !id.trim() || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return {
      id,
      kind: 'rect',
      x,
      y,
      x1: x,
      y1: y,
      x2: x + envelope.width,
      y2: y + envelope.height,
      manufacturerPartNumber: part.manufacturerPartNumber,
      physicalRepresentationId: envelope.id
    };
  }

  function createInstance(componentId, x, y, ref, customSymbol) {
    const def = component(componentId, customSymbol);
    if (!def) throw new Error('Unknown verified component: ' + componentId);
    if (!finite(x) || !finite(y)) throw new TypeError('Component coordinates must be finite numbers.');
    const properties = {};
    Object.keys(def.instanceProperties).forEach(function (name) {
      properties[name] = def.instanceProperties[name].default;
    });
    return {
      schemaVersion: COMPONENT_SCHEMA_VERSION,
      kind: 'component-instance',
      id: 'cmp-' + (root.crypto && typeof root.crypto.randomUUID === 'function'
        ? root.crypto.randomUUID()
        : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 11)),
      componentId: componentId,
      ref: typeof ref === 'string' && ref.trim() ? ref.trim().slice(0, 32) : (def.referencePrefix || 'X') + '1',
      x: x,
      y: y,
      rotation: 0,
      ...(def.family === 'user-authored' ? { customSymbol: clone(customSymbol) } : {}),
      properties: properties
    };
  }
  function validateInstance(instance) {
    const errors = [];
    if (!instance || typeof instance !== 'object') return { valid: false, errors: ['Component instance must be an object.'] };
    const def = component(instance.componentId, instance.customSymbol);
    if (instance.kind !== 'component-instance') errors.push('Object is not a component instance.');
    if (instance.schemaVersion !== COMPONENT_SCHEMA_VERSION) errors.push('Unsupported component schema version.');
    if (!def) errors.push('Component ID has no verified definition.');
    if (!finite(instance.x) || !finite(instance.y)) errors.push('Component position is invalid.');
    if (instance.symbolScale !== undefined && (!finite(instance.symbolScale) || instance.symbolScale < 0.25 || instance.symbolScale > MAX_SYMBOL_SCALE)) {
      errors.push('Component symbol scale must be between 0.25 and ' + MAX_SYMBOL_SCALE + '.');
    }
    if (instance.pinGridInterval !== undefined && (!finite(instance.pinGridInterval) || instance.pinGridInterval <= EPSILON)) {
      errors.push('Component pin grid interval must be a positive drawing distance.');
    }
    if (instance.mirrorX !== undefined && typeof instance.mirrorX !== 'boolean') errors.push('Component mirror must be a boolean.');
    if (instance.plcScenario !== undefined && !validPlcScenario(def, instance.plcScenario)) {
      errors.push('Saved PLC test scenario is invalid.');
    }
    if (![0, 90, 180, 270].includes(instance.rotation)) errors.push('Component rotation must be 0, 90, 180, or 270 degrees.');
    if (typeof instance.id !== 'string' || !instance.id || instance.id.length > 100) errors.push('Component instance ID is invalid.');
    if (typeof instance.ref !== 'string' || !instance.ref.trim() || instance.ref.length > 32) errors.push('Component reference is invalid.');
    if (!instance.properties || typeof instance.properties !== 'object' || Array.isArray(instance.properties)) errors.push('Component instance properties are missing.');
    if (def && instance.properties && typeof instance.properties === 'object' && !Array.isArray(instance.properties)) {
      Object.keys(def.instanceProperties).forEach(function (name) {
        const value = instance.properties[name];
        const rule = def.instanceProperties[name];
        const invalidNumber = rule.type === 'number' && value !== undefined && value !== null &&
          (!finite(value) || value < rule.minimum || value > rule.maximum);
        const invalidString = rule.type === 'string' && value !== undefined &&
          (typeof value !== 'string' || value.length > rule.maximumLength);
        const invalidChoice = rule.type === 'choice' && value !== undefined &&
          (typeof value !== 'string' || !Object.hasOwn(rule.choices, value));
        if (invalidNumber || invalidString || invalidChoice) {
          errors.push('Component property "' + name + '" is invalid.');
        }
      });
      Object.keys(instance.properties).forEach(function (name) {
        if (!Object.prototype.hasOwnProperty.call(def.instanceProperties, name)) errors.push('Unknown editable component property "' + name + '".');
      });
    }
    return { valid: errors.length === 0, errors: errors, definition: def };
  }

  function validPlcScenario(definition, scenario) {
    if (definition?.id !== 'siemens-6es7212-1ae40-0xb0' || !scenario || typeof scenario !== 'object') return false;
    const { output, input, secondInput, operator, durationMs, scanMs, delayMs, secondDurationMs, seriesResistanceOhms,
      inputSource, secondInputSource, inputSourceInstanceId, secondInputSourceInstanceId } = scenario;
    const channel = (terminal, type) => definition.symbol.pins.some(pin => pin.localNumber === terminal && plcChannelType(pin) === type);
    return channel(output, 'DQ') && (input === '' || channel(input, 'DI'))
      && (secondInput === '' || input !== '' && secondInput !== input && channel(secondInput, 'DI'))
      && ['and', 'or'].includes(operator) && [durationMs, scanMs, secondDurationMs].every(value => finite(value) && value > 0)
      && finite(delayMs) && delayMs >= 0
      && (inputSource === undefined || inputSource === '' || input !== '' && Boolean(plcFieldTerminal(inputSource)))
      && (secondInputSource === undefined || secondInputSource === '' || secondInput !== '' && Boolean(plcFieldTerminal(secondInputSource)))
      && [[inputSource,inputSourceInstanceId],[secondInputSource,secondInputSourceInstanceId]].every(([source,id]) =>
        id === undefined || Boolean(source) && typeof id === 'string' && id.length > 0 && id.length <= 100)
      && (seriesResistanceOhms === null || finite(seriesResistanceOhms) && seriesResistanceOhms >= 0);
  }
  function plcFieldTerminal(source) {
    return typeof source === 'string' ? /^(.{1,32}):([^:\s]{1,32})$/.exec(source) : null;
  }

  function moveInstance(instance, x, y) {
    const result = validateInstance(instance);
    if (!result.valid) throw new Error(result.errors.join(' '));
    if (!finite(x) || !finite(y)) throw new TypeError('Component coordinates must be finite numbers.');
    instance.x = x;
    instance.y = y;
    return instance;
  }
  function rotateInstance(instance, degrees) {
    const result = validateInstance(instance);
    if (!result.valid) throw new Error(result.errors.join(' '));
    if (!finite(degrees) || degrees % 90 !== 0) throw new TypeError('Component rotation must use 90-degree increments.');
    const next = ((instance.rotation + degrees) % 360 + 360) % 360;
    if (![0, 90, 180, 270].includes(next)) throw new TypeError('Component rotation must be 0, 90, 180, or 270 degrees.');
    instance.rotation = next;
    return instance;
  }
  function worldPins(instance) {
    const result = validateInstance(instance);
    if (!result.valid) return [];
    const angle = instance.rotation * Math.PI / 180;
    const scale = instance.symbolScale ?? 1;
    const cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale;
    const mirror = instance.mirrorX ? -1 : 1;
    return componentTerminalLayout(instance, result.definition.symbol).map(function ({pin, x, y}) {
      return {
        id: pin.id,
        number: pin.localNumber,
        name: pin.name,
        electricalType: pin.electricalType,
        x: instance.x + x * cos * mirror - y * sin,
        y: instance.y + x * sin * mirror + y * cos
      };
    });
  }
  const terminalLayouts = new WeakMap();
  function componentTerminalLayout(instance, symbol) {
    const pins = symbol.pins;
    const grid = instance.pinGridInterval;
    const localGrid = grid / (instance.symbolScale ?? 1);
    if (!finite(localGrid) || localGrid <= 0) return pins.map(pin => ({ pin, x: pin.x, y: pin.y }));
    const cached = terminalLayouts.get(symbol);
    if (cached?.localGrid === localGrid) return cached.layout;
    const used = new Set();
    const layout = pins.map(pin => {
      const column = Math.round(pin.x / localGrid), row = Math.round(pin.y / localGrid);
      if (Math.max(Math.abs(column), Math.abs(row)) > Number.MAX_SAFE_INTEGER - pins.length) {
        return Object.freeze({ pin, x: pin.x, y: pin.y });
      }
      for (let ring = 0; ; ring++) {
        for (let y = -ring; y <= ring; y++) {
          for (let x = -ring; x <= ring; x++) {
            if (Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
            const key = (column + x) + ',' + (row + y);
            if (used.has(key)) continue;
            used.add(key);
            return Object.freeze({ pin, x: (column + x) * localGrid, y: (row + y) * localGrid });
          }
        }
      }
    });
    Object.freeze(layout);
    terminalLayouts.set(symbol, { localGrid, layout });
    return layout;
  }
  function relayTimingProfile(definition) {
    const { changeoverContact, changeoverContacts, normallyOpenContacts } = definition?.electricalFunctions || {};
    const contacts = changeoverContacts || normallyOpenContacts || (changeoverContact ? [changeoverContact] : []);
    const response = definition?.specifications?.responseTime;
    const release = definition?.specifications?.releaseTime;
    if (!contacts.length || contacts.some(contact => !Array.isArray(contact.deenergizedConnections) || !Array.isArray(contact.energizedConnections))
      || response?.unit !== 'ms' || release?.unit !== 'ms' || !finite(response.value) || !finite(release.value)
      || response.value < 0 || release.value < 0) {
      return null;
    }
    return { contacts, responseMs: response.value, releaseMs: release.value };
  }
  function relayContactTimeline(instance, transitions) {
    const validation = validateInstance(instance);
    if (!validation.valid) throw new Error(validation.errors.join(' '));
    const profile = relayTimingProfile(validation.definition);
    if (!profile) throw new Error('This relay has no supported monostable timing model.');
    const { contacts, responseMs, releaseMs } = profile;
    if (!Array.isArray(transitions)) throw new TypeError('Coil transitions must be an array.');
    let energized = false, command = false, pending = null, lastTime = -1;
    const events = [];
    function addState(timeMs) {
      events.push({
        timeMs, energized,
        connections: clone(contacts.flatMap(contact => energized ? contact.energizedConnections : contact.deenergizedConnections))
      });
    }
    function applyPending() {
      energized = pending.energized;
      addState(pending.timeMs);
      pending = null;
    }
    addState(0);
    for (const transition of transitions) {
      if (!finite(transition?.timeMs) || transition.timeMs < 0 || transition.timeMs <= lastTime
        || typeof transition.energized !== 'boolean') {
        throw new TypeError('Coil transitions need strictly increasing nonnegative times and Boolean states.');
      }
      lastTime = transition.timeMs;
      if (pending && pending.timeMs <= lastTime) applyPending();
      if (transition.energized === command) continue;
      command = transition.energized;
      pending = command === energized ? null : {
        energized: command,
        timeMs: lastTime + (command ? responseMs : releaseMs)
      };
    }
    if (pending) applyPending();
    return events;
  }
  function relayCircuitTimeline(circuit, instanceId, transitions) {
    const objects = Array.isArray(circuit) ? circuit : circuit.objects;
    const instance = objects.find(object => object.id === instanceId && object.kind === 'component-instance');
    if (!instance) throw new Error('Select a relay in the active circuit.');
    const timeline = relayContactTimeline(instance, transitions);
    const analysis = Array.isArray(circuit) ? analyze(objects) : analyzeProject(circuit);
    if (analysis.errors.length) throw new Error(analysis.errors.join(' '));
    const nets = analysis.globalNets || analysis.nets;
    const pinNets = new Map();
    const sheetId = instance.sheetId || circuit.sheets?.[0]?.id;
    for (const net of nets) {
      for (const pin of net.pins) {
        if (analysis.globalNets ? pin.sheetId === sheetId && pin.ref === instance.ref : pin.instanceId === instanceId) {
          pinNets.set(pin.pinId, net.id);
        }
      }
    }
    const netWires = new Map(nets.map(net => [net.id, net.wireIds]));
    return timeline.map(event => {
      const groups = new Map();
      for (const pair of event.connections) {
        const endpoints = pair.map(pinId => pinNets.get(pinId) || pinId);
        const joined = new Set(endpoints.flatMap(id => [...(groups.get(id) || [id])]));
        for (const id of joined) groups.set(id, joined);
      }
      const paths = event.connections.map(pair => {
        const group = groups.get(pinNets.get(pair[0]) || pair[0]);
        return { pins: pair, wireIds: [...new Set([...group].flatMap(id => netWires.get(id) || []))].sort() };
      });
      return { ...event, paths };
    });
  }
  function dcSupplyProfile(definition) {
    const voltage = definition?.specifications?.outputVoltage;
    if (definition?.family !== 'power-supply-ac-dc' || voltage?.unit !== 'V DC' || !finite(voltage.value)) return null;
    const positive = definition.symbol.pins.find(pin => pin.id === 'output-positive');
    const negative = definition.symbol.pins.find(pin => pin.id === 'output-negative');
    return positive && negative ? { voltage: voltage.value, positive: positive.id, negative: negative.id } : null;
  }
  function dcSupplyTrace(circuit, instanceId) {
    const singleSheet = Array.isArray(circuit);
    const objects = singleSheet ? circuit : circuit.objects;
    const supply = objects.find(object => object.id === instanceId && object.kind === 'component-instance');
    const profile = dcSupplyProfile(component(supply?.componentId, supply?.customSymbol));
    if (!profile) throw new Error('Select a supported DC supply.');
    const analysis = singleSheet ? analyze(objects) : analyzeProject(circuit);
    if (analysis.errors.length) throw new Error(analysis.errors.join(' '));
    const sheetId = supply.sheetId || circuit.sheets?.[0]?.id;
    const nets = analysis.globalNets || analysis.nets;
    const outputNet = pinId => nets.find(net => net.pins.some(pin => pin.pinId === pinId
      && (singleSheet ? pin.instanceId === instanceId : pin.ref === supply.ref && pin.sheetId === sheetId)));
    const positive = outputNet(profile.positive), negative = outputNet(profile.negative);
    if (positive && positive === negative) throw new Error('The DC output and return share the same net.');
    const pinKey = (object, pinId) => JSON.stringify(singleSheet
      ? [object.id, pinId]
      : [object.sheetId || circuit.sheets[0].id, object.ref, pinId]);
    const netPins = net => new Set((net?.pins || []).map(pin => JSON.stringify(singleSheet
      ? [pin.instanceId, pin.pinId]
      : [pin.sheetId, pin.ref, pin.pinId])));
    const positivePins = netPins(positive), negativePins = netPins(negative);
    const connectedIndicators = objects.filter(object => {
      if (object.kind !== 'component-instance') return false;
      const definition = component(object.componentId, object.customSymbol);
      const rating = definition?.specifications?.ratedSupplyVoltage;
      if (definition?.family !== 'lamp' || rating?.unit !== 'V AC/DC' || rating.value !== profile.voltage) return false;
      const [first, second] = definition.symbol.pins.map(pin => pinKey(object, pin.id));
      return (positivePins.has(first) && negativePins.has(second)) || (positivePins.has(second) && negativePins.has(first));
    }).map(object => ({ instanceId: object.id, ref: object.ref }));
    return {
      voltage: profile.voltage,
      positiveWireIds: positive?.wireIds.slice() || [],
      returnWireIds: negative?.wireIds.slice() || [],
      connectedIndicators
    };
  }
  function validateProject(project) {
    const errors = [];
    if (!project || typeof project !== 'object') return { valid: false, errors: ['Project must be a JSON object.'] };
    if (project.format !== PROJECT_FORMAT) errors.push('Unsupported Adigun project format.');
    if (![1, PROJECT_VERSION].includes(project.version)) errors.push('Unsupported project version.');
    if (!Array.isArray(project.objects) || !Array.isArray(project.sheets)) errors.push('Project objects and sheets must be arrays.');
    if (project.projectModel?.userSymbols !== undefined) {
      const symbols = project.projectModel.userSymbols;
      if (!Array.isArray(symbols) || symbols.some(symbol => !customSymbolDefinition(symbol))
        || new Set(symbols.map(symbol => symbol.id)).size !== symbols.length) errors.push('Project symbol definitions are invalid.');
    }
    if (Array.isArray(project.sheets)) {
      const sheetIds = new Set();
      project.sheets.forEach(function (sheet, index) {
        if (!sheet || typeof sheet !== 'object' || typeof sheet.id !== 'string' || !sheet.id.trim()) {
          errors.push('Sheet ' + (index + 1) + ' must have a non-empty string ID.');
          return;
        }
        if (sheetIds.has(sheet.id)) errors.push('Duplicate sheet ID: ' + sheet.id + '.');
        sheetIds.add(sheet.id);
        if (sheet.paperSize === 'Custom' && (!finite(sheet.paperWidthMm) || !finite(sheet.paperHeightMm)
          || sheet.paperWidthMm <= 0 || sheet.paperHeightMm <= 0)) errors.push('Sheet ' + sheet.id + ' has invalid custom paper dimensions.');
        if (sheet.paperMargins !== undefined || sheet.paperSize === 'Custom') {
          try { checkPaperMargins(projectSheetMargins(sheet), sheet.paperWidthMm || 420, sheet.paperHeightMm || 297); }
          catch (error) { errors.push('Sheet ' + sheet.id + ': ' + error.message); }
        }
        for (const key of ['gridIntervalMm', 'snapIntervalMm', 'compactSnapIntervalMm']) {
          if (sheet[key] !== undefined && (!finite(sheet[key]) || sheet[key] < 0.001 || sheet[key] > 10000)) {
            errors.push('Sheet ' + sheet.id + ' has an invalid ' + key + '.');
          }
        }
        if (sheet.guides !== undefined && (!Array.isArray(sheet.guides) || sheet.guides.some(guide => !guide
          || !['x', 'y'].includes(guide.axis) || !finite(guide.position)))) errors.push('Sheet ' + sheet.id + ' has invalid guides.');
      });
      if (Array.isArray(project.objects)) {
        project.objects.forEach(function (object, index) {
          if (!object || typeof object !== 'object') return;
          if (object.sheetId && !sheetIds.has(object.sheetId)) {
            errors.push('Drawing object ' + (object.id || index + 1) + ' refers to unknown sheet ' + object.sheetId + '.');
          } else if (project.sheets.length > 1 && !object.sheetId) {
            errors.push('Drawing object ' + (object.id || index + 1) + ' must identify its sheet in a multi-sheet project.');
          }
        });
      }
    }
    if (Array.isArray(project.objects)) {
      const componentsById = new Map(project.objects.filter(object => object?.kind === 'component-instance').map(object => [object.id, object]));
      project.objects.forEach(function (object, index) {
        if (!object || typeof object !== 'object') {
          errors.push('Drawing object ' + (index + 1) + ' is invalid.');
          return;
        }
        if (object.kind === 'component-instance') {
          const validation = validateInstance(object);
          validation.errors.forEach(function (error) { errors.push('Object ' + (object.ref || index + 1) + ': ' + error); });
        } else if (object.kind === 'catalog-symbol' || ['terminal', 'plc', 'motor', 'ground'].includes(object.kind)) {
          errors.push('Project contains a legacy visual-only component. It must be replaced with a verified component before import.');
        } else if (object.kind === 'dimension') {
          if (![object.x1, object.y1, object.x2, object.y2].every(finite)
            || (object.x1 === object.x2 && object.y1 === object.y2)) errors.push('Dimension ' + (object.id || index + 1) + ' needs two distinct points.');
        } else if (object.kind === 'wire') {
          const label = 'Wire ' + (object.id || index + 1);
          if (![object.x1, object.y1, object.x2, object.y2].every(finite)) errors.push(label + ' has invalid coordinates.');
          if (object.bends !== undefined && !validWireBends(object.bends)) errors.push(label + ' has invalid route bends.');
          if (object.pinAttachments !== undefined) {
            if (!object.pinAttachments || typeof object.pinAttachments !== 'object' || Array.isArray(object.pinAttachments)) {
              errors.push(label + ' has invalid terminal attachments.');
            } else for (const [end, index] of [['start', 1], ['end', 2]]) {
              const attachment = object.pinAttachments[end];
              if (attachment == null) continue;
              const instance = componentsById.get(attachment.instanceId);
              const pin = instance && instance.sheetId === object.sheetId && worldPins(instance).find(item => item.id === attachment.pinId);
              if (!pin || Math.abs(pin.x - object['x' + index]) > EPSILON || Math.abs(pin.y - object['y' + index]) > EPSILON) {
                errors.push(label + ' has an invalid ' + end + ' terminal reference or anchor.');
              }
            }
          }
          for (const field of ['cableId', 'coreId']) {
            const value = object[field];
            if (value !== undefined && (typeof value !== 'string' || value.length > 80)) {
              errors.push(label + ' has an invalid ' + field + '. Expected text up to 80 characters.');
            }
          }
        }
      });
    }
    if (project.crossSheetConnections !== undefined && !Array.isArray(project.crossSheetConnections)) {
      errors.push('Project cross-sheet connections must be an array.');
    }

    if (Array.isArray(project.crossSheetConnections)) {
      const knownSheetIds = new Set((Array.isArray(project.sheets) ? project.sheets : []).filter(function (sheet) {
        return sheet && typeof sheet.id === 'string';
      }).map(function (sheet) { return sheet.id; }));
      const connectionIds = new Set();
      const globallyUsedEndpoints = new Set();
      const wiresBySheet = new Map();
      const refsBySheet = new Map();
      for (const object of (Array.isArray(project.objects) ? project.objects : [])) {
        if (object?.kind === 'wire') {
          if (!wiresBySheet.has(object.sheetId)) wiresBySheet.set(object.sheetId, new Map());
          const wires = wiresBySheet.get(object.sheetId);
          if (!wires.has(object.id)) wires.set(object.id, object);
        } else if (object?.kind === 'component-instance') {
          if (!refsBySheet.has(object.sheetId)) refsBySheet.set(object.sheetId, new Set());
          refsBySheet.get(object.sheetId).add(object.ref);
        }
      }
      project.crossSheetConnections.forEach(function (connection, index) {
        const label = 'Cross-sheet connection ' + (connection && connection.id || index + 1);
        if (!connection || typeof connection !== 'object' || typeof connection.id !== 'string' ||
            !connection.id.trim() || typeof connection.name !== 'string' || !connection.name.trim()) {
          errors.push(label + ' must have a non-empty ID and name.');
          return;
        }
        if (connectionIds.has(connection.id)) errors.push('Duplicate cross-sheet connection ID: ' + connection.id + '.');
        connectionIds.add(connection.id);
        if (!Array.isArray(connection.endpoints) || connection.endpoints.length < 2) {
          errors.push(label + ' must link at least two sheet-local wire endpoints.');
          return;
        }
        const endpointKeys = new Set();
        const endpointSheets = new Set();
        connection.endpoints.forEach(function (endpoint) {
          if (!endpoint || typeof endpoint !== 'object' || typeof endpoint.sheetId !== 'string' ||
              typeof endpoint.wireId !== 'string' || !endpoint.sheetId.trim() || !endpoint.wireId.trim() ||
              !endpoint.point || !finite(endpoint.point.x) || !finite(endpoint.point.y)) {
            errors.push(label + ' has an invalid endpoint; sheetId, wireId, and finite endpoint coordinates are required.');
            return;
          }
          const key = endpoint.sheetId + '\u0000' + endpoint.wireId + '\u0000' + endpoint.point.x + ',' + endpoint.point.y;
          if (endpointKeys.has(key) || globallyUsedEndpoints.has(key)) errors.push(label + ' repeats a linked wire endpoint.');
          endpointKeys.add(key);
          globallyUsedEndpoints.add(key);
          endpointSheets.add(endpoint.sheetId);
          if (!knownSheetIds.has(endpoint.sheetId)) errors.push(label + ' refers to unknown sheet ' + endpoint.sheetId + '.');
          const wire = wiresBySheet.get(endpoint.sheetId)?.get(endpoint.wireId);
          if (!wire) errors.push(label + ' refers to missing wire ' + endpoint.wireId + ' on sheet ' + endpoint.sheetId + '.');
          else if (!((endpoint.point.x === wire.x1 && endpoint.point.y === wire.y1) ||
                     (endpoint.point.x === wire.x2 && endpoint.point.y === wire.y2))) {
            errors.push(label + ' point is not an endpoint of wire ' + endpoint.wireId + '.');
          }
          if (endpoint.connector !== undefined) {
            const graphic = endpoint.connector;
            if (!graphic || typeof graphic !== 'object' ||
                !['left', 'right'].includes(graphic.direction) ||
                typeof graphic.targetSheetId !== 'string' || !graphic.targetSheetId.trim() ||
                (graphic.targetRef !== undefined && (typeof graphic.targetRef !== 'string' || !graphic.targetRef.trim()))) {
              errors.push(label + ' has an invalid off-page connector graphic.');
            } else if (graphic.targetSheetId === endpoint.sheetId || !knownSheetIds.has(graphic.targetSheetId)) {
              errors.push(label + ' off-page connector must reference a different known sheet.');
            } else if (graphic.targetRef !== undefined && !refsBySheet.get(graphic.targetSheetId)?.has(graphic.targetRef)) {
              errors.push(label + ' off-page connector target ' + graphic.targetRef + ' does not exist on sheet ' + graphic.targetSheetId + '.');
            }
          }
        });
        if (endpointSheets.size < 2) errors.push(label + ' must connect at least two different sheets.');
      });
    }
    if (project.version === PROJECT_VERSION && (project.componentSchemaVersion !== COMPONENT_SCHEMA_VERSION || project.netSchemaVersion !== 1)) {
      errors.push('Project component or net schema version is unsupported.');
    }
    return { valid: errors.length === 0, errors: errors };
  }
  function serializeProject(project) {
    const payload = Object.assign({}, project, {
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      componentSchemaVersion: COMPONENT_SCHEMA_VERSION,
      netSchemaVersion: 1
    });
    const validation = validateProject(payload);
    if (!validation.valid) throw new Error(validation.errors.join(' '));
    return JSON.stringify(payload, null, 2);
  }
  function parseProject(text) {
    let project;
    try { project = JSON.parse(text); }
    catch (error) { return { valid: false, errors: ['Project file is not valid JSON.'] }; }
    const validation = validateProject(project);
    return { valid: validation.valid, errors: validation.errors, project: validation.valid ? project : null };
  }

  function validWireBends(bends) {
    return Array.isArray(bends) && bends.every(point => point && finite(point.x) && finite(point.y));
  }

  function wireRoutePoints(wire) {
    const start = { x: wire.x1, y: wire.y1 };
    const end = { x: wire.x2, y: wire.y2 };
    if (!wire.bends?.length) return [start, { x: end.x, y: start.y }, end];

    const route = [start];
    const waypoints = [...wire.bends, end];
    waypoints.forEach(function (point, index) {
      const previous = route.at(-1);
      if (previous.x !== point.x && previous.y !== point.y) {
        const beforePrevious = route.at(-2);
        // Avoid folding the route back over its last segment when approaching the terminal.
        const reversesVertical = beforePrevious?.x === previous.x
          && (previous.y - beforePrevious.y) * (point.y - previous.y) < 0;
        route.push(index === waypoints.length - 1 && !reversesVertical
          ? { x: previous.x, y: point.y }
          : { x: point.x, y: previous.y });
      }
      route.push(point);
    });
    return route;
  }

  function pointOnSegment(point, segment) {
    const cross = (point.x - segment.a.x) * (segment.b.y - segment.a.y)
      - (point.y - segment.a.y) * (segment.b.x - segment.a.x);
    if (Math.abs(cross) > EPSILON) return false;
    return point.x >= Math.min(segment.a.x, segment.b.x) - EPSILON
      && point.x <= Math.max(segment.a.x, segment.b.x) + EPSILON
      && point.y >= Math.min(segment.a.y, segment.b.y) - EPSILON
      && point.y <= Math.max(segment.a.y, segment.b.y) + EPSILON;
  }
  function analyze(objects) {
    const source = Array.isArray(objects) ? objects : [];
    const wires = [];
    const pins = [];
    const errors = [];
    const validInstances = [];

    source.forEach(function (object, index) {
      if (!object || object.kind !== 'wire') return;
      const coords = [object.x1, object.y1, object.x2, object.y2];
      if (!coords.every(finite) || (object.bends !== undefined && !validWireBends(object.bends))) {
        errors.push({ code: 'invalid-coordinate', objectId: object.id || null, message: 'A wire has a missing or non-finite endpoint.' });
        return;
      }
      const points = wireRoutePoints(object);
      const segments = points.slice(1).map((point, index) => [points[index], point])
        .filter(function (pair) { return Math.abs(pair[0].x - pair[1].x) > EPSILON || Math.abs(pair[0].y - pair[1].y) > EPSILON; })
        .map(function (pair) { return { a: pair[0], b: pair[1] }; });
      if (!segments.length) {
        errors.push({ code: 'zero-length-wire', objectId: object.id || null, message: 'A wire has zero length.' });
        return;
      }
      wires.push({ id: object.id || 'wire-' + (index + 1), points, start: points[0], end: points.at(-1), segments });
    });

    source.forEach(function (object) {
      if (!object || object.kind !== 'component-instance') return;
      const validation = validateInstance(object);
      if (!validation.valid) {
        validation.errors.forEach(function (message) {
          errors.push({ code: 'invalid-component-instance', objectId: object.id || null, message: message });
        });
        return;
      }
      validInstances.push(object);
      worldPins(object).forEach(function (pin) {
        pins.push({ instanceId: object.id, ref: object.ref, pinId: pin.id, number: pin.number, name: pin.name, point: { x: pin.x, y: pin.y } });
      });
    });

    const parents = [];
    const addNode = function () { const id = parents.length; parents.push(id); return id; };
    const find = function (id) {
      while (parents[id] !== id) { parents[id] = parents[parents[id]]; id = parents[id]; }
      return id;
    };
    const join = function (a, b) {
      const rootA = find(a), rootB = find(b);
      if (rootA !== rootB) parents[rootB] = rootA;
    };
    wires.forEach(function (wire) { wire.node = addNode(); });
    pins.forEach(function (pin) { pin.node = addNode(); });

    for (let i = 0; i < wires.length; i += 1) {
      for (let j = i + 1; j < wires.length; j += 1) {
        const touches = wires[i].points.some(function (point) {
          return wires[j].segments.some(function (segment) { return pointOnSegment(point, segment); });
        }) || wires[j].points.some(function (point) {
          return wires[i].segments.some(function (segment) { return pointOnSegment(point, segment); });
        });
        if (touches) join(wires[i].node, wires[j].node);
      }
    }
    let connectedPinCount = 0;
    const unconnectedPins = [];
    pins.forEach(function (pin) {
      const attachedWires = wires.filter(function (wire) {
        return wire.segments.some(function (segment) { return pointOnSegment(pin.point, segment); });
      });
      if (attachedWires.length) connectedPinCount += 1;
      else unconnectedPins.push({ instanceId: pin.instanceId, ref: pin.ref, pinId: pin.pinId, number: pin.number, point: pin.point });
      attachedWires.forEach(function (wire) { join(pin.node, wire.node); });
    });

    validInstances.forEach(function (instance) {
      const def = component(instance.componentId, instance.customSymbol);
      if (def.family === 'disconnect-terminal' && instance.properties.knifePosition !== 'closed') return;
      const connections = def.electricalFunctions?.switchingSequence
        ? def.symbol.internalConnections.concat(selectedStepConnections(def, instance))
        : def.symbol.internalConnections;
      connections.forEach(function (group) {
        const nodes = group.map(id => pins.find(pin => pin.instanceId === instance.id && pin.pinId === id)).filter(Boolean);
        for (let index = 1; index < nodes.length; index += 1) join(nodes[0].node, nodes[index].node);
      });
    });

    const openEndpoints = [];
    wires.forEach(function (wire) {
      [wire.start, wire.end].forEach(function (endpoint) {
        const connectedToWire = wires.some(function (other) {
          return other !== wire && other.segments.some(function (segment) { return pointOnSegment(endpoint, segment); });
        });
        const connectedToPin = pins.some(function (pin) {
          return Math.abs(pin.point.x - endpoint.x) <= EPSILON && Math.abs(pin.point.y - endpoint.y) <= EPSILON;
        });
        if (!connectedToWire && !connectedToPin) openEndpoints.push({ wireId: wire.id, point: endpoint });
      });
    });

    const groups = new Map();
    wires.forEach(function (wire) {
      const key = find(wire.node);
      if (!groups.has(key)) groups.set(key, { wires: [], pins: [] });
      groups.get(key).wires.push(wire.id);
    });
    pins.forEach(function (pin) {
      const key = find(pin.node);
      if (!groups.has(key)) groups.set(key, { wires: [], pins: [] });
      groups.get(key).pins.push({ instanceId: pin.instanceId, ref: pin.ref, pinId: pin.pinId, number: pin.number, name: pin.name });
    });
    const nets = [];
    groups.forEach(function (group) {
      if (group.wires.length) nets.push(group);
    });
    nets.sort(function (a, b) {
      const aKey = a.wires[0] || a.pins[0].instanceId + ':' + a.pins[0].pinId;
      const bKey = b.wires[0] || b.pins[0].instanceId + ':' + b.pins[0].pinId;
      return aKey.localeCompare(bKey);
    });
    const serializedNets = nets.map(function (net, index) {
      return { id: 'net-' + (index + 1), wireIds: net.wires.slice().sort(), pins: net.pins.slice().sort(function (a, b) { return a.ref.localeCompare(b.ref) || a.number.localeCompare(b.number); }) };
    });

    return {
      componentSchemaVersion: COMPONENT_SCHEMA_VERSION,
      netSchemaVersion: 1,
      wireCount: wires.length,
      componentCount: validInstances.length,
      componentPinCount: pins.length,
      connectedPinCount: connectedPinCount,
      unconnectedPinCount: pins.length - connectedPinCount,
      unconnectedPins: unconnectedPins,
      netCount: serializedNets.length,
      nets: serializedNets,
      openEndpointCount: openEndpoints.length,
      openEndpoints: openEndpoints,
      geometryErrorCount: errors.length,
      errors: errors,
      scope: 'source-backed component instances and user-authored orthogonal wire geometry; imported/embedded reference artwork is excluded'
    };
  }


  function electricalFindings(reports, objects, openEndpoints, diagnostics, endpointToNet, globalNets) {
    const findings = [];
    function add(ruleId, severity, message, suggestedFix, locations) {
      findings.push({ ruleId: ruleId, severity: severity, message: message, suggestedFix: suggestedFix,
        editionMapping: null, humanReviewStatus: 'pending', locations: locations });
    }
    const devicesByTag = new Map();
    const terminalsByPosition = new Map();
    objects.filter(function (object) { return object.kind === 'component-instance'; }).forEach(function (object) {
      const tag = object.ref.trim().toUpperCase();
      if (!devicesByTag.has(tag)) devicesByTag.set(tag, []);
      const location = { sheetId: object.sheetId || reports[0].id, objectId: object.id, ref: object.ref };
      devicesByTag.get(tag).push(location);
      if (!isTerminalDefinition(component(object.componentId, object.customSymbol))) return;
      const strip = object.properties?.terminalStrip?.trim();
      const position = object.properties?.position?.trim();
      if (!strip || !position) return;
      const key = JSON.stringify([strip.toUpperCase(), position.toUpperCase()]);
      if (!terminalsByPosition.has(key)) terminalsByPosition.set(key, { strip, position, locations: [] });
      terminalsByPosition.get(key).locations.push(location);
    });
    devicesByTag.forEach(function (locations, tag) {
      if (locations.length < 2) return;
      add('ERC-DUPLICATE-DEVICE-TAG', 'error', 'Device tag ' + tag + ' is used by ' + locations.length + ' components.',
        'Assign a unique device tag to each instance and verify related references.', locations);
    });
    terminalsByPosition.forEach(function ({ strip, position, locations }) {
      if (locations.length < 2) return;
      add('ERC-TERMINAL-POSITION-CONFLICT', 'error', 'Terminal strip ' + strip + ' position ' + position + ' is assigned to multiple blocks.',
        'Give each physical terminal block a distinct position within its strip.', locations);
    });
    openEndpoints.forEach(function (endpoint) {
      add('ERC-OPEN-WIRE-ENDPOINT', 'warning', 'Wire endpoint has no connection.',
        'Connect it to a pin, wire, or valid cross-sheet link, or confirm the open end is intentional.',
        [{ sheetId: endpoint.sheetId, objectId: endpoint.wireId, point: endpoint.point }]);
    });
    reports.forEach(function (sheet) {
      sheet.analysis.errors.forEach(function (error) {
        add('ERC-DRAWING-GEOMETRY', 'error', error.message,
          'Inspect the affected geometry or component and correct its coordinates or definition.',
          error.objectId ? [{ sheetId: sheet.id, objectId: error.objectId }] : []);
      });
      sheet.analysis.unconnectedPins.forEach(function (pin) {
        add('ERC-PIN-WITHOUT-WIRE', 'info', pin.ref + ':' + pin.number + ' has no attached wire.',
          'Check the intended terminal use before adding a connection.',
          [{ sheetId: sheet.id, objectId: pin.instanceId, ref: pin.ref, pinNumber: pin.number, point: pin.point }]);
      });
    });
    const wiresBySheet = new Map();
    const localToGlobal = new Map();
    globalNets.forEach(function (net) {
      net.localNetIds.forEach(function (id) { localToGlobal.set(id, net.id); });
    });
    const signalRolesByComponent = new Map();
    const earthPinsByComponent = new Map();
    for (const object of objects) {
      if (object.kind !== 'component-instance') continue;
      const definition = component(object.componentId, object.customSymbol);
      const earthPins = definition.symbol.pins.filter(pin => definition.family === 'protective-earth-terminal'
        || pin.connectionType === 'protective-earth' || pin.localNumber.toUpperCase() === 'PE');
      if (earthPins.length) earthPinsByComponent.set(object.id, new Set(earthPins.map(pin => pin.id)));
      if (definition.plc) {
        signalRolesByComponent.set(object.id, new Map(definition.symbol.pins.map(pin => [pin.id, plcChannelType(pin)])));
      } else if (definition.family === 'sensor-inductive-pnp') {
        signalRolesByComponent.set(object.id, new Map([[definition.electricalFunctions.output.outputPin, 'digital-output']]));
      } else if (definition.family === 'sensor-pressure-analog') {
        const output = definition.electricalFunctions.analogOutput;
        signalRolesByComponent.set(object.id, new Map([[output.outputPin, 'analog-output'], [output.digitalOutputPin, 'digital-output']]));
      }
    }
    const signalsByNet = new Map();
    const earthByNet = new Map();
    const openDisconnects = new Set(objects.filter(object => object.kind === 'component-instance'
      && object.properties?.knifePosition !== 'closed'
      && component(object.componentId, object.customSymbol)?.family === 'disconnect-terminal').map(object => object.id));
    const wiredDisconnectPins = new Map();
    const wiredNetIds = new Set(globalNets.filter(net => net.wireIds.length).map(net => net.id));
    for (const sheet of reports) {
      for (const net of sheet.analysis.nets) {
        const netId = localToGlobal.get(net.id);
        for (const pin of net.pins) {
          const location = { sheetId: sheet.id, objectId: pin.instanceId, ref: pin.ref, pinNumber: pin.number };
          if (net.wireIds.length && openDisconnects.has(pin.instanceId)) {
            const pins = wiredDisconnectPins.get(pin.instanceId) || [];
            pins.push({ location, netId });
            wiredDisconnectPins.set(pin.instanceId, pins);
          }
          if (wiredNetIds.has(netId) && earthPinsByComponent.get(pin.instanceId)?.has(pin.pinId)) {
            if (!earthByNet.has(netId)) earthByNet.set(netId, []);
            earthByNet.get(netId).push(location);
          }
          const role = signalRolesByComponent.get(pin.instanceId)?.get(pin.pinId);
          if (!role) continue;
          if (!signalsByNet.has(netId)) signalsByNet.set(netId, []);
          signalsByNet.get(netId).push({ role, location });
        }
      }
    }
    for (const pins of wiredDisconnectPins.values()) {
      if (pins.length !== 2) continue;
      const [first, second] = pins;
      if (first.netId && first.netId === second.netId) {
        add('ERC-BYPASSED-DISCONNECT', 'warning', first.location.ref + ' is modeled open, but both terminals remain on the same project net.',
          'Trace the alternate connection before relying on the knife position to separate the two sides.', [first.location]);
      } else {
        add('ERC-OPEN-DISCONNECT', 'info', first.location.ref + ' is modeled with its knife open.',
          'Review the intended knife position in Properties. This finding describes the drawing model.', [first.location]);
      }
    }
    for (const signals of signalsByNet.values()) {
      for (const [outputRole, wrongInputRole] of [['analog-output', 'DI'], ['digital-output', 'AI']]) {
        const outputs = signals.filter(signal => signal.role === outputRole);
        const inputs = signals.filter(signal => signal.role === wrongInputRole);
        if (!outputs.length || !inputs.length) continue;
        add('ERC-PLC-INPUT-TYPE-MISMATCH', 'error',
          (outputRole === 'analog-output' ? 'An analog' : 'A switching') + ' sensor output is wired to a ' + wrongInputRole + ' channel.',
          'Check the sensor output mode and wire it to a compatible input channel.',
          outputs.concat(inputs).map(signal => signal.location));
      }
    }
    const potentialsByNet = new Map();
    const netsByWireNumber = new Map();
    const netsByCableCore = new Map();
    objects.forEach(function (object) {
      if (object.kind !== 'wire') return;
      const sheetId = object.sheetId || reports[0].id;
      if (!wiresBySheet.has(sheetId)) wiresBySheet.set(sheetId, new Set());
      wiresBySheet.get(sheetId).add(object.id);
      const netId = localToGlobal.get(endpointToNet.get(sheetId + '\u0000' + object.id));
      const cable = (object.cableId || '').trim();
      const core = (object.coreId || '').trim();
      const location = { sheetId: sheetId, objectId: object.id };
      if (Boolean(cable) !== Boolean(core)) {
        add('ERC-INCOMPLETE-CABLE-CORE', 'warning', 'Cable or core ID is missing from this wire assignment.',
          'Assign both identifiers or clear the incomplete assignment.', [location]);
      }
      if (!netId) return;
      const potential = typeof object.potential === 'string' ? object.potential.trim() : '';
      const wireNumber = typeof object.wireNumber === 'string' ? object.wireNumber.trim() : '';
      if (potential) {
        if (!potentialsByNet.has(netId)) potentialsByNet.set(netId, []);
        potentialsByNet.get(netId).push(Object.assign({ potential: potential }, location));
      }
      if (wireNumber) {
        const key = wireNumber.toUpperCase();
        if (!netsByWireNumber.has(key)) netsByWireNumber.set(key, []);
        netsByWireNumber.get(key).push({ netId: netId, location: location });
      }
      if (cable && core) {
        const key = JSON.stringify([cable.toUpperCase(), core.toUpperCase()]);
        if (!netsByCableCore.has(key)) netsByCableCore.set(key, []);
        netsByCableCore.get(key).push({ netId: netId, location: location, cable: cable, core: core });
      }
    });
    for (const [netId, locations] of earthByNet) {
      const assignments = potentialsByNet.get(netId) || [];
      if (assignments.some(item => /^(?:PE|protective earth|protective conductor)$/i.test(item.potential))) continue;
      add('ERC-PE-DESIGNATION-MISSING', 'warning', 'A net connected to a protective-earth terminal has no explicit PE potential designation.',
        'Review the intended conductor and assign PE in the wire’s Potential field if appropriate.', locations);
    }
    potentialsByNet.forEach(function (locations) {
      const names = new Set(locations.map(function (location) { return location.potential.toUpperCase(); }));
      if (names.size < 2) return;
      add('ERC-CONFLICTING-POTENTIALS', 'error', 'One connected net has conflicting potential assignments: ' + Array.from(names).join(', ') + '.',
        'Review the assigned potentials and verify the wiring and cross-sheet connections.', locations);
    });
    netsByWireNumber.forEach(function (assignments, number) {
      const nets = new Set(assignments.map(function (assignment) { return assignment.netId; }));
      if (nets.size < 2) return;
      add('ERC-WIRE-NUMBER-DISCONNECTED', 'warning', 'Wire number ' + number + ' is assigned to disconnected nets.',
        'Check whether the number should identify one continuous net and correct the labels or connectivity as needed.',
        assignments.map(function (assignment) { return assignment.location; }));
    });
    netsByCableCore.forEach(function (assignments) {
      const nets = new Set(assignments.map(assignment => assignment.netId));
      if (nets.size < 2) return;
      const { cable, core } = assignments[0];
      add('ERC-CABLE-CORE-DISCONNECTED', 'error', 'Cable ' + cable + ' core ' + core + ' is assigned to disconnected nets.',
        'Use a different core identifier or correct the intended conductor continuity.',
        assignments.map(assignment => assignment.location));
    });
    diagnostics.forEach(function (issue) {
      if (issue?.type !== 'unresolved-cross-sheet-reference') return;
      const endpoints = Array.isArray(issue.connection?.endpoints) ? issue.connection.endpoints : [];
      const locations = endpoints
        .filter(function (endpoint) { return endpoint && wiresBySheet.get(endpoint.sheetId)?.has(endpoint.wireId); })
        .map(function (endpoint) { return { sheetId: endpoint.sheetId, objectId: endpoint.wireId }; });
      add('ERC-UNRESOLVED-CROSS-SHEET-REFERENCE', 'error',
        typeof issue.message === 'string' ? issue.message : 'A cross-sheet reference requires review.',
        'Check the surviving endpoint and recreate the reference if the connection is still required.', locations);
    });
    return findings;
  }

  function analyzeProject(project) {
    const validation = validateProject(project);
    if (!validation.valid) return { valid: false, errors: validation.errors, sheetCount: 0, sheets: [] };
    const objects = Array.isArray(project.objects) ? project.objects : [];
    const definitions = Array.isArray(project.sheets) ? project.sheets : [];
    const sheets = definitions.length ? definitions : [{ id: project.activeSheet || 'main', number: '', name: 'Main sheet' }];
    const objectsBySheet = new Map(sheets.map(sheet => [sheet.id, []]));
    const defaultSheet = sheets.length === 1 ? sheets[0].id : undefined;
    for (const object of objects) {
      if (object) objectsBySheet.get(object.sheetId || defaultSheet)?.push(object);
    }
    const reports = sheets.map(function (sheet) {
      const analysis = analyze(objectsBySheet.get(sheet.id));
      analysis.nets.forEach(function (net) { net.id = sheet.id + ':' + net.id; });
      return { id: sheet.id, number: sheet.number || '', name: sheet.name || '', analysis: analysis };
    });
    const localNets = [];
    const endpointToNet = new Map();
    reports.forEach(function (sheet) {
      sheet.analysis.nets.forEach(function (net) {
        localNets.push({ key: net.id, sheetId: sheet.id, net: net });
        net.wireIds.forEach(function (wireId) { endpointToNet.set(sheet.id + '\u0000' + wireId, net.id); });
      });
    });
    const parents = new Map();
    localNets.forEach(function (entry) { parents.set(entry.key, entry.key); });
    function find(key) {
      let parent = parents.get(key);
      while (parent !== parents.get(parent)) {
        parents.set(parent, parents.get(parents.get(parent)));
        parent = parents.get(parent);
      }
      return parent;
    }
    function join(a, b) {
      const rootA = find(a), rootB = find(b);
      if (rootA !== rootB) parents.set(rootB, rootA);
    }
    const linkedOpenEndpointKeys = new Set();
    function endpointKey(sheetId, endpoint) {
      return sheetId + '\u0000' + endpoint.wireId + '\u0000' + endpoint.point.x + ',' + endpoint.point.y;
    }
    const links = (Array.isArray(project.crossSheetConnections) ? project.crossSheetConnections : []).map(function (connection) {
      const endpointNets = connection.endpoints.map(function (endpoint) {
        return endpointToNet.get(endpoint.sheetId + '\u0000' + endpoint.wireId);
      });
      const open = connection.endpoints.map(function (endpoint, index) {
        const sheet = reports.find(function (entry) { return entry.id === endpoint.sheetId; });
        const key = endpointKey(endpoint.sheetId, endpoint);
        const isOpen = sheet && sheet.analysis.openEndpoints.some(function (candidate) {
          return candidate.wireId === endpoint.wireId &&
            candidate.point.x === endpoint.point.x && candidate.point.y === endpoint.point.y;
        });
        return { key: key, isOpen: Boolean(isOpen), netId: endpointNets[index] };
      });
      if (endpointNets.some(function (key) { return !key; }) || open.some(function (entry) { return !entry.isOpen; })) {
        return { id: connection.id, name: connection.name, valid: false, errors: ['Every link must terminate at a real open endpoint on a valid sheet-local net.'] };
      }
      for (let i = 1; i < endpointNets.length; i += 1) join(endpointNets[0], endpointNets[i]);
      open.forEach(function (endpoint) { linkedOpenEndpointKeys.add(endpoint.key); });
      return {
        id: connection.id,
        name: connection.name,
        valid: true,
        endpoints: connection.endpoints.map(function (endpoint, index) {
          return { sheetId: endpoint.sheetId, wireId: endpoint.wireId, point: endpoint.point, netId: endpointNets[index] };
        })
      };
    });
    const linkErrors = links.filter(function (link) { return !link.valid; }).flatMap(function (link) {
      return link.errors.map(function (message) { return link.id + ': ' + message; });
    });
    if (linkErrors.length) return { valid: false, errors: linkErrors, sheetCount: reports.length, sheets: reports };
    const groups = new Map();
    localNets.forEach(function (entry) {
      const root = find(entry.key);
      if (!groups.has(root)) groups.set(root, { localNetIds: [], sheetIds: [], wireIds: [], pins: [] });
      const group = groups.get(root);
      group.localNetIds.push(entry.key);
      group.sheetIds.push(entry.sheetId);
      entry.net.wireIds.forEach(function (wireId) { group.wireIds.push(entry.sheetId + ':' + wireId); });
      entry.net.pins.forEach(function (pin) { group.pins.push({ sheetId: entry.sheetId, ref: pin.ref, number: pin.number, pinId: pin.pinId }); });
    });
    const globalNets = Array.from(groups.values()).map(function (group) {
      group.localNetIds.sort();
      group.sheetIds = Array.from(new Set(group.sheetIds)).sort();
      group.wireIds.sort();
      group.pins.sort(function (x, y) {
        return x.sheetId.localeCompare(y.sheetId) || x.ref.localeCompare(y.ref) || x.number.localeCompare(y.number);
      });
      return group;
    }).sort(function (x, y) { return x.localNetIds[0].localeCompare(y.localNetIds[0]); })
      .map(function (group, index) { return Object.assign({ id: 'global-net-' + (index + 1) }, group); });
    const localOpenEndpointCount = reports.reduce(function (sum, sheet) { return sum + sheet.analysis.openEndpointCount; }, 0);
    const openEndpoints = reports.flatMap(function (sheet) {
      return sheet.analysis.openEndpoints
        .filter(function (endpoint) { return !linkedOpenEndpointKeys.has(endpointKey(sheet.id, endpoint)); })
        .map(function (endpoint) { return Object.assign({ sheetId: sheet.id }, endpoint); });
    });
    return {
      valid: true,
      errors: [],
      sheetCount: reports.length,
      wireCount: reports.reduce(function (sum, sheet) { return sum + sheet.analysis.wireCount; }, 0),
      componentCount: reports.reduce(function (sum, sheet) { return sum + sheet.analysis.componentCount; }, 0),
      netCount: reports.reduce(function (sum, sheet) { return sum + sheet.analysis.netCount; }, 0),
      globalNetCount: globalNets.length,
      crossSheetConnectionCount: links.length,
      crossSheetConnections: links,
      globalNets: globalNets,
      localOpenEndpointCount: localOpenEndpointCount,
      openEndpointCount: openEndpoints.length,
      openEndpoints: openEndpoints,
      findings: electricalFindings(reports, objects, openEndpoints,
        Array.isArray(project.projectModel?.diagnostics) ? project.projectModel.diagnostics : [], endpointToNet, globalNets),
      geometryErrorCount: reports.reduce(function (sum, sheet) { return sum + sheet.analysis.geometryErrorCount; }, 0),
      sheets: reports,
      scope: 'Sheet-local nets are joined only at exact, validated open endpoints.'
    };
  }

  function projectElectricalReport(project) {
    const result = analyzeProject(project);
    return {
      format: 'adigun-electrical-check-report',
      version: 1,
      project: typeof project?.project === 'string' ? project.project : '',
      analysisComplete: result.valid,
      analysisErrors: result.errors,
      sheets: result.sheets.map(function (sheet) { return { id: sheet.id, number: sheet.number, name: sheet.name }; }),
      summary: result.valid ? {
        projectNets: result.globalNetCount,
        resolvedCrossSheetLinks: result.crossSheetConnectionCount,
        unresolvedWireEndpoints: result.openEndpointCount,
        geometryErrors: result.geometryErrorCount,
        findings: result.findings.length
      } : null,
      globalNets: result.globalNets || [],
      crossSheetConnections: result.crossSheetConnections || [],
      openEndpoints: result.openEndpoints || [],
      findings: result.findings || [],
      scope: 'Authored geometry and electrical connectivity checks.'
    };
  }

  function crossSheetConnectors(project, sheetId) {
    const sheets = new Map((Array.isArray(project && project.sheets) ? project.sheets : []).map(function (sheet) {
      return [sheet.id, sheet];
    }));
    return (Array.isArray(project && project.crossSheetConnections) ? project.crossSheetConnections : []).flatMap(function (connection) {
      return (Array.isArray(connection.endpoints) ? connection.endpoints : []).filter(function (endpoint) {
        return endpoint.sheetId === sheetId && endpoint.connector;
      }).map(function (endpoint) {
        const target = sheets.get(endpoint.connector.targetSheetId);
        const destinations = connection.endpoints.filter(item => item.sheetId === endpoint.connector.targetSheetId);
        const destination = destinations.length === 1 ? destinations[0] : null;
        return {
          id: connection.id + ':' + endpoint.sheetId,
          name: connection.name,
          point: { x: endpoint.point.x, y: endpoint.point.y },
          direction: endpoint.connector.direction,
          targetSheetId: endpoint.connector.targetSheetId,
          targetSheetNumber: target && target.number || endpoint.connector.targetSheetId,
          targetRef: endpoint.connector.targetRef,
          ...(destination ? { targetWireId: destination.wireId, targetPoint: { ...destination.point } } : {})
        };
      });
    });
  }

  function billOfMaterials(objects) {
    const groups = new Map();
    const errors = [];
    (Array.isArray(objects) ? objects : []).forEach(function (instance, index) {
      if (!instance) return;
      if (instance.kind !== 'component-instance') {
        if (['catalog-symbol', 'terminal', 'plc', 'motor', 'ground'].includes(instance.kind)) errors.push('Object ' + (instance.ref || index + 1) + ': unverified legacy symbol cannot be included in a verified BOM.');
        return;
      }
      const validation = validateInstance(instance);
      if (!validation.valid) {
        errors.push('Object ' + (instance.ref || index + 1) + ': ' + validation.errors.join(' '));
        return;
      }
      const definition = validation.definition;
      if (definition.family !== 'user-authored' && (!Array.isArray(definition.sources) || !definition.sources.length)) {
        errors.push('Object ' + instance.ref + ': verified source provenance is missing.');
        return;
      }
      if (!groups.has(definition.id)) groups.set(definition.id, { definition: definition, references: [] });
      groups.get(definition.id).references.push(instance.ref);
    });
    const rows = Array.from(groups.values()).map(function (group) {
      const definition = group.definition;
      const source = definition.sources[0] || { title: 'Project-authored symbol' };
      return {
        componentId: definition.id, manufacturer: definition.manufacturer, model: definition.model,
        partNumber: definition.manufacturerPartNumber, description: definition.name,
        quantity: group.references.length,
        references: group.references.slice().sort(function (a, b) { return a.localeCompare(b); }),
        sourcePublisher: source.publisher || '', sourceTitle: source.title || '',
        sourceDocumentRevision: source.documentRevision || '', sourceRevisionNote: source.revisionNote || '',
        sourceUrl: source.url || '', sourceRetrievedAt: source.retrievedAt || ''
      };
    }).sort(function (a, b) { return a.componentId.localeCompare(b.componentId); });
    return { valid: errors.length === 0, errors: errors, rows: rows };
  }
  function billOfMaterialsCsv(objects) {
    const report = billOfMaterials(objects);
    if (!report.valid) throw new Error('BOM export blocked: ' + report.errors.join(' '));
    const columns = [
      ['Manufacturer', 'manufacturer'], ['Model', 'model'], ['Part number', 'partNumber'],
      ['Description', 'description'], ['Quantity', 'quantity'], ['References', 'references'],
      ['Source publisher', 'sourcePublisher'], ['Source title', 'sourceTitle'],
      ['Source document revision', 'sourceDocumentRevision'], ['Source revision note', 'sourceRevisionNote'],
      ['Source URL', 'sourceUrl'], ['Source retrieved date', 'sourceRetrievedAt']
    ];
    function cell(value) {
      return spreadsheetCsvCell(value, ', ');
    }
    const lines = [columns.map(function (column) { return cell(column[0]); }).join(',')];
    report.rows.forEach(function (row) { lines.push(columns.map(function (column) { return cell(row[column[1]]); }).join(',')); });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }


  function wireList(input) {
    const project = !Array.isArray(input) && input && typeof input === 'object' ? input : null;
    const objects = project ? project.objects : input;
    const source = Array.isArray(objects) ? objects : [];
    const wires = source.filter(function (object) { return object && object.kind === 'wire'; });
    const errors = [];
    const seen = new Set();
    wires.forEach(function (wire, index) {
      if (typeof wire.id !== 'string' || !wire.id.trim()) errors.push('Wire ' + (index + 1) + ' has no stable object ID.');
      else if (seen.has(wire.id)) errors.push('Wire ID "' + wire.id + '" is duplicated.');
      else seen.add(wire.id);
    });
    source.forEach(function (object, index) {
      if (object && ['catalog-symbol', 'terminal', 'plc', 'motor', 'ground'].includes(object.kind)) {
        errors.push('Object ' + (object.ref || object.id || index + 1) + ': unverified legacy symbols cannot be used for a connected wire list.');
      }
    });
    const analysis = project ? analyzeProject(project) : analyze(source);
    const sheets = project ? analysis.sheets : [{ id: '', analysis: analysis }];
    if (project && !analysis.valid) errors.push(...analysis.errors);
    sheets.forEach(function (sheet) {
      sheet.analysis.errors.forEach(function (issue) {
        errors.push((issue.objectId ? issue.objectId + ': ' : '') + issue.message);
      });
    });
    if (errors.length) return { valid: false, errors: errors, rows: [] };

    const netByWire = new Map();
    const globalByLocal = new Map();
    if (project) analysis.globalNets.forEach(function (net) {
      net.localNetIds.forEach(function (id) { globalByLocal.set(id, net); });
    });
    sheets.forEach(function (sheet) {
      sheet.analysis.nets.forEach(function (net) {
        net.wireIds.forEach(function (id) { netByWire.set(id, project ? globalByLocal.get(net.id) : net); });
      });
    });
    const pinsBySheet = new Map();
    function sheetId(object) {
      return project ? (object.sheetId || sheets[0]?.id || '') : '';
    }
    source.forEach(function (instance) {
      if (!instance || instance.kind !== 'component-instance') return;
      const validation = validateInstance(instance);
      if (!validation.valid) return;
      const id = sheetId(instance);
      if (!pinsBySheet.has(id)) pinsBySheet.set(id, []);
      pinsBySheet.get(id).push(...worldPins(instance).map(function (pin) {
        return { ref: instance.ref, number: pin.number, x: pin.x, y: pin.y };
      }));
    });
    function refsAt(id, x, y) {
      return (pinsBySheet.get(id) || []).filter(function (pin) {
        return Math.abs(pin.x - x) <= EPSILON && Math.abs(pin.y - y) <= EPSILON;
      }).map(function (pin) { return pin.ref + ':' + pin.number; }).sort();
    }
    const rows = wires.map(function (wire) {
      const id = sheetId(wire);
      const net = netByWire.get(wire.id);
      const netPins = net ? net.pins.map(function (pin) { return pin.ref + ':' + pin.number; }).sort() : [];
      return {
        wireId: wire.id,
        ...(project ? { sheetId: id } : {}),
        ...(typeof wire.wireNumber === 'string' && wire.wireNumber.trim() ? { wireNumber: wire.wireNumber.trim() } : {}),
        ...(typeof wire.potential === 'string' && wire.potential.trim() ? { potential: wire.potential.trim() } : {}),
        ...(typeof wire.cableId === 'string' && wire.cableId ? { cableId: wire.cableId } : {}),
        ...(typeof wire.coreId === 'string' && wire.coreId ? { coreId: wire.coreId } : {}),
        netId: net ? net.id : '',
        startX: wire.x1,
        startY: wire.y1,
        bendX: wire.bends ? null : wire.x2,
        endX: wire.x2,
        endY: wire.y2,
        lengthMm: Number(wireRoutePoints(wire).reduce((length, point, index, points) => index
          ? length + Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) : length, 0).toFixed(6)),
        ...(wire.bends?.length ? { bends: wire.bends.map(point => point.x + ', ' + point.y) } : {}),
        startPinRefs: refsAt(id, wire.x1, wire.y1),
        endPinRefs: refsAt(id, wire.x2, wire.y2),
        netPinRefs: netPins
      };
    }).sort(function (a, b) { return a.wireId.localeCompare(b.wireId); });
    return { valid: true, errors: [], rows: rows };
  }

  function wireListCsv(input) {
    const report = wireList(input);
    if (!report.valid) throw new Error('Wire list export blocked: ' + report.errors.join(' '));
    const columns = [
      ['Wire ID', 'wireId'], ['Net ID', 'netId'], ['Start X (mm)', 'startX'],
      ['Start Y (mm)', 'startY'], ['Bend X (mm)', 'bendX'], ['End X (mm)', 'endX'],
      ['End Y (mm)', 'endY'], ['Route length (mm)', 'lengthMm'],
      ['Start pin references', 'startPinRefs'], ['End pin references', 'endPinRefs'],
      ['Connected pin references on net', 'netPinRefs']
    ];
    if (!Array.isArray(input) && input && typeof input === 'object') columns.unshift(['Sheet ID', 'sheetId']);
    if (report.rows.some(row => row.bends)) columns.push(['Route bends (X, Y mm)', 'bends']);
    if (report.rows.some(row => row.cableId || row.coreId)) columns.push(['Cable ID', 'cableId'], ['Core ID', 'coreId']);
    if (report.rows.some(row => row.wireNumber)) columns.push(['Wire number', 'wireNumber']);
    if (report.rows.some(row => row.potential)) columns.push(['Potential', 'potential']);
    return connectionReportCsv(columns, report.rows);
  }

  function cableScheduleCsv(project) {
    const report = wireList(project);
    if (!report.valid) throw new Error('Cable schedule export blocked: ' + report.errors.join(' '));
    const rows = report.rows.filter(row => row.cableId).sort((a, b) => a.cableId.localeCompare(b.cableId)
      || (a.coreId || '').localeCompare(b.coreId || '') || a.wireId.localeCompare(b.wireId));
    return connectionReportCsv([
      ['Cable ID', 'cableId'], ['Core ID', 'coreId'], ['Sheet ID', 'sheetId'],
      ['Wire ID', 'wireId'], ['Net ID', 'netId'], ['Connected pin references on net', 'netPinRefs']
    ], rows);
  }

  function projectPinIndex(analysis) {
    const pinKey = (instanceId, pinId) => JSON.stringify([instanceId, pinId]);
    const netByPin = new Map();
    const pinsByLocalNet = new Map(analysis.sheets.flatMap(sheet => sheet.analysis.nets.map(net => [
      net.id, net.pins.map(pin => ({ ...pin, sheetId: sheet.id }))
    ])));
    for (const net of analysis.globalNets) {
      const pins = net.localNetIds.flatMap(id => pinsByLocalNet.get(id));
      const indexedNet = { id: net.id, pins: pins };
      for (const pin of pins) netByPin.set(pinKey(pin.instanceId, pin.pinId), indexedNet);
    }
    const sheetNumbers = new Map(analysis.sheets.map(sheet => [sheet.id, sheet.number || sheet.id]));
    return { pinKey, netByPin, sheetNumbers };
  }

  function terminalList(project) {
    const analysis = analyzeProject(project);
    if (!analysis.valid) return { valid: false, errors: analysis.errors, rows: [] };
    const { pinKey, netByPin, sheetNumbers } = projectPinIndex(analysis);
    const rows = (project.objects || []).flatMap(function (object) {
      if (object?.kind !== 'component-instance') return [];
      const definition = component(object.componentId, object.customSymbol);
      if (!isTerminalDefinition(definition)) return [];
      const sheetId = object.sheetId || analysis.sheets[0].id;
      const properties = object.properties || {};
      return definition.symbol.pins.map(function (pin) {
        const key = pinKey(object.id, pin.id);
        const net = netByPin.get(key);
        return {
          sheet: sheetNumbers.get(sheetId), ref: object.ref, pin: pin.localNumber,
          strip: properties.terminalStrip || '', position: properties.position || '',
          marking: properties.marking || '', partNumber: definition.manufacturerPartNumber,
          netId: net?.id || '',
          connectedPins: (net?.pins || []).filter(other => pinKey(other.instanceId, other.pinId) !== key)
            .map(other => sheetNumbers.get(other.sheetId) + ' ' + other.ref + ':' + other.number).sort()
        };
      });
    }).sort((a, b) => a.sheet.localeCompare(b.sheet) || a.ref.localeCompare(b.ref) || a.pin.localeCompare(b.pin));
    return { valid: true, errors: [], rows: rows };
  }

  function terminalListCsv(project) {
    const report = terminalList(project);
    if (!report.valid) throw new Error('Terminal list export blocked: ' + report.errors.join(' '));
    return connectionReportCsv([
      ['Sheet', 'sheet'], ['Terminal reference', 'ref'], ['Pin', 'pin'], ['Strip', 'strip'],
      ['Position', 'position'], ['Marking', 'marking'], ['Part number', 'partNumber'],
      ['Net ID', 'netId'], ['Other pin references on net', 'connectedPins']
    ], report.rows);
  }

  function plcOutputPulse(project, plcId, terminal, durationMs) {
    if (!finite(durationMs) || durationMs <= 0) throw new Error('Pulse duration must be a positive number.');
    return plcOutputTimeline(project, plcId, terminal, [{ timeMs: 0, energized: true }, { timeMs: durationMs, energized: false }]);
  }
  function plcDigitalScenario(project, plcId, inputTerminal, outputTerminal, scanMs, transitions) {
    if (!Array.isArray(transitions)) throw new Error('Input transitions must be an array.');
    return plcDigitalRule(project, plcId, {
      inputs: [inputTerminal], operator: 'follow', outputTerminal, scanMs,
      transitions: transitions.map(transition => ({ ...transition, terminal: inputTerminal }))
    });
  }
  function plcDigitalRule(project, plcId, { inputs, operator, outputTerminal, scanMs, transitions, sourceTerminations = [] }) {
    if (!finite(scanMs) || scanMs <= 0) throw new Error('Scan interval must be a positive number.');
    if (!Array.isArray(transitions)) throw new Error('Input transitions must be an array.');
    const arity = { follow: 1, and: 2, or: 2 };
    if (!Object.hasOwn(arity, operator) || !Array.isArray(inputs) || inputs.length !== arity[operator]
      || new Set(inputs).size !== inputs.length) throw new Error('Choose distinct inputs for the selected PLC rule.');
    if (!Array.isArray(sourceTerminations) || sourceTerminations.length > inputs.length
      || sourceTerminations.some(value => value !== '' && !plcFieldTerminal(value))) throw new Error('Enter field terminals as reference:pin.');
    const scans = new Map();
    const lastTimes = new Map();
    for (const transition of transitions) {
      if (!inputs.includes(transition?.terminal) || !finite(transition.timeMs) || transition.timeMs < 0
        || transition.timeMs <= (lastTimes.get(transition.terminal) ?? -1)
        || typeof transition.active !== 'boolean') {
        throw new Error('Transitions need a configured input, increasing nonnegative times per input, and Boolean states.');
      }
      lastTimes.set(transition.terminal, transition.timeMs);
      const timeMs = Math.ceil(transition.timeMs / scanMs) * scanMs;
      if (!finite(timeMs)) throw new Error('Input transition exceeds the supported scan interval.');
      if (!scans.has(timeMs)) scans.set(timeMs, new Map());
      scans.get(timeMs).set(transition.terminal, transition.active);
    }
    let active = false;
    const sampled = new Map();
    const outputTransitions = [];
    for (const [timeMs, changes] of [...scans].sort(([a],[b])=>a-b)) {
      for (const [terminal, level] of changes) sampled.set(terminal, level);
      const next = operator === 'and' ? inputs.every(terminal => sampled.get(terminal) === true)
        : inputs.some(terminal => sampled.get(terminal) === true);
      if (next === active) continue;
      active = next;
      outputTransitions.push({ timeMs, energized: active });
    }
    return { ...plcOutputTimeline(project, plcId, outputTerminal, outputTransitions, inputs, sourceTerminations), outputTransitions };
  }
  function plcOutputTimeline(project, plcId, terminal, transitions, inputTerminals = [], sourceTerminations = []) {
    const plc = project.objects.find(object => object.id === plcId && object.kind === 'component-instance');
    if (plc?.componentId !== 'siemens-6es7212-1ae40-0xb0') throw new Error('Select a supported CPU 1212C DC/DC/DC.');
    const definition = component(plc.componentId);
    const output = definition.symbol.pins.find(pin => pin.localNumber === terminal && plcChannelType(pin) === 'DQ');
    if (!output) throw new Error('Select a PLC digital output.');
    const analysis = analyzeProject(project);
    if (!analysis.valid) throw new Error(analysis.errors.join(' '));
    const { pinKey, netByPin } = projectPinIndex(analysis);
    const netAt = (instance, pinId) => netByPin.get(pinKey(instance.id, pinId));
    const cpuFeed = netAt(plc, 'x10-1'), cpuReturn = netAt(plc, 'x10-2');
    const groupFeed = netAt(plc, 'x12-1'), groupReturn = netAt(plc, 'x12-2');
    const supply = project.objects.find(object => {
      if (object.kind !== 'component-instance') return false;
      const profile = dcSupplyProfile(component(object.componentId, object.customSymbol));
      if (profile?.voltage !== 24 || !cpuFeed || !cpuReturn || cpuFeed === cpuReturn) return false;
      return cpuFeed === groupFeed && cpuReturn === groupReturn
        && netAt(object, profile.positive) === cpuFeed && netAt(object, profile.negative) === cpuReturn;
    });
    if (!supply) throw new Error('The PLC CPU and output group need connected 24 V and return paths.');
    for (const [index, inputTerminal] of inputTerminals.entries()) {
      const input = definition.symbol.pins.find(pin => pin.localNumber === inputTerminal && plcChannelType(pin) === 'DI');
      if (!input) throw new Error('Select a PLC digital input.');
      if (netAt(plc, 'x10-6') !== cpuReturn) throw new Error('Connect the PLC digital input reference to the supply return.');
      const inputNet = netAt(plc, input.id);
      if (!inputNet?.pins.some(pin => pin.instanceId !== plc.id) || inputNet === cpuFeed || inputNet === cpuReturn) {
        throw new Error('The scenario needs a wired digital input that is separate from the supply rails.');
      }
      const sourceTerminal = sourceTerminations[index];
      if (!sourceTerminal) continue;
      const parsed = plcFieldTerminal(sourceTerminal);
      if (!parsed) throw new Error('Enter a field terminal as reference:pin.');
      const [, ref, number] = parsed;
      const candidates = project.objects.filter(object => object.kind === 'component-instance' && object.ref === ref);
      const source = candidates.length === 1 ? candidates[0] : null;
      const def = component(source?.componentId, source?.customSymbol);
      const pin = def && isTerminalDefinition(def) && def.symbol.pins.find(pin => pin.localNumber === number);
      if (!pin) throw new Error('Field terminal '+sourceTerminal+' is missing or ambiguous.');
      if (netAt(source, pin.id) !== inputNet) throw new Error(sourceTerminal+' has no continuity to '+inputTerminal+'.');
    }
    const command = netAt(plc, output.id);
    if (command === groupFeed || command === groupReturn) throw new Error('The output is tied directly to a supply rail.');
    const relays = project.objects.filter(object => {
      if (!command || object.kind !== 'component-instance') return false;
      const def = component(object.componentId, object.customSymbol);
      return relayTimingProfile(def) && def.specifications.nominalCoilVoltage?.value === 24
        && netAt(object, 'coil-a1') === command && netAt(object, 'coil-a2') === groupReturn;
    });
    return { terminal, supply: supply.ref, relays: relays.map(relay => ({
      ref: relay.ref, instanceId: relay.id, timeline: relayContactTimeline(relay, transitions)
    })) };
  }
  function plcRelayLoadEstimate(project, pulse, seriesResistanceOhms) {
    if (!finite(seriesResistanceOhms) || seriesResistanceOhms < 0) throw new Error('Series resistance must be nonnegative.');
    if (!pulse.relays.length) return null;
    const load = pulse.relays.map(relay => {
      const instance = project.objects.find(object => object.id === relay.instanceId);
      const specifications = component(instance?.componentId, instance?.customSymbol)?.specifications;
      const voltage = specifications?.nominalCoilVoltage;
      const current = specifications?.typicalInputCurrent;
      const currentAmps = current?.unit === 'mA' ? current.value / 1000 : current?.unit === 'A' ? current.value : NaN;
      if (voltage?.value !== 24 || !finite(currentAmps) || currentAmps <= 0) {
        throw new Error('Relay '+relay.ref+' needs a catalog typical coil current for the load estimate.');
      }
      return { ref: relay.ref, resistanceOhms: voltage.value / currentAmps };
    });
    const conductance = load.reduce((total, relay) => total + 1 / relay.resistanceOhms, 0);
    const coilVoltage = 24 / (1 + seriesResistanceOhms * conductance);
    return {
      coilVoltage, dropVoltage: 24 - coilVoltage,
      currentAmps: coilVoltage * conductance,
      coils: load.map(relay => ({ ...relay, currentAmps: coilVoltage / relay.resistanceOhms }))
    };
  }
  function plcIoList(project) {
    const analysis = analyzeProject(project);
    if (!analysis.valid) return { valid: false, errors: analysis.errors, rows: [] };
    const { pinKey, netByPin, sheetNumbers } = projectPinIndex(analysis);
    const rows = [];
    for (const object of project.objects) {
      if (object?.kind !== 'component-instance') continue;
      const definition = component(object.componentId, object.customSymbol);
      if (!definition?.plc) continue;
      const sheet = sheetNumbers.get(object.sheetId || analysis.sheets[0].id);
      for (const pin of definition.symbol.pins) {
        const type = plcChannelType(pin);
        if (!type) continue;
        const key = pinKey(object.id, pin.id);
        const net = netByPin.get(key);
        const connectedPins = (net?.pins || []).filter(other => pinKey(other.instanceId, other.pinId) !== key)
          .map(other => sheetNumbers.get(other.sheetId) + ' ' + other.ref + ':' + other.number).sort();
        rows.push({
          sheet, ref: object.ref, partNumber: definition.manufacturerPartNumber, terminal: pin.localNumber,
          channel: pin.name, type, netId: net?.id || '', connectedPins
        });
      }
    }
    return { valid: true, errors: [], rows };
  }

  function plcIoListCsv(project) {
    const report = plcIoList(project);
    if (!report.valid) throw new Error('PLC I/O list export blocked: ' + report.errors.join(' '));
    return connectionReportCsv([
      ['Sheet', 'sheet'], ['PLC reference', 'ref'], ['Part number', 'partNumber'],
      ['Terminal', 'terminal'], ['Hardware channel', 'channel'], ['Channel type', 'type'],
      ['Net ID', 'netId'], ['Other pin references on net', 'connectedPins']
    ], report.rows);
  }

  function deviceIndexCsv(project) {
    const validation = validateProject(project);
    if (!validation.valid) throw new Error('Device index export blocked: ' + validation.errors.join(' '));
    const sheets = project.projectModel?.sheets || project.sheets || [];
    const sheetNumbers = new Map(sheets.map(sheet => [sheet.id, sheet.number || sheet.name || sheet.id]));
    const sheetOrder = new Map(sheets.map((sheet, index) => [sheet.id, index]));
    const rows = project.objects.filter(object => object.kind === 'component-instance').map(object => {
      const definition = component(object.componentId, object.customSymbol);
      const sheetId = object.sheetId || project.activeSheet || sheets[0]?.id;
      return {
        sheetId,
        sheet: sheetNumbers.get(sheetId) || sheetId,
        ref: object.ref,
        manufacturer: definition.manufacturer,
        partNumber: definition.manufacturerPartNumber,
        model: definition.model,
        description: definition.name
      };
    }).sort((a, b) => (sheetOrder.get(a.sheetId) ?? 0) - (sheetOrder.get(b.sheetId) ?? 0)
      || a.ref.localeCompare(b.ref, 'en', { numeric: true }));
    return connectionReportCsv([
      ['Sheet', 'sheet'], ['Reference', 'ref'], ['Manufacturer', 'manufacturer'],
      ['Part number', 'partNumber'], ['Model', 'model'], ['Description', 'description']
    ], rows);
  }

  function sheetIndexCsv(project) {
    const validation = validateProject(project);
    if (!validation.valid) throw new Error('Sheet index export blocked: ' + validation.errors.join(' '));
    const sections = new Map((project.projectModel?.sections || []).map(section => [section.id, section.name]));
    const sheets = project.projectModel?.sheets || project.sheets || [];
    const rows = sheets.map(sheet => {
      const sectionId = sheet.sectionId || sheet.projectSectionId;
      return { ...sheet, section: sections.get(sectionId) || sectionId };
    });
    return connectionReportCsv([
      ['Sheet', 'number'], ['Title', 'name'], ['Section', 'section'], ['Description', 'description'],
      ['Paper size', 'paperSize'], ['Orientation', 'orientation'], ['Scale', 'scale'], ['Revision', 'revision']
    ], rows);
  }

  function spreadsheetCsvCell(value, listSeparator) {
    let text = Array.isArray(value) ? value.join(listSeparator) : String(value ?? '');
    if (typeof value !== 'number' && /^[\s\uFEFF]*(?:[=+\-@\t\r\n])/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function connectionReportCsv(columns, rows) {
    function cell(value) {
      return spreadsheetCsvCell(value, '; ');
    }
    const lines = [columns.map(function (column) { return cell(column[0]); }).join(',')];
    rows.forEach(function (row) {
      lines.push(columns.map(function (column) { return cell(row[column[1]]); }).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  root.AdigunCADEngine = Object.freeze({
    componentSchemaVersion: COMPONENT_SCHEMA_VERSION,
    maxSymbolScale: MAX_SYMBOL_SCALE,
    readableSymbolScale,
    netSchemaVersion: 1,
    projectFormat: PROJECT_FORMAT,
    projectVersion: PROJECT_VERSION,
    component: component,
    customSymbolDefinition: customSymbolDefinition,
    catalog: catalog,
    catalogItem: catalogItem,
    createInstance: createInstance,
    relayContactTimeline: relayContactTimeline,
    relayCircuitTimeline: relayCircuitTimeline,
    dcSupplyProfile: dcSupplyProfile,
    dcSupplyTrace: dcSupplyTrace,
    plcOutputPulse: plcOutputPulse,
    plcDigitalScenario: plcDigitalScenario,
    plcDigitalRule: plcDigitalRule,
    plcRelayLoadEstimate: plcRelayLoadEstimate,
    relayTimingProfile: relayTimingProfile,
    createPanelEnvelope: createPanelEnvelope,
    createProjectModel: createProjectModel,
    copyExampleProject: copyExampleProject,
    fitDrawingToPage: fitDrawingToPage,
    invertDrawingTransform: invertDrawingTransform,
    viewportViewBox: viewportViewBox,
    zoomViewAt: zoomViewAt,
    defaultProjectSections: function () { return clone(DEFAULT_PROJECT_SECTIONS); },
    addProjectSection: addProjectSection,
    renameProjectSection: renameProjectSection,
    addProjectSheet: addProjectSheet,
    setProjectSheetPaperFormat: setProjectSheetPaperFormat,
    projectSheetMargins: projectSheetMargins,
    setProjectSheetMargin: setProjectSheetMargin,
    setProjectSheetDrawingScale: setProjectSheetDrawingScale,
    projectSheetDrawingScaleFactor: projectSheetDrawingScaleFactor,
    renameProjectSheet: renameProjectSheet,
    moveProjectSheet: moveProjectSheet,
    deleteProjectSheet: deleteProjectSheet,
    detachDeletedDrawingObjects: detachDeletedDrawingObjects,
    renumberProjectSheets: renumberProjectSheets,
    moveInstance: moveInstance,
    reorderObject: reorderObject,
    resizeGraphicObject: resizeGraphicObject,
    rotateInstance: rotateInstance,
    validateInstance: validateInstance,
    worldPins: worldPins,
    componentTerminalLayout,
    validateProject: validateProject,
    serializeProject: serializeProject,
    parseProject: parseProject,
    analyze: analyze,
    analyzeProject: analyzeProject,
    projectElectricalReport: projectElectricalReport,
    crossSheetConnectors: crossSheetConnectors,
    billOfMaterials: billOfMaterials,
    billOfMaterialsCsv: billOfMaterialsCsv,
    wireList: wireList,
    wireListCsv: wireListCsv,
    wireRoutePoints: wireRoutePoints,
    fuseLinkGeometry: fuseLinkGeometry,
    nhFuseBaseGeometry: nhFuseBaseGeometry,
    moldedCaseBreakerGeometry: moldedCaseBreakerGeometry,
    overheadSurgeArresterGeometry: overheadSurgeArresterGeometry,
    modularSurgeGeometry: modularSurgeGeometry,
    transformerGeometry: transformerGeometry,
    deltaCapacitorGeometry: deltaCapacitorGeometry,
    etimatBreakerGeometry: etimatBreakerGeometry,
    disconnectTerminalGeometry: disconnectTerminalGeometry,
    coilAndContactGeometry: coilAndContactGeometry,
    camSwitchGeometry: camSwitchGeometry,
    cableScheduleCsv: cableScheduleCsv,
    terminalList: terminalList,
    terminalListCsv: terminalListCsv,
    plcIoList: plcIoList,
    plcIoListCsv: plcIoListCsv,
    deviceIndexCsv: deviceIndexCsv,
    sheetIndexCsv: sheetIndexCsv
  });
})(typeof window !== 'undefined' ? window : globalThis);


