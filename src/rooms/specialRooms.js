/* ============================================================================
   PHÒNG TINH ANH & 3 PHÒNG SỰ KIỆN (`src/rooms/specialRooms.js`)
   - getEliteRoomProfile(baseCount = 24): Cấu hình phòng Tinh Anh (65% số quái, x2 Vàng, ưu tiên quái khó).
   - rollEventScenario(wordStore, runState, weakWords = [], forcedType = null): Quay 1 trong 3 sự kiện.
     1. rune_chest     — Rương Cổ Ngữ (đoán nghĩa tiếng Việt -> Vàng + Di vật ngẫu nhiên)
     2. healing_spring — Suối Phục Hồi (hồi +40 Máu hoặc nhận +45 Vàng)
     3. revenge_shrine — Đền Phục Thù (thử thách 8 từ hay quên -> +60 Vàng)
   - resolveEventChoice(scenario, choiceIndex, runState, player): Xử lý lựa chọn của người chơi.
   - Mirror window.ArenaSpecialRooms để tương thích cả code ES Module lẫn code trình duyệt cũ.
   ============================================================================ */

import { RELICS } from '../data/relics.js';
import { addRunGold, addRelic } from '../core/runState.js';
import { emit, EVENTS } from '../core/eventBus.js';
import { SAMPLE_100_WORDS } from '../data/wordStore.js';

const EVENT_TYPES = Object.freeze(['rune_chest', 'healing_spring', 'revenge_shrine']);
const REVENGE_WAVE_COUNT = 8;
const REVENGE_REWARD_GOLD = 60;

function shuffle(items) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function normalizeText(value) {
  return String(value || '').trim().toLowerCase();
}

function isValidWord(entry) {
  return Boolean(
    entry &&
    typeof entry === 'object' &&
    typeof entry.en === 'string' &&
    entry.en.trim().length > 0 &&
    typeof entry.vi === 'string' &&
    entry.vi.trim().length > 0
  );
}

function collectCandidateWords(wordStore) {
  const pool = [];
  const seen = new Set();

  const appendList = (list) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (!isValidWord(w)) continue;
      const key = normalizeText(w.en);
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push(w);
    }
  };

  if (wordStore) {
    appendList(wordStore.words);
    appendList(wordStore.sampleWords);
  }
  appendList(SAMPLE_100_WORDS);

  return pool;
}

function resolveWordEntry(item, lookupByEn) {
  if (isValidWord(item)) return item;
  if (typeof item === 'string') {
    const key = normalizeText(item);
    return lookupByEn.get(key) || null;
  }
  if (item && typeof item === 'object' && typeof item.en === 'string') {
    const key = normalizeText(item.en);
    return lookupByEn.get(key) || null;
  }
  return null;
}

function buildRuneChestScenario(wordStore) {
  const pool = collectCandidateWords(wordStore);
  const target = pool[Math.floor(Math.random() * pool.length)];
  const targetEn = target ? target.en.trim() : 'apple';
  const targetVi = target ? target.vi.trim() : 'quả táo';
  const targetViKey = normalizeText(targetVi);

  const usedMeanings = new Set([targetViKey]);
  const distractors = [];
  const shuffledPool = shuffle(pool);

  for (let i = 0; i < shuffledPool.length && distractors.length < 2; i++) {
    const vi = shuffledPool[i].vi.trim();
    const viKey = normalizeText(vi);
    if (!viKey || usedMeanings.has(viKey)) continue;
    usedMeanings.add(viKey);
    distractors.push(vi);
  }

  const fallbackMeanings = ['cái bàn', 'mặt trời', 'dòng sông'];
  for (let i = 0; i < fallbackMeanings.length && distractors.length < 2; i++) {
    const vi = fallbackMeanings[i];
    const viKey = normalizeText(vi);
    if (usedMeanings.has(viKey)) continue;
    usedMeanings.add(viKey);
    distractors.push(vi);
  }

  const choices = shuffle([
    { label: targetVi, isCorrect: true },
    { label: distractors[0], isCorrect: false },
    { label: distractors[1], isCorrect: false },
  ]);

  return {
    id: 'rune_chest',
    icon: '🎁',
    titleVi: 'Rương Cổ Ngữ',
    descVi: 'Chọn đúng nghĩa tiếng Việt của từ sau để mở kho báu:',
    wordEn: targetEn,
    correctVi: targetVi,
    choices,
    resolved: false,
  };
}

function buildHealingSpringScenario() {
  return {
    id: 'healing_spring',
    icon: '⛲',
    titleVi: 'Suối Phục Hồi',
    descVi: 'Dòng nước cổ ngữ tỏa sáng dịu nhẹ. Bạn muốn nhận phước lành nào?',
    choices: [
      { id: 'heal', label: '❤️ Hồi +2 Tim (+40 Máu)' },
      { id: 'gold', label: '🪙 Nhận +45 Vàng' },
    ],
    resolved: false,
  };
}

function buildRevengeShrineScenario(wordStore, runState, weakWords) {
  const storeWords = wordStore && Array.isArray(wordStore.words) ? wordStore.words : [];
  const storeSample = wordStore && Array.isArray(wordStore.sampleWords) ? wordStore.sampleWords : [];
  const padSources = [SAMPLE_100_WORDS, storeWords, storeSample];

  const lookupByEn = new Map();
  const registerLookup = (list) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (!isValidWord(w)) continue;
      const key = normalizeText(w.en);
      if (!lookupByEn.has(key)) lookupByEn.set(key, w);
    }
  };
  registerLookup(storeWords);
  registerLookup(storeSample);
  registerLookup(SAMPLE_100_WORDS);

  const selected = [];
  const usedEn = new Set();

  const tryAdd = (raw) => {
    if (selected.length >= REVENGE_WAVE_COUNT) return;
    const w = resolveWordEntry(raw, lookupByEn);
    if (!w) return;
    const key = normalizeText(w.en);
    if (usedEn.has(key)) return;
    usedEn.add(key);
    selected.push(w);
  };

  if (Array.isArray(weakWords)) {
    for (let i = 0; i < weakWords.length; i++) tryAdd(weakWords[i]);
  }
  if (runState && Array.isArray(runState.revengeWords)) {
    for (let i = 0; i < runState.revengeWords.length; i++) tryAdd(runState.revengeWords[i]);
  }

  for (let s = 0; s < padSources.length && selected.length < REVENGE_WAVE_COUNT; s++) {
    const shuffled = shuffle(padSources[s]);
    for (let i = 0; i < shuffled.length && selected.length < REVENGE_WAVE_COUNT; i++) {
      tryAdd(shuffled[i]);
    }
  }

  return {
    id: 'revenge_shrine',
    icon: '⛩️',
    titleVi: 'Đền Phục Thù',
    descVi: 'Chiến thắng đợt thử thách 8 quái từ những từ hay quên để nhận +60 Vàng!',
    waveCount: REVENGE_WAVE_COUNT,
    rewardGold: REVENGE_REWARD_GOLD,
    words: selected.slice(0, REVENGE_WAVE_COUNT),
    choices: [
      { id: 'start_wave', label: '⚔️ Chấp nhận thử thách (8 quái · +60 Vàng)' },
      { id: 'leave', label: 'Rời đi' },
    ],
    resolved: false,
  };
}

export function getEliteRoomProfile(baseCount = 24) {
  const num = Number(baseCount);
  const safeBase = Number.isFinite(num) && num > 0 ? num : 24;
  return {
    totalEnemies: Math.max(8, Math.round(safeBase * 0.65)),
    goldMultiplier: 2,
    pickSpecies(rand = Math.random) {
      const r = typeof rand === 'function' ? rand() : Math.random();
      if (r < 0.30) return 'slime';
      if (r < 0.50) return 'wolf';
      if (r < 0.75) return 'bat';
      return 'mage';
    },
    pickSlimeTier(rand = Math.random) {
      const r = typeof rand === 'function' ? rand() : Math.random();
      if (r < 0.60) return 'red';
      if (r < 0.85) return 'orange';
      return 'green';
    },
  };
}

export function rollEventScenario(wordStore, runState, weakWords = [], forcedType = null) {
  const type = EVENT_TYPES.includes(forcedType)
    ? forcedType
    : EVENT_TYPES[Math.floor(Math.random() * EVENT_TYPES.length)];

  if (type === 'rune_chest') {
    return buildRuneChestScenario(wordStore);
  }
  if (type === 'healing_spring') {
    return buildHealingSpringScenario();
  }
  return buildRevengeShrineScenario(wordStore, runState, weakWords);
}

export function resolveEventChoice(scenario, choiceIndex, runState, player) {
  if (!scenario || scenario.resolved) {
    return { ok: false, messageVi: '' };
  }
  if (!Array.isArray(scenario.choices) || !scenario.choices[choiceIndex]) {
    return { ok: false, messageVi: '' };
  }

  scenario.resolved = true;
  const choice = scenario.choices[choiceIndex];

  if (scenario.id === 'rune_chest') {
    if (choice.isCorrect) {
      addRunGold(runState, 35);
      const owned = runState && Array.isArray(runState.activeRelics) ? runState.activeRelics : [];
      const unowned = RELICS.filter((r) => r && !owned.includes(r.id));
      let relic = null;

      if (unowned.length > 0) {
        const picked = unowned[Math.floor(Math.random() * unowned.length)];
        const added = addRelic(runState, picked.id);
        if (added) {
          relic = picked;
          emit(EVENTS.RELIC_ACQUIRED, {
            relic: picked,
            relicId: picked.id,
            source: 'rune_chest',
            runState,
          });
        }
      }

      const messageVi = relic
        ? `Chính xác! Mở rương nhận +35 Vàng & ${relic.icon} ${relic.nameVi}!`
        : 'Chính xác! Mở rương nhận +35 Vàng! (Đã có đủ Di vật)';

      return {
        ok: true,
        correct: true,
        messageVi,
        goldGained: 35,
        relic,
      };
    }

    addRunGold(runState, 10);
    return {
      ok: true,
      correct: false,
      messageVi: `Chưa đúng! Nhận an ủi +10 Vàng. Nghĩa đúng: ${scenario.correctVi}`,
      goldGained: 10,
      relic: null,
    };
  }

  if (scenario.id === 'healing_spring') {
    if (choiceIndex === 0 || choice.id === 'heal') {
      if (player) {
        const maxHp = Number(player.maxHp) || 100;
        const curHp = Number(player.hp) || 0;
        player.hp = Math.min(maxHp, curHp + 40);
      }
      return {
        ok: true,
        messageVi: 'Đã hồi +40 Máu (+2 Tim)!',
        healed: 40,
      };
    }

    addRunGold(runState, 45);
    return {
      ok: true,
      messageVi: 'Nhận +45 Vàng!',
      goldGained: 45,
    };
  }

  if (scenario.id === 'revenge_shrine') {
    if (choiceIndex === 0 || choice.id === 'start_wave') {
      return {
        ok: true,
        startCombatWave: {
          count: scenario.waveCount,
          rewardGold: scenario.rewardGold,
          words: scenario.words,
        },
        messageVi: '',
      };
    }

    return {
      ok: true,
      messageVi: 'Bạn lặng lẽ rời khỏi Đền.',
    };
  }

  return { ok: false, messageVi: '' };
}

if (typeof window !== 'undefined') {
  window.ArenaSpecialRooms = {
    getEliteRoomProfile,
    rollEventScenario,
    resolveEventChoice,
  };
}

export default {
  getEliteRoomProfile,
  rollEventScenario,
  resolveEventChoice,
};
