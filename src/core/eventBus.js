/* ============================================================================
   EVENT BUS TRUNG TÂM (`src/core/eventBus.js`)
   - Đúng 3 hàm duy nhất: on(event, fn), off(event, fn), emit(event, payload)
   - Các sự kiện chuẩn Chặng 1 & Chặng 2 khai báo trong `EVENTS`
   ============================================================================ */
export const EVENTS = Object.freeze({
  // Chặng 1
  SLIME_SHELL_CRACKED: 'SLIME_SHELL_CRACKED',
  WORD_MARKED_WEAK: 'WORD_MARKED_WEAK',
  FLOOR_CLEARED: 'FLOOR_CLEARED',
  // Chặng 2
  DICTATION_SPEAK_START: 'DICTATION_SPEAK_START',
  CLOZE_BANNER_SET: 'CLOZE_BANNER_SET',
  ENEMY_COUNTER_BREAK: 'ENEMY_COUNTER_BREAK',
  ENEMY_PROJECTILE_SPAWN: 'ENEMY_PROJECTILE_SPAWN',
  HAZARD_RING_SPAWN: 'HAZARD_RING_SPAWN',
  // Chặng 3
  GOLD_COLLECTED: 'GOLD_COLLECTED',
  RELIC_ACQUIRED: 'RELIC_ACQUIRED',
  BOSS_BAR_BROKEN: 'BOSS_BAR_BROKEN',
  BOSS_DEFEATED: 'BOSS_DEFEATED',
  BOSS_MINION_SPAWN: 'BOSS_MINION_SPAWN',
  BOSS_ANAGRAM_ORB_SPAWN: 'BOSS_ANAGRAM_ORB_SPAWN',
  BOSS_PILLAR_SPAWN: 'BOSS_PILLAR_SPAWN',
  // Chặng 4
  WEAPON_EQUIPPED: 'WEAPON_EQUIPPED',
  PRACTICE_PHASE_CHANGED: 'PRACTICE_PHASE_CHANGED',
});

const _listeners = new Map();

export function on(event, fn) {
  if (typeof event !== 'string' || typeof fn !== 'function') return;
  let list = _listeners.get(event);
  if (!list) {
    list = [];
    _listeners.set(event, list);
  }
  if (!list.includes(fn)) list.push(fn);
}

export function off(event, fn) {
  const list = _listeners.get(event);
  if (!list) return;
  const idx = list.indexOf(fn);
  if (idx >= 0) list.splice(idx, 1);
  if (list.length === 0) _listeners.delete(event);
}

export function emit(event, payload) {
  const list = _listeners.get(event);
  if (!list || list.length === 0) return;
  const snapshot = list.slice();
  for (let i = 0; i < snapshot.length; i++) {
    snapshot[i](payload);
  }
}

export const eventBus = { on, off, emit, EVENTS };

if (typeof window !== 'undefined') {
  window.ArenaEventBus = eventBus;
}

export default eventBus;
