/* ============================================================================
   BOSS 3: ĐẠI PHÁP SƯ CỔ NGỮ (`src/enemies/bosses/archMage.js`)
   - Pure logic ES Module archetype (NO Canvas drawing).
   - 3 thanh máu (3 pha), mỗi thanh 2 câu Điền Chỗ Trống (Cloze).
   - Pha 1 (currentBar === 3) & Pha 3 (currentBar === 1): dựng 2 trụ cổ ngữ
     hai bên khiến Boss bất tử cho tới khi phá hết 2 trụ (`onPillarDestroyed`).
   - Pha 3 tự động chuyển sang câu Điền Chỗ Trống Khó (ẩn nghĩa tiếng Việt).
   - Giữ khoảng cách an toàn 380–440px, thả tối đa 2 vòng nguy hiểm lệch pha
     (+95px vuông góc) để người chơi luôn có lối né rõ ràng.
   ============================================================================ */
import { MAGE_RING_DELAY, MAGE_RING_RADIUS } from '../../core/config.js';
import { emit, EVENTS } from '../../core/eventBus.js';
import { createBaseBoss, defineArchetype } from '../enemyBase.js';

const BOSS_RADIUS = 40;
const BOSS_SPEED = 36;
const BOSS_MAX_BARS = 3;
const BOSS_PHASES = 3;
const BOSS_BAR_TARGET = 2;

const SAFE_DIST_MIN = 380;
const SAFE_DIST_MAX = 440;
const SLOW_MOVE_FACTOR = 0.65;
const SLOW_CAST_FACTOR = 0.75;

const INITIAL_CAST_CD = 2.4;
const CAST_INTERVAL_NORMAL = 4.2;
const CAST_INTERVAL_PHASE3 = 3.6;
const CAST_ANIM_SEC = 0.5;
const DEFAULT_RING_DELAY = 1.35;
const DEFAULT_RING_RADIUS = 62;
const RING_ESCAPE_OFFSET = 95;
const RING_STAGGER_DELAY = 0.35;
const PILLAR_OFFSET_X = 165;
const PILLAR_OFFSET_Y = 30;

function isLetterChar(ch) {
  return /[a-z0-9]/i.test(ch);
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

function resolveClozeSentence(word, hard) {
  if (!word) return '___';
  return hard
    ? (word.clozeHard || word.clozeEasy || '___')
    : (word.clozeEasy || word.clozeHard || '___');
}

function maybeSpawnPhasePillars(boss) {
  const bar = boss.currentBar;
  if (bar !== 3 && bar !== 1) return;
  if (!boss.pillarsSpawnedForPhase) {
    boss.pillarsSpawnedForPhase = {};
  }
  if (boss.pillarsSpawnedForPhase[bar]) return;

  boss.pillarsSpawnedForPhase[bar] = true;
  boss.invulnerable = true;
  boss.pillarsRemaining = 2;

  emit(EVENTS.BOSS_PILLAR_SPAWN, {
    bossId: boss.id,
    positions: [
      { side: 'left', x: boss.x - PILLAR_OFFSET_X, y: boss.y + PILLAR_OFFSET_Y },
      { side: 'right', x: boss.x + PILLAR_OFFSET_X, y: boss.y + PILLAR_OFFSET_Y },
    ],
  });
}

function castStaggeredRings(boss, player) {
  const baseDelay = MAGE_RING_DELAY || DEFAULT_RING_DELAY;
  const radius = MAGE_RING_RADIUS || DEFAULT_RING_RADIUS;

  const dx = player.x - boss.x;
  const dy = player.y - boss.y;
  const dist = Math.hypot(dx, dy);
  const nx = dist > 0.001 ? dx / dist : 1;
  const ny = dist > 0.001 ? dy / dist : 0;
  // Vector vuông góc để dịch chuyển vòng thứ 2, giữ trống làn né bên còn lại.
  const perpX = -ny;
  const perpY = nx;

  boss.castAnimTimer = CAST_ANIM_SEC;

  emit(EVENTS.HAZARD_RING_SPAWN, {
    x: player.x,
    y: player.y,
    radius,
    delay: baseDelay,
    ownerId: boss.id,
  });

  emit(EVENTS.HAZARD_RING_SPAWN, {
    x: player.x + perpX * RING_ESCAPE_OFFSET,
    y: player.y + perpY * RING_ESCAPE_OFFSET,
    radius,
    delay: baseDelay + RING_STAGGER_DELAY,
    ownerId: boss.id,
  });
}

export function onPillarDestroyed(boss) {
  if (!boss) {
    return { pillarsRemaining: 0, invulnerable: false, shieldBroken: false };
  }
  boss.pillarsRemaining = Math.max(0, (boss.pillarsRemaining || 0) - 1);
  const shieldBroken = boss.pillarsRemaining <= 0;
  if (shieldBroken) {
    boss.invulnerable = false;
  }
  return {
    pillarsRemaining: boss.pillarsRemaining,
    invulnerable: Boolean(boss.invulnerable),
    shieldBroken,
  };
}

export function getBossClozeBannerPayload(boss) {
  if (!boss || !boss.alive || boss.invulnerable || !boss.word) return null;
  const hard = Boolean(boss.clozeHard);
  return {
    enemyId: boss.id,
    sentence: boss.clozeSentence || resolveClozeSentence(boss.word, hard),
    hintVi: boss.clozeHintVisible ? (boss.word.vi || '') : (boss.clozeHintVi || ''),
    typedCount: boss.typedIdx || 0,
    targetWord: boss.word.en || '',
    hard,
  };
}

export const archMage = defineArchetype({
  id: 'boss_arch_mage',
  questionMode: 'cloze',
  maxOnScreen: 1,
  skills: [],

  create(word, x, y, floorMeta) {
    const boss = createBaseBoss({
      species: 'boss_arch_mage',
      bossNameVi: 'Đại Pháp Sư Cổ Ngữ',
      questionMode: 'cloze',
      word,
      x,
      y,
      radius: BOSS_RADIUS,
      speed: BOSS_SPEED,
      maxBars: BOSS_MAX_BARS,
      phases: BOSS_PHASES,
      barTarget: BOSS_BAR_TARGET,
      skinKey: 'mage',
      skills: [],
    });

    boss.pillarsSpawnedForPhase = {};
    boss.pillarsRemaining = 0;
    if (boss.currentBar === 3 || boss.currentBar === 1) {
      boss.invulnerable = true;
      boss.pillarsRemaining = 2;
    }
    boss.clozeHard = false;
    boss.clozeSentence = resolveClozeSentence(word, false);
    boss.clozeHintVi = (word && word.vi) || '';
    boss.clozeHintVisible = true;
    boss.castCd = INITIAL_CAST_CD;
    boss.castAnimTimer = 0;
    boss.state = 'channel';
    boss.floorMeta = floorMeta || null;
    return boss;
  },

  update(boss, dt, ctx) {
    if (!boss || !boss.alive) return;

    maybeSpawnPhasePillars(boss);

    if (boss.castAnimTimer > 0) {
      boss.castAnimTimer = Math.max(0, boss.castAnimTimer - dt);
    }

    if (boss.stunTimer > 0) {
      boss.stunTimer = Math.max(0, boss.stunTimer - dt);
      boss.vx = 0;
      boss.vy = 0;
      boss.state = 'stunned';
      return;
    }

    const player = ctx && ctx.player ? ctx.player : null;
    if (player) {
      const dx = player.x - boss.x;
      const dy = player.y - boss.y;
      const dist = Math.hypot(dx, dy);
      const moveSpeed = (boss.speed || BOSS_SPEED) * (boss.slowTimer > 0 ? SLOW_MOVE_FACTOR : 1);

      if (dist > SAFE_DIST_MAX) {
        const nx = dx / dist;
        const ny = dy / dist;
        const step = Math.min(moveSpeed * dt, dist - SAFE_DIST_MAX);
        boss.vx = nx * moveSpeed;
        boss.vy = ny * moveSpeed;
        boss.x += nx * step;
        boss.y += ny * step;
        boss.state = 'advance';
      } else if (dist < SAFE_DIST_MIN) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const step = Math.min(moveSpeed * dt, SAFE_DIST_MIN - dist);
        boss.vx = -nx * moveSpeed;
        boss.vy = -ny * moveSpeed;
        boss.x -= nx * step;
        boss.y -= ny * step;
        boss.state = 'retreat';
      } else {
        boss.vx = 0;
        boss.vy = 0;
        boss.state = 'channel';
      }
    }

    boss.castCd -= dt * (boss.slowTimer > 0 ? SLOW_CAST_FACTOR : 1);

    if (boss.castCd <= 0 && player) {
      boss.castCd = boss.currentBar === 1 ? CAST_INTERVAL_PHASE3 : CAST_INTERVAL_NORMAL;
      castStaggeredRings(boss, player);
    }
  },

  getPromptDisplay(boss) {
    if (!boss || boss.invulnerable) {
      return {
        mode: 'cloze',
        tier: 'mage',
        viText: '🛡️ Phá 2 Trụ!',
        chars: [],
        line2: '',
        showLine2: false,
        lockedTab: true,
      };
    }

    if (!boss.word) {
      return {
        mode: 'cloze',
        tier: 'mage',
        viText: '👑',
        typedText: '',
        chars: [],
        showLine2: false,
        lockedTab: false,
      };
    }

    const word = boss.word;
    const en = String(word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(boss.typedIdx) || 0));
    const tabRevealed = Array.isArray(word.tabRevealed) ? word.tabRevealed : [];
    const antiStuck = Array.isArray(word.antiStuckRevealed) ? word.antiStuckRevealed : [];

    let hasHint = false;
    for (let i = typedIdx; i < en.length; i++) {
      if (isLetterChar(en[i]) && (tabRevealed[i] || antiStuck[i])) {
        hasHint = true;
        break;
      }
    }

    const chars = [];
    if (!hasHint) {
      for (let i = 0; i < typedIdx; i++) {
        chars.push({ shown: en[i], style: 'typed', i });
      }
    } else {
      for (let i = 0; i < en.length; i++) {
        const ch = en[i];
        if (i < typedIdx) {
          chars.push({ shown: ch, style: 'typed', i });
        } else if (!isLetterChar(ch)) {
          chars.push({ shown: ch, style: 'vis', i });
        } else if (tabRevealed[i] || antiStuck[i]) {
          chars.push({ shown: ch, style: 'hint', i });
        } else {
          chars.push({ shown: '_', style: i === typedIdx ? 'nextBlank' : 'blank', i });
        }
      }
    }

    return {
      mode: 'cloze',
      tier: 'mage',
      viText: '👑',
      typedText: en.slice(0, typedIdx),
      chars,
      showLine2: typedIdx > 0 || hasHint,
      lockedTab: false,
    };
  },

  onHint(boss, ctx) {
    if (!boss || !boss.word || boss.invulnerable) {
      return { allowed: false, freeHint: false, keepCombo: false, revealedIndex: -1 };
    }

    const word = boss.word;
    const en = String(word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(boss.typedIdx) || 0));
    const tabRevealed = ensureTabRevealed(word, en.length);
    const antiStuck = Array.isArray(word.antiStuckRevealed) ? word.antiStuckRevealed : [];

    let revealedIndex = -1;
    for (let i = typedIdx; i < en.length; i++) {
      if (!isLetterChar(en[i])) continue;
      if (!tabRevealed[i] && !antiStuck[i]) {
        tabRevealed[i] = true;
        revealedIndex = i;
        break;
      }
    }

    if (boss.clozeHard && !boss.clozeHintVisible) {
      boss.clozeHintVisible = true;
      boss.clozeHintVi = word.vi || '';
    }

    boss.usedTab = true;
    word.isWeakWord = true;
    emit(EVENTS.WORD_MARKED_WEAK, { word, enemy: boss, reason: 'arch_mage_hint' });

    return {
      allowed: true,
      freeHint: false,
      keepCombo: false,
      revealedIndex,
    };
  },

  onWordCompleted(boss, ctx) {
    if (!boss || boss.invulnerable) {
      return { ignored: true, barBroken: false, defeated: false };
    }

    boss.barProgress = (boss.barProgress || 0) + 1;
    let barBroken = false;
    let defeated = false;

    if (boss.barProgress >= boss.barTarget) {
      boss.barProgress = 0;
      boss.currentBar = Math.max(0, (boss.currentBar || 0) - 1);
      barBroken = true;

      if (boss.currentBar > 0) {
        emit(EVENTS.BOSS_BAR_BROKEN, {
          bossId: boss.id,
          species: boss.species,
          currentBar: boss.currentBar,
          maxBars: boss.maxBars,
        });
      } else {
        defeated = true;
        boss.alive = false;
        emit(EVENTS.BOSS_DEFEATED, {
          bossId: boss.id,
          species: boss.species,
          bossNameVi: boss.bossNameVi,
        });
      }
    }

    boss.clozeHard = boss.currentBar === 1;
    boss.clozeHintVisible = !boss.clozeHard;
    boss.clozeHintVi = boss.clozeHard ? '' : ((boss.word && boss.word.vi) || '');

    return {
      ignored: false,
      barBroken,
      defeated,
      clearClozeBanner: true,
    };
  },
});

if (typeof window !== 'undefined') {
  window.ArenaBossArchMage = {
    archMage,
    onPillarDestroyed,
    getBossClozeBannerPayload,
  };
}

export default archMage;
