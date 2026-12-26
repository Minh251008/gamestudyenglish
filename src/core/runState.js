/* ============================================================================
   TRẠNG THÁI VÁN CHƠI & TIỀN TỆ TÁCH BẠCH (`src/core/runState.js`)
   - Tách cứng 2 loại tiền tệ:
       + `gold`: tiền trong ván, LUÔN reset về 0 khi bắt đầu ván mới.
       + `shards` (Tinh Thạch): cộng dồn và lưu bền vào localStorage (`arena_meta_v1`).
   - Cấu trúc nút Bản đồ: { id, tier: 1..5, col: 0..2, type, nextIds: [], visited: false }
   ============================================================================ */

export const META_SAVE_KEY = 'arena_meta_v1';
export const DEFAULT_WEAPON_ID = 'rune_sword';

const _g = typeof window !== 'undefined' ? window : globalThis;

function freshSettings() {
  return {
    sfxMuted: false,
    ttsEnabled: true,
    ttsVolume: 0.85,
    screenShake: true,
  };
}

function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawVol = src.ttsVolume;
  const hasVol = rawVol !== null && rawVol !== undefined && rawVol !== '' && typeof rawVol !== 'boolean';
  const parsedVol = hasVol ? Number(rawVol) : NaN;
  const ttsVolume = Number.isFinite(parsedVol) ? Math.max(0, Math.min(1, parsedVol)) : 0.85;
  return {
    sfxMuted: typeof src.sfxMuted === 'boolean' ? src.sfxMuted : false,
    ttsEnabled: typeof src.ttsEnabled === 'boolean' ? src.ttsEnabled : true,
    ttsVolume,
    screenShake: typeof src.screenShake === 'boolean' ? src.screenShake : true,
  };
}

function normalizeUnlockedWeapons(raw) {
  const out = [DEFAULT_WEAPON_ID];
  const seen = new Set(out);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (typeof id === 'string') {
        const trimmed = id.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          out.push(trimmed);
        }
      }
    }
  }
  return out;
}

function freshMeta() {
  return {
    shards: 0,
    clearedFloors: 0,
    unlockedFloor: 1,
    unlockedWeapons: [DEFAULT_WEAPON_ID],
    equippedWeapon: DEFAULT_WEAPON_ID,
    settings: freshSettings(),
  };
}

function normalizeMeta(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const unlockedWeapons = normalizeUnlockedWeapons(src.unlockedWeapons);
  const rawEquipped = typeof src.equippedWeapon === 'string' ? src.equippedWeapon.trim() : '';
  const equippedWeapon = unlockedWeapons.includes(rawEquipped) ? rawEquipped : DEFAULT_WEAPON_ID;
  return {
    shards: Math.max(0, Math.floor(Number(src.shards) || 0)),
    clearedFloors: Math.max(0, Math.floor(Number(src.clearedFloors) || 0)),
    unlockedFloor: Math.max(1, Math.floor(Number(src.unlockedFloor) || 1)),
    unlockedWeapons,
    equippedWeapon,
    settings: normalizeSettings(src.settings),
  };
}

export function loadMetaProgress() {
  try {
    if (_g.localStorage) {
      const raw = _g.localStorage.getItem(META_SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return normalizeMeta(parsed);
        }
      }
    }
  } catch (_) {}
  return freshMeta();
}

export function saveMetaProgress(meta) {
  const safe = normalizeMeta(meta);
  try {
    if (_g.localStorage) {
      _g.localStorage.setItem(META_SAVE_KEY, JSON.stringify(safe));
    }
  } catch (_) {}
  return safe;
}

export function loadMetaShards() {
  return loadMetaProgress().shards;
}

export function addMetaShards(amount) {
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  const meta = loadMetaProgress();
  meta.shards += add;
  saveMetaProgress(meta);
  return meta.shards;
}

export function recordRunVictory(globalFloor, allowUnlockNext = true) {
  const meta = loadMetaProgress();
  const fl = Math.max(1, Math.floor(Number(globalFloor) || 1));
  if (fl > meta.clearedFloors) meta.clearedFloors = fl;
  if (allowUnlockNext && fl + 1 > meta.unlockedFloor) meta.unlockedFloor = fl + 1;
  saveMetaProgress(meta);
  return meta;
}

export function getUnlockedWeapons() {
  return loadMetaProgress().unlockedWeapons.slice();
}

export function getEquippedWeaponId() {
  return loadMetaProgress().equippedWeapon;
}

export function unlockWeapon(weaponId, costShards) {
  const meta = loadMetaProgress();
  const id = typeof weaponId === 'string' ? weaponId.trim() : '';
  if (!id) {
    return { ok: false, reason: 'invalid_weapon', shards: meta.shards };
  }
  if (meta.unlockedWeapons.includes(id)) {
    return {
      ok: true,
      alreadyOwned: true,
      shards: meta.shards,
      unlockedWeapons: meta.unlockedWeapons.slice(),
      equippedWeapon: meta.equippedWeapon,
    };
  }
  const cost = Math.max(0, Math.floor(Number(costShards) || 0));
  if (meta.shards < cost) {
    return { ok: false, reason: 'not_enough_shards', shards: meta.shards };
  }
  meta.shards -= cost;
  meta.unlockedWeapons.push(id);
  meta.equippedWeapon = id;
  const saved = saveMetaProgress(meta);
  return {
    ok: true,
    alreadyOwned: false,
    shards: saved.shards,
    unlockedWeapons: saved.unlockedWeapons.slice(),
    equippedWeapon: saved.equippedWeapon,
  };
}

export function equipWeapon(weaponId) {
  const meta = loadMetaProgress();
  const id = typeof weaponId === 'string' ? weaponId.trim() : '';
  if (!id || !meta.unlockedWeapons.includes(id)) {
    return { ok: false, reason: 'locked', equippedWeapon: meta.equippedWeapon };
  }
  meta.equippedWeapon = id;
  const saved = saveMetaProgress(meta);
  return { ok: true, equippedWeapon: saved.equippedWeapon };
}

export function loadSettings() {
  return { ...loadMetaProgress().settings };
}

export function saveSettings(partial) {
  const meta = loadMetaProgress();
  const patch = partial && typeof partial === 'object' ? partial : {};
  meta.settings = normalizeSettings({ ...meta.settings, ...patch });
  const saved = saveMetaProgress(meta);
  return { ...saved.settings };
}

export function createRunState(floorMeta, mapGraph = null) {
  return {
    floorMeta: floorMeta || {
      globalFloor: 1,
      cefr: 'A1',
      floorInCefr: 1,
      totalFloorsInCefr: 9,
      wordStartIndex: 0,
      wordEndIndex: 98,
      wordCount: 99,
    },
    gold: 0,                    // LUÔN reset về 0 mỗi ván mới!
    shards: loadMetaShards(),   // Đọc bền từ localStorage
    weaponId: getEquippedWeaponId(),
    currentTier: 0,
    currentNodeId: null,
    mapGraph: mapGraph || null,
    activeRelics: [],
    roomType: 'combat',
    freeTabCharges: 0,
    completedNodeIds: [],
    shopRerollCount: 0,
    revengeWords: [],
  };
}

export function addRunGold(runState, amount) {
  if (!runState) return 0;
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  runState.gold = Math.max(0, Math.floor(Number(runState.gold) || 0) + add);
  return runState.gold;
}

export function spendRunGold(runState, amount) {
  if (!runState) return false;
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  const cur = Math.max(0, Math.floor(Number(runState.gold) || 0));
  if (cur < cost) return false;
  runState.gold = cur - cost;
  return true;
}

export function hasRelic(runState, relicId) {
  return Boolean(runState && Array.isArray(runState.activeRelics) && runState.activeRelics.includes(relicId));
}

export function addRelic(runState, relicId) {
  if (!runState || !relicId) return false;
  if (!Array.isArray(runState.activeRelics)) runState.activeRelics = [];
  if (runState.activeRelics.includes(relicId)) return false;
  runState.activeRelics.push(relicId);
  return true;
}

function getAllNodes(mapGraph) {
  if (!mapGraph) return [];
  if (Array.isArray(mapGraph.nodes)) return mapGraph.nodes;
  if (Array.isArray(mapGraph.tiers)) return mapGraph.tiers.flat();
  if (Array.isArray(mapGraph)) return mapGraph;
  return [];
}

export function findMapNode(runState, nodeId) {
  if (!runState || !nodeId) return null;
  const nodes = getAllNodes(runState.mapGraph);
  return nodes.find((n) => n && n.id === nodeId) || null;
}

export function getNextSelectableNodes(runState) {
  if (!runState || !runState.mapGraph) return [];
  const nodes = getAllNodes(runState.mapGraph);
  if (!runState.currentNodeId || runState.currentTier <= 0) {
    return nodes.filter((n) => n && n.tier === 1);
  }
  const cur = findMapNode(runState, runState.currentNodeId);
  if (!cur || !Array.isArray(cur.nextIds)) return [];
  const allowed = new Set(cur.nextIds);
  return nodes.filter((n) => n && allowed.has(n.id));
}

export function selectMapNode(runState, nodeId) {
  if (!runState) return null;
  const selectable = getNextSelectableNodes(runState);
  const target = selectable.find((n) => n.id === nodeId);
  if (!target) return null;
  target.visited = true;
  runState.currentTier = target.tier;
  runState.currentNodeId = target.id;
  runState.roomType = target.type;
  return target;
}

export function markCurrentNodeCompleted(runState) {
  if (!runState || !runState.currentNodeId) return;
  if (!Array.isArray(runState.completedNodeIds)) runState.completedNodeIds = [];
  if (!runState.completedNodeIds.includes(runState.currentNodeId)) {
    runState.completedNodeIds.push(runState.currentNodeId);
  }
}

if (typeof window !== 'undefined') {
  window.ArenaRunState = {
    META_SAVE_KEY,
    DEFAULT_WEAPON_ID,
    loadMetaProgress,
    saveMetaProgress,
    loadMetaShards,
    addMetaShards,
    recordRunVictory,
    getUnlockedWeapons,
    getEquippedWeaponId,
    unlockWeapon,
    equipWeapon,
    loadSettings,
    saveSettings,
    createRunState,
    addRunGold,
    spendRunGold,
    hasRelic,
    addRelic,
    findMapNode,
    getNextSelectableNodes,
    selectMapNode,
    markCurrentNodeCompleted,
  };
}

export default {
  META_SAVE_KEY,
  DEFAULT_WEAPON_ID,
  loadMetaProgress,
  saveMetaProgress,
  loadMetaShards,
  addMetaShards,
  recordRunVictory,
  getUnlockedWeapons,
  getEquippedWeaponId,
  unlockWeapon,
  equipWeapon,
  loadSettings,
  saveSettings,
  createRunState,
  addRunGold,
  spendRunGold,
  hasRelic,
  addRelic,
  findMapNode,
  getNextSelectableNodes,
  selectMapNode,
  markCurrentNodeCompleted,
};
