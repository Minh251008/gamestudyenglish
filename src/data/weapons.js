/* ============================================================================
   DANH MỤC 5 VŨ KHÍ (`src/data/weapons.js`)
   - Module lá (0 import).
   - 0 vũ khí nào tự hạ quái khi chưa gõ từ.
   - Mỗi vũ khí có ngoại hình (`vfxType`), màu đạn và nội tại nhẹ cân bằng.
   ============================================================================ */

export const DEFAULT_WEAPON_ID = 'rune_sword';

export const WEAPONS = Object.freeze([
  Object.freeze({
    id: 'rune_sword',
    icon: '⚔️',
    nameVi: 'Kiếm Cổ Ngữ',
    descVi: 'Cân bằng, tăng 10% lực đẩy lùi mỗi chữ gõ trúng.',
    costShards: 0,
    starter: true,
    vfxType: 'sword',
    boltColor: '#ffd43b',
    accentColor: '#38d9a9',
    passive: Object.freeze({
      knockbackMult: 1.10,
    }),
  }),
  Object.freeze({
    id: 'frost_staff',
    icon: '❄️',
    nameVi: 'Trượng Băng Tinh',
    descVi: 'Tia pha lê lạnh làm chậm bước tiến của quái 15% trong 1.2 giây mỗi chữ trúng.',
    costShards: 30,
    starter: false,
    vfxType: 'frost',
    boltColor: '#6ce8ff',
    accentColor: '#b8f2ff',
    passive: Object.freeze({
      hitSlowSec: 1.2,
      hitSlowFactor: 0.85,
    }),
  }),
  Object.freeze({
    id: 'gale_daggers',
    icon: '🌪️',
    nameVi: 'Song Đao Cuồng Phong',
    descVi: 'Đạn gió bay cực nhanh, giảm 15% hồi lướt Shift và tăng nhẹ tốc chạy.',
    costShards: 45,
    starter: false,
    vfxType: 'gale',
    boltColor: '#56f0b8',
    accentColor: '#c8ffea',
    passive: Object.freeze({
      boltSpeedMult: 1.32,
      dashCdMult: 0.85,
      moveSpeedMult: 1.08,
    }),
  }),
  Object.freeze({
    id: 'sun_hammer',
    icon: '🔨',
    nameVi: 'Búa Thái Dương',
    descVi: 'Tăng 28% lực đẩy lùi từng chữ và tỏa sóng đẩy nhẹ quái xung quanh khi dứt điểm từ.',
    costShards: 60,
    starter: false,
    vfxType: 'hammer',
    boltColor: '#ff922b',
    accentColor: '#ffe066',
    passive: Object.freeze({
      knockbackMult: 1.28,
      finisherPushRadius: 115,
      finisherPushForce: 75,
    }),
  }),
  Object.freeze({
    id: 'arcane_bow',
    icon: '🏹',
    nameVi: 'Cung Tinh Tú',
    descVi: 'Mũi tên sao bay nhanh, tăng 25% tầm hút Vàng và tặng thêm 1 chuỗi mỗi 5 từ sạch.',
    costShards: 75,
    starter: false,
    vfxType: 'bow',
    boltColor: '#b197fc',
    accentColor: '#ffd43b',
    passive: Object.freeze({
      boltSpeedMult: 1.24,
      goldMagnetMult: 1.25,
      cleanComboBonusEvery: 5,
    }),
  }),
]);

export const WEAPON_BY_ID = Object.freeze(
  WEAPONS.reduce((acc, w) => {
    acc[w.id] = w;
    return acc;
  }, Object.create(null))
);

export function getWeapon(id) {
  if (typeof id === 'string' && WEAPON_BY_ID[id]) {
    return WEAPON_BY_ID[id];
  }
  return WEAPON_BY_ID[DEFAULT_WEAPON_ID];
}

export function getWeaponPassive(id) {
  const w = getWeapon(id);
  return (w && w.passive) ? w.passive : Object.freeze({});
}

if (typeof window !== 'undefined') {
  window.ArenaWeapons = {
    DEFAULT_WEAPON_ID,
    WEAPONS,
    WEAPON_BY_ID,
    getWeapon,
    getWeaponPassive,
  };
}

export default WEAPONS;
