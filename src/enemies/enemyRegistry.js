/* ============================================================================
   BẢNG ĐĂNG KÝ ARCHETYPE QUÁI (`src/enemies/enemyRegistry.js`)
   - Đăng ký thống nhất 4 loài quái Chặng 1 & Chặng 2:
       + 'slime' — bọc chuẩn Archetype quanh `slimeSystem.js`
       + 'wolf'  — Sói Đảo Chữ (`wolfAnagram.js`)
       + 'bat'   — Dơi Sóng Âm (`batDictation.js`)
       + 'mage'  — Pháp Sư Điền Câu (`mageCloze.js`)
   - Mọi truy vấn loài lạ tự fallback an toàn về 'slime'.
   ============================================================================ */
import { createBaseEnemy, defineArchetype } from './enemyBase.js';
import { getSlimePrompt, handleSlimeHint } from './slimeSystem.js';
import { wolfAnagram } from './wolfAnagram.js';
import { batDictation } from './batDictation.js';
import { mageCloze } from './mageCloze.js';

export const slimeArchetype = defineArchetype({
  id: 'slime',
  questionMode: 'translate_type',
  maxOnScreen: 7,
  skills: [],

  create(word, x, y, floorMeta) {
    const floor = (floorMeta && floorMeta.globalFloor) || 1;
    const tier = (word && word.slimeTier) || 'green';
    const base = createBaseEnemy({
      species: 'slime',
      questionMode: 'translate_type',
      word,
      x,
      y,
      radius: tier === 'red' ? 23 : tier === 'wall' ? 21 : 20,
      speed: 66 + (floor - 1) * 3.4,
      maxWords: 1,
      skinKey: 'slime_' + tier,
      skills: [],
    });
    return Object.assign(base, {
      slimeTier: tier,
      shellCracked: false,
      wrongFirstCharCount: 0,
      isKing: false,
      isBig: false,
      wrongStreakAtChar: 0,
      attackCd: 1.0 + Math.random() * 0.9,
      summonCd: 6.0,
      telegraph: null,
      state: 'MOVE',
    });
  },

  update() {
    // AI Slime 3 bậc + Slime Vua chạy trực tiếp trong `game.js` để giữ nguyên 100% cảm giác Chặng 1.
  },

  getPromptDisplay(enemy) {
    return getSlimePrompt(enemy);
  },

  onHint(enemy) {
    return handleSlimeHint(enemy);
  },

  onWordCompleted() {
    return { counterBreak: false };
  },
});

export const ENEMY_REGISTRY = Object.freeze({
  slime: slimeArchetype,
  wolf: wolfAnagram,
  bat: batDictation,
  mage: mageCloze,
});

export function getArchetype(id) {
  if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(ENEMY_REGISTRY, id)) {
    return ENEMY_REGISTRY[id];
  }
  return ENEMY_REGISTRY.slime;
}

export function getAllArchetypes() {
  return Object.values(ENEMY_REGISTRY);
}

if (typeof window !== 'undefined') {
  window.ArenaEnemyRegistry = {
    ENEMY_REGISTRY,
    getArchetype,
    getAllArchetypes,
  };
}

export default ENEMY_REGISTRY;
