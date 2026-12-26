// Multiplayer Lobby + Realtime Sync for DRIFT & STUNT 3D
// Features: Menu Lobby table, Join by Room ID, Create Room (Built-in & Public Maps),
// Leave Game (full disconnect), and cross-client car rendering with textures, lights & drift VFX.

const SUPABASE_URL = 'https://vflyeprglcybsgmojofr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2vfxW4Bxlu6GJ576FYpC7w_kBJy6MY6';

const PLAYER_ID_KEY = 'dse_mp_player_id_v2';
const SEND_INTERVAL_MS = 50; // 20 Hz smooth updates
const STALE_PLAYER_MS = 9000;
const ROOM_HEARTBEAT_MS = 8000;

function getOrCreateTabPlayerId() {
  try {
    let id = sessionStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id = `drv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch (_) {
    return `drv_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function generateRoomId() {
  return String(Math.floor(10000 + Math.random() * 90000));
}

function toRealtimeWsUrl(httpUrl) {
  const clean = String(httpUrl || '').trim().replace(/\/+$/, '');
  const wsBase = clean.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_ANON_KEY)}&vsn=1.0.0`;
}

function normalizeAngle(rad) {
  let a = Number(rad) || 0;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current, target, alpha) {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * Math.min(1, Math.max(0, alpha)));
}

function parseColorHex(colorHex) {
  if (typeof colorHex === 'number' && !Number.isNaN(colorHex)) return colorHex;
  const str = String(colorHex || '').trim();
  if (str.startsWith('#')) return parseInt(str.slice(1), 16) || 0xef4444;
  if (str.startsWith('0x') || str.startsWith('0X')) return parseInt(str, 16) || 0xef4444;
  return 0xef4444;
}

function createNameSprite(THREE, labelText) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.roundRect(14, 10, canvas.width - 28, canvas.height - 20, 14);
  ctx.fill();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(labelText || 'Driver').slice(0, 18), canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(5.8, 1.35, 1);
  sprite.position.set(0, 2.85, 0);
  sprite.renderOrder = 99;
  return sprite;
}

function createRemoteCarMesh(THREE, colorHex = 0xef4444, name = 'Driver', textures = null) {
  const root = new THREE.Group();
  const parsedColor = parseColorHex(colorHex);

  const bodyMat = new THREE.MeshStandardMaterial({
    map: textures?.carBodyTex || null,
    color: textures?.carBodyTex ? (parsedColor || 0xffffff) : parsedColor,
    roughness: 0.42,
    metalness: 0.35
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.25,
    metalness: 0.55
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    map: textures?.tireTex || null,
    color: textures?.tireTex ? 0xffffff : 0x18181b,
    roughness: 0.85
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.45,
    roughness: 0.38
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const driftGlowMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.64, 4.35), bodyMat);
  chassis.position.y = 0.65;
  chassis.castShadow = true;
  root.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.54, 2.15), cabinMat);
  cabin.position.set(0, 1.2, -0.18);
  root.add(cabin);

  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.1), headlightMat);
  hlL.position.set(-0.66, 0.68, 2.18);
  const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.1), headlightMat);
  hlR.position.set(0.66, 0.68, 2.18);

  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 0.1), taillightMat);
  tlL.position.set(-0.64, 0.68, -2.18);
  const tlR = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 0.1), taillightMat);
  tlR.position.set(0.64, 0.68, -2.18);

  root.add(hlL, hlR, tlL, tlR);

  const driftRing = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.9, 28), driftGlowMat);
  driftRing.rotation.x = -Math.PI / 2;
  driftRing.position.y = 0.06;
  root.add(driftRing);

  const wheelRadius = 0.4;
  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.32, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.6, wheelRadius * 0.6, 0.34, 12);
  rimGeo.rotateZ(Math.PI / 2);

  function makeWheelAssembly(x, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, wheelRadius, z);
    const spinGroup = new THREE.Group();
    spinGroup.add(new THREE.Mesh(wheelGeo, wheelMat), new THREE.Mesh(rimGeo, rimMat));
    pivot.add(spinGroup);
    return { pivot, spinMesh: spinGroup };
  }

  const fl = makeWheelAssembly(-1.05, 1.32);
  const fr = makeWheelAssembly(1.05, 1.32);
  const rl = makeWheelAssembly(-1.05, -1.32);
  const rr = makeWheelAssembly(1.05, -1.32);

  root.add(fl.pivot, fr.pivot, rl.pivot, rr.pivot);
  root.add(createNameSprite(THREE, name));

  return {
    root,
    bodyMat,
    driftGlowMat,
    frontLeftPivot: fl.pivot,
    frontRightPivot: fr.pivot,
    flSpin: fl.spinMesh,
    frSpin: fr.spinMesh,
    rlSpin: rl.spinMesh,
    rrSpin: rr.spinMesh
  };
}

async function supabaseRest(path, options = {}) {
  const url = `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/${path}`;
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `HTTP ${res.status}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export function createMultiplayerController({
  THREE,
  scene,
  getLocalProfile = null,
  getAvailableMaps = null,
  onEnterMultiplayerRoom = null,
  onLeaveMultiplayerRoom = null,
  textures = null,
  onRemoteDriftEffect = null
}) {
  const playerId = getOrCreateTabPlayerId();

  let activeRoom = null;
  let topic = null;
  let ws = null;
  let joined = false;
  let heartbeatTimer = null;
  let roomPulseTimer = null;
  let lastSendTime = 0;
  let msgRefCounter = 1;
  let selectedLobbyRoom = null;
  let cachedRooms = [];

  const remoteCarsGroup = new THREE.Group();
  scene.add(remoteCarsGroup);

  const remotes = new Map();

  function getProfile() {
    const p = typeof getLocalProfile === 'function' ? getLocalProfile() : {};
    return {
      name: String(p?.name || 'Driver').trim().slice(0, 18) || 'Driver',
      colorHex: p?.colorHex ?? 0xef4444,
      modelId: p?.modelId || 'sport'
    };
  }

  function nextRef() {
    msgRefCounter += 1;
    return String(msgRefCounter);
  }

  function sendSocketFrame(payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(payload));
  }

  function removeRemotePlayer(id) {
    const entry = remotes.get(id);
    if (!entry) return;
    remoteCarsGroup.remove(entry.visual.root);
    remotes.delete(id);
  }

  function clearAllRemotes() {
    for (const id of [...remotes.keys()]) {
      removeRemotePlayer(id);
    }
  }

  function upsertRemoteState(msg) {
    console.log('[MP GOT CAR]', msg.playerId, msg.x, msg.z);
    if (!msg || !msg.playerId || msg.playerId === playerId) return;
    const name = String(msg.name || 'Driver').slice(0, 18);
    const colorHex = msg.colorHex ?? 0xef4444;

    let entry = remotes.get(msg.playerId);
    if (!entry) {
      const visual = createRemoteCarMesh(THREE, colorHex, name, textures);
      visual.root.position.set(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0);
      visual.root.rotation.y = Number(msg.heading) || 0;
      remoteCarsGroup.add(visual.root);

      entry = {
        id: msg.playerId,
        name,
        colorHex,
        lastSeen: performance.now(),
        smokeTimer: 0,
        target: {
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          heading: Number(msg.heading) || 0,
          steerAngle: Number(msg.steerAngle) || 0,
          speedKmh: Number(msg.speedKmh) || 0,
          isDrifting: Boolean(msg.isDrifting)
        },
        visual
      };
      remotes.set(msg.playerId, entry);
    } else {
      entry.lastSeen = performance.now();
      if (typeof msg.x === 'number') entry.target.x = msg.x;
      if (typeof msg.y === 'number') entry.target.y = msg.y;
      if (typeof msg.z === 'number') entry.target.z = msg.z;
      if (typeof msg.heading === 'number') entry.target.heading = msg.heading;
      if (typeof msg.steerAngle === 'number') entry.target.steerAngle = msg.steerAngle;
      if (typeof msg.speedKmh === 'number') entry.target.speedKmh = msg.speedKmh;
      if (typeof msg.isDrifting === 'boolean') entry.target.isDrifting = msg.isDrifting;
    }
  }

  function broadcastPresenceTrack() {
    if (!joined || !topic) return;
    const profile = getProfile();
    sendSocketFrame({
      topic,
      event: 'presence',
      payload: {
        type: 'track',
        name: profile.name,
        colorHex: profile.colorHex,
        modelId: profile.modelId
      },
      ref: nextRef()
    });
  }

  function broadcastCarState(carState) {
    if (!activeRoom || !joined || !topic || !carState) return;
    const now = performance.now();
    if (now - lastSendTime < SEND_INTERVAL_MS) return;
    lastSendTime = now;

    const profile = getProfile();
    sendSocketFrame({
      topic,
      event: 'broadcast',
      payload: {
        type: 'broadcast',
        event: 'car_state',
        payload: {
          playerId,
          name: profile.name,
          colorHex: profile.colorHex,
          modelId: profile.modelId,
          x: Number(carState.x) || 0,
          y: Number(carState.y) || 0,
          z: Number(carState.z) || 0,
          heading: Number(carState.heading) || 0,
          steerAngle: Number(carState.steerAngle) || 0,
          speedKmh: Number(carState.speedKmh) || 0,
          isDrifting: Boolean(carState.isDrifting)
        }
      },
      ref: nextRef()
    });
  }

  async function syncRoomRecordOnServer() {
    if (!activeRoom) return;
    const totalPlayers = 1 + remotes.size;
    try {
      await supabaseRest(`mp_rooms?room_id=eq.${encodeURIComponent(activeRoom.roomId)}`, {
        method: 'PATCH',
        body: {
          players_count: totalPlayers,
          updated_at: new Date().toISOString()
        }
      });
    } catch (_) {}
  }

  async function cleanupRoomOnLeave(roomIdToLeave, remainingOthersCount) {
    if (!roomIdToLeave) return;
    try {
      if (remainingOthersCount <= 0) {
        await supabaseRest(`mp_rooms?room_id=eq.${encodeURIComponent(roomIdToLeave)}`, {
          method: 'DELETE'
        });
      } else {
        await supabaseRest(`mp_rooms?room_id=eq.${encodeURIComponent(roomIdToLeave)}`, {
          method: 'PATCH',
          body: {
            players_count: remainingOthersCount,
            updated_at: new Date().toISOString()
          }
        });
      }
    } catch (_) {}
  }

  function disconnectSocket() {
    joined = false;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (roomPulseTimer) {
      clearInterval(roomPulseTimer);
      roomPulseTimer = null;
    }
    if (ws) {
      try {
        if (topic) {
          sendSocketFrame({
            topic,
            event: 'phx_leave',
            payload: {},
            ref: nextRef()
          });
        }
        ws.close();
      } catch (_) {}
      ws = null;
    }
    topic = null;
    clearAllRemotes();
  }

  function connectRoomChannel(roomId) {
    disconnectSocket();
    if (!SUPABASE_URL || SUPABASE_URL.includes('YOUR-PROJECT-ID') || !SUPABASE_ANON_KEY) {
      alert('Bạn chưa điền SUPABASE_URL và SUPABASE_ANON_KEY trong file multiplayer.js!');
      return;
    }

    topic = `realtime:any:dse_room_${String(roomId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const socket = new WebSocket(toRealtimeWsUrl(SUPABASE_URL));
    ws = socket;

    socket.addEventListener('open', () => {
      if (ws !== socket) return;
      sendSocketFrame({
        topic,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { self: false, ack: false },
            presence: { key: playerId }
          }
        },
        ref: nextRef()
      });

      heartbeatTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          sendSocketFrame({
            topic: 'phoenix',
            event: 'heartbeat',
            payload: {},
            ref: nextRef()
          });
        }
      }, 25000);

      roomPulseTimer = setInterval(() => {
        syncRoomRecordOnServer();
      }, ROOM_HEARTBEAT_MS);
    });

    socket.addEventListener('message', (event) => {
      if (ws !== socket) return;
      let frame = null;
      try {
        frame = JSON.parse(event.data);
      } catch (_) {
        return;
      }
      if (!frame || frame.topic !== topic) return;

      if (frame.event === 'phx_reply' && frame.payload?.status === 'ok') {
        console.log('[MP JOINED]', topic, playerId);
        joined = true;
        broadcastPresenceTrack();
        syncRoomRecordOnServer();
        return;
      }

      if (frame.event === 'broadcast') {
        const outer = frame.payload || {};
        const inner =
          outer.payload && typeof outer.payload === 'object'
            ? (outer.payload.payload && typeof outer.payload.payload === 'object'
                ? outer.payload.payload
                : outer.payload)
            : outer;
        if (inner && inner.playerId) {
          upsertRemoteState(inner);
        }
      } else if (frame.event === 'presence_state') {
        const stateObj = frame.payload || {};
        for (const [key, meta] of Object.entries(stateObj)) {
          if (key === playerId) continue;
          const first = Array.isArray(meta?.metas) ? meta.metas[0] : null;
          if (first) {
            upsertRemoteState({
              playerId: key,
              name: first.name || 'Driver',
              colorHex: first.colorHex
            });
          }
        }
        syncRoomRecordOnServer();
      } else if (frame.event === 'presence_diff') {
        const joins = frame.payload?.joins || {};
        const leaves = frame.payload?.leaves || {};
        for (const [key, meta] of Object.entries(joins)) {
          if (key === playerId) continue;
          const first = Array.isArray(meta?.metas) ? meta.metas[0] : null;
          if (first) {
            upsertRemoteState({
              playerId: key,
              name: first.name || 'Driver',
              colorHex: first.colorHex
            });
          }
        }
        for (const key of Object.keys(leaves)) {
          if (key !== playerId) removeRemotePlayer(key);
        }
        syncRoomRecordOnServer();
      }
    });

    socket.addEventListener('close', () => {
      if (ws === socket) joined = false;
    });
  }

  async function enterRoom(roomObj, { showCreatedPopup = false } = {}) {
    activeRoom = roomObj;
    closeLobbyModal();
    connectRoomChannel(roomObj.roomId);

    if (typeof onEnterMultiplayerRoom === 'function') {
      onEnterMultiplayerRoom(roomObj);
    }

    if (showCreatedPopup) {
      showShareRoomToast(roomObj.roomId, roomObj.roomName);
    }
  }

  async function leaveGame() {
    if (!activeRoom) return;
    const oldRoomId = activeRoom.roomId;
    const remainingOthers = remotes.size;
    activeRoom = null;
    disconnectSocket();
    await cleanupRoomOnLeave(oldRoomId, remainingOthers);

    if (typeof onLeaveMultiplayerRoom === 'function') {
      onLeaveMultiplayerRoom();
    }
  }

  window.addEventListener('beforeunload', () => {
    if (activeRoom) {
      const oldRoomId = activeRoom.roomId;
      const remainingOthers = remotes.size;
      disconnectSocket();
      cleanupRoomOnLeave(oldRoomId, remainingOthers);
    }
  });

  function showShareRoomToast(roomId, roomName) {
    const oldToast = document.getElementById('dse-room-share-toast');
    if (oldToast) oldToast.remove();

    const toast = document.createElement('div');
    toast.id = 'dse-room-share-toast';
    toast.style.cssText =
      'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:25000;' +
      'background:rgba(15,23,42,0.95);border:1px solid #38bdf8;border-radius:12px;' +
      'padding:12px 16px;color:#f8fafc;font-family:system-ui,sans-serif;display:flex;' +
      'align-items:center;gap:12px;box-shadow:0 16px 36px rgba(0,0,0,0.6);';

    toast.innerHTML = `
      <div>
        <div style="font-size:11px;color:#94a3b8;">Room Created: <b>${roomName}</b></div>
        <div style="font-size:16px;font-weight:900;color:#38bdf8;letter-spacing:1px;">ROOM ID: ${roomId}</div>
      </div>
      <button id="dse-copy-room-id" type="button"
        style="padding:7px 12px;border-radius:8px;border:none;background:#0284c7;color:#fff;font-size:12px;font-weight:800;cursor:pointer;">
        Copy ID
      </button>
      <button id="dse-close-room-toast" type="button"
        style="padding:7px 10px;border-radius:8px;border:none;background:#334155;color:#cbd5e1;font-size:12px;font-weight:700;cursor:pointer;">
        ✕
      </button>
    `;
    document.body.appendChild(toast);

    toast.querySelector('#dse-copy-room-id').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(roomId);
        toast.querySelector('#dse-copy-room-id').textContent = 'Copied ✓';
      } catch (_) {
        prompt('Copy Room ID to share with friends:', roomId);
      }
    });
    toast.querySelector('#dse-close-room-toast').addEventListener('click', () => toast.remove());
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 14000);
  }

  let lobbyOverlay = null;

  function closeLobbyModal() {
    if (lobbyOverlay) {
      lobbyOverlay.remove();
      lobbyOverlay = null;
    }
  }

  async function fetchActiveRooms() {
    const cutoffIso = new Date(Date.now() - 45000).toISOString();
    const rows = await supabaseRest(
      `mp_rooms?select=*&updated_at=gte.${encodeURIComponent(cutoffIso)}&order=updated_at.desc`
    );
    cachedRooms = Array.isArray(rows) ? rows : [];
    return cachedRooms;
  }

  async function fetchPublicMapsForCreate() {
    try {
      const rows = await supabaseRest(
        'public_maps?select=id,name,author,map_data,likes_count,downloads_count&order=likes_count.desc&limit=50'
      );
      return Array.isArray(rows) ? rows : [];
    } catch (_) {
      return [];
    }
  }

  async function openLobbyModal() {
    closeLobbyModal();
    selectedLobbyRoom = null;

    lobbyOverlay = document.createElement('div');
    lobbyOverlay.style.cssText =
      'position:fixed;inset:0;background:rgba(2,6,23,0.86);display:flex;' +
      'align-items:center;justify-content:center;z-index:21000;font-family:system-ui,sans-serif;';

    const modal = document.createElement('div');
    modal.style.cssText =
      'width:min(860px,95vw);max-height:86vh;display:flex;flex-direction:column;' +
      'background:#111827;border:1px solid #334155;border-radius:12px;color:#f8fafc;' +
      'box-shadow:0 24px 60px rgba(0,0,0,0.7);overflow:hidden;';

    modal.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px;background:#0f172a;border-bottom:1px solid #1e293b;gap:10px;flex-wrap:wrap;">
        <div>
          <div style="font-size:18px;font-weight:900;letter-spacing:0.6px;">MULTIPLAYER LOBBY</div>
          <div id="dse-lobby-sub" style="font-size:12px;color:#94a3b8;">Click a room to join, enter Room ID, or create your own room</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="dse-join-id-input" type="text" placeholder="Enter Room ID..."
            style="padding:7px 11px;border-radius:7px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:12px;font-weight:700;width:150px;" />
          <button id="dse-join-by-id-btn" type="button"
            style="padding:7px 14px;border-radius:7px;border:none;background:#0284c7;color:#fff;font-size:12px;font-weight:800;cursor:pointer;">
            Join Room
          </button>
          <button id="dse-open-create-room-btn" type="button"
            style="padding:7px 14px;border-radius:7px;border:none;background:#16a34a;color:#fff;font-size:12px;font-weight:800;cursor:pointer;">
            + Create Room
          </button>
          <button id="dse-lobby-refresh-btn" type="button"
            style="padding:7px 11px;border-radius:7px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font-size:12px;font-weight:700;cursor:pointer;">
            Refresh
          </button>
          <button id="dse-lobby-close-btn" type="button"
            style="padding:7px 11px;border-radius:7px;border:none;background:#334155;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">
            Close
          </button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:2.1fr 1.8fr 1fr 0.9fr;padding:10px 18px;background:#1f2937;color:#cbd5e1;font-size:12px;font-weight:800;letter-spacing:0.5px;border-bottom:1px solid #374151;">
        <div>ROOM NAME</div>
        <div>MAP NAME</div>
        <div>GAME MODE</div>
        <div style="text-align:right;">PLAYERS</div>
      </div>

      <div id="dse-rooms-table-body" style="flex:1;min-height:260px;max-height:420px;overflow-y:auto;background:#111827;padding:6px 8px;display:flex;flex-direction:column;gap:5px;"></div>

      <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 18px;background:#0f172a;border-top:1px solid #1e293b;">
        <div id="dse-selected-room-info" style="font-size:12px;color:#94a3b8;">No room selected</div>
        <button id="dse-join-selected-btn" type="button" disabled
          style="padding:8px 20px;border-radius:8px;border:none;background:#334155;color:#94a3b8;font-size:13px;font-weight:800;cursor:not-allowed;">
          Join Selected Room
        </button>
      </div>
    `;

    lobbyOverlay.appendChild(modal);
    document.body.appendChild(lobbyOverlay);

    const tableBody = modal.querySelector('#dse-rooms-table-body');
    const subEl = modal.querySelector('#dse-lobby-sub');
    const joinIdInput = modal.querySelector('#dse-join-id-input');
    const joinByIdBtn = modal.querySelector('#dse-join-by-id-btn');
    const openCreateBtn = modal.querySelector('#dse-open-create-room-btn');
    const refreshBtn = modal.querySelector('#dse-lobby-refresh-btn');
    const closeBtn = modal.querySelector('#dse-lobby-close-btn');
    const selectedInfoEl = modal.querySelector('#dse-selected-room-info');
    const joinSelectedBtn = modal.querySelector('#dse-join-selected-btn');

    function updateSelectedFooter() {
      if (!selectedLobbyRoom) {
        selectedInfoEl.textContent = 'Select a room row above or enter Room ID';
        joinSelectedBtn.disabled = true;
        joinSelectedBtn.style.background = '#334155';
        joinSelectedBtn.style.color = '#94a3b8';
        joinSelectedBtn.style.cursor = 'not-allowed';
      } else {
        selectedInfoEl.innerHTML = `Selected: <b style="color:#f8fafc;">${selectedLobbyRoom.room_name}</b> (ID: <b style="color:#38bdf8;">${selectedLobbyRoom.room_id}</b>)`;
        joinSelectedBtn.disabled = false;
        joinSelectedBtn.style.background = '#0284c7';
        joinSelectedBtn.style.color = '#ffffff';
        joinSelectedBtn.style.cursor = 'pointer';
      }
    }

    function renderRows() {
      tableBody.replaceChildren();
      if (cachedRooms.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'padding:36px 16px;text-align:center;color:#94a3b8;font-size:13px;';
        empty.textContent = 'No active rooms right now. Click "+ Create Room" to host one!';
        tableBody.appendChild(empty);
        updateSelectedFooter();
        return;
      }

      cachedRooms.forEach((r) => {
        const isSelected = selectedLobbyRoom && selectedLobbyRoom.room_id === r.room_id;
        const row = document.createElement('div');
        row.style.cssText =
          `display:grid;grid-template-columns:2.1fr 1.8fr 1fr 0.9fr;align-items:center;padding:11px 12px;` +
          `border-radius:6px;cursor:pointer;font-size:13px;font-weight:700;` +
          `background:${isSelected ? '#1d4ed8' : '#26303d'};` +
          `border:1px solid ${isSelected ? '#60a5fa' : '#374151'};color:#f8fafc;`;

        const modeLabel = r.map_source === 'public' ? 'PUBLIC MAP' : 'FREESTYLE';
        row.innerHTML = `
          <div>${r.room_name} <span style="font-size:11px;color:#93c5fd;font-weight:600;">#${r.room_id}</span></div>
          <div style="color:#e2e8f0;text-transform:uppercase;">${r.map_name}</div>
          <div style="color:#cbd5e1;">${modeLabel}</div>
          <div style="text-align:right;color:#f8fafc;">${r.players_count || 1} / ${r.max_players || 14}</div>
        `;

        row.addEventListener('click', () => {
          selectedLobbyRoom = r;
          renderRows();
        });

        row.addEventListener('dblclick', () => {
          joinRoomFromRow(r);
        });

        tableBody.appendChild(row);
      });

      updateSelectedFooter();
    }

    async function joinRoomFromRow(row) {
      if (!row) return;
      await enterRoom({
        roomId: row.room_id,
        roomName: row.room_name,
        mapSource: row.map_source || 'builtin',
        mapId: row.map_id,
        mapName: row.map_name,
        mapData: row.map_data || null
      });
    }

    async function reloadRoomsList() {
      subEl.textContent = 'Loading active rooms...';
      try {
        await fetchActiveRooms();
        subEl.textContent = `${cachedRooms.length} active room(s) online · Double-click any room to join`;
      } catch (err) {
        subEl.textContent = `Could not load rooms: ${err.message}`;
      }
      renderRows();
    }

    joinSelectedBtn.addEventListener('click', () => {
      if (selectedLobbyRoom) joinRoomFromRow(selectedLobbyRoom);
    });

    joinByIdBtn.addEventListener('click', async () => {
      const targetId = joinIdInput.value.trim();
      if (!targetId) {
        alert('Please enter a Room ID!');
        return;
      }
      joinByIdBtn.disabled = true;
      joinByIdBtn.textContent = 'Joining...';
      try {
        const found = await supabaseRest(
          `mp_rooms?room_id=eq.${encodeURIComponent(targetId)}&limit=1`
        );
        if (!Array.isArray(found) || found.length === 0) {
          alert(`Room ID "${targetId}" not found or already closed.`);
        } else {
          await joinRoomFromRow(found[0]);
        }
      } catch (err) {
        alert(`Join failed: ${err.message}`);
      } finally {
        joinByIdBtn.disabled = false;
        joinByIdBtn.textContent = 'Join Room';
      }
    });

    openCreateBtn.addEventListener('click', () => {
      openCreateRoomDialog();
    });

    refreshBtn.addEventListener('click', reloadRoomsList);
    closeBtn.addEventListener('click', closeLobbyModal);

    await reloadRoomsList();
  }

  async function openCreateRoomDialog() {
    const dialogOverlay = document.createElement('div');
    dialogOverlay.style.cssText =
      'position:fixed;inset:0;background:rgba(2,6,23,0.85);display:flex;' +
      'align-items:center;justify-content:center;z-index:22000;font-family:system-ui,sans-serif;';

    const box = document.createElement('div');
    box.style.cssText =
      'width:min(480px,92vw);background:#0f172a;border:1px solid #334155;border-radius:14px;' +
      'padding:18px 20px;color:#f8fafc;display:flex;flex-direction:column;gap:12px;';

    const newRoomId = generateRoomId();
    const profile = getProfile();

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-size:17px;font-weight:900;">CREATE MULTIPLAYER ROOM</div>
        <span style="font-size:12px;font-weight:800;padding:3px 8px;border-radius:6px;background:#1e293b;color:#38bdf8;">
          ID: ${newRoomId}
        </span>
      </div>

      <div>
        <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">Room Name</label>
        <input id="dse-cr-name" type="text" value="ROOM NAME ${newRoomId}" maxlength="30"
          style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:13px;font-weight:700;" />
      </div>

      <div>
        <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">Map Source</label>
        <div style="display:flex;gap:8px;">
          <button id="dse-cr-src-builtin" type="button"
            style="flex:1;padding:8px;border-radius:8px;border:none;background:#0284c7;color:#fff;font-size:12px;font-weight:800;cursor:pointer;">
            Built-in / Local Maps
          </button>
          <button id="dse-cr-src-public" type="button"
            style="flex:1;padding:8px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#cbd5e1;font-size:12px;font-weight:800;cursor:pointer;">
            Public Maps (Online)
          </button>
        </div>
      </div>

      <div>
        <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">Select Map</label>
        <select id="dse-cr-map-select"
          style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:13px;font-weight:700;">
        </select>
      </div>

      <div style="display:flex;gap:10px;margin-top:6px;">
        <button id="dse-cr-cancel" type="button"
          style="flex:1;padding:9px;border-radius:8px;border:none;background:#334155;color:#fff;font-size:13px;font-weight:700;cursor:pointer;">
          Cancel
        </button>
        <button id="dse-cr-submit" type="button"
          style="flex:1.4;padding:9px;border-radius:8px;border:none;background:#16a34a;color:#fff;font-size:13px;font-weight:800;cursor:pointer;">
          Create Room & Play
        </button>
      </div>
    `;

    dialogOverlay.appendChild(box);
    document.body.appendChild(dialogOverlay);

    const nameInput = box.querySelector('#dse-cr-name');
    const srcBuiltinBtn = box.querySelector('#dse-cr-src-builtin');
    const srcPublicBtn = box.querySelector('#dse-cr-src-public');
    const mapSelect = box.querySelector('#dse-cr-map-select');
    const cancelBtn = box.querySelector('#dse-cr-cancel');
    const submitBtn = box.querySelector('#dse-cr-submit');

    let currentSource = 'builtin';
    const localMaps = typeof getAvailableMaps === 'function' ? getAvailableMaps() : [];
    let publicMapsCache = null;

    function fillSelectOptions(items, sourceType) {
      mapSelect.replaceChildren();
      if (!items || items.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = sourceType === 'public' ? 'No public maps found' : 'No maps available';
        mapSelect.appendChild(opt);
        return;
      }
      items.forEach((m, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent =
          sourceType === 'public'
            ? `${m.name} (by ${m.author || 'Driver'} · 👍 ${m.likes_count || 0})`
            : m.name;
        mapSelect.appendChild(opt);
      });
    }

    function syncSourceTabs() {
      const isBuiltin = currentSource === 'builtin';
      srcBuiltinBtn.style.background = isBuiltin ? '#0284c7' : '#1e293b';
      srcBuiltinBtn.style.color = isBuiltin ? '#fff' : '#cbd5e1';
      srcPublicBtn.style.background = !isBuiltin ? '#0284c7' : '#1e293b';
      srcPublicBtn.style.color = !isBuiltin ? '#fff' : '#cbd5e1';
    }

    fillSelectOptions(localMaps, 'builtin');

    srcBuiltinBtn.addEventListener('click', () => {
      currentSource = 'builtin';
      syncSourceTabs();
      fillSelectOptions(localMaps, 'builtin');
    });

    srcPublicBtn.addEventListener('click', async () => {
      currentSource = 'public';
      syncSourceTabs();
      mapSelect.innerHTML = '<option value="">Loading public maps...</option>';
      if (!publicMapsCache) {
        publicMapsCache = await fetchPublicMapsForCreate();
      }
      fillSelectOptions(publicMapsCache, 'public');
    });

    cancelBtn.addEventListener('click', () => dialogOverlay.remove());

    submitBtn.addEventListener('click', async () => {
      const roomName = (nameInput.value.trim() || `ROOM NAME ${newRoomId}`).slice(0, 30);
      const pickedIdx = Number(mapSelect.value);

      let chosenMapId = 'builtin_0';
      let chosenMapName = 'Arena';
      let chosenMapData = null;

      if (currentSource === 'builtin') {
        const m = localMaps[pickedIdx] || localMaps[0];
        if (!m) return;
        chosenMapId = m.id;
        chosenMapName = m.name;
        chosenMapData = m.rawDef || {
          id: m.id,
          name: m.name,
          isCustom: false
        };
      } else {
        const pm = (publicMapsCache || [])[pickedIdx];
        if (!pm) {
          alert('Please select a public map!');
          return;
        }
        chosenMapId = pm.id;
        chosenMapName = pm.name;
        chosenMapData = pm.map_data || null;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating...';

      try {
        await supabaseRest('mp_rooms', {
          method: 'POST',
          body: {
            room_id: newRoomId,
            room_name: roomName,
            map_source: currentSource,
            map_id: chosenMapId,
            map_name: chosenMapName,
            map_data: chosenMapData,
            host_name: profile.name,
            players_count: 1,
            max_players: 14,
            updated_at: new Date().toISOString()
          }
        });

        dialogOverlay.remove();
        await enterRoom(
          {
            roomId: newRoomId,
            roomName,
            mapSource: currentSource,
            mapId: chosenMapId,
            mapName: chosenMapName,
            mapData: chosenMapData
          },
          { showCreatedPopup: true }
        );
      } catch (err) {
        alert(`Could not create room: ${err.message}`);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Room & Play';
      }
    });
  }

  function update(dt, localCarState = null) {
    if (!activeRoom) return;

    if (localCarState) {
      broadcastCarState(localCarState);
    }

    const now = performance.now();
    const stepDt = dt || 0.016;
    const posAlpha = Math.min(1, stepDt * 15);
    const rotAlpha = Math.min(1, stepDt * 18);

    for (const [id, entry] of remotes.entries()) {
      if (now - entry.lastSeen > STALE_PLAYER_MS) {
        removeRemotePlayer(id);
        continue;
      }

      const root = entry.visual.root;
      root.position.x += (entry.target.x - root.position.x) * posAlpha;
      root.position.y += (entry.target.y - root.position.y) * posAlpha;
      root.position.z += (entry.target.z - root.position.z) * posAlpha;
      root.rotation.y = lerpAngle(root.rotation.y, entry.target.heading, rotAlpha);

      const steer = Math.max(-0.55, Math.min(0.55, entry.target.steerAngle || 0));
      entry.visual.frontLeftPivot.rotation.y = steer;
      entry.visual.frontRightPivot.rotation.y = steer;

      const wheelSpin = ((entry.target.speedKmh || 0) / 3.6) * stepDt * 2.4;
      entry.visual.flSpin.rotation.x += wheelSpin;
      entry.visual.frSpin.rotation.x += wheelSpin;
      entry.visual.rlSpin.rotation.x += wheelSpin;
      entry.visual.rrSpin.rotation.x += wheelSpin;

      const driftingNow = Boolean(entry.target.isDrifting) && (entry.target.speedKmh || 0) > 18;
      entry.visual.driftGlowMat.opacity = driftingNow ? 0.7 : 0.0;

      if (driftingNow) {
        entry.smokeTimer -= stepDt;
        if (entry.smokeTimer <= 0) {
          entry.smokeTimer = 0.05;
          const sinH = Math.sin(root.rotation.y);
          const cosH = Math.cos(root.rotation.y);
          const rearZ = -1.32;
          const trackX = 0.92;
          const lx = root.position.x + sinH * rearZ + cosH * trackX;
          const lz = root.position.z + cosH * rearZ - sinH * trackX;
          const rx = root.position.x + sinH * rearZ - cosH * trackX;
          const rz = root.position.z + cosH * rearZ + sinH * trackX;

          if (typeof onRemoteDriftEffect === 'function') {
            onRemoteDriftEffect({
              leftX: lx,
              leftZ: lz,
              rightX: rx,
              rightZ: rz,
              yaw: root.rotation.y,
              yGround: root.position.y
            });
          }
        }
      } else {
        entry.smokeTimer = 0;
      }
    }
  }

  return {
    openLobbyModal,
    leaveGame,
    isInMultiplayerRoom: () => Boolean(activeRoom),
    getActiveRoom: () => activeRoom,
    update
  };
}