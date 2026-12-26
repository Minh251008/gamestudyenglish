/* ============================================================================
   SÓI ĐẢO CHỮ (`src/enemies/wolfAnagram.js`)
   - Pure logic ES Module archetype (NO Canvas drawing).
   - Cơ chế: Từ xáo trộn chữ cái (anagram) + lao thẳng có báo đường (telegraph)
     + đâm vào trụ đá/tường biên bị choáng (pillar stun)
     + gõ xong đúng lúc đang gồng lao sẽ kích hoạt Counter Break.
   ============================================================================ */
import { WOLF_CHARGE_TIME, WOLF_PILLAR_STUN, WOLF_COUNTER_RADIUS } from '../core/config.js';
import { emit, EVENTS } from '../core/eventBus.js';
import { scrambleWord } from '../data/wordStore.js';
import { createBaseEnemy, defineArchetype } from './enemyBase.js';

const DASH_TRIGGER_RANGE = 275; // trong khoảng 240–300px
const DASH_LINE_LENGTH = 260;
const DASH_SPEED = 520;
const DASH_DURATION = 0.42;
const RECOVER_DURATION = 0.75;
const INITIAL_ATTACK_CD = 0.6;
const STUN_RECOVERY_CD = 0.55;
const RECOVER_ATTACK_CD = 1.0;

function isLetterChar(ch) {
  return /[a-z0-9]/i.test(ch);
}

function getChargeTime() {
  return Number.isFinite(WOLF_CHARGE_TIME) && WOLF_CHARGE_TIME > 0 ? WOLF_CHARGE_TIME : 0.9;
}

function getPillarStun() {
  return Number.isFinite(WOLF_PILLAR_STUN) && WOLF_PILLAR_STUN > 0 ? WOLF_PILLAR_STUN : 0.8;
}

function getCounterRadius() {
  return WOLF_COUNTER_RADIUS || 160;
}

function ensureTabRevealedArray(word, len) {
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

function isTabRevealedAt(tabRevealed, idx) {
  if (!tabRevealed) return false;
  return Boolean(tabRevealed[idx]);
}

function triggerStun(enemy, duration) {
  enemy.stunTimer = duration;
  enemy.state = 'stunned';
  enemy.stateTimer = 0;
  enemy.dashLine = null;
  enemy.vx = 0;
  enemy.vy = 0;
}

function updateDashLine(enemy, progress) {
  const dirX = enemy.dashDir ? enemy.dashDir.x : 0;
  const dirY = enemy.dashDir ? enemy.dashDir.y : 0;
  if (!enemy.dashLine) {
    enemy.dashLine = { x1: 0, y1: 0, x2: 0, y2: 0, progress: 0 };
  }
  enemy.dashLine.x1 = enemy.x;
  enemy.dashLine.y1 = enemy.y;
  enemy.dashLine.x2 = enemy.x + dirX * DASH_LINE_LENGTH;
  enemy.dashLine.y2 = enemy.y + dirY * DASH_LINE_LENGTH;
  enemy.dashLine.progress = Math.max(0, Math.min(1, progress));
}

function resolveSoftObstaclePush(enemy, obstacles) {
  if (!Array.isArray(obstacles)) return;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (!obs) continue;
    const dx = enemy.x - obs.x;
    const dy = enemy.y - obs.y;
    const minDist = obs.r + enemy.radius;
    const dist = Math.hypot(dx, dy);
    if (dist < minDist) {
      const nx = dist > 0.001 ? dx / dist : 1;
      const ny = dist > 0.001 ? dy / dist : 0;
      enemy.x = obs.x + nx * minDist;
      enemy.y = obs.y + ny * minDist;
    }
  }
}

export const wolfAnagram = defineArchetype({
  id: 'wolf',
  questionMode: 'anagram',
  maxOnScreen: 2,
  skills: [],

  create(word, x, y, floorMeta) {
    const floor = (floorMeta && floorMeta.globalFloor) || 1;
    const base = createBaseEnemy({
      species: 'wolf',
      questionMode: 'anagram',
      word,
      x,
      y,
      radius: 22,
      speed: 102 + (floor - 1) * 3,
      maxWords: 1,
      skinKey: 'wolf',
      skills: [],
    });

    const targetWord = word && word.en ? word.en : '';
    const scrambled = scrambleWord(targetWord);

    return Object.assign(base, {
      scrambledLetters: Array.isArray(scrambled) ? scrambled : [],
      dashDir: { x: 0, y: 0 },
      dashLine: null,
      attackCd: INITIAL_ATTACK_CD,
      dashSpeed: DASH_SPEED,
      dashDuration: DASH_DURATION,
      recoverDuration: RECOVER_DURATION,
      didDashHit: false,
      state: 'approach',
      stateTimer: 0,
      stunTimer: 0,
    });
  },

  update(enemy, dt, ctx = {}) {
    if (!enemy || !enemy.alive) return;

    const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const player = ctx.player || null;
    const obstacles = Array.isArray(ctx.obstacles) ? ctx.obstacles : [];
    const worldW = Number(ctx.worldW) || 0;
    const worldH = Number(ctx.worldH) || 0;
    const worldMargin = Number(ctx.worldMargin) || 0;
    const onPlayerHit = ctx.onPlayerHit;

    // Ưu tiên xử lý trạng thái choáng
    if (enemy.stunTimer > 0) {
      enemy.state = 'stunned';
      enemy.dashLine = null;
      enemy.vx = 0;
      enemy.vy = 0;
      enemy.stunTimer -= delta;
      if (enemy.stunTimer <= 0) {
        enemy.stunTimer = 0;
        enemy.state = 'approach';
        enemy.stateTimer = 0;
        enemy.attackCd = STUN_RECOVERY_CD;
      }
      return;
    }

    if (enemy.state === 'approach') {
      enemy.attackCd = Math.max(0, (enemy.attackCd || 0) - delta);
      if (!player) {
        enemy.vx = 0;
        enemy.vy = 0;
        return;
      }

      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.001 && dist <= DASH_TRIGGER_RANGE && enemy.attackCd <= 0) {
        const chargeTime = getChargeTime();
        enemy.dashDir = { x: dx / dist, y: dy / dist };
        enemy.state = 'telegraph';
        enemy.stateTimer = chargeTime;
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.dashLine = {
          x1: enemy.x,
          y1: enemy.y,
          x2: enemy.x + enemy.dashDir.x * DASH_LINE_LENGTH,
          y2: enemy.y + enemy.dashDir.y * DASH_LINE_LENGTH,
          progress: 0,
        };
        return;
      }

      const moveSpeed = enemy.speed * (enemy.slowTimer > 0 ? 0.62 : 1);
      if (dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        enemy.vx = nx * moveSpeed;
        enemy.vy = ny * moveSpeed;
        enemy.x += enemy.vx * delta;
        enemy.y += enemy.vy * delta;
        resolveSoftObstaclePush(enemy, obstacles);
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      return;
    }

    if (enemy.state === 'telegraph') {
      const chargeTime = getChargeTime();
      enemy.vx = 0;
      enemy.vy = 0;
      enemy.stateTimer -= delta;

      const progress = Math.max(0, Math.min(1, 1 - enemy.stateTimer / chargeTime));
      updateDashLine(enemy, progress);

      if (enemy.stateTimer <= 0) {
        enemy.state = 'dash';
        enemy.stateTimer = enemy.dashDuration || DASH_DURATION;
        enemy.didDashHit = false;
        updateDashLine(enemy, 1);
      }
      return;
    }

    if (enemy.state === 'dash') {
      const dashSpeed = (enemy.dashSpeed || DASH_SPEED) * (enemy.slowTimer > 0 ? 0.7 : 1);
      const dirX = enemy.dashDir ? enemy.dashDir.x : 0;
      const dirY = enemy.dashDir ? enemy.dashDir.y : 0;

      enemy.vx = dirX * dashSpeed;
      enemy.vy = dirY * dashSpeed;
      enemy.x += enemy.vx * delta;
      enemy.y += enemy.vy * delta;
      updateDashLine(enemy, 1);

      // Va vào trụ đá -> đẩy ra sạch, dừng lao ngay & choáng
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        if (!obs) continue;
        const dx = enemy.x - obs.x;
        const dy = enemy.y - obs.y;
        const dist = Math.hypot(dx, dy);
        const minDist = obs.r + enemy.radius + 2;
        if (dist < minDist) {
          const nx = dist > 0.001 ? dx / dist : -dirX;
          const ny = dist > 0.001 ? dy / dist : -dirY;
          enemy.x = obs.x + nx * minDist;
          enemy.y = obs.y + ny * minDist;
          triggerStun(enemy, getPillarStun());
          return { stunnedByPillar: true };
        }
      }

      // Va vào viền biên bản đồ -> kẹp trong biên & choáng
      if (worldW > 0 && worldH > 0) {
        const minX = worldMargin + enemy.radius;
        const maxX = worldW - worldMargin - enemy.radius;
        const minY = worldMargin + enemy.radius;
        const maxY = worldH - worldMargin - enemy.radius;
        if (enemy.x <= minX || enemy.x >= maxX || enemy.y <= minY || enemy.y >= maxY) {
          enemy.x = Math.max(minX, Math.min(maxX, enemy.x));
          enemy.y = Math.max(minY, Math.min(maxY, enemy.y));
          triggerStun(enemy, getPillarStun());
          return { stunnedByPillar: true };
        }
      }

      // Va chạm người chơi (chỉ tính 1 lần mỗi cú lao)
      if (!enemy.didDashHit && player) {
        const hitDist = enemy.radius + (player.hitboxRadius || 14);
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) <= hitDist) {
          enemy.didDashHit = true;
          if (typeof onPlayerHit === 'function') {
            onPlayerHit(enemy);
          }
        }
      }

      enemy.stateTimer -= delta;
      if (enemy.stateTimer <= 0) {
        enemy.state = 'recover';
        enemy.stateTimer = enemy.recoverDuration || RECOVER_DURATION;
        enemy.dashLine = null;
        enemy.vx = 0;
        enemy.vy = 0;
      }
      return;
    }

    if (enemy.state === 'recover') {
      enemy.vx = 0;
      enemy.vy = 0;
      enemy.stateTimer -= delta;
      if (enemy.stateTimer <= 0) {
        enemy.state = 'approach';
        enemy.stateTimer = 0;
        enemy.attackCd = RECOVER_ATTACK_CD;
      }
      return;
    }

    // Fallback an toàn nếu state lạ
    enemy.state = 'approach';
    enemy.dashLine = null;
    enemy.vx = 0;
    enemy.vy = 0;
  },

  getPromptDisplay(enemy) {
    if (!enemy || !enemy.word) {
      return {
        mode: 'anagram',
        tier: 'wolf',
        viText: '🐺 ',
        scrambled: [],
        typedText: '',
        typedIdx: 0,
        targetLen: 0,
        line2: '[  ]',
        chars: [],
        showLine2: true,
        lockedTab: false,
      };
    }

    const word = enemy.word;
    const en = String(word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(enemy.typedIdx) || 0));
    const scrambled = Array.isArray(enemy.scrambledLetters) ? enemy.scrambledLetters : [];
    const tabRevealed = word.tabRevealed;
    const chars = [];

    for (let i = 0; i < en.length; i++) {
      const ch = en[i];
      if (i < typedIdx) {
        chars.push({ shown: ch, style: 'typed', i });
      } else if (!isLetterChar(ch)) {
        chars.push({ shown: ch, style: 'vis', i });
      } else if (isTabRevealedAt(tabRevealed, i)) {
        chars.push({ shown: ch, style: 'hint', i });
      } else {
        chars.push({ shown: '_', style: i === typedIdx ? 'nextBlank' : 'blank', i });
      }
    }

    return {
      mode: 'anagram',
      tier: 'wolf',
      viText: `🐺 ${word.vi || ''}`,
      scrambled,
      typedText: en.slice(0, typedIdx),
      typedIdx,
      targetLen: en.length,
      line2: `[ ${scrambled.join(' · ')} ]`,
      chars,
      showLine2: true,
      lockedTab: false,
    };
  },

  onHint(enemy) {
    if (!enemy || !enemy.word) {
      return { allowed: false, freeHint: false, keepCombo: false, revealedIndex: -1 };
    }

    const word = enemy.word;
    const en = String(word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(enemy.typedIdx) || 0));
    const tabRevealed = ensureTabRevealedArray(word, en.length);

    let revealedIndex = -1;
    for (let i = typedIdx; i < en.length; i++) {
      if (!isLetterChar(en[i])) continue;
      if (!tabRevealed[i]) {
        tabRevealed[i] = true;
        revealedIndex = i;
        break;
      }
    }

    enemy.usedTab = true;
    emit(EVENTS.WORD_MARKED_WEAK, { word, enemy, reason: 'wolf_hint' });

    return {
      allowed: true,
      freeHint: false,
      keepCombo: false,
      revealedIndex,
    };
  },

  onWordCompleted(enemy) {
    if (enemy && enemy.state === 'telegraph') {
      emit(EVENTS.ENEMY_COUNTER_BREAK, {
        x: enemy.x,
        y: enemy.y,
        radius: getCounterRadius(),
        enemyId: enemy.id,
      });
      enemy.dashLine = null;
      return { counterBreak: true };
    }
    return { counterBreak: false };
  },
});

if (typeof window !== 'undefined') {
  window.ArenaWolfAnagram = wolfAnagram;
}

export default wolfAnagram;
