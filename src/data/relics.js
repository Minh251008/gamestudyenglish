/* ============================================================================
   DANH MỤC DI VẬT (`src/data/relics.js`)
   - Đúng 8 Di vật chức năng, không cái nào tự hạ quái khi chưa gõ từ.
   - Mỗi Di vật: { id, icon, nameVi, descVi, priceGold, effectKey }
   ============================================================================ */

export const RELICS = Object.freeze([
  Object.freeze({
    id: 'chain_lightning',
    icon: '⚡',
    nameVi: 'Chuỗi Sét Lan',
    descVi: 'Hạ xong 1 từ giật choáng nhẹ 0.5s sang 2 quái gần nhất.',
    priceGold: 55,
    effectKey: 'chain_lightning',
  }),
  Object.freeze({
    id: 'frost_rune',
    icon: '❄️',
    nameVi: 'Cổ Ngữ Băng',
    descVi: 'Đạn gõ trúng làm chậm quái 30% trong 2.5s.',
    priceGold: 50,
    effectKey: 'frost_rune',
  }),
  Object.freeze({
    id: 'gale_knockback',
    icon: '💨',
    nameVi: 'Lực Đẩy Bão Táp',
    descVi: 'Tăng 45% lực đẩy lùi mỗi chữ gõ trúng.',
    priceGold: 45,
    effectKey: 'gale_knockback',
  }),
  Object.freeze({
    id: 'phantom_step',
    icon: '👻',
    nameVi: 'Bước Chân Hư Ảnh',
    descVi: 'Giảm 30% hồi chiêu Shift và lướt xa hơn 20%.',
    priceGold: 50,
    effectKey: 'phantom_step',
  }),
  Object.freeze({
    id: 'arcane_shield',
    icon: '🛡️',
    nameVi: 'Khiên Phép',
    descVi: 'Đầu mỗi phòng tự nhận 1 lớp khiên chắn 1 đòn miễn phí.',
    priceGold: 55,
    effectKey: 'arcane_shield',
  }),
  Object.freeze({
    id: 'gold_magnet',
    icon: '🧲',
    nameVi: 'Nam Châm Vàng',
    descVi: 'Tăng gấp 2.5 lần bán kính tự hút Đồng Vàng.',
    priceGold: 40,
    effectKey: 'gold_magnet',
  }),
  Object.freeze({
    id: 'keen_eye',
    icon: '👁️',
    nameVi: 'Mắt Thấu Thị',
    descVi: 'Tự hé sáng chữ cái đầu cho Slime Đỏ (không tác dụng với Slime Tím ?).',
    priceGold: 60,
    effectKey: 'keen_eye',
  }),
  Object.freeze({
    id: 'memory_bell',
    icon: '🔔',
    nameVi: 'Chuông Gợi Nhớ',
    descVi: 'Cho 2 lần bấm Tab miễn phí mỗi phòng, không đứt chuỗi và không hạ bậc từ.',
    priceGold: 55,
    effectKey: 'memory_bell',
  }),
]);

export const RELIC_BY_ID = Object.freeze(
  RELICS.reduce((acc, relic) => {
    acc[relic.id] = relic;
    return acc;
  }, Object.create(null))
);

export function getRelic(id) {
  if (!id || typeof id !== 'string') return null;
  return RELIC_BY_ID[id] || null;
}

if (typeof window !== 'undefined') {
  window.ArenaRelics = { RELICS, RELIC_BY_ID, getRelic };
}

export default RELICS;
