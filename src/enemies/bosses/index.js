/* ============================================================================
   BẢNG ĐĂNG KÝ BOSS CHẶNG 3 (`src/enemies/bosses/index.js`)
   - Gom 3 Boss: Slime Vua Nuốt Chữ, Dơi Chúa Hắc Âm, Đại Pháp Sư Cổ Ngữ.
   - Luân phiên theo tầng hoặc chọn trực tiếp để kiểm thử (?boss=1/2/3).
   ============================================================================ */
import { kingSlime } from './kingSlime.js';
import { batLordBoss, onOrbReflected, cleanupBatLord } from './batLord.js';
import { archMage, onPillarDestroyed, getBossClozeBannerPayload } from './archMage.js';

export const BOSS_LIST = [kingSlime, batLordBoss, archMage];

export function getBossForFloor(globalFloor = 1) {
  const fl = Math.max(1, Math.floor(Number(globalFloor) || 1));
  const idx = (fl - 1) % BOSS_LIST.length;
  return BOSS_LIST[idx];
}

export function getBossByNumber(n) {
  const num = Number(n);
  if (num === 2) return batLordBoss;
  if (num === 3) return archMage;
  return kingSlime;
}

export {
  kingSlime,
  batLordBoss,
  archMage,
  onOrbReflected,
  cleanupBatLord,
  onPillarDestroyed,
  getBossClozeBannerPayload,
};

if (typeof window !== 'undefined') {
  window.ArenaBosses = {
    BOSS_LIST,
    kingSlime,
    batLordBoss,
    archMage,
    getBossForFloor,
    getBossByNumber,
    onOrbReflected,
    cleanupBatLord,
    onPillarDestroyed,
    getBossClozeBannerPayload,
  };
}

export default {
  BOSS_LIST,
  kingSlime,
  batLordBoss,
  archMage,
  getBossForFloor,
  getBossByNumber,
  onOrbReflected,
  cleanupBatLord,
  onPillarDestroyed,
  getBossClozeBannerPayload,
};
