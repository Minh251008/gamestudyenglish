/* ============================================================================
   BOSS 1: SLIME VUA NUỐT CHỮ (`src/enemies/bosses/kingSlime.js`)
   - Pure logic ES Module archetype (NO Canvas drawing).
   - 3 thanh máu (mỗi thanh 3 từ nối tiếp).
   - Chiêu chính: Nhảy dậm tạo vòng cảnh báo (slamRing) + triệu hồi Slime Xanh
     nhỏ (giới hạn tối đa 2 con sống cùng lúc trên sân).
   ============================================================================ */
import { emit, EVENTS } from '../../core/eventBus.js';
import { createBaseBoss, defineArchetype } from '../enemyBase.js';

const BOSS_ID = 'boss_king_slime';
const BOSS_NAME_VI = 'Slime Vua Nuốt Chữ';
const BOSS_RADIUS = 44;
const BOSS_SPEED = 52;
const BOSS_MAX_BARS = 3;
const BOSS_PHASES = 3;
const BOSS_BAR_TARGET = 3;

const SLAM_INTERVAL = 4.5;
const SLAM_INITIAL_CD = 2.8;
const SLAM_TELEGRAPH_TIME = 1.1;
const SLAM_RADIUS = 130;
const SLAM_ELLIPSE_RATIO = 0.78;
const DEFAULT_PLAYER_HITBOX = 13;
const SLAM_HIT_PADDING = 6;
const MAX_MINIONS = 2;
const BAR_BREAK_STUN = 1.0;
const BAR_BREAK_GOLD_BURST = 5;
const SLOW_SPEED_FACTOR = 0.65;

function isLetterChar(ch) {
  return /[a-z0-9]/i.test(ch);
}

function ensureTabRevealed(word, len) {
  if (!Array.isArray(word.tabRevealed)) {
    const arr = new Array(len).fill(false);
    if (word.tabRevealed && typeof word.tabRevealed === 'object') {
      for (let i = 0; i < len; i++) {
        arr[i] = Boolean(word.tabRevealed[i]);
      }
    }
    word.tabRevealed = arr;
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

  mask[letterIndices[0]] = true;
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

function getBaseVisibleMask(word, en) {
  const len = en.length;
  const mask = new Array(len).fill(false);
  if (len === 0) return mask;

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

export const kingSlime = defineArchetype({
  id: BOSS_ID,
  questionMode: 'translate_type',
  maxOnScreen: 1,
  skills: [],

  create(word, x, y) {
    const base = createBaseBoss({
      species: BOSS_ID,
      bossNameVi: BOSS_NAME_VI,
      questionMode: 'translate_type',
      word,
      x,
      y,
      radius: BOSS_RADIUS,
      speed: BOSS_SPEED,
      maxBars: BOSS_MAX_BARS,
      phases: BOSS_PHASES,
      barTarget: BOSS_BAR_TARGET,
      skinKey: 'slime_green',
      skills: [],
    });
    return Object.assign(base, {
      slimeTier: 'green',
      slamInterval: SLAM_INTERVAL,
      slamCd: SLAM_INITIAL_CD,
      slamRing: null,
      state: 'approach',
      stateTimer: 0,
    });
  },

  update(boss, dt, ctx = {}) {
    if (!boss || !boss.alive) return;

    const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const player = ctx.player || null;

    // Ưu tiên xử lý trạng thái choáng
    if (boss.stunTimer > 0) {
      boss.state = 'stunned';
      boss.slamRing = null;
      boss.vx = 0;
      boss.vy = 0;
      boss.stunTimer -= delta;
      if (boss.stunTimer <= 0) {
        boss.stunTimer = 0;
        boss.state = 'approach';
        boss.stateTimer = 0;
      }
      return;
    }

    if (boss.state === 'stunned') {
      boss.state = 'approach';
      boss.stateTimer = 0;
    }

    if (boss.state === 'approach') {
      const interval = Number.isFinite(boss.slamInterval) ? boss.slamInterval : SLAM_INTERVAL;
      boss.slamCd = (Number.isFinite(boss.slamCd) ? boss.slamCd : SLAM_INITIAL_CD) - delta;

      if (!player) {
        boss.vx = 0;
        boss.vy = 0;
        return;
      }

      if (boss.slamCd <= 0) {
        boss.state = 'telegraph';
        boss.stateTimer = SLAM_TELEGRAPH_TIME;
        boss.vx = 0;
        boss.vy = 0;
        boss.slamRing = {
          x: player.x,
          y: player.y,
          radius: SLAM_RADIUS,
          duration: SLAM_TELEGRAPH_TIME,
          remaining: SLAM_TELEGRAPH_TIME,
        };
        return;
      }

      const dx = player.x - boss.x;
      const dy = player.y - boss.y;
      const dist = Math.hypot(dx, dy);
      const moveSpeed = boss.speed * (boss.slowTimer > 0 ? SLOW_SPEED_FACTOR : 1);

      if (dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        boss.vx = nx * moveSpeed;
        boss.vy = ny * moveSpeed;
        boss.x += boss.vx * delta;
        boss.y += boss.vy * delta;
      } else {
        boss.vx = 0;
        boss.vy = 0;
      }

      if (boss.slamCd > interval) {
        boss.slamCd = interval;
      }
      return;
    }

    if (boss.state === 'telegraph') {
      boss.vx = 0;
      boss.vy = 0;
      boss.stateTimer -= delta;

      const ring = boss.slamRing;
      if (ring) {
        ring.remaining = Math.max(0, boss.stateTimer);
      }

      if (boss.stateTimer <= 0) {
        const targetX = ring ? ring.x : boss.x;
        const targetY = ring ? ring.y : boss.y;
        const radius = ring ? ring.radius : SLAM_RADIUS;

        boss.x = targetX;
        boss.y = targetY;

        if (player) {
          const hitDist = Math.hypot(player.x - targetX, (player.y - targetY) / SLAM_ELLIPSE_RATIO);
          const threshold = radius + (player.hitboxRadius || DEFAULT_PLAYER_HITBOX) - SLAM_HIT_PADDING;
          if (hitDist <= threshold && typeof ctx.onPlayerHit === 'function') {
            ctx.onPlayerHit(boss);
          }
        }

        if (typeof ctx.onSlamImpact === 'function') {
          ctx.onSlamImpact(targetX, targetY, radius);
        }

        const livingMinions = Math.max(0, Number(ctx.livingMinionCount) || 0);
        const spawnCount = Math.max(0, MAX_MINIONS - livingMinions);
        if (spawnCount > 0) {
          emit(EVENTS.BOSS_MINION_SPAWN, {
            count: spawnCount,
            x: boss.x,
            y: boss.y,
            bossId: boss.id,
          });
        }

        boss.slamRing = null;
        boss.state = 'approach';
        boss.stateTimer = 0;
        boss.slamCd = SLAM_INTERVAL;
      }
    }
  },

  getPromptDisplay(boss) {
    if (!boss || !boss.word) {
      return {
        mode: 'translate_type',
        tier: 'green',
        viText: '👑 ',
        chars: [],
        line2: '',
        showLine2: false,
        lockedTab: false,
      };
    }

    const word = boss.word;
    const en = String(word.en || '');
    const vi = String(word.vi || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(boss.typedIdx) || 0));
    const baseMask = getBaseVisibleMask(word, en);
    const tabRevealed = Array.isArray(word.tabRevealed) ? word.tabRevealed : [];
    const antiStuck = Array.isArray(word.antiStuckRevealed) ? word.antiStuckRevealed : [];
    const chars = [];

    for (let i = 0; i < en.length; i++) {
      const ch = en[i];
      if (i < typedIdx) {
        chars.push({ shown: ch, style: 'typed', i });
      } else if (!isLetterChar(ch)) {
        chars.push({ shown: ch, style: 'vis', i });
      } else if (tabRevealed[i] || antiStuck[i]) {
        chars.push({ shown: ch, style: 'hint', i });
      } else if (baseMask[i]) {
        chars.push({ shown: ch, style: i === typedIdx ? 'next' : 'vis', i });
      } else {
        chars.push({ shown: '_', style: i === typedIdx ? 'nextBlank' : 'blank', i });
      }
    }

    return {
      mode: 'translate_type',
      tier: 'green',
      viText: `👑 ${vi}`,
      chars,
      line2: chars.map((c) => c.shown).join(' '),
      showLine2: true,
      lockedTab: false,
    };
  },

  onHint(boss) {
    if (!boss || !boss.word) {
      return { allowed: false, freeHint: false, keepCombo: false };
    }

    const word = boss.word;
    const en = String(word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(boss.typedIdx) || 0));
    const baseMask = getBaseVisibleMask(word, en);
    const tabRevealed = ensureTabRevealed(word, en.length);
    const antiStuck = Array.isArray(word.antiStuckRevealed) ? word.antiStuckRevealed : [];

    for (let i = typedIdx; i < en.length; i++) {
      if (!isLetterChar(en[i])) continue;
      if (!baseMask[i] && !tabRevealed[i] && !antiStuck[i]) {
        tabRevealed[i] = true;
        break;
      }
    }

    boss.usedTab = true;
    word.isWeakWord = true;
    emit(EVENTS.WORD_MARKED_WEAK, { word, enemy: boss, reason: 'tab_hint' });

    return { allowed: true, freeHint: false, keepCombo: false };
  },

  onWordCompleted(boss) {
    if (!boss) {
      return { defeated: false, barBroken: false };
    }

    boss.barProgress = (Number(boss.barProgress) || 0) + 1;
    const barTarget = Number(boss.barTarget) || BOSS_BAR_TARGET;

    if (boss.barProgress >= barTarget) {
      boss.barProgress = 0;
      boss.currentBar = (Number(boss.currentBar) || 1) - 1;

      if (boss.currentBar <= 0) {
        boss.currentBar = 0;
        boss.slamRing = null;
        boss.vx = 0;
        boss.vy = 0;
        emit(EVENTS.BOSS_DEFEATED, {
          bossId: boss.id,
          bossNameVi: boss.bossNameVi,
          x: boss.x,
          y: boss.y,
        });
        return { defeated: true, barBroken: true };
      }

      boss.stunTimer = BAR_BREAK_STUN;
      boss.slamRing = null;
      boss.state = 'stunned';
      boss.stateTimer = 0;
      boss.vx = 0;
      boss.vy = 0;
      emit(EVENTS.BOSS_BAR_BROKEN, {
        bossId: boss.id,
        currentBar: boss.currentBar,
        x: boss.x,
        y: boss.y,
        goldBurstCount: BAR_BREAK_GOLD_BURST,
      });
      return { defeated: false, barBroken: true };
    }

    return { defeated: false, barBroken: false };
  },
});

if (typeof window !== 'undefined') {
  window.ArenaKingSlime = kingSlime;
}

export default kingSlime;
