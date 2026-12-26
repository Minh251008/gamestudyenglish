/* ============================================================================
   BOSS 2: DƠI CHÚA HẮC ÂM (`src/enemies/bosses/batLord.js`)
   - Pure ES Module archetype (NO Canvas drawing).
   - 3 thanh máu (3 pha), mỗi thanh cần 3 lần phản cầu / gõ đúng từ:
       + Pha 1 (currentBar = 3): Lượn vòng 280–340px, bắn Cầu Chữ Xáo mỗi 3.4s.
       + Pha 2 (currentBar = 2): Chế độ Nghe Gõ (dictationQueue), Tab nghe lại miễn phí.
       + Pha 3 (currentBar = 1): Lượn nhanh hơn, bắn Cầu Chữ Xáo mỗi 2.7s.
   ============================================================================ */
import { emit, EVENTS } from '../../core/eventBus.js';
import { dictationQueue } from '../../core/dictationQueue.js';
import { scrambleWord } from '../../data/wordStore.js';
import { createBaseBoss, defineArchetype } from '../enemyBase.js';

const BOSS_ID = 'boss_bat_lord';
const BOSS_NAME_VI = 'Dơi Chúa Hắc Âm';
const ORBIT_MIN_DIST = 280;
const ORBIT_MAX_DIST = 340;
const ORB_SPEED = 145;
const ORB_INTERVAL_P1 = 3.4;
const ORB_INTERVAL_P3 = 2.7;
const ORB_INITIAL_CD = 1.6;
const ORB_PHASE3_INITIAL_CD = 1.2;
const HIT_FLASH_DURATION = 0.25;
const BAR_BREAK_FLASH = 0.35;
const MAX_BARS = 3;
const BAR_TARGET = 3;

function getOrbInterval(boss) {
  return boss && boss.currentBar === 1 ? ORB_INTERVAL_P3 : ORB_INTERVAL_P1;
}

function computeWordsLeft(boss) {
  if (!boss || boss.currentBar <= 0) return 0;
  const target = Math.max(1, Number(boss.barTarget) || BAR_TARGET);
  const progress = Math.max(0, Number(boss.barProgress) || 0);
  return Math.max(0, (boss.currentBar - 1) * target + Math.max(0, target - progress));
}

function pickNextDictationWord(ctx) {
  if (!ctx) return null;
  if (typeof ctx.pickDictationWord === 'function') return ctx.pickDictationWord();
  if (typeof ctx.pickWord === 'function') return ctx.pickWord();
  return null;
}

function emitAnagramOrb(boss, ctx) {
  if (!boss || !boss.alive) return false;
  const picked = ctx && typeof ctx.pickOrbWord === 'function' ? ctx.pickOrbWord() : null;
  const orbWord = picked || boss.word || null;
  if (!orbWord || !orbWord.en) return false;

  boss.speakPulseTimer = Math.max(boss.speakPulseTimer || 0, 0.75);
  emit(EVENTS.BOSS_ANAGRAM_ORB_SPAWN, {
    bossId: boss.id,
    x: boss.x,
    y: boss.y,
    speed: ORB_SPEED,
    word: orbWord,
    scrambledLetters: scrambleWord(orbWord.en),
  });
  return true;
}

export function cleanupBatLord(boss) {
  if (boss && boss.id) {
    dictationQueue.unregister(boss.id);
  }
}

function enterDictationPhase(boss, ctx) {
  boss.questionMode = 'dictation';
  boss.inDictationPhase = true;
  boss.typedIdx = 0;
  boss.hadMistake = false;
  boss.usedTab = false;
  boss.speakPulseTimer = 0;
  const nextWord = pickNextDictationWord(ctx);
  if (nextWord) {
    boss.word = nextWord;
  }
  dictationQueue.register(boss);
}

function enterAnagramPhase(boss) {
  cleanupBatLord(boss);
  boss.questionMode = 'anagram';
  boss.inDictationPhase = false;
  boss.typedIdx = 0;
  boss.hadMistake = false;
  boss.usedTab = false;
  boss.orbCd = boss.currentBar === 1 ? ORB_PHASE3_INITIAL_CD : ORB_INTERVAL_P1;
}

function advanceBarProgress(boss, ctx) {
  const target = Math.max(1, Number(boss.barTarget) || BAR_TARGET);
  boss.barProgress = (Number(boss.barProgress) || 0) + 1;
  boss.hitFlash = Math.max(Number(boss.hitFlash) || 0, HIT_FLASH_DURATION);
  boss.hitBounce = Math.max(Number(boss.hitBounce) || 0, 0.22);
  boss.typedIdx = 0;
  boss.hadMistake = false;
  boss.usedTab = false;

  if (boss.barProgress >= target) {
    boss.barProgress = 0;
    boss.currentBar = Math.max(0, (Number(boss.currentBar) || 0) - 1);
    boss.hitFlash = Math.max(boss.hitFlash, BAR_BREAK_FLASH);
    boss.hitBounce = Math.max(boss.hitBounce, 0.32);

    if (boss.currentBar <= 0) {
      boss.currentBar = 0;
      boss.alive = false;
      boss.wordsLeft = 0;
      boss.inDictationPhase = false;
      cleanupBatLord(boss);
      emit(EVENTS.BOSS_DEFEATED, {
        bossId: boss.id,
        bossNameVi: boss.bossNameVi,
        species: boss.species,
        x: boss.x,
        y: boss.y,
      });
      return {
        defeated: true,
        barBroken: true,
        phaseChanged: true,
        counterBreak: true,
        currentBar: 0,
        barProgress: 0,
      };
    }

    if (boss.currentBar === 2) {
      enterDictationPhase(boss, ctx);
    } else {
      enterAnagramPhase(boss);
    }

    boss.wordsLeft = computeWordsLeft(boss);
    emit(EVENTS.BOSS_BAR_BROKEN, {
      bossId: boss.id,
      bossNameVi: boss.bossNameVi,
      currentBar: boss.currentBar,
      maxBars: boss.maxBars,
      phase: boss.maxBars - boss.currentBar + 1,
      x: boss.x,
      y: boss.y,
    });
    return {
      defeated: false,
      barBroken: true,
      phaseChanged: true,
      counterBreak: false,
      currentBar: boss.currentBar,
      barProgress: boss.barProgress,
    };
  }

  if (boss.inDictationPhase) {
    const nextWord = pickNextDictationWord(ctx);
    if (nextWord) {
      boss.word = nextWord;
    }
  }
  boss.wordsLeft = computeWordsLeft(boss);
  return {
    defeated: false,
    barBroken: false,
    phaseChanged: false,
    counterBreak: false,
    currentBar: boss.currentBar,
    barProgress: boss.barProgress,
  };
}

export function onOrbReflected(boss, ctx) {
  if (!boss || !boss.alive || boss.inDictationPhase) {
    return {
      reflected: false,
      defeated: false,
      barBroken: false,
      phaseChanged: false,
      currentBar: boss ? boss.currentBar : 0,
      barProgress: boss ? boss.barProgress : 0,
    };
  }
  const result = advanceBarProgress(boss, ctx);
  return Object.assign({ reflected: true }, result);
}

export const batLordBoss = defineArchetype({
  id: BOSS_ID,
  questionMode: 'anagram',
  maxOnScreen: 1,
  skills: [],

  create(word, x, y, floorMeta) {
    const floor = (floorMeta && floorMeta.globalFloor) || 1;
    const boss = createBaseBoss({
      id: BOSS_ID,
      species: BOSS_ID,
      bossNameVi: BOSS_NAME_VI,
      questionMode: 'anagram',
      word,
      x,
      y,
      radius: 36,
      speed: 98 + Math.max(0, floor - 1) * 0.5,
      maxBars: MAX_BARS,
      phases: 3,
      barTarget: BAR_TARGET,
      skinKey: 'bat',
      skills: [],
    });
    boss.currentBar = MAX_BARS;
    boss.barProgress = 0;
    boss.wordsLeft = computeWordsLeft(boss);
    boss.inDictationPhase = false;
    boss.orbCd = ORB_INITIAL_CD;
    boss.hoverDir = Math.random() < 0.5 ? -1 : 1;
    boss.wingPhase = Math.random() * 6.28;
    boss.speakPulseTimer = 0;
    boss.state = 'hover';
    cleanupBatLord(boss);
    return boss;
  },

  update(boss, dt, ctx) {
    if (!boss || !boss.alive) {
      cleanupBatLord(boss);
      return;
    }

    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    boss.wingPhase = (boss.wingPhase || 0) + stepDt * 12;

    if (boss.speakPulseTimer > 0) {
      boss.speakPulseTimer = Math.max(0, boss.speakPulseTimer - stepDt);
    }

    if (boss.stunTimer > 0) {
      boss.stunTimer = Math.max(0, boss.stunTimer - stepDt);
      boss.state = 'stunned';
      boss.vx = 0;
      boss.vy = 0;
      return;
    }

    // Đảm bảo Pha 1 & Pha 3 không nằm trong dictationQueue
    if (!boss.inDictationPhase && (boss.currentBar === 3 || boss.currentBar === 1)) {
      boss.orbCd = Math.max(0, (Number(boss.orbCd) || 0) - stepDt);
      if (boss.orbCd <= 0) {
        emitAnagramOrb(boss, ctx);
        boss.orbCd = getOrbInterval(boss);
      }
    }

    boss.state = boss.inDictationPhase ? 'dictation_hover' : 'hover';
    if (!ctx || !ctx.player) return;

    const dx = ctx.player.x - boss.x;
    const dy = ctx.player.y - boss.y;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 0.001 ? dx / dist : 1;
    const ny = dist > 0.001 ? dy / dist : 0;
    const hoverDir = boss.hoverDir || 1;
    const tx = -ny * hoverDir;
    const ty = nx * hoverDir;

    let dirX;
    let dirY;
    let speedScale = 1;
    if (dist > ORBIT_MAX_DIST) {
      dirX = nx + tx * 0.3;
      dirY = ny + ty * 0.3;
    } else if (dist < ORBIT_MIN_DIST) {
      dirX = -nx + tx * 0.4;
      dirY = -ny + ty * 0.4;
    } else {
      dirX = tx;
      dirY = ty;
      speedScale = boss.currentBar === 1 ? 1.05 : 0.88;
    }

    const len = Math.hypot(dirX, dirY) || 1;
    const slowMult = boss.slowTimer > 0 ? 0.65 : 1;
    const phaseMult = boss.currentBar === 1 ? 1.12 : 1;
    const moveSpeed = (boss.speed || 98) * speedScale * slowMult * phaseMult;
    boss.vx = (dirX / len) * moveSpeed;
    boss.vy = (dirY / len) * moveSpeed;
    boss.x += boss.vx * stepDt;
    boss.y += boss.vy * stepDt;
  },

  getPromptDisplay(boss) {
    if (!boss || !boss.inDictationPhase) {
      return {
        mode: 'boss_bat',
        tier: 'bat',
        viText: '🦇 Dơi Chúa · Bắn cầu!',
        chars: [],
        line2: '',
        showLine2: false,
        lockedTab: false,
      };
    }

    if (!boss.word || !boss.word.en) {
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

    const en = String(boss.word.en || '');
    const typedIdx = Math.max(0, Math.min(en.length, Number(boss.typedIdx) || 0));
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

  onHint(boss, ctx) {
    if (boss && boss.inDictationPhase) {
      dictationQueue.requestImmediate(boss, ctx && ctx.audio);
      return { allowed: true, freeHint: true, keepCombo: true };
    }
    return { allowed: false, freeHint: true, keepCombo: true };
  },

  onWordCompleted(boss, ctx) {
    if (!boss) {
      return { counterBreak: false, barBroken: false, defeated: false, phaseChanged: false };
    }
    return advanceBarProgress(boss, ctx);
  },
});

if (typeof window !== 'undefined') {
  window.ArenaBatLordBoss = batLordBoss;
}

export default batLordBoss;
