/* ============================================================================
   CHUẨN ARCHETYPE MỞ CHO MỌI LOÀI QUÁI (`src/enemies/enemyBase.js`)
   - Mọi loài quái (Slime, Sói Đảo Chữ, Dơi Sóng Âm, Pháp Sư Điền Câu, và quái
     tầng A2–C2 về sau) đều tuân thủ cùng 1 giao diện Archetype duy nhất.
   - Khi mở rộng kỹ năng mới ở cấp cao, chỉ cần gắn thêm phần tử vào mảng
     `skills: []` mà không phải sửa vòng lặp chính trong game.js.
   ============================================================================ */

export const ARCHETYPE_REQUIRED_KEYS = Object.freeze([
  'id',
  'questionMode',
  'maxOnScreen',
  'skills',
  'create',
  'update',
  'getPromptDisplay',
  'onHint',
  'onWordCompleted',
]);

let _enemySeq = 1;

export function nextEnemyId(prefix = 'enemy') {
  const id = `${prefix}_${_enemySeq}`;
  _enemySeq += 1;
  return id;
}

export function createBaseEnemy({
  id,
  species,
  questionMode,
  word,
  x = 0,
  y = 0,
  radius = 20,
  speed = 70,
  maxWords = 1,
  skinKey,
  skills = [],
} = {}) {
  const sp = species || 'enemy';
  return {
    id: id || nextEnemyId(sp),
    species: sp,
    archetypeId: sp,
    questionMode: questionMode || 'translate_type',
    skinKey: skinKey || sp,
    x,
    y,
    vx: 0,
    vy: 0,
    radius,
    baseRadius: radius,
    speed,
    baseSpeed: speed,
    maxWords,
    wordsLeft: maxWords,
    alive: true,
    word: word || null,
    typedIdx: 0,
    hadMistake: false,
    usedTab: false,
    hitFlash: 0,
    hitBounce: 0,
    wrongFlash: 0,
    slowTimer: 0,
    stunTimer: 0,
    weakened: false,
    state: 'approach',
    stateTimer: 0,
    skills: Array.isArray(skills) ? skills.slice() : [],
    seed: Math.random() * 10,
  };
}

export function createBaseBoss({
  id,
  species,
  bossNameVi,
  questionMode,
  word,
  x = 0,
  y = 0,
  radius = 40,
  speed = 52,
  maxBars = 3,
  phases = 3,
  barTarget = 3,
  skinKey,
  skills = [],
} = {}) {
  const base = createBaseEnemy({
    id: id || nextEnemyId(species || 'boss'),
    species: species || 'boss',
    questionMode: questionMode || 'boss',
    word,
    x,
    y,
    radius,
    speed,
    maxWords: maxBars * barTarget,
    skinKey: skinKey || species || 'boss',
    skills,
  });
  return Object.assign(base, {
    isBoss: true,
    bossNameVi: bossNameVi || 'Boss',
    phases,
    maxBars,
    currentBar: maxBars,
    barProgress: 0,
    barTarget,
    invulnerable: false,
  });
}

export function defineArchetype(spec) {
  if (!spec || typeof spec !== 'object') {
    throw new Error('defineArchetype: spec must be an object');
  }
  const normalized = Object.assign({ skills: [] }, spec);
  if (!Array.isArray(normalized.skills)) {
    normalized.skills = [];
  }
  for (let i = 0; i < ARCHETYPE_REQUIRED_KEYS.length; i++) {
    const key = ARCHETYPE_REQUIRED_KEYS[i];
    if (!(key in normalized) || normalized[key] === undefined) {
      throw new Error(`defineArchetype(${normalized.id || 'unknown'}): missing required key "${key}"`);
    }
  }
  return normalized;
}

if (typeof window !== 'undefined') {
  window.ArenaEnemyBase = {
    ARCHETYPE_REQUIRED_KEYS,
    nextEnemyId,
    createBaseEnemy,
    defineArchetype,
  };
}

export default {
  ARCHETYPE_REQUIRED_KEYS,
  nextEnemyId,
  createBaseEnemy,
  defineArchetype,
};
