// Online Public Maps & Save Visibility module for DRIFT & STUNT 3D (v3)
// Features: Private/Public save, Owner-only Delete, Like / Dislike & Download counters

import { saveCustomMapToStorage, deleteCustomMapFromStorage } from './mapEditor.js';

const SUPABASE_URL = 'https://vflyeprglcybsgmojofr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2vfxW4Bxlu6GJ576FYpC7w_kBJy6MY6';
const SUPABASE_TABLE = 'public_maps';

const CREATOR_NAME_KEY = 'dse_creator_name_v1';
const OWNER_TOKEN_KEY = 'dse_owner_secret_token_v1';
const OWNED_MAP_IDS_KEY = 'dse_owned_public_map_ids_v1';
const MAP_REACTIONS_KEY = 'dse_map_reactions_v1';     // { [mapId]: 'like' | 'dislike' }
const MAP_DOWNLOADED_KEY = 'dse_map_downloaded_v1';   // { [mapId]: true }

function getOrCreateOwnerToken() {
  try {
    let token = localStorage.getItem(OWNER_TOKEN_KEY);
    if (!token || token.length < 16) {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(OWNER_TOKEN_KEY, token);
    }
    return token;
  } catch (_) {
    return 'fallback_owner_token';
  }
}

function getOwnedMapIds() {
  try {
    const raw = localStorage.getItem(OWNED_MAP_IDS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (_) {
    return new Set();
  }
}

function markMapAsOwned(mapId) {
  if (!mapId) return;
  const set = getOwnedMapIds();
  set.add(mapId);
  try {
    localStorage.setItem(OWNED_MAP_IDS_KEY, JSON.stringify([...set]));
  } catch (_) {}
}

function unmarkMapAsOwned(mapId) {
  if (!mapId) return;
  const set = getOwnedMapIds();
  set.delete(mapId);
  try {
    localStorage.setItem(OWNED_MAP_IDS_KEY, JSON.stringify([...set]));
  } catch (_) {}
}

function getReactionsMap() {
  try {
    const raw = localStorage.getItem(MAP_REACTIONS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function setReactionForMap(mapId, reaction) {
  const map = getReactionsMap();
  if (!reaction) delete map[mapId];
  else map[mapId] = reaction;
  try {
    localStorage.setItem(MAP_REACTIONS_KEY, JSON.stringify(map));
  } catch (_) {}
}

function getDownloadedMap() {
  try {
    const raw = localStorage.getItem(MAP_DOWNLOADED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function markMapDownloaded(mapId) {
  const map = getDownloadedMap();
  map[mapId] = true;
  try {
    localStorage.setItem(MAP_DOWNLOADED_KEY, JSON.stringify(map));
  } catch (_) {}
}

function isSupabaseConfigured() {
  return (
    Boolean(SUPABASE_URL) &&
    Boolean(SUPABASE_ANON_KEY) &&
    !SUPABASE_URL.includes('YOUR-PROJECT-ID') &&
    !SUPABASE_ANON_KEY.includes('YOUR_ANON_KEY')
  );
}

function buildHeaders(extra = {}) {
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
    ...extra
  };
  if (SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  return headers;
}

async function callRpc(fnName, params) {
  const url = `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${fnName}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(params)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}${text ? `: ${text}` : ''}`);
  }
  return res.json();
}

export function createOnlineMapsController({
  onMapsChanged,
  onPlayDownloadedMap
} = {}) {
  let cachedPublicMaps = [];
  let isLoading = false;
  let lastError = '';

  function getSavedCreatorName() {
    try {
      return localStorage.getItem(CREATOR_NAME_KEY) || 'Driver';
    } catch (_) {
      return 'Driver';
    }
  }

  function setSavedCreatorName(name) {
    try {
      localStorage.setItem(CREATOR_NAME_KEY, name);
    } catch (_) {}
  }

  async function fetchPublicMaps() {
    if (!isSupabaseConfigured()) {
      lastError = 'Supabase URL/Key not configured';
      cachedPublicMaps = [];
      return cachedPublicMaps;
    }

    isLoading = true;
    lastError = '';
    try {
      const base = SUPABASE_URL.replace(/\/+$/, '');
      const query =
        'select=id,name,author,ground_key,map_data,likes_count,dislikes_count,downloads_count,updated_at' +
        '&order=updated_at.desc&limit=100';
      const res = await fetch(`${base}/rest/v1/${SUPABASE_TABLE}?${query}`, {
        method: 'GET',
        headers: buildHeaders()
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const rows = await res.json();
      const ownedIds = getOwnedMapIds();

      cachedPublicMaps = (Array.isArray(rows) ? rows : []).map((row) => {
        const rawData = row.map_data && typeof row.map_data === 'object' ? row.map_data : {};
        return {
          ...rawData,
          id: row.id,
          name: row.name || rawData.name || 'Public Map',
          author: row.author || rawData.author || 'Driver',
          groundKey: row.ground_key || rawData.groundKey || 'map1GroundTex',
          likesCount: Number(row.likes_count) || 0,
          dislikesCount: Number(row.dislikes_count) || 0,
          downloadsCount: Number(row.downloads_count) || 0,
          updatedAt: row.updated_at || null,
          isOnlinePublic: true,
          isOwnedByMe: ownedIds.has(row.id)
        };
      });
    } catch (err) {
      lastError = err?.message || 'Failed to load public maps';
    } finally {
      isLoading = false;
    }

    return cachedPublicMaps;
  }

  async function publishMapToSupabase(mapDef, creatorName) {
    if (!isSupabaseConfigured()) {
      throw new Error('Supabase is not configured in onlineMaps.js');
    }

    const author = (creatorName || '').trim().slice(0, 28) || 'Driver';
    setSavedCreatorName(author);

    const cleanDef = {
      ...mapDef,
      author,
      visibility: 'public'
    };

    const ownerToken = getOrCreateOwnerToken();
    const ok = await callRpc('upsert_public_map', {
      p_id: cleanDef.id,
      p_name: cleanDef.name,
      p_author: author,
      p_ground_key: cleanDef.groundKey || 'map1GroundTex',
      p_map_data: cleanDef,
      p_owner_token: ownerToken
    });

    if (!ok) {
      throw new Error('You do not have permission to overwrite this map ID.');
    }

    markMapAsOwned(cleanDef.id);
    saveCustomMapToStorage(cleanDef);
    await fetchPublicMaps();
    if (typeof onMapsChanged === 'function') onMapsChanged();
    return cleanDef;
  }

  async function deleteOwnPublicMap(mapId) {
    if (!mapId || !isSupabaseConfigured()) return false;
    const ownerToken = getOrCreateOwnerToken();
    const deleted = await callRpc('delete_own_public_map', {
      p_id: mapId,
      p_owner_token: ownerToken
    });

    if (deleted) {
      unmarkMapAsOwned(mapId);
      deleteCustomMapFromStorage(mapId);
      cachedPublicMaps = cachedPublicMaps.filter((m) => m.id !== mapId);
      if (typeof onMapsChanged === 'function') onMapsChanged();
    }
    return Boolean(deleted);
  }

  async function toggleReaction(mapId, targetType) {
    // targetType: 'like' | 'dislike'
    const reactions = getReactionsMap();
    const prev = reactions[mapId] || null;

    let likeDelta = 0;
    let dislikeDelta = 0;
    let nextReaction = null;

    if (prev === targetType) {
      // Bấm lại nút đang chọn -> hủy vote
      if (targetType === 'like') likeDelta = -1;
      else dislikeDelta = -1;
      nextReaction = null;
    } else {
      // Đổi vote hoặc vote mới
      if (prev === 'like') likeDelta -= 1;
      if (prev === 'dislike') dislikeDelta -= 1;
      if (targetType === 'like') likeDelta += 1;
      if (targetType === 'dislike') dislikeDelta += 1;
      nextReaction = targetType;
    }

    setReactionForMap(mapId, nextReaction);

    const rows = await callRpc('react_public_map', {
      p_id: mapId,
      p_like_delta: likeDelta,
      p_dislike_delta: dislikeDelta
    });

    const updated = Array.isArray(rows) ? rows[0] : rows;
    const target = cachedPublicMaps.find((m) => m.id === mapId);
    if (target && updated) {
      target.likesCount = Number(updated.likes_count) ?? Math.max(0, target.likesCount + likeDelta);
      target.dislikesCount = Number(updated.dislikes_count) ?? Math.max(0, target.dislikesCount + dislikeDelta);
    }
    return {
      reaction: nextReaction,
      likesCount: target ? target.likesCount : 0,
      dislikesCount: target ? target.dislikesCount : 0
    };
  }

  async function downloadAndSaveMap(mapDef, { playNow = false } = {}) {
    if (!mapDef || !mapDef.id) return;

    const downloaded = getDownloadedMap();
    const isFirstDownload = !downloaded[mapDef.id];

    // Lưu bản sao về máy người chơi để dùng offline / trong Map Select
    const localCopy = {
      ...mapDef,
      visibility: 'downloaded',
      downloadedFromPublic: true
    };
    saveCustomMapToStorage(localCopy);
    markMapDownloaded(mapDef.id);

    if (isFirstDownload && isSupabaseConfigured()) {
      try {
        const newCount = await callRpc('increment_map_download', {
          p_id: mapDef.id
        });
        const target = cachedPublicMaps.find((m) => m.id === mapDef.id);
        if (target) {
          target.downloadsCount = Number(newCount) || target.downloadsCount + 1;
        }
      } catch (_) {}
    }

    if (typeof onMapsChanged === 'function') onMapsChanged();
    if (playNow && typeof onPlayDownloadedMap === 'function') {
      onPlayDownloadedMap(localCopy.id);
    }
  }

  // Modal chọn Private / Public khi lưu trong Map Editor
  function promptSaveVisibility(mapDef) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText =
        'position:fixed;inset:0;background:rgba(2,6,23,0.78);display:flex;' +
        'align-items:center;justify-content:center;z-index:20000;font-family:system-ui,sans-serif;';

      const card = document.createElement('div');
      card.style.cssText =
        'width:min(420px,92vw);background:#0f172a;border:1px solid #334155;' +
        'border-radius:14px;padding:20px;color:#f8fafc;box-shadow:0 20px 50px rgba(0,0,0,0.55);';

      card.innerHTML = `
        <div style="font-size:18px;font-weight:800;margin-bottom:4px;">Save Map</div>
        <div style="font-size:12px;color:#94a3b8;margin-bottom:14px;">
          Keep Private on your device or publish Public for others
        </div>
        <label style="display:block;font-size:12px;font-weight:700;color:#cbd5e1;margin-bottom:6px;">
          Creator Name
        </label>
        <input id="dse-save-creator" type="text" maxlength="28"
          style="width:100%;box-sizing:border-box;padding:9px 11px;border-radius:8px;
          border:1px solid #475569;background:#1e293b;color:#fff;font-size:13px;margin-bottom:14px;" />
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
          <button id="dse-save-private" type="button"
            style="text-align:left;padding:12px;border-radius:10px;border:1px solid #475569;
            background:#334155;color:#fff;cursor:pointer;">
            <div style="font-size:13px;font-weight:800;">Private</div>
            <div style="font-size:11px;color:#cbd5e1;">Only you (localStorage)</div>
          </button>
          <button id="dse-save-public" type="button"
            style="text-align:left;padding:12px;border-radius:10px;border:none;
            background:#0284c7;color:#fff;cursor:pointer;">
            <div style="font-size:13px;font-weight:800;">Public</div>
            <div style="font-size:11px;color:#e0f2fe;">Share &amp; browse online</div>
          </button>
        </div>
        <div id="dse-save-err" style="font-size:12px;color:#f87171;min-height:18px;margin-bottom:6px;"></div>
        <div style="display:flex;justify-content:flex-end;">
          <button id="dse-save-cancel" type="button"
            style="padding:7px 14px;border-radius:8px;border:1px solid #475569;
            background:#1e293b;color:#e2e8f0;font-size:12px;font-weight:700;cursor:pointer;">
            Cancel
          </button>
        </div>
      `;

      overlay.appendChild(card);
      document.body.appendChild(overlay);

      const creatorInput = card.querySelector('#dse-save-creator');
      const privateBtn = card.querySelector('#dse-save-private');
      const publicBtn = card.querySelector('#dse-save-public');
      const cancelBtn = card.querySelector('#dse-save-cancel');
      const errBox = card.querySelector('#dse-save-err');

      creatorInput.value = mapDef.author || getSavedCreatorName();

      function cleanup(result) {
        overlay.remove();
        resolve(result);
      }

      cancelBtn.addEventListener('click', () => cleanup({ ok: false }));
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) cleanup({ ok: false });
      });

      privateBtn.addEventListener('click', () => {
        const author = creatorInput.value.trim().slice(0, 28) || 'Driver';
        setSavedCreatorName(author);
        const localDef = { ...mapDef, author, visibility: 'private' };
        saveCustomMapToStorage(localDef);
        if (typeof onMapsChanged === 'function') onMapsChanged();
        cleanup({ ok: true, id: localDef.id, visibility: 'private' });
      });

      publicBtn.addEventListener('click', async () => {
        privateBtn.disabled = true;
        publicBtn.disabled = true;
        errBox.textContent = 'Publishing...';
        try {
          const saved = await publishMapToSupabase(mapDef, creatorInput.value);
          cleanup({ ok: true, id: saved.id, visibility: 'public' });
        } catch (err) {
          errBox.textContent = `Publish failed: ${err.message}`;
          privateBtn.disabled = false;
          publicBtn.disabled = false;
        }
      });
    });
  }

  // Modal Browse Public Maps (có Like, Dislike, Download, Play và Delete cho map của chính mình)
// Modal Browse Public Maps (có Search, Top Like / Top Download, Like, Dislike, Download, Play & Delete)
  async function openBrowseModal() {
    let sortMode = 'newest'; // 'newest' | 'top_likes' | 'top_downloads'
    let searchQuery = '';

    const overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;inset:0;background:rgba(2,6,23,0.82);display:flex;' +
      'align-items:center;justify-content:center;z-index:20000;font-family:system-ui,sans-serif;';

    const modal = document.createElement('div');
    modal.style.cssText =
      'width:min(860px,94vw);max-height:85vh;display:flex;flex-direction:column;' +
      'background:#0f172a;border:1px solid #334155;border-radius:14px;color:#f8fafc;overflow:hidden;';

    modal.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #1e293b;gap:10px;flex-wrap:wrap;">
        <div>
          <div style="font-size:17px;font-weight:800;">Browse Public Maps</div>
          <div id="dse-browse-status" style="font-size:12px;color:#94a3b8;">Loading maps...</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="dse-browse-search" type="text" placeholder="Search map or creator..."
            style="padding:7px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#f8fafc;font-size:12px;width:185px;" />
          <div style="display:flex;gap:4px;background:#1e293b;padding:3px;border-radius:9px;border:1px solid #334155;">
            <button data-sort="newest" type="button"
              style="padding:5px 10px;border-radius:7px;border:none;font-size:11px;font-weight:700;cursor:pointer;">
              Newest
            </button>
            <button data-sort="top_likes" type="button"
              style="padding:5px 10px;border-radius:7px;border:none;font-size:11px;font-weight:700;cursor:pointer;">
              🔥 Top Like
            </button>
            <button data-sort="top_downloads" type="button"
              style="padding:5px 10px;border-radius:7px;border:none;font-size:11px;font-weight:700;cursor:pointer;">
              ⬇ Top Download
            </button>
          </div>
          <button id="dse-browse-refresh" type="button"
            style="padding:7px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">
            Refresh
          </button>
          <button id="dse-browse-close" type="button"
            style="padding:7px 12px;border-radius:8px;border:none;background:#334155;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">
            Close
          </button>
        </div>
      </div>
      <div id="dse-browse-list" style="padding:14px 18px;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(245px,1fr));gap:12px;"></div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    const statusEl = modal.querySelector('#dse-browse-status');
    const searchInput = modal.querySelector('#dse-browse-search');
    const listEl = modal.querySelector('#dse-browse-list');
    const refreshBtn = modal.querySelector('#dse-browse-refresh');
    const closeBtn = modal.querySelector('#dse-browse-close');
    const sortButtons = [...modal.querySelectorAll('[data-sort]')];

    function syncSortButtons() {
      sortButtons.forEach((btn) => {
        const active = btn.dataset.sort === sortMode;
        btn.style.background = active ? '#0284c7' : 'transparent';
        btn.style.color = active ? '#ffffff' : '#cbd5e1';
      });
    }

    sortButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        sortMode = btn.dataset.sort;
        syncSortButtons();
        renderCards();
      });
    });

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value.trim().toLowerCase();
      renderCards();
    });

    closeBtn.addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.remove();
    });

    function getSortedFilteredMaps() {
      const filtered = cachedPublicMaps.filter((m) => {
        if (!searchQuery) return true;
        const nameMatch = (m.name || '').toLowerCase().includes(searchQuery);
        const authorMatch = (m.author || '').toLowerCase().includes(searchQuery);
        return nameMatch || authorMatch;
      });

      return [...filtered].sort((a, b) => {
        if (sortMode === 'top_likes') {
          const diff = (b.likesCount || 0) - (a.likesCount || 0);
          if (diff !== 0) return diff;
          return (b.downloadsCount || 0) - (a.downloadsCount || 0);
        }
        if (sortMode === 'top_downloads') {
          const diff = (b.downloadsCount || 0) - (a.downloadsCount || 0);
          if (diff !== 0) return diff;
          return (b.likesCount || 0) - (a.likesCount || 0);
        }
        const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return timeB - timeA;
      });
    }

    function renderCards() {
      syncSortButtons();
      const reactions = getReactionsMap();
      const downloaded = getDownloadedMap();
      const visibleMaps = getSortedFilteredMaps();
      listEl.replaceChildren();

      if (lastError) {
        statusEl.textContent = `Error: ${lastError}`;
      } else {
        const sortLabel =
          sortMode === 'top_likes'
            ? 'Top Like'
            : sortMode === 'top_downloads'
            ? 'Top Download'
            : 'Newest';
        statusEl.textContent = `Showing ${visibleMaps.length} of ${cachedPublicMaps.length} map(s) · Sorted by ${sortLabel}`;
      }

      if (visibleMaps.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'color:#94a3b8;font-size:13px;padding:12px 0;';
        empty.textContent = searchQuery
          ? 'No public maps match your search.'
          : 'No public maps yet. Create one in Map Editor and choose Public!';
        listEl.appendChild(empty);
        return;
      }

      visibleMaps.forEach((m, idx) => {
        const myVote = reactions[m.id] || null;
        const isDownloaded = Boolean(downloaded[m.id]);
        const showRankBadge = sortMode !== 'newest' && idx < 3;
        const rankColors = ['#f59e0b', '#94a3b8', '#b45309'];

        const card = document.createElement('div');
        card.style.cssText =
          'background:#1e293b;border:1px solid #334155;border-radius:10px;padding:12px;' +
          'display:flex;flex-direction:column;gap:8px;';

        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
            <div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                ${
                  showRankBadge
                    ? `<span style="font-size:10px;font-weight:900;padding:2px 6px;border-radius:6px;background:${rankColors[idx]};color:#0f172a;">#${idx + 1}</span>`
                    : ''
                }
                <span style="font-size:14px;font-weight:800;color:#f8fafc;">${m.name}</span>
              </div>
              <div style="font-size:11px;color:#94a3b8;margin-top:2px;">by <b>${m.author}</b> · ${(m.items || []).length} objects</div>
            </div>
            ${m.isOwnedByMe ? '<span style="font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;background:#0369a1;color:#e0f2fe;">YOURS</span>' : ''}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <button data-act="like" type="button"
              style="padding:5px 9px;border-radius:7px;border:1px solid ${myVote === 'like' ? '#22c55e' : '#475569'};
              background:${myVote === 'like' ? 'rgba(34,197,94,0.2)' : '#0f172a'};color:#f8fafc;font-size:11px;font-weight:700;cursor:pointer;">
              👍 ${m.likesCount}
            </button>
            <button data-act="dislike" type="button"
              style="padding:5px 9px;border-radius:7px;border:1px solid ${myVote === 'dislike' ? '#ef4444' : '#475569'};
              background:${myVote === 'dislike' ? 'rgba(239,68,68,0.2)' : '#0f172a'};color:#f8fafc;font-size:11px;font-weight:700;cursor:pointer;">
              👎 ${m.dislikesCount}
            </button>
            <span style="margin-left:auto;font-size:11px;color:#cbd5e1;font-weight:700;">
              ⬇ ${m.downloadsCount}
            </span>
          </div>
          <div style="display:flex;gap:6px;margin-top:2px;">
            <button data-act="download" type="button"
              style="flex:1;padding:7px 8px;border-radius:7px;border:1px solid #475569;
              background:#0f172a;color:#e2e8f0;font-size:11px;font-weight:700;cursor:pointer;">
              ${isDownloaded ? 'Saved ✓' : 'Download'}
            </button>
            <button data-act="play" type="button"
              style="flex:1;padding:7px 8px;border-radius:7px;border:none;
              background:#0284c7;color:#fff;font-size:11px;font-weight:800;cursor:pointer;">
              Play
            </button>
            ${
              m.isOwnedByMe
                ? `<button data-act="delete" type="button"
                    style="padding:7px 9px;border-radius:7px;border:none;
                    background:#dc2626;color:#fff;font-size:11px;font-weight:800;cursor:pointer;">
                    Delete
                  </button>`
                : ''
            }
          </div>
        `;

        card.querySelector('[data-act="like"]').addEventListener('click', async () => {
          await toggleReaction(m.id, 'like');
          renderCards();
        });

        card.querySelector('[data-act="dislike"]').addEventListener('click', async () => {
          await toggleReaction(m.id, 'dislike');
          renderCards();
        });

        card.querySelector('[data-act="download"]').addEventListener('click', async () => {
          await downloadAndSaveMap(m, { playNow: false });
          renderCards();
        });

        card.querySelector('[data-act="play"]').addEventListener('click', async () => {
          await downloadAndSaveMap(m, { playNow: true });
          overlay.remove();
        });

        const delBtn = card.querySelector('[data-act="delete"]');
        if (delBtn) {
          delBtn.addEventListener('click', async () => {
            if (!confirm(`Delete your public map "${m.name}"?`)) return;
            delBtn.disabled = true;
            delBtn.textContent = '...';
            const ok = await deleteOwnPublicMap(m.id);
            if (!ok) {
              alert('Could not delete: only the original publisher can delete this map.');
            }
            renderCards();
          });
        }

        listEl.appendChild(card);
      });
    }

    refreshBtn.addEventListener('click', async () => {
      statusEl.textContent = 'Refreshing...';
      await fetchPublicMaps();
      renderCards();
    });

    await fetchPublicMaps();
    renderCards();
  }

return {
    fetchPublicMaps,
    getCachedPublicMaps: () => cachedPublicMaps,
    publishMapToSupabase,
    deleteOwnPublicMap,
    toggleReaction,
    downloadAndSaveMap,
    promptSaveVisibility,
    openBrowseModal,
    openBrowse: openBrowseModal
  };
}