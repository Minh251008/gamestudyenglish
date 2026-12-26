/* ============================================================================
   PHÁP SƯ ĐIỀN CÂU (`src/enemies/mageCloze.js`)
   - Pure logic ES Module archetype (NO Canvas drawing).
   - Câu hỏi dạng điền từ vào chỗ trống (cloze): câu đầy đủ chỉ hiển thị ở
     banner riêng qua `getClozeBannerPayload(enemy)`, trên đầu quái chỉ có
     huy hiệu gọn '🔮' và các chữ đã gõ / gợi ý.
   - Communicates via eventBus emit():
       + EVENTS.HAZARD_RING_SPAWN
       + EVENTS.WORD_MARKED_WEAK
   ============================================================================ */
import { MAX_MAGES_ON_SCREEN, MAGE_RING_DELAY, MAGE_CAST_INTERVAL, MAGE_RING_RADIUS } from '../core/config.js';
import { emit, EVENTS } from '../core/eventBus.js';
import { createBaseEnemy, defineArchetype } from './enemyBase.js';

const MAGE_SPEED = 40;
const MAGE_RADIUS = 22;
const MAGE_HOLD_DISTANCE = 380;
const MAGE_INITIAL_CAST_CD = 2.6;
const MAGE_DEFAULT_CAST_INTERVAL = 4.2;
const MAGE_DEFAULT_RING_RADIUS = 62;
const MAGE_DEFAULT_RING_DELAY = 1.35;
const MAGE_CAST_ANIM_SEC = 0.45;
const MAGE_SLOW_MOVE_FACTOR = 0.62;
const MAGE_SLOW_CAST_FACTOR = 0.72;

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

export function getClozeBannerPayload(enemy) {
  if (!enemy || !enemy.word) return null;
  return {
    enemyId: enemy.id,
    sentence: enemy.clozeSentence || '___',
    hintVi: enemy.clozeHintVisible ? (enemy.word.vi || '') : (enemy.clozeHintVi || ''),
    typedCount: enemy.typedIdx || 0,
    targetWord: enemy.word.en || '',
    hard: Boolean(enemy.clozeHard),
  };
}

export const mageCloze = defineArchetype({
  id: 'mage',
  questionMode: 'cloze',
  maxOnScreen: MAX_MAGES_ON_SCREEN,
  skills: [],

  create(word, x, y, floorMeta) {
    const floor = (floorMeta && floorMeta.globalFloor) || 1;
    const hasHardSentence = Boolean(word && word.clozeHard);
    const clozeHard = floor >= 3 && hasHardSentence && Math.random() < 0.5;
    const clozeSentence = clozeHard
      ? (word.clozeHard || word.clozeEasy || '___')
      : ((word && (word.clozeEasy || word.clozeHard)) || '___');
    const clozeHintVi = clozeHard ? '' : ((word && word.vi) || '');

    const enemy = createBaseEnemy({
      species: 'mage',
      questionMode: 'cloze',
      word,
      x,
      y,
      radius: MAGE_RADIUS,
      speed: MAGE_SPEED,
      maxWords: 1,
      skinKey: 'mage',
      skills: [],
    });

    enemy.clozeHard = clozeHard;
    enemy.clozeSentence = clozeSentence;
    enemy.clozeHintVi = clozeHintVi;
    enemy.clozeHintVisible = !clozeHard;
    enemy.castInterval = MAGE_CAST_INTERVAL || MAGE_DEFAULT_CAST_INTERVAL;
    enemy.castCd = MAGE_INITIAL_CAST_CD;
    enemy.castAnimTimer = 0;
    enemy.state = 'advance';
    return enemy;
  },

  update(enemy, dt, ctx) {
    if (!enemy || !enemy.alive) return;

    if (enemy.castAnimTimer > 0) {
      enemy.castAnimTimer = Math.max(0, enemy.castAnimTimer - dt);
    }

    if (enemy.stunTimer > 0) {
      enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
      enemy.state = 'stunned';
      return;
    }

    const player = ctx && ctx.player ? ctx.player : null;
    if (player) {
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const dist = Math.hypot(dx, dy);

      if (dist > MAGE_HOLD_DISTANCE) {
        const moveSpeed = (enemy.speed || MAGE_SPEED) * (enemy.slowTimer > 0 ? MAGE_SLOW_MOVE_FACTOR : 1);
        const nx = dx / dist;
        const ny = dy / dist;
        const step = Math.min(moveSpeed * dt, dist - MAGE_HOLD_DISTANCE);
        enemy.vx = nx * moveSpeed;
        enemy.vy = ny * moveSpeed;
        enemy.x += nx * step;
        enemy.y += ny * step;
        enemy.state = 'advance';
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.state = 'channel';
      }
    }

    enemy.castCd -= dt * (enemy.slowTimer > 0 ? MAGE_SLOW_CAST_FACTOR : 1);

    if (enemy.castCd <= 0 && player) {
      enemy.castCd = enemy.castInterval || MAGE_CAST_INTERVAL || MAGE_DEFAULT_CAST_INTERVAL;
      enemy.castAnimTimer = MAGE_CAST_ANIM_SEC;
      emit(EVENTS.HAZARD_RING_SPAWN, {
        x: player.x,
        y: player.y,
        radius: MAGE_RING_RADIUS || MAGE_DEFAULT_RING_RADIUS,
        delay: MAGE_RING_DELAY || MAGE_DEFAULT_RING_DELAY,
        ownerId: enemy.id,
      });
    }
  },

  getPromptDisplay(enemy) {
    if (!enemy || !enemy.word) {
      return {
        mode: 'cloze',
        tier: 'mage',
        viText: '🔮',
        typedText: '',
        chars: [],
        showLine2: false,
        lockedTab: false,
      };
    }

    const word = enemy.word;
    const en = String(word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(enemy.typedIdx) || 0));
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
      viText: '🔮',
      typedText: en.slice(0, typedIdx),
      chars,
      showLine2: typedIdx > 0 || hasHint,
      lockedTab: false,
    };
  },

  onHint(enemy, ctx) {
    if (!enemy || !enemy.word) {
      return { allowed: false, freeHint: false, keepCombo: false, revealedIndex: -1 };
    }

    const word = enemy.word;
    const en = String(word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(enemy.typedIdx) || 0));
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

    if (enemy.clozeHard && !enemy.clozeHintVisible) {
      enemy.clozeHintVisible = true;
      enemy.clozeHintVi = word.vi || '';
    }

    enemy.usedTab = true;
    word.isWeakWord = true;
    emit(EVENTS.WORD_MARKED_WEAK, { word, enemy, reason: 'mage_hint' });

    return {
      allowed: true,
      freeHint: false,
      keepCombo: false,
      revealedIndex,
    };
  },

  onWordCompleted(enemy, ctx) {
    return { clearClozeBanner: true };
  },
});

if (typeof window !== 'undefined') {
  window.ArenaMageCloze = {
    mageCloze,
    getClozeBannerPayload,
  };
}

export default mageCloze;
