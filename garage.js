// Garage module: Car models, paint colors, username & localStorage persistence

const GARAGE_STORAGE_KEY = 'dse_garage_v1';

export const CAR_MODELS = [
  {
    id: 'sport',
    name: 'Apex GT',
    tag: 'Sport',
    desc: 'Balanced aero coupe with rear wing'
  },
  {
    id: 'muscle',
    name: 'V8 Interceptor',
    tag: 'Muscle',
    desc: 'Heavy widebody with raised cowl hood'
  },
  {
    id: 'offroad',
    name: 'Dune Bruiser',
    tag: 'Off-Road',
    desc: 'Tall stunt rig with roof rack & bumpers'
  }
];

export const CAR_COLORS = [
  { name: 'Pure White', hex: 0xffffff, swatch: '#f8fafc' },
  { name: 'Crimson', hex: 0xef4444, swatch: '#ef4444' },
  { name: 'Cobalt Blue', hex: 0x3b82f6, swatch: '#3b82f6' },
  { name: 'Emerald', hex: 0x10b981, swatch: '#10b981' },
  { name: 'Solar Gold', hex: 0xf59e0b, swatch: '#f59e0b' },
  { name: 'Cyber Cyan', hex: 0x06b6d4, swatch: '#06b6d4' },
  { name: 'Violet', hex: 0x8b5cf6, swatch: '#8b5cf6' }
];

export function loadGarageConfig() {
  const fallback = {
    modelId: 'sport',
    colorHex: 0xffffff,
    username: 'Driver'
  };
  try {
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const validModel = CAR_MODELS.some((m) => m.id === parsed.modelId)
      ? parsed.modelId
      : fallback.modelId;
    const validHex =
      typeof parsed.colorHex === 'number' && Number.isFinite(parsed.colorHex)
        ? parsed.colorHex
        : fallback.colorHex;
    const cleanName =
      typeof parsed.username === 'string' && parsed.username.trim().length > 0
        ? parsed.username.trim().slice(0, 18)
        : fallback.username;

    return {
      modelId: validModel,
      colorHex: validHex,
      username: cleanName
    };
  } catch (_) {
    return fallback;
  }
}

export function saveGarageConfig(cfg) {
  try {
    localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(cfg));
  } catch (_) {}
}

/**
 * Populates carModelHolder with the selected chassis primitives while keeping
 * shared materials (bodyMat, darkTrimMat, cabinGlassMat, headlightMat, taillightMat)
 * so headlights, taillights, and graphics shadow settings work identically across models.
 */
export function buildCarModelMeshes(THREE, modelId, mats) {
  const {
    bodyMat,
    darkTrimMat,
    cabinGlassMat,
    headlightMat,
    taillightMat,
    spoilerMat
  } = mats;

  const group = new THREE.Group();

  const hlGeo = new THREE.BoxGeometry(0.42, 0.14, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  const hlR = new THREE.Mesh(hlGeo, headlightMat);

  const tlGeo = new THREE.BoxGeometry(0.46, 0.14, 0.08);
  const tlL = new THREE.Mesh(tlGeo, taillightMat);
  const tlR = new THREE.Mesh(tlGeo, taillightMat);

  if (modelId === 'muscle') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.46, 4.42), bodyMat);
    chassis.position.set(0, 0.55, 0);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.18, 1.68), bodyMat);
    hood.position.set(0, 0.78, 1.18);
    hood.rotation.x = 0.04;

    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.92), darkTrimMat);
    scoop.position.set(0, 0.9, 1.25);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.46, 1.72), cabinGlassMat);
    cabin.position.set(0, 0.98, -0.25);

    const trunkLip = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.12, 0.32), spoilerMat);
    trunkLip.position.set(0, 0.82, -2.05);

    hlL.position.set(-0.66, 0.6, 2.22);
    hlR.position.set(0.66, 0.6, 2.22);
    tlL.position.set(-0.65, 0.62, -2.22);
    tlR.position.set(0.65, 0.62, -2.22);

    group.add(chassis, hood, scoop, cabin, trunkLip, hlL, hlR, tlL, tlR);
  } else if (modelId === 'offroad') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.52, 4.3), bodyMat);
    chassis.position.set(0, 0.72, 0);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 1.55), bodyMat);
    hood.position.set(0, 1.02, 1.12);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.56, 1.85), cabinGlassMat);
    cabin.position.set(0, 1.24, -0.22);

    const roofRack = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.35), darkTrimMat);
    roofRack.position.set(0, 1.56, -0.25);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.24, 0.34), darkTrimMat);
    frontBumper.position.set(0, 0.62, 2.22);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.24, 0.34), spoilerMat);
    rearBumper.position.set(0, 0.66, -2.22);

    hlL.position.set(-0.68, 0.82, 2.16);
    hlR.position.set(0.68, 0.82, 2.16);
    tlL.position.set(-0.66, 0.82, -2.16);
    tlR.position.set(0.66, 0.82, -2.16);

    group.add(chassis, hood, cabin, roofRack, frontBumper, rearBumper, hlL, hlR, tlL, tlR);
  } else {
    // Default 'sport' model
    const lowerChassis = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.42, 4.25), bodyMat);
    lowerChassis.position.set(0, 0.52, 0);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 1.55), bodyMat);
    hood.position.set(0, 0.74, 1.15);
    hood.rotation.x = 0.07;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.48, 1.78), cabinGlassMat);
    cabin.position.set(0, 0.94, -0.22);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.85), cabinGlassMat);
    windshield.position.set(0, 0.98, 0.62);
    windshield.rotation.x = -0.52;

    const rearWindow = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.95), cabinGlassMat);
    rearWindow.position.set(0, 0.96, -1.08);
    rearWindow.rotation.x = 0.48;

    const wingStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.22), darkTrimMat);
    wingStrutL.position.set(-0.58, 0.82, -1.92);
    const wingStrutR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.22), darkTrimMat);
    wingStrutR.position.set(0.58, 0.82, -1.92);
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.07, 0.34), spoilerMat);
    wingBlade.position.set(0, 0.95, -1.96);
    wingBlade.rotation.x = -0.1;

    hlL.position.set(-0.62, 0.58, 2.13);
    hlR.position.set(0.62, 0.58, 2.13);
    tlL.position.set(-0.6, 0.62, -2.13);
    tlR.position.set(0.6, 0.62, -2.13);

    group.add(
      lowerChassis,
      hood,
      cabin,
      windshield,
      rearWindow,
      wingStrutL,
      wingStrutR,
      wingBlade,
      hlL,
      hlR,
      tlL,
      tlR
    );
  }

  return { group, hlL, hlR };
}

export function createGarageController({ initialConfig, onApplyConfig }) {
  let currentCfg = { ...initialConfig };
  let draftCfg = { ...initialConfig };

  const backdrop = document.createElement('div');
  backdrop.style.cssText = [
    'position:fixed',
    'inset:0',
    'display:none',
    'align-items:center',
    'justify-content:center',
    'padding:20px',
    'background:rgba(2,6,23,0.86)',
    'backdrop-filter:blur(5px)',
    'font-family:system-ui,sans-serif',
    'z-index:45'
  ].join(';');
  document.body.appendChild(backdrop);

  const panel = document.createElement('div');
  panel.style.cssText = [
    'width:100%',
    'max-width:520px',
    'max-height:90vh',
    'overflow-y:auto',
    'background:#0f172a',
    'color:#f8fafc',
    'border:1px solid rgba(148,163,184,0.28)',
    'border-radius:14px',
    'padding:20px 22px',
    'box-shadow:0 20px 45px rgba(0,0,0,0.65)',
    'display:flex',
    'flex-direction:column',
    'gap:16px'
  ].join(';');

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;';
  header.innerHTML =
    '<div>' +
    '<div style="font-size:20px;font-weight:800;">GARAGE</div>' +
    '<div style="font-size:12px;color:#94a3b8;margin-top:2px;">Choose car model, paint color & driver name</div>' +
    '</div>';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '✕';
  closeBtn.style.cssText =
    'border:none;background:#1e293b;color:#cbd5e1;width:30px;height:30px;border-radius:8px;cursor:pointer;font-weight:700;';
  header.appendChild(closeBtn);

  // Username section
  const nameSection = document.createElement('div');
  nameSection.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
  const nameLabel = document.createElement('label');
  nameLabel.textContent = 'Driver Username';
  nameLabel.style.cssText = 'font-size:12px;font-weight:700;color:#cbd5e1;';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.maxLength = 18;
  nameInput.placeholder = 'Enter username...';
  nameInput.style.cssText =
    'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:8px 11px;font-size:13px;';
  nameInput.addEventListener('input', () => {
    draftCfg.username = nameInput.value;
  });
  nameSection.append(nameLabel, nameInput);

  // Car model section
  const modelSection = document.createElement('div');
  modelSection.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
  const modelTitle = document.createElement('div');
  modelTitle.textContent = 'Car Model';
  modelTitle.style.cssText = 'font-size:12px;font-weight:700;color:#cbd5e1;';

  const modelGrid = document.createElement('div');
  modelGrid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;';

  const modelCards = new Map();
  CAR_MODELS.forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = [
      'display:flex',
      'flex-direction:column',
      'align-items:flex-start',
      'gap:4px',
      'padding:10px',
      'border-radius:10px',
      'border:1px solid #334155',
      'background:#1e293b',
      'color:#f8fafc',
      'cursor:pointer',
      'text-align:left'
    ].join(';');
    btn.innerHTML =
      `<div style="font-size:13px;font-weight:800;">${m.name}</div>` +
      `<div style="font-size:10px;color:#38bdf8;font-weight:700;">${m.tag}</div>` +
      `<div style="font-size:11px;color:#94a3b8;line-height:1.3;">${m.desc}</div>`;
    btn.addEventListener('click', () => {
      draftCfg.modelId = m.id;
      syncUiSelection();
    });
    modelGrid.appendChild(btn);
    modelCards.set(m.id, btn);
  });
  modelSection.append(modelTitle, modelGrid);

  // Paint color section
  const colorSection = document.createElement('div');
  colorSection.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
  const colorTitle = document.createElement('div');
  colorTitle.textContent = 'Paint Color';
  colorTitle.style.cssText = 'font-size:12px;font-weight:700;color:#cbd5e1;';

  const colorRow = document.createElement('div');
  colorRow.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:8px;';

  const colorButtons = new Map();
  CAR_COLORS.forEach((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = c.name;
    btn.style.cssText = [
      'width:34px',
      'height:34px',
      'border-radius:999px',
      `background:${c.swatch}`,
      'border:3px solid #1e293b',
      'cursor:pointer',
      'box-shadow:0 0 0 1px rgba(148,163,184,0.35)'
    ].join(';');
    btn.addEventListener('click', () => {
      draftCfg.colorHex = c.hex;
      syncUiSelection();
    });
    colorRow.appendChild(btn);
    colorButtons.set(c.hex, btn);
  });
  colorSection.append(colorTitle, colorRow);

  // Actions
  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;margin-top:4px;';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.style.cssText =
    'border:none;border-radius:8px;padding:9px 15px;font-size:13px;font-weight:700;cursor:pointer;background:#334155;color:#f8fafc;';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = 'Save Car';
  saveBtn.style.cssText =
    'border:none;border-radius:8px;padding:9px 18px;font-size:13px;font-weight:700;cursor:pointer;background:#16a34a;color:#fff;';

  footer.append(cancelBtn, saveBtn);
  panel.append(header, nameSection, modelSection, colorSection, footer);
  backdrop.appendChild(panel);

  function syncUiSelection() {
    nameInput.value = draftCfg.username;
    for (const [id, btn] of modelCards.entries()) {
      const active = id === draftCfg.modelId;
      btn.style.borderColor = active ? '#38bdf8' : '#334155';
      btn.style.background = active ? '#172554' : '#1e293b';
    }
    for (const [hex, btn] of colorButtons.entries()) {
      const active = hex === draftCfg.colorHex;
      btn.style.transform = active ? 'scale(1.14)' : 'scale(1)';
      btn.style.boxShadow = active
        ? '0 0 0 2px #f8fafc'
        : '0 0 0 1px rgba(148,163,184,0.35)';
    }
  }

  function open() {
    draftCfg = { ...currentCfg };
    syncUiSelection();
    backdrop.style.display = 'flex';
  }

  function close() {
    backdrop.style.display = 'none';
  }

  saveBtn.addEventListener('click', () => {
    const cleanName = (draftCfg.username || '').trim().slice(0, 18) || 'Driver';
    currentCfg = {
      modelId: draftCfg.modelId,
      colorHex: draftCfg.colorHex,
      username: cleanName
    };
    saveGarageConfig(currentCfg);
    if (typeof onApplyConfig === 'function') {
      onApplyConfig(currentCfg);
    }
    close();
  });

  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  return {
    open,
    close,
    getConfig: () => ({ ...currentCfg })
  };
}