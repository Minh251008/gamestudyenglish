/* ============================================================================
   ĐIỀU PHỐI PHÒNG TẬP 2 PHA (`src/core/practiceDirector.js`)
   - Module lá (0 import).
   - Pha 1: Giáp bất tử, trần 4 quái, hạ 12 từ tự chuyển sang Pha 2 (hoặc chuyển tay).
   - Pha 2: 5 Tim, trần 5 quái, mỗi 30 giây tăng +6% tốc độ quái (trần 1.90×).
   - Trộn từ chuẩn 65% từ yếu / ôn tập · 35% từ cũ.
   ============================================================================ */

export const PRACTICE_CONFIG = Object.freeze({
  phase1MaxActive: 4,
  phase2MaxActive: 5,
  weakRatio: 0.65,
  oldRatio: 0.35,
  phase1TargetKills: 12,
  phase2MaxHearts: 5,
  speedStepSec: 30,
  speedStepPct: 0.06,
  maxSpeedMult: 1.90,
});

export function createPracticeState(opts = {}) {
  const startPhase = opts && Number(opts.startPhase) === 2 ? 2 : 1;
  const maxHearts = PRACTICE_CONFIG.phase2MaxHearts;
  const targetKills = Math.max(1, Math.floor(Number(opts.phase1TargetKills) || PRACTICE_CONFIG.phase1TargetKills));
  return {
    phase: startPhase,
    immortalArmor: startPhase === 1,
    hearts: maxHearts,
    maxHearts,
    phase1Kills: 0,
    phase1TargetKills: targetKills,
    phase2ElapsedSec: 0,
    speedSteps: 0,
    speedMultiplier: 1.0,
    maxActive: startPhase === 2 ? PRACTICE_CONFIG.phase2MaxActive : PRACTICE_CONFIG.phase1MaxActive,
  };
}

export function switchToPhase2(state) {
  if (!state || state.phase === 2) return false;
  state.phase = 2;
  state.immortalArmor = false;
  state.hearts = state.maxHearts || PRACTICE_CONFIG.phase2MaxHearts;
  state.phase2ElapsedSec = 0;
  state.speedSteps = 0;
  state.speedMultiplier = 1.0;
  state.maxActive = PRACTICE_CONFIG.phase2MaxActive;
  return true;
}

export function stepPracticeState(state, dt) {
  if (!state || state.phase !== 2) {
    return {
      speedIncreased: false,
      speedSteps: state ? (state.speedSteps || 0) : 0,
      speedMultiplier: state ? (state.speedMultiplier || 1.0) : 1.0,
    };
  }
  const safeDt = Math.max(0, Number(dt) || 0);
  state.phase2ElapsedSec = (state.phase2ElapsedSec || 0) + safeDt;
  const newSteps = Math.floor(state.phase2ElapsedSec / PRACTICE_CONFIG.speedStepSec);
  const prevSteps = state.speedSteps || 0;
  const prevMult = state.speedMultiplier || 1.0;
  const nextMult = Math.min(
    PRACTICE_CONFIG.maxSpeedMult,
    Number((1 + newSteps * PRACTICE_CONFIG.speedStepPct).toFixed(2))
  );
  state.speedSteps = newSteps;
  state.speedMultiplier = nextMult;
  return {
    speedIncreased: newSteps > prevSteps && nextMult > prevMult,
    speedSteps: state.speedSteps,
    speedMultiplier: state.speedMultiplier,
  };
}

export function onPracticeKill(state) {
  if (!state || state.phase !== 1) {
    return { phaseChanged: false };
  }
  state.phase1Kills = (state.phase1Kills || 0) + 1;
  const target = state.phase1TargetKills || PRACTICE_CONFIG.phase1TargetKills;
  if (state.phase1Kills >= target) {
    const changed = switchToPhase2(state);
    return { phaseChanged: changed };
  }
  return { phaseChanged: false };
}

export function onPracticeHit(state) {
  if (!state) {
    return { blockedByArmor: false, heartsLeft: 0, gameOver: false };
  }
  if (state.immortalArmor) {
    return {
      blockedByArmor: true,
      heartsLeft: state.hearts,
      gameOver: false,
    };
  }
  state.hearts = Math.max(0, (Number(state.hearts) || 0) - 1);
  return {
    blockedByArmor: false,
    heartsLeft: state.hearts,
    gameOver: state.hearts <= 0,
  };
}

export function pickPracticeSourcePool(weakWords, oldWords, rng = Math.random) {
  const weak = Array.isArray(weakWords) ? weakWords.filter((w) => w && w.en && w.vi) : [];
  const old = Array.isArray(oldWords) ? oldWords.filter((w) => w && w.en && w.vi) : [];
  if (weak.length > 0 && old.length > 0) {
    return rng() < PRACTICE_CONFIG.weakRatio ? weak : old;
  }
  if (weak.length > 0) return weak;
  if (old.length > 0) return old;
  return [];
}

if (typeof window !== 'undefined') {
  window.ArenaPracticeDirector = {
    PRACTICE_CONFIG,
    createPracticeState,
    switchToPhase2,
    stepPracticeState,
    onPracticeKill,
    onPracticeHit,
    pickPracticeSourcePool,
  };
}

export default {
  PRACTICE_CONFIG,
  createPracticeState,
  switchToPhase2,
  stepPracticeState,
  onPracticeKill,
  onPracticeHit,
  pickPracticeSourcePool,
};
