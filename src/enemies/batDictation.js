/* ============================================================================
   DƠI SÓNG ÂM — CHẾ ĐỘ NGHE GÕ (`src/enemies/batDictation.js`)
   - Pure logic ES Module (NO Canvas drawing).
   - Giữ khoảng cách lượn vòng 260–340px quanh Hiệp Sĩ.
   - Đọc từ lần lượt qua `dictationQueue`, bắn cầu sóng âm khi phát giọng.
   - Phím Tab cho phép nghe lại MIỄN PHÍ (không đánh dấu từ yếu, không đứt combo).
   ============================================================================ */
import { MAX_BATS_ON_SCREEN, BAT_PROJECTILE_SPEED } from '../core/config.js';
import { emit, EVENTS } from '../core/eventBus.js';
import { dictationQueue } from '../core/dictationQueue.js';
import { createBaseEnemy, defineArchetype } from './enemyBase.js';

const ORBIT_MIN_DIST = 260;
const ORBIT_MAX_DIST = 340;
const SPEAK_PULSE_DURATION = 0.85;
const ORB_RADIUS = 9;
const ORB_COLOR = '#6ce8ff';

export function fireBatOrb(enemy, ctx) {
  if (!enemy || !ctx || !ctx.player) return;
  const dx = ctx.player.x - enemy.x;
  const dy = ctx.player.y - enemy.y;
  const dist = Math.hypot(dx, dy);
  const nx = dist > 0.001 ? dx / dist : 1;
  const ny = dist > 0.001 ? dy / dist : 0;

  emit(EVENTS.ENEMY_PROJECTILE_SPAWN, {
    x: enemy.x,
    y: enemy.y,
    vx: nx * BAT_PROJECTILE_SPEED,
    vy: ny * BAT_PROJECTILE_SPEED,
    radius: ORB_RADIUS,
    ownerId: enemy.id,
    color: ORB_COLOR,
  });
  enemy.speakPulseTimer = SPEAK_PULSE_DURATION;
}

export function cleanupBat(enemy) {
  if (enemy && enemy.id) {
    dictationQueue.unregister(enemy.id);
  }
}

export const batDictation = defineArchetype({
  id: 'bat',
  questionMode: 'dictation',
  maxOnScreen: MAX_BATS_ON_SCREEN,
  skills: [],

  create(word, x, y, floorMeta) {
    const floor = (floorMeta && floorMeta.globalFloor) || 1;
    const enemy = createBaseEnemy({
      species: 'bat',
      questionMode: 'dictation',
      word,
      x,
      y,
      radius: 19,
      speed: 86 + (floor - 1) * 2.2,
      maxWords: 1,
      skinKey: 'bat',
      skills: [],
    });
    enemy.hoverDir = Math.random() < 0.5 ? -1 : 1;
    enemy.speakPulseTimer = 0;
    enemy.wingPhase = Math.random() * 6.28;
    enemy.state = 'hover';
    dictationQueue.register(enemy);
    return enemy;
  },

  update(enemy, dt, ctx) {
    if (!enemy || !enemy.alive) {
      cleanupBat(enemy);
      return;
    }
    const stepDt = dt || 0;
    enemy.wingPhase = (enemy.wingPhase || 0) + stepDt * 11;
    if (enemy.speakPulseTimer > 0) {
      enemy.speakPulseTimer = Math.max(0, enemy.speakPulseTimer - stepDt);
    }
    if (enemy.stunTimer > 0) {
      enemy.stunTimer = Math.max(0, enemy.stunTimer - stepDt);
      enemy.state = 'stunned';
      return;
    }

    enemy.state = 'hover';
    if (!ctx || !ctx.player) return;

    const dx = ctx.player.x - enemy.x;
    const dy = ctx.player.y - enemy.y;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 0.001 ? dx / dist : 1;
    const ny = dist > 0.001 ? dy / dist : 0;
    const hoverDir = enemy.hoverDir || 1;
    const tx = -ny * hoverDir;
    const ty = nx * hoverDir;

    let dirX;
    let dirY;
    let speedScale = 1;
    if (dist > ORBIT_MAX_DIST) {
      dirX = nx + tx * 0.25;
      dirY = ny + ty * 0.25;
    } else if (dist < ORBIT_MIN_DIST) {
      dirX = -nx + tx * 0.35;
      dirY = -ny + ty * 0.35;
    } else {
      dirX = tx;
      dirY = ty;
      speedScale = 0.78;
    }

    const len = Math.hypot(dirX, dirY) || 1;
    const slowMult = enemy.slowTimer > 0 ? 0.62 : 1;
    const moveSpeed = (enemy.speed || 86) * speedScale * slowMult;
    enemy.vx = (dirX / len) * moveSpeed;
    enemy.vy = (dirY / len) * moveSpeed;
    enemy.x += enemy.vx * stepDt;
    enemy.y += enemy.vy * stepDt;
  },

  getPromptDisplay(enemy) {
    if (!enemy || !enemy.word) {
      return {
        mode: 'dictation',
        tier: 'bat',
        viText: '🔊',
        chars: [],
        line2: '',
        showLine2: true,
        lockedTab: false,
        freeTab: true,
      };
    }

    const en = String(enemy.word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(enemy.typedIdx) || 0));
    const chars = [];
    for (let i = 0; i < en.length; i++) {
      if (i < typedIdx) {
        chars.push({ shown: en[i], style: 'typed', i });
      } else {
        chars.push({ shown: '_', style: 'blank', i });
      }
    }

    return {
      mode: 'dictation',
      tier: 'bat',
      viText: '🔊',
      chars,
      line2: chars.map((c) => c.shown).join(' '),
      showLine2: true,
      lockedTab: false,
      freeTab: true,
    };
  },

  onHint(enemy, ctx) {
    dictationQueue.requestImmediate(enemy, ctx && ctx.audio);
    return { allowed: true, freeHint: true, keepCombo: true };
  },

  onWordCompleted(enemy) {
    cleanupBat(enemy);
    return { counterBreak: false };
  },
});

if (typeof window !== 'undefined') {
  window.ArenaBatDictation = batDictation;
}

export default batDictation;
