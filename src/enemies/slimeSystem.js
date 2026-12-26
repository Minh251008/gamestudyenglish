/* ============================================================================
   SLIME 3-TIER + WALL SYSTEM (`src/enemies/slimeSystem.js`)
   - Pure logic ES Module (NO Canvas rendering).
   - 4 tiers: 'green' | 'orange' | 'red' | 'wall'
   - Communicates via eventBus emit():
       + 'SLIME_SHELL_CRACKED'
       + 'WORD_MARKED_WEAK'
   ============================================================================ */
import { emit } from '../core/eventBus.js';

const VALID_TIERS = new Set(['green', 'orange', 'red', 'wall']);

function normalizeTier(tier) {
  return VALID_TIERS.has(tier) ? tier : 'green';
}

function isLetterChar(ch) {
  return /[a-z0-9]/i.test(ch);
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  if (n <= 0) return 0;
  if (n >= 1) return 1;
  return n;
}

function ensureTabRevealed(word, len) {
  if (!Array.isArray(word.tabRevealed)) {
    word.tabRevealed = new Array(len).fill(false);
  } else if (word.tabRevealed.length < len) {
    while (word.tabRevealed.length < len) {
      word.tabRevealed.push(false);
    }
  }
  return word.tabRevealed;
}

function computeEvenMask(en, ratio = 0.5) {
  const len = en.length;
  const mask = new Array(len).fill(false);
  if (len === 0) return mask;

  const letterIndices = [];
  for (let i = 0; i < len; i++) {
    if (isLetterChar(en[i])) letterIndices.push(i);
  }
  if (letterIndices.length === 0) return mask;

  const firstLetterIdx = letterIndices[0];
  mask[firstLetterIdx] = true;

  const targetCount = Math.max(1, Math.round(letterIndices.length * ratio));
  const pool = letterIndices.slice(1);
  const need = Math.min(pool.length, Math.max(0, targetCount - 1));

  for (let k = 0; k < need; k++) {
    const pick = Math.floor(((k + 0.5) * pool.length) / need);
    const idx = pool[Math.min(pool.length - 1, pick)];
    mask[idx] = true;
  }

  return mask;
}

function applyRescueLetters(word, en) {
  const len = en.length;
  const tabRevealed = ensureTabRevealed(word, len);
  if (len === 0) return;

  const rescueMask = computeEvenMask(en, 0.5);
  tabRevealed[0] = true;
  for (let i = 0; i < len; i++) {
    if (rescueMask[i]) tabRevealed[i] = true;
  }
}

function getBaseVisibleMask(word, en, tier, cracked) {
  const len = en.length;
  const mask = new Array(len).fill(false);
  if (len === 0) return mask;

  if (tier === 'orange') {
    mask[0] = true;
    return mask;
  }

  if (tier === 'red' && cracked) {
    return computeEvenMask(en, 0.5);
  }

  // 'green'
  let letterCount = 0;
  let visibleLetterCount = 0;
  const hasVisibleArr = Array.isArray(word.visible) && word.visible.length >= len;

  for (let i = 0; i < len; i++) {
    if (isLetterChar(en[i])) {
      letterCount++;
      if (hasVisibleArr && word.visible[i]) visibleLetterCount++;
    }
  }

  const minExpected = Math.max(1, Math.round(letterCount * 0.4));
  if (hasVisibleArr && visibleLetterCount >= minExpected && visibleLetterCount < letterCount) {
    for (let i = 0; i < len; i++) {
      mask[i] = Boolean(word.visible[i]);
    }
    mask[0] = true;
    return mask;
  }

  return computeEvenMask(en, 0.5);
}

function findNextHiddenIndex(word, en, tier, cracked, typedIdx) {
  const len = en.length;
  const baseMask = getBaseVisibleMask(word, en, tier, cracked);
  const tabRevealed = Array.isArray(word.tabRevealed) ? word.tabRevealed : [];
  const antiStuck = Array.isArray(word.antiStuckRevealed) ? word.antiStuckRevealed : [];

  for (let i = Math.max(0, typedIdx); i < len; i++) {
    if (!isLetterChar(en[i])) continue;
    const isShown = Boolean(baseMask[i] || tabRevealed[i] || antiStuck[i]);
    if (!isShown) return i;
  }
  return -1;
}

function crackRedShell(enemy, reason) {
  const word = enemy.word;
  const en = String(word.en || '');

  enemy.shellCracked = true;
  enemy.usedTab = true;
  enemy.wrongFirstCharCount = 0;
  word.isWeakWord = true;

  applyRescueLetters(word, en);

  emit('SLIME_SHELL_CRACKED', { enemy, word, reason });
  emit('WORD_MARKED_WEAK', { word, enemy, reason: 'shell_crack' });
}

/* ----------------------------------------------------------------------------
   1. rollSlimeTier(globalFloor, progress, spawnIndex)
   ---------------------------------------------------------------------------- */
export function rollSlimeTier(globalFloor, progress, spawnIndex) {
  const floor = Math.max(1, Math.floor(Number(globalFloor) || 1));
  const p = clamp01(progress);

  if (floor === 1 && typeof spawnIndex === 'number') {
    if (spawnIndex === 0) return 'green';
    if (spawnIndex === 1) return 'orange';
    if (spawnIndex === 2) return 'red';
  }

  const r = Math.random();

  if (floor === 1) {
    if (p < 0.35) {
      if (r < 0.45) return 'green';
      if (r < 0.85) return 'orange';
      return 'red';
    }
    if (p < 0.70) {
      if (r < 0.30) return 'green';
      if (r < 0.75) return 'orange';
      return 'red';
    }
    if (r < 0.18) return 'green';
    if (r < 0.65) return 'orange';
    return 'red';
  }

  if (floor === 2) {
    if (p < 0.50) {
      if (r < 0.30) return 'green';
      if (r < 0.75) return 'orange';
      return 'red';
    }
    if (r < 0.18) return 'green';
    if (r < 0.60) return 'orange';
    return 'red';
  }

  // Floor 3+
  if (p < 0.65) {
    if (r < 0.20) return 'green';
    if (r < 0.65) return 'orange';
    return 'red';
  }
  if (r < 0.16) return 'green';
  if (r < 0.50) return 'orange';
  if (r < 0.82) return 'red';
  return 'wall';
}

/* ----------------------------------------------------------------------------
   2. getSlimePrompt(enemy)
   ---------------------------------------------------------------------------- */
export function getSlimePrompt(enemy) {
  if (!enemy || !enemy.word) {
    return {
      tier: 'green',
      viText: '',
      chars: [],
      line2: '',
      showLine2: false,
      lockedTab: false,
      cracked: false,
    };
  }

  const tier = normalizeTier(enemy.slimeTier);
  const cracked = tier === 'red' && enemy.shellCracked === true;
  const word = enemy.word;
  const en = String(word.en || '');
  const vi = String(word.vi || '');
  const typedIdx = Math.max(0, Math.min(en.length, Number(enemy.typedIdx) || 0));

  // Wall slime or uncracked Red slime: NO underscores, show only already-typed chars.
  // Exception: uncracked Red slime reveals its first char as 'hint' when keen_eye sets word.visible[0].
  if (tier === 'wall' || (tier === 'red' && !cracked)) {
    const chars = [];
    for (let i = 0; i < typedIdx; i++) {
      chars.push({ shown: en[i], style: 'typed', i });
    }
    const revealRedFirstChar =
      tier === 'red' &&
      !cracked &&
      en.length > 0 &&
      typedIdx === 0 &&
      Array.isArray(word.visible) &&
      Boolean(word.visible[0]);
    if (revealRedFirstChar) {
      chars.push({ shown: en[0], style: 'hint', i: 0 });
    }
    return {
      tier,
      viText: tier === 'wall' ? `?  ${vi}` : `🛡 ${vi}`,
      chars,
      line2: chars.map((c) => c.shown).join(' '),
      showLine2: typedIdx > 0 || revealRedFirstChar,
      lockedTab: tier === 'wall',
      cracked: false,
    };
  }

  const baseMask = getBaseVisibleMask(word, en, tier, cracked);
  const tabRevealed = Array.isArray(word.tabRevealed) ? word.tabRevealed : [];
  const antiStuck = Array.isArray(word.antiStuckRevealed) ? word.antiStuckRevealed : [];
  const chars = [];

  for (let i = 0; i < en.length; i++) {
    const ch = en[i];
    if (i < typedIdx) {
      chars.push({ shown: ch, style: 'typed', i });
      continue;
    }

    if (!isLetterChar(ch)) {
      chars.push({ shown: ch, style: 'vis', i });
      continue;
    }

    const isHinted = Boolean(tabRevealed[i] || antiStuck[i]);
    if (isHinted) {
      chars.push({ shown: ch, style: 'hint', i });
      continue;
    }

    if (baseMask[i]) {
      chars.push({ shown: ch, style: i === typedIdx ? 'next' : 'vis', i });
      continue;
    }

    chars.push({ shown: '_', style: i === typedIdx ? 'nextBlank' : 'blank', i });
  }

  const viText = tier === 'red' ? `💥 ${vi}` : vi;

  return {
    tier,
    viText,
    chars,
    line2: chars.map((c) => c.shown).join(' '),
    showLine2: true,
    lockedTab: false,
    cracked,
  };
}

/* ----------------------------------------------------------------------------
   3. handleSlimeHint(enemy)
   ---------------------------------------------------------------------------- */
export function handleSlimeHint(enemy) {
  if (!enemy || !enemy.word) {
    return { allowed: false, consumeBell: false, cracked: false, revealedIndex: -1 };
  }

  const tier = normalizeTier(enemy.slimeTier);
  if (tier === 'wall') {
    return { allowed: false, consumeBell: false, cracked: false, revealedIndex: -1 };
  }

  const word = enemy.word;
  const en = String(word.en || '');
  const typedIdx = Math.max(0, Math.min(en.length, Number(enemy.typedIdx) || 0));

  if (tier === 'red' && !enemy.shellCracked) {
    crackRedShell(enemy, 'tab');
    return {
      allowed: true,
      consumeBell: true,
      cracked: true,
      revealedIndex: en.length > 0 ? 0 : -1,
    };
  }

  const cracked = tier === 'red' && enemy.shellCracked === true;
  const revealedIndex = findNextHiddenIndex(word, en, tier, cracked, typedIdx);

  if (revealedIndex >= 0) {
    const tabRevealed = ensureTabRevealed(word, en.length);
    tabRevealed[revealedIndex] = true;
    enemy.usedTab = true;
    word.isWeakWord = true;
    emit('WORD_MARKED_WEAK', { word, enemy, reason: 'tab_hint' });
  }

  return {
    allowed: true,
    consumeBell: revealedIndex >= 0,
    cracked: false,
    revealedIndex,
  };
}

/* ----------------------------------------------------------------------------
   4. handleWrongFirstChar(enemy)
   ---------------------------------------------------------------------------- */
export function handleWrongFirstChar(enemy) {
  if (!enemy || !enemy.word) {
    return { cracked: false, count: 0 };
  }

  const tier = normalizeTier(enemy.slimeTier);
  if (tier === 'wall') {
    return { cracked: false, count: enemy.wrongFirstCharCount || 0 };
  }

  const nextCount = (enemy.wrongFirstCharCount || 0) + 1;
  enemy.wrongFirstCharCount = nextCount;

  if (tier === 'red' && !enemy.shellCracked && nextCount >= 3) {
    crackRedShell(enemy, 'wrong_first_char');
    return { cracked: true, count: 3 };
  }

  return { cracked: false, count: nextCount };
}

if (typeof window !== 'undefined') {
  window.ArenaSlimeSystem = {
    rollSlimeTier,
    getSlimePrompt,
    handleSlimeHint,
    handleWrongFirstChar,
  };
}
