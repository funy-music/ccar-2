// Unity-style Map Editor for DRIFT & STUNT 3D (Three.js)
// Keeps the same public API and saved-map format as the original editor.

const STORAGE_KEY = 'threejs_car_custom_maps_v1';
const STEP_90_RAD = Math.PI / 2;

function snapTo90DegRad(rad) {
  const deg = ((((Number(rad) || 0) * 180) / Math.PI) % 360 + 360) % 360;
  const snappedDeg = (Math.round(deg / 90) * 90) % 360;
  return (snappedDeg * Math.PI) / 180;
}

export function loadSavedCustomMaps() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Could not load custom maps:', error);
    return [];
  }
}

export function saveCustomMapToStorage(mapDef) {
  const maps = loadSavedCustomMaps();
  const index = maps.findIndex((map) => map.id === mapDef.id);
  if (index >= 0) maps[index] = mapDef;
  else maps.push(mapDef);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(maps));
  return maps;
}

export function deleteCustomMapFromStorage(mapId) {
  const maps = loadSavedCustomMaps().filter((map) => map.id !== mapId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(maps));
  return maps;
}

function createCleanRampGeometry(THREE, width = 10, height = 3.2, length = 14) {
  const hw = width / 2;
  const hl = length / 2;

  const positions = new Float32Array([
    -hw, 0,  hl,   hw, 0,  hl,   hw, height, -hl,
    -hw, 0,  hl,   hw, height, -hl,  -hw, height, -hl,

     hw, 0,  hl,   hw, 0, -hl,   hw, height, -hl,

    -hw, 0,  hl,  -hw, height, -hl, -hw, 0, -hl,

    -hw, 0, -hl,  -hw, height, -hl,  hw, height, -hl,
    -hw, 0, -hl,   hw, height, -hl,  hw, 0, -hl,

    -hw, 0, -hl,   hw, 0, -hl,   hw, 0,  hl,
    -hw, 0, -hl,   hw, 0,  hl,  -hw, 0,  hl
  ]);

  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,

    0, 0,  1, 0,  1, 1,

    0, 0,  1, 1,  1, 0,

    0, 0,  0, 1,  1, 1,
    0, 0,  1, 1,  1, 0,

    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

const EDITOR_CSS = `
  .dse-editor, .dse-editor * {
    box-sizing: border-box;
  }

  .dse-editor button,
  .dse-editor input,
  .dse-editor textarea {
    font: inherit;
  }

  .dse-editor button {
    color: #e5e7eb;
    cursor: pointer;
  }

  .dse-editor button:hover {
    filter: brightness(1.18);
  }

  .dse-editor button:disabled {
    opacity: .38;
    cursor: not-allowed;
  }

  .dse-panel {
    background: #24272d;
    color: #e5e7eb;
    border-color: #3d424c;
  }

  .dse-section-title {
    padding: 10px 12px;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 1.1px;
    color: #aeb8c8;
    border-bottom: 1px solid #3b4049;
  }

  .dse-row {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 9px;
  }

  .dse-btn {
    border: 1px solid #454b56;
    border-radius: 4px;
    background: #343943;
    padding: 6px 9px;
    font-size: 11px;
  }

  .dse-btn.active {
    background: #315b80;
    border-color: #5c91bd;
  }

  .dse-input {
    width: 100%;
    min-width: 0;
    padding: 6px 7px;
    border: 1px solid #454b56;
    border-radius: 4px;
    background: #17191e;
    color: #f8fafc;
    font-size: 11px;
  }

  .dse-object-row {
    display: block;
    width: 100%;
    text-align: left;
    padding: 7px 9px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: #d1d5db;
    font-size: 11px;
  }

  .dse-object-row.selected {
    background: #315b80;
    color: white;
  }

  .dse-muted {
    color: #9ca3af;
    font-size: 10px;
    line-height: 1.5;
  }
`;

export function createMapEditorController({
  THREE,
  scene,
  camera,
  renderer,
  ROAD_Y,
  gameTex,
  onExitEditor,
  onSaveComplete,
  onRequestSaveMap = null
}) {
  if (!THREE || !scene || !camera || !renderer) {
    throw new Error('Map Editor needs THREE, scene, camera and renderer.');
  }

  const groundPresets = [
    { key: 'map1GroundTex', label: 'Green Grass · Map 1', bgHex: 0x87ceeb },
    { key: 'map2GroundTex', label: 'Forest Ground · Map 2', bgHex: 0x7dd3fc },
    { key: 'map3GroundTex', label: 'Industrial Sand · Map 3', bgHex: 0xfde68a },
    { key: 'map4GroundTex', label: 'Neon Night · Map 4', bgHex: 0x0b1120 },
    { key: 'map5GroundTex', label: 'Slate Stone · Map 5', bgHex: 0x93c5fd },
    { key: 'map1PadTex', label: 'Drift Grid Pad', bgHex: 0x1e293b }
  ];

  let isActive = false;
  let editingMapId = null;
  let editingMapAuthor = null;
  let selectedTool = 'select';
  let selectedGroundKey = 'map1GroundTex';
  let spawnSelected = false;

  let draftItems = [];
  let draftSpawn = {
    x: 0,
    y: 0,
    z: 32,
    heading: Math.PI
  };

  let selectedIndex = -1;
  let snapEnabled = true;
  const snapStep = 0.5;

  let history = [];
  let historyIndex = -1;
  let restoringHistory = false;

  const editorCam = {
    pos: new THREE.Vector3(0, 18, 52),
    yaw: 0,
    pitch: -0.34,
    rightDown: false,
    movedRightDrag: false,
    lastX: 0,
    lastY: 0,
    moveSpeed: 28,
    keys: {
      w: false,
      a: false,
      s: false,
      d: false,
      q: false,
      e: false
    }
  };

  const dragState = {
    active: false,
    axis: null,
    startWorld: new THREE.Vector3(),
    startItem: {
      x: 0,
      z: 0
    }
  };

  const editorGroup = new THREE.Group();
  editorGroup.visible = false;
  scene.add(editorGroup);

  const groundMat = new THREE.MeshStandardMaterial({
    map: gameTex?.[selectedGroundKey] || null,
    roughness: 0.95
  });

  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    groundMat
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = ROAD_Y;
  editorGroup.add(groundMesh);

  const gridMesh = new THREE.GridHelper(1000, 100, 0x38bdf8, 0x334155);
  gridMesh.position.y = ROAD_Y + 0.015;
  editorGroup.add(gridMesh);

  const rampGeometry = createCleanRampGeometry(THREE, 10, 3.2, 14);
  const boxGeometry = new THREE.BoxGeometry(6, 3.2, 5);
  const coneGeometry = new THREE.ConeGeometry(0.36, 0.92, 12);
  const barrelGeometry = new THREE.CylinderGeometry(0.44, 0.44, 0.96, 14);

  const materials = {
    ramp: new THREE.MeshStandardMaterial({
      map: gameTex?.map1RampTex || null,
      color: 0xffffff,
      roughness: 0.75,
      side: THREE.DoubleSide
    }),
    box: new THREE.MeshStandardMaterial({
      map: gameTex?.metalRibTex || null,
      color: 0x64748b,
      roughness: 0.78
    }),
    cone: new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.6
    }),
    barrel: new THREE.MeshStandardMaterial({
      map: gameTex?.map1BarrelTex || null,
      color: 0xffffff,
      roughness: 0.65
    })
  };

  const placedGroup = new THREE.Group();
  editorGroup.add(placedGroup);

  const spawnGroup = new THREE.Group();
  const spawnPad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.5, 0.14, 20),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  spawnPad.position.y = 0.07;

  const spawnArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.65, 1.6, 4),
    new THREE.MeshBasicMaterial({ color: 0x4ade80 })
  );
  spawnArrow.rotation.x = Math.PI / 2;
  spawnArrow.position.set(0, 0.9, 0.6);

  spawnGroup.add(spawnPad, spawnArrow);
  editorGroup.add(spawnGroup);

  const selectionBox = new THREE.BoxHelper(
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)),
    0xfacc15
  );
  selectionBox.visible = false;
  editorGroup.add(selectionBox);

  const gizmoGroup = new THREE.Group();
  gizmoGroup.visible = false;
  editorGroup.add(gizmoGroup);

  const moveGizmo = new THREE.Group();
  gizmoGroup.add(moveGizmo);

  const axisXMaterial = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    depthTest: false,
    depthWrite: false
  });

  const axisZMaterial = new THREE.MeshBasicMaterial({
    color: 0x3b82f6,
    depthTest: false,
    depthWrite: false
  });

  function markMoveGizmo(mesh, axis) {
    mesh.userData.gizmoAxis = axis;
    mesh.userData.isTransformGizmo = true;
    mesh.renderOrder = 999;
    return mesh;
  }

  function addMoveAxis(axis, material, rotation, shaftPosition, tipPosition) {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 4.5, 10),
      material
    );
    shaft.rotation.set(rotation.x, rotation.y, rotation.z);
    shaft.position.set(shaftPosition.x, shaftPosition.y, shaftPosition.z);
    markMoveGizmo(shaft, axis);

    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.35, 0.9, 12),
      material
    );
    tip.rotation.set(rotation.x, rotation.y, rotation.z);
    tip.position.set(tipPosition.x, tipPosition.y, tipPosition.z);
    markMoveGizmo(tip, axis);

    moveGizmo.add(shaft, tip);
  }

  addMoveAxis(
    'x',
    axisXMaterial,
    { x: 0, y: 0, z: -Math.PI / 2 },
    { x: 2.25, y: 0, z: 0 },
    { x: 4.8, y: 0, z: 0 }
  );

  addMoveAxis(
    'z',
    axisZMaterial,
    { x: Math.PI / 2, y: 0, z: 0 },
    { x: 0, y: 0, z: 2.25 },
    { x: 0, y: 0, z: 4.8 }
  );

  const cursorRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 1.05, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  cursorRing.rotation.x = -Math.PI / 2;
  cursorRing.position.y = ROAD_Y + 0.05;
  editorGroup.add(cursorRing);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ROAD_Y);
  const hitPoint = new THREE.Vector3();

  const styleElement = document.createElement('style');
  styleElement.textContent = EDITOR_CSS;
  document.head.appendChild(styleElement);

  function makePanel(id, cssText) {
    const panel = document.createElement('aside');
    panel.id = id;
    panel.className = 'dse-editor dse-panel';
    panel.style.cssText = cssText;
    panel.style.display = 'none';
    document.body.appendChild(panel);
    return panel;
  }

  const toolbar = document.createElement('header');
  toolbar.id = 'dse-toolbar';
  toolbar.className = 'dse-editor';
  toolbar.style.cssText =
    'position:fixed;top:0;left:0;right:0;height:46px;' +
    'display:none;align-items:center;gap:6px;padding:0 10px;' +
    'background:#202329;color:#e5e7eb;border-bottom:1px solid #3d424c;' +
    'font:12px Inter,system-ui,sans-serif;z-index:10000;box-sizing:border-box;';
  document.body.appendChild(toolbar);

  const brand = document.createElement('strong');
  brand.textContent = 'DRIFT & STUNT 3D';
  brand.style.cssText =
    'font-size:11px;letter-spacing:.8px;color:#dbeafe;margin-right:10px;white-space:nowrap;';
  toolbar.appendChild(brand);

  const hierarchy = makePanel(
    'dse-hierarchy',
    'position:fixed;top:46px;left:0;bottom:25px;width:225px;' +
    'flex-direction:column;border-right:1px solid #3d424c;' +
    'font:12px Inter,system-ui,sans-serif;z-index:9999;'
  );

  const hierarchyTitle = document.createElement('div');
  hierarchyTitle.className = 'dse-section-title';
  hierarchyTitle.textContent = 'HIERARCHY';
  hierarchy.appendChild(hierarchyTitle);

  const hierarchyList = document.createElement('div');
  hierarchyList.style.cssText = 'flex:1;overflow:auto;padding:6px;';
  hierarchy.appendChild(hierarchyList);

  const hierarchyFooter = document.createElement('div');
  hierarchyFooter.className = 'dse-muted';
  hierarchyFooter.style.cssText = 'padding:8px;border-top:1px solid #3b4049;';
  hierarchyFooter.textContent = 'Scene Objects';
  hierarchy.appendChild(hierarchyFooter);

  const inspector = makePanel(
    'dse-inspector',
    'position:fixed;top:46px;right:0;bottom:25px;width:300px;' +
    'display:none;flex-direction:column;gap:10px;' +
    'padding:0 0 12px;overflow:auto;border-left:1px solid #3d424c;' +
    'font:12px Inter,system-ui,sans-serif;z-index:9999;'
  );

  const inspectorTitle = document.createElement('div');
  inspectorTitle.className = 'dse-section-title';
  inspectorTitle.textContent = 'INSPECTOR';
  inspector.appendChild(inspectorTitle);

  const mapNameLabel = document.createElement('label');
  mapNameLabel.textContent = 'Map Name';
  mapNameLabel.style.cssText =
    'padding:0 12px;color:#cbd5e1;font-size:11px;font-weight:700;';
  inspector.appendChild(mapNameLabel);

  const mapNameInput = document.createElement('input');
  mapNameInput.className = 'dse-input';
  mapNameInput.style.margin = '0 12px';
  mapNameInput.style.width = 'calc(100% - 24px)';
  mapNameInput.type = 'text';
  inspector.appendChild(mapNameInput);

  function addInspectorSection(title) {
    const section = document.createElement('div');
    section.className = 'dse-section-title';
    section.textContent = title;
    inspector.appendChild(section);
    return section;
  }

  addInspectorSection('TRANSFORM');

  const selectionInfo = document.createElement('div');
  selectionInfo.className = 'dse-muted';
  selectionInfo.style.padding = '0 12px';
  selectionInfo.textContent = 'No object selected';
  inspector.appendChild(selectionInfo);

  const transformGrid = document.createElement('div');
  transformGrid.style.cssText =
    'display:grid;grid-template-columns:72px 1fr;gap:7px 8px;' +
    'align-items:center;padding:0 12px;';
  inspector.appendChild(transformGrid);

  const transformInputs = {};

  function addTransformInput(key, label, step = '0.5') {
    const labelEl = document.createElement('label');
    labelEl.textContent = label;
    labelEl.style.cssText = 'color:#9ca3af;font-size:11px;';

    const input = document.createElement('input');
    input.className = 'dse-input';
    input.type = 'number';
    input.step = step;

    transformGrid.append(labelEl, input);
    transformInputs[key] = input;
    input.disabled = true;

    input.addEventListener('change', () => {
      const item = draftItems[selectedIndex];
      if (!item) return;

      const value = Number(input.value);
      if (!Number.isFinite(value)) return;

      item[key] = value;
      item.y = 0;
      commitHistory();
      rebuildMeshes();
    });
  }

  addTransformInput('x', 'Position X');
  addTransformInput('z', 'Position Z');

  const rotLabelEl = document.createElement('label');
  rotLabelEl.textContent = 'Rotate 90°';
  rotLabelEl.style.cssText = 'color:#9ca3af;font-size:11px;';

  const rotButtonsWrap = document.createElement('div');
  rotButtonsWrap.style.cssText = 'display:flex;gap:6px;';

  const rotateCCWButton = document.createElement('button');
  rotateCCWButton.className = 'dse-btn';
  rotateCCWButton.style.flex = '1';
  rotateCCWButton.textContent = '-90°';
  rotateCCWButton.addEventListener('click', () => rotateSelected90(-1));

  const rotateCWButton = document.createElement('button');
  rotateCWButton.className = 'dse-btn';
  rotateCWButton.style.flex = '1';
  rotateCWButton.textContent = '+90° (R)';
  rotateCWButton.addEventListener('click', () => rotateSelected90(1));

  rotButtonsWrap.append(rotateCCWButton, rotateCWButton);
  transformGrid.append(rotLabelEl, rotButtonsWrap);

  const selectionActions = document.createElement('div');
  selectionActions.className = 'dse-row';

  const duplicateButton = document.createElement('button');
  duplicateButton.className = 'dse-btn';
  duplicateButton.textContent = 'Duplicate  Ctrl+D';
  duplicateButton.addEventListener('click', duplicateSelectedItem);

  const deleteButton = document.createElement('button');
  deleteButton.className = 'dse-btn';
  deleteButton.textContent = 'Delete';
  deleteButton.addEventListener('click', deleteSelectedItem);

  selectionActions.append(duplicateButton, deleteButton);
  inspector.appendChild(selectionActions);

  addInspectorSection('JSON MAP DATA');

  const jsonActions = document.createElement('div');
  jsonActions.className = 'dse-row';

  const exportJsonBtn = document.createElement('button');
  exportJsonBtn.className = 'dse-btn';
  exportJsonBtn.style.flex = '1';
  exportJsonBtn.textContent = 'Export JSON';

  const importJsonBtn = document.createElement('button');
  importJsonBtn.className = 'dse-btn';
  importJsonBtn.style.flex = '1';
  importJsonBtn.textContent = 'Import JSON';

  jsonActions.append(exportJsonBtn, importJsonBtn);
  inspector.appendChild(jsonActions);

  const jsonBox = document.createElement('textarea');
  jsonBox.className = 'dse-input';
  jsonBox.rows = 4;
  jsonBox.placeholder = 'Paste map JSON to Import or click Export JSON...';
  jsonBox.style.cssText =
    'margin:0 12px;width:calc(100% - 24px);resize:vertical;font-family:monospace;font-size:10px;';
  inspector.appendChild(jsonBox);

  exportJsonBtn.addEventListener('click', () => {
    const payload = {
      name: mapNameInput.value.trim() || 'Custom Map',
      groundKey: selectedGroundKey,
      spawn: { ...draftSpawn },
      items: draftItems.map((item) => ({
        type: item.type,
        name: item.name,
        x: Number(item.x) || 0,
        y: 0,
        z: Number(item.z) || 0,
        yaw: snapTo90DegRad(item.yaw || 0),
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1
      }))
    };
    const text = JSON.stringify(payload, null, 2);
    jsonBox.value = text;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setStatus('Map JSON exported (copied to clipboard if supported).');
  });

  importJsonBtn.addEventListener('click', () => {
    try {
      const raw = jsonBox.value.trim();
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      if (parsed.name) mapNameInput.value = String(parsed.name);
      if (parsed.groundKey && groundPresets.some((g) => g.key === parsed.groundKey)) {
        selectedGroundKey = parsed.groundKey;
        applyGroundTexture(selectedGroundKey);
      }
      if (parsed.spawn && typeof parsed.spawn === 'object') {
        draftSpawn = {
          x: Number(parsed.spawn.x) || 0,
          y: 0,
          z: Number(parsed.spawn.z) || 32,
          heading: Number.isFinite(Number(parsed.spawn.heading))
            ? Number(parsed.spawn.heading)
            : Math.PI
        };
      }
      if (Array.isArray(parsed.items)) {
        draftItems = parsed.items
          .filter((it) => it && ['ramp', 'box', 'cone', 'barrel'].includes(it.type))
          .map((it, idx) => ({
            type: it.type,
            name: it.name || `${it.type} ${idx + 1}`,
            x: Number(it.x) || 0,
            y: 0,
            z: Number(it.z) || 0,
            yaw: snapTo90DegRad(it.yaw || 0),
            scaleX: 1,
            scaleY: 1,
            scaleZ: 1
          }));
      }
      selectedIndex = -1;
      spawnSelected = false;
      commitHistory();
      rebuildMeshes();
      setStatus('Map JSON imported successfully.');
    } catch (err) {
      setStatus(`JSON Error: ${err.message}`);
    }
  });

  addInspectorSection('ENVIRONMENT');

  const groundGrid = document.createElement('div');
  groundGrid.style.cssText =
    'display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:0 12px;';
  inspector.appendChild(groundGrid);

  const groundButtons = {};

  function applyGroundTexture(key) {
    selectedGroundKey = key;
    const preset =
      groundPresets.find((item) => item.key === key) || groundPresets[0];

    groundMat.map = gameTex?.[key] || gameTex?.map1GroundTex || null;
    groundMat.needsUpdate = true;

    if (scene.background?.setHex) {
      scene.background.setHex(preset.bgHex);
    } else {
      scene.background = new THREE.Color(preset.bgHex);
    }

    if (scene.fog?.color?.setHex) {
      scene.fog.color.setHex(preset.bgHex);
    }

    for (const groundPreset of groundPresets) {
      const button = groundButtons[groundPreset.key];
      if (button) {
        button.classList.toggle('active', groundPreset.key === selectedGroundKey);
      }
    }
  }

  groundPresets.forEach((preset) => {
    const button = document.createElement('button');
    button.className = 'dse-btn';
    button.textContent = preset.label;
    button.addEventListener('click', () => {
      applyGroundTexture(preset.key);
      commitHistory();
    });
    groundGrid.appendChild(button);
    groundButtons[preset.key] = button;
  });

  addInspectorSection('CREATE OBJECT');

  const objectGrid = document.createElement('div');
  objectGrid.style.cssText =
    'display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:0 12px;';
  inspector.appendChild(objectGrid);

  const objectTypes = [
    { id: 'ramp', label: '+ Ramp' },
    { id: 'box', label: '+ Block' },
    { id: 'cone', label: '+ Cone' },
    { id: 'barrel', label: '+ Barrel' },
    { id: 'spawn', label: '+ Spawn' }
  ];

  const toolButtons = {};

  function setTool(tool) {
    selectedTool = tool;
    Object.entries(toolButtons).forEach(([key, button]) => {
      button.classList.toggle('active', key === tool);
    });

    if (tool === 'select') {
      setStatus(
        'Select · Move: drag X/Z arrows · R: rotate selected object or Spawn by 90°.'
      );
    } else {
      setStatus(`Place: click ground to place ${tool}.`);
    }

    refreshVisualSelection();
  }

  objectTypes.forEach((type) => {
    const button = document.createElement('button');
    button.className = 'dse-btn';
    button.textContent = type.label;
    button.addEventListener('click', () => setTool(type.id));
    objectGrid.appendChild(button);
    toolButtons[type.id] = button;
  });

  const snapRow = document.createElement('div');
  snapRow.className = 'dse-row';

  const snapButton = document.createElement('button');
  snapButton.className = 'dse-btn active';
  snapButton.textContent = 'Grid Snap: ON';
  snapButton.addEventListener('click', () => {
    snapEnabled = !snapEnabled;
    snapButton.textContent = `Grid Snap: ${snapEnabled ? 'ON' : 'OFF'}`;
    snapButton.classList.toggle('active', snapEnabled);
  });

  snapRow.appendChild(snapButton);
  inspector.appendChild(snapRow);

  const statusBar = document.createElement('div');
  statusBar.className = 'dse-editor';
  statusBar.style.cssText =
    'position:fixed;left:0;right:0;bottom:0;height:25px;' +
    'display:none;align-items:center;padding:0 10px;' +
    'background:#202329;border-top:1px solid #3d424c;' +
    'color:#9ca3af;font:10px Inter,system-ui,sans-serif;z-index:10000;';
  document.body.appendChild(statusBar);

  function setStatus(message) {
    statusBar.textContent = message;
  }

  function makeToolbarButton(label, action, active = false) {
    const button = document.createElement('button');
    button.className = `dse-btn${active ? ' active' : ''}`;
    button.textContent = label;
    button.addEventListener('click', action);
    toolbar.appendChild(button);
    return button;
  }

  const saveButton = document.createElement('button');
  saveButton.className = 'dse-btn active';
  saveButton.textContent = 'Save & Play';
  saveButton.style.marginLeft = 'auto';

  const moveToolButton = makeToolbarButton('Select (Q)', () => setTool('select'), true);
  const moveAxisButton = makeToolbarButton('Move (W)', () => setTool('select'), true);
  void moveToolButton;
  void moveAxisButton;

  const toolbarRotateButton = makeToolbarButton('Rotate 90° (R)', () => rotateSelected90(1));
  makeToolbarButton('Undo  Ctrl+Z', undoHistory);
  makeToolbarButton('Redo  Ctrl+Y', redoHistory);
  makeToolbarButton('Duplicate  Ctrl+D', duplicateSelectedItem);

  toolbar.appendChild(saveButton);

  const exitButton = document.createElement('button');
  exitButton.className = 'dse-btn';
  exitButton.textContent = 'Exit';
  toolbar.appendChild(exitButton);

  const helpText = document.createElement('div');
  helpText.className = 'dse-muted';
  helpText.style.padding = '9px 12px';
  helpText.textContent =
    'R / Shift+R: rotate 90° · Right-Drag: rotate camera · ' +
    'Scroll: zoom · Hold Right-Click + WASD/QE: fly camera · Delete: remove.';
  inspector.appendChild(helpText);

  function makeObjectMesh(item, index) {
    let mesh = null;
    const baseY = ROAD_Y;

    switch (item.type) {
      case 'ramp':
        mesh = new THREE.Mesh(rampGeometry, materials.ramp);
        mesh.position.set(item.x, baseY, item.z);
        break;

      case 'box':
        mesh = new THREE.Mesh(boxGeometry, materials.box);
        mesh.position.set(item.x, baseY + 1.6, item.z);
        break;

      case 'cone':
        mesh = new THREE.Mesh(coneGeometry, materials.cone);
        mesh.position.set(item.x, baseY + 0.46, item.z);
        break;

      case 'barrel':
        mesh = new THREE.Mesh(barrelGeometry, materials.barrel);
        mesh.position.set(item.x, baseY + 0.48, item.z);
        break;

      default:
        return null;
    }

    mesh.rotation.y = snapTo90DegRad(item.yaw || 0);
    mesh.scale.set(1, 1, 1);
    mesh.userData.itemIndex = index;
    mesh.userData.isEditorObject = true;

    placedGroup.add(mesh);
    return mesh;
  }

  function rotateSelected90(direction = 1) {
    const step = direction >= 0 ? STEP_90_RAD : -STEP_90_RAD;
    if (spawnSelected && selectedIndex < 0) {
      draftSpawn.heading = snapTo90DegRad((draftSpawn.heading ?? Math.PI) + step);
      commitHistory();
      rebuildMeshes();
      return;
    }
    const item = draftItems[selectedIndex];
    if (!item) return;
    item.yaw = snapTo90DegRad((item.yaw || 0) + step);
    commitHistory();
    rebuildMeshes();
  }

  function refreshInspector() {
    const item = draftItems[selectedIndex];

    if (spawnSelected && !item) {
      const deg = Math.round(((snapTo90DegRad(draftSpawn.heading ?? Math.PI) * 180) / Math.PI) % 360);
      selectionInfo.textContent = `Spawn Point · Heading ${deg}°`;
    } else {
      selectionInfo.textContent = item
        ? `${item.name || item.type} · ${item.type}`
        : 'No object selected';
    }

    transformInputs.x.value = item ? Number(item.x).toFixed(2) : '';
    transformInputs.z.value = item ? Number(item.z).toFixed(2) : '';

    Object.values(transformInputs).forEach((input) => {
      input.disabled = !item;
    });

    const canRotate = Boolean(item) || spawnSelected;
    rotateCWButton.disabled = !canRotate;
    rotateCCWButton.disabled = !canRotate;
    toolbarRotateButton.disabled = !canRotate;
    duplicateButton.disabled = !item;
    deleteButton.disabled = !item;
  }

  function refreshHierarchy() {
    hierarchyList.replaceChildren();

    const root = document.createElement('div');
    root.textContent = '▾  Scene';
    root.style.cssText =
      'padding:7px 9px;color:#cbd5e1;font-size:11px;font-weight:800;';
    hierarchyList.appendChild(root);

    const spawnRow = document.createElement('button');
    spawnRow.className = `dse-object-row${spawnSelected && selectedIndex < 0 ? ' selected' : ''}`;
    spawnRow.textContent = '◉  Spawn Point';
    spawnRow.addEventListener('click', () => {
      selectedIndex = -1;
      spawnSelected = true;
      refreshVisualSelection();
      refreshHierarchy();
      refreshInspector();
      setStatus('Spawn Point: use + Spawn to place or R / Rotate buttons to change heading.');
    });
    hierarchyList.appendChild(spawnRow);

    draftItems.forEach((item, index) => {
      const row = document.createElement('button');
      row.className = `dse-object-row${index === selectedIndex ? ' selected' : ''}`;

      const symbol =
        item.type === 'ramp' ? '▰' :
        item.type === 'cone' ? '▲' :
        item.type === 'barrel' ? '◉' :
        '■';

      row.textContent = `${symbol}  ${item.name || `${item.type} ${index + 1}`}`;
      row.addEventListener('click', () => {
        selectedIndex = index;
        spawnSelected = false;
        refreshVisualSelection();
        refreshHierarchy();
        refreshInspector();
      });

      hierarchyList.appendChild(row);
    });
  }

  function refreshVisualSelection() {
    const mesh = selectedIndex >= 0 ? placedGroup.children[selectedIndex] : null;

    if (mesh && draftItems[selectedIndex]) {
      selectionBox.setFromObject(mesh);
      selectionBox.visible = true;

      const item = draftItems[selectedIndex];
      const deg = Math.round(((snapTo90DegRad(item.yaw || 0) * 180) / Math.PI) % 360);

      gizmoGroup.position.set(item.x, ROAD_Y + 3.8, item.z);
      gizmoGroup.visible = selectedTool === 'select';
      moveGizmo.visible = selectedTool === 'select';

      setStatus(
        `Selected: ${item.name || item.type} | MOVE + ROT 90° (${deg}°) | ` +
        `X ${item.x.toFixed(1)} Z ${item.z.toFixed(1)}`
      );
    } else if (spawnSelected) {
      selectionBox.setFromObject(spawnGroup);
      selectionBox.visible = true;
      gizmoGroup.visible = false;
      moveGizmo.visible = false;
      const deg = Math.round(((snapTo90DegRad(draftSpawn.heading ?? Math.PI) * 180) / Math.PI) % 360);
      setStatus(`Spawn Point | Heading ${deg}° | X ${draftSpawn.x.toFixed(1)} Z ${draftSpawn.z.toFixed(1)}`);
    } else {
      selectionBox.visible = false;
      gizmoGroup.visible = false;
      moveGizmo.visible = false;

      setStatus(`Scene · ${draftItems.length} object(s)`);
    }
  }

  function rebuildMeshes() {
    while (placedGroup.children.length) {
      const child = placedGroup.children[0];
      placedGroup.remove(child);
    }

    draftItems.forEach((item, index) => {
      makeObjectMesh(item, index);
    });

    spawnGroup.position.set(draftSpawn.x, ROAD_Y, draftSpawn.z);
    spawnGroup.rotation.y = Number.isFinite(draftSpawn.heading)
      ? draftSpawn.heading
      : Math.PI;

    refreshVisualSelection();
    refreshHierarchy();
    refreshInspector();
  }

  function snapshotState() {
    return {
      items: draftItems.map((item) => ({
        ...item,
        y: 0,
        yaw: snapTo90DegRad(item.yaw || 0)
      })),
      spawn: { ...draftSpawn },
      groundKey: selectedGroundKey
    };
  }

  function commitHistory() {
    if (restoringHistory) return;

    history = history.slice(0, historyIndex + 1);
    history.push(snapshotState());

    if (history.length > 80) {
      history.shift();
    }

    historyIndex = history.length - 1;
  }

  function restoreHistory(index) {
    if (index < 0 || index >= history.length) return;

    restoringHistory = true;
    historyIndex = index;

    const state = history[index];
    draftItems = state.items.map((item) => ({
      ...item,
      y: 0,
      yaw: snapTo90DegRad(item.yaw || 0)
    }));
    draftSpawn = { ...state.spawn };
    selectedGroundKey = state.groundKey;

    applyGroundTexture(selectedGroundKey);
    selectedIndex = -1;
    spawnSelected = false;
    rebuildMeshes();
    restoringHistory = false;
  }

  function undoHistory() {
    restoreHistory(historyIndex - 1);
  }

  function redoHistory() {
    restoreHistory(historyIndex + 1);
  }

  function duplicateSelectedItem() {
    const original = draftItems[selectedIndex];
    if (!original) return;

    const copy = {
      ...original,
      name: `${original.name || original.type} Copy`,
      x: original.x + 2,
      y: 0,
      z: original.z + 2,
      yaw: snapTo90DegRad(original.yaw || 0),
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1
    };

    draftItems.push(copy);
    selectedIndex = draftItems.length - 1;
    spawnSelected = false;

    commitHistory();
    rebuildMeshes();
  }

  function deleteSelectedItem() {
    if (selectedIndex < 0 || selectedIndex >= draftItems.length) return;

    draftItems.splice(selectedIndex, 1);
    selectedIndex = -1;

    commitHistory();
    rebuildMeshes();
  }

  function setPointerFromEvent(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }

  function snapCoord(val) {
    if (!snapEnabled) return Number(val.toFixed(2));
    return Math.round(val / snapStep) * snapStep;
  }

  function buildCurrentMapDef() {
    const cleanName = mapNameInput.value.trim() || 'Custom Map';
    return {
      id: editingMapId || `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      author: editingMapAuthor || undefined,
      groundKey: selectedGroundKey,
      spawn: {
        x: Number(draftSpawn.x) || 0,
        y: 0,
        z: Number(draftSpawn.z) || 32,
        heading: Number.isFinite(Number(draftSpawn.heading))
          ? Number(draftSpawn.heading)
          : Math.PI
      },
      items: draftItems.map((item) => ({
        type: item.type,
        name: item.name,
        x: Number(item.x) || 0,
        y: 0,
        z: Number(item.z) || 0,
        yaw: snapTo90DegRad(item.yaw || 0),
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1
      }))
    };
  }

  let savingMap = false;
  saveButton.addEventListener('click', async () => {
    if (savingMap) return;
    savingMap = true;
    saveButton.disabled = true;
    const mapDef = buildCurrentMapDef();

    try {
      if (typeof onRequestSaveMap === 'function') {
        const res = await onRequestSaveMap(mapDef);
        if (res && res.ok) {
          closeEditor();
          if (typeof onSaveComplete === 'function') {
            onSaveComplete(res.id || mapDef.id);
          }
        }
        return;
      }

      saveCustomMapToStorage(mapDef);
      closeEditor();
      if (typeof onSaveComplete === 'function') {
        onSaveComplete(mapDef.id);
      }
    } finally {
      savingMap = false;
      saveButton.disabled = false;
    }
  });

  exitButton.addEventListener('click', () => {
    closeEditor();
    if (typeof onExitEditor === 'function') {
      onExitEditor();
    }
  });

  function onCanvasPointerDown(event) {
    if (!isActive) return;
    setPointerFromEvent(event);

    if (event.button === 2) {
      editorCam.rightDown = true;
      editorCam.movedRightDrag = false;
      editorCam.lastX = event.clientX;
      editorCam.lastY = event.clientY;
      return;
    }

    if (event.button !== 0) return;

    if (selectedTool === 'select' && selectedIndex >= 0 && gizmoGroup.visible) {
      const gizmoHits = raycaster.intersectObjects(moveGizmo.children, false);
      if (gizmoHits.length > 0 && gizmoHits[0].object.userData.gizmoAxis) {
        if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
          const item = draftItems[selectedIndex];
          if (item) {
            dragState.active = true;
            dragState.axis = gizmoHits[0].object.userData.gizmoAxis;
            dragState.startWorld.copy(hitPoint);
            dragState.startItem.x = item.x;
            dragState.startItem.z = item.z;
            return;
          }
        }
      }
    }

    if (selectedTool === 'select') {
      const objHits = raycaster.intersectObjects(placedGroup.children, false);
      if (objHits.length > 0 && typeof objHits[0].object.userData.itemIndex === 'number') {
        selectedIndex = objHits[0].object.userData.itemIndex;
        spawnSelected = false;
        refreshVisualSelection();
        refreshHierarchy();
        refreshInspector();
        return;
      }

      const spawnHits = raycaster.intersectObjects(spawnGroup.children, false);
      if (spawnHits.length > 0) {
        selectedIndex = -1;
        spawnSelected = true;
        refreshVisualSelection();
        refreshHierarchy();
        refreshInspector();
        return;
      }

      selectedIndex = -1;
      spawnSelected = false;
      refreshVisualSelection();
      refreshHierarchy();
      refreshInspector();
      return;
    }

    if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
      const px = snapCoord(hitPoint.x);
      const pz = snapCoord(hitPoint.z);

      if (selectedTool === 'spawn') {
        draftSpawn.x = px;
        draftSpawn.z = pz;
        spawnSelected = true;
        selectedIndex = -1;
        commitHistory();
        rebuildMeshes();
      } else {
        const newItem = {
          type: selectedTool,
          name: `${selectedTool} ${draftItems.length + 1}`,
          x: px,
          y: 0,
          z: pz,
          yaw: 0,
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1
        };
        draftItems.push(newItem);
        selectedIndex = draftItems.length - 1;
        spawnSelected = false;
        commitHistory();
        rebuildMeshes();
      }
    }
  }

  function onWindowPointerMove(event) {
    if (!isActive) return;

    if (dragState.active && selectedIndex >= 0 && draftItems[selectedIndex]) {
      setPointerFromEvent(event);
      if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        const item = draftItems[selectedIndex];
        if (dragState.axis === 'x') {
          item.x = snapCoord(dragState.startItem.x + (hitPoint.x - dragState.startWorld.x));
        } else if (dragState.axis === 'z') {
          item.z = snapCoord(dragState.startItem.z + (hitPoint.z - dragState.startWorld.z));
        }
        rebuildMeshes();
      }
      return;
    }

    if (editorCam.rightDown) {
      const dx = event.clientX - editorCam.lastX;
      const dy = event.clientY - editorCam.lastY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        editorCam.movedRightDrag = true;
      }
      editorCam.lastX = event.clientX;
      editorCam.lastY = event.clientY;
      editorCam.yaw -= dx * 0.005;
      editorCam.pitch = Math.max(
        -1.35,
        Math.min(0.25, editorCam.pitch - dy * 0.005)
      );
      return;
    }

    setPointerFromEvent(event);
    if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
      cursorRing.position.set(snapCoord(hitPoint.x), ROAD_Y + 0.05, snapCoord(hitPoint.z));
      cursorRing.visible = selectedTool !== 'select';
    }
  }

  function onWindowPointerUp(event) {
    if (!isActive) return;
    if (dragState.active) {
      dragState.active = false;
      dragState.axis = null;
      commitHistory();
    }
    if (event.button === 2) {
      editorCam.rightDown = false;
    }
  }

  function onCanvasWheel(event) {
    if (!isActive) return;
    event.preventDefault();
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(
      new THREE.Euler(editorCam.pitch, editorCam.yaw, 0, 'YXZ')
    );
    const step = event.deltaY < 0 ? 5 : -5;
    editorCam.pos.addScaledVector(forward, step);
  }

  function onWindowKeyDown(event) {
    if (!isActive) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const k = event.key.toLowerCase();
    if (k in editorCam.keys) editorCam.keys[k] = true;

    if (k === 'r') {
      event.preventDefault();
      rotateSelected90(event.shiftKey ? -1 : 1);
    } else if (k === 'delete' || k === 'backspace') {
      event.preventDefault();
      deleteSelectedItem();
    } else if ((event.ctrlKey || event.metaKey) && k === 'z') {
      event.preventDefault();
      if (event.shiftKey) redoHistory();
      else undoHistory();
    } else if ((event.ctrlKey || event.metaKey) && k === 'y') {
      event.preventDefault();
      redoHistory();
    } else if ((event.ctrlKey || event.metaKey) && k === 'd') {
      event.preventDefault();
      duplicateSelectedItem();
    }
  }

  function onWindowKeyUp(event) {
    const k = event.key.toLowerCase();
    if (k in editorCam.keys) editorCam.keys[k] = false;
  }

  renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', onWindowPointerUp);
  renderer.domElement.addEventListener('wheel', onCanvasWheel, { passive: false });
  window.addEventListener('keydown', onWindowKeyDown);
  window.addEventListener('keyup', onWindowKeyUp);

  function openNewProject() {
    editingMapId = null;
    editingMapAuthor = null;
    mapNameInput.value = 'My Custom Map';
    draftItems = [];
    draftSpawn = { x: 0, y: 0, z: 32, heading: Math.PI };
    selectedIndex = -1;
    spawnSelected = false;
    history = [];
    historyIndex = -1;
    editorCam.pos.set(0, 18, 52);
    editorCam.yaw = 0;
    editorCam.pitch = -0.34;
    applyGroundTexture('map1GroundTex');
    setTool('select');
    commitHistory();
    rebuildMeshes();
    openEditor();
  }

  function openExistingProject(def) {
    editingMapId = def?.id || null;
    editingMapAuthor = def?.author || null;
    mapNameInput.value = def?.name || 'Custom Map';
    draftItems = Array.isArray(def?.items)
      ? def.items.map((item, idx) => ({
          type: item.type || 'box',
          name: item.name || `${item.type || 'box'} ${idx + 1}`,
          x: Number(item.x) || 0,
          y: 0,
          z: Number(item.z) || 0,
          yaw: snapTo90DegRad(item.yaw || 0),
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1
        }))
      : [];
    draftSpawn = def?.spawn
      ? {
          x: Number(def.spawn.x) || 0,
          y: 0,
          z: Number(def.spawn.z) || 32,
          heading: Number.isFinite(Number(def.spawn.heading))
            ? Number(def.spawn.heading)
            : Math.PI
        }
      : { x: 0, y: 0, z: 32, heading: Math.PI };
    selectedIndex = -1;
    spawnSelected = false;
    history = [];
    historyIndex = -1;
    editorCam.pos.set(draftSpawn.x, 18, draftSpawn.z + 20);
    editorCam.yaw = 0;
    editorCam.pitch = -0.34;
    applyGroundTexture(def?.groundKey || 'map1GroundTex');
    setTool('select');
    commitHistory();
    rebuildMeshes();
    openEditor();
  }

  function openEditor() {
    isActive = true;
    editorGroup.visible = true;
    toolbar.style.display = 'flex';
    hierarchy.style.display = 'flex';
    inspector.style.display = 'flex';
    statusBar.style.display = 'flex';
    refreshVisualSelection();
  }

  function closeEditor() {
    isActive = false;
    dragState.active = false;
    editorCam.rightDown = false;
    editorGroup.visible = false;
    selectionBox.visible = false;
    gizmoGroup.visible = false;
    toolbar.style.display = 'none';
    hierarchy.style.display = 'none';
    inspector.style.display = 'none';
    statusBar.style.display = 'none';
  }

  function update(dt) {
    if (!isActive) return;

    const speed = editorCam.moveSpeed * dt;
    const euler = new THREE.Euler(editorCam.pitch, editorCam.yaw, 0, 'YXZ');
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(euler);
    const right = new THREE.Vector3(1, 0, 0).applyEuler(euler);

    if (editorCam.keys.w) editorCam.pos.addScaledVector(forward, speed);
    if (editorCam.keys.s) editorCam.pos.addScaledVector(forward, -speed);
    if (editorCam.keys.d) editorCam.pos.addScaledVector(right, speed);
    if (editorCam.keys.a) editorCam.pos.addScaledVector(right, -speed);
    if (editorCam.keys.e) editorCam.pos.y += speed;
    if (editorCam.keys.q) editorCam.pos.y -= speed;
    editorCam.pos.y = Math.max(ROAD_Y + 1.5, editorCam.pos.y);

    camera.position.copy(editorCam.pos);
    const lookAtPoint = editorCam.pos.clone().add(forward);
    camera.lookAt(lookAtPoint);

    if (selectionBox.visible) {
      selectionBox.update();
    }
  }

  return {
    openNewProject,
    openExistingProject,
    openEditor,
    closeEditor,
    update
  };
}