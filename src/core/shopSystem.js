/* ============================================================================
   HỆ THỐNG CỬA HÀNG (`src/core/shopSystem.js`)
   - Quản lý quầy Di vật (tối đa 3 món chưa sở hữu), Hồi Máu (1 Tim) & Đổi hàng.
   - Mọi giao dịch đều đi qua `spendRunGold`, không bao giờ âm Vàng.
   ============================================================================ */
import { RELICS, getRelic } from '../data/relics.js';
import { spendRunGold, addRelic } from './runState.js';
import { emit, EVENTS } from './eventBus.js';

export const HEAL_PRICE_GOLD = 30;
export const HEAL_AMOUNT_HP = 20;

export function getRerollCost(rerollCount = 0) {
  const count = Math.max(0, Math.floor(Number(rerollCount) || 0));
  return 15 + count * 10;
}

function shuffleArray(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function createShopInventory(ownedRelicIds = [], rerollCount = 0) {
  const owned = new Set(Array.isArray(ownedRelicIds) ? ownedRelicIds : []);
  const count = Math.max(0, Math.floor(Number(rerollCount) || 0));
  const pool = RELICS.filter((relic) => relic && !owned.has(relic.id));
  const picked = shuffleArray(pool).slice(0, 3);

  return {
    items: picked.map((relic) => ({ relic, sold: false })),
    rerollCount: count,
    rerollCost: getRerollCost(count),
    healPrice: HEAL_PRICE_GOLD,
    healAmount: HEAL_AMOUNT_HP,
    healBought: false,
  };
}

export function buyShopRelic(shopState, runState, relicId) {
  if (!shopState || !Array.isArray(shopState.items) || !runState || !relicId) {
    return { ok: false, reason: 'invalid' };
  }

  const item = shopState.items.find(
    (entry) => entry && entry.relic && entry.relic.id === relicId && !entry.sold
  );
  if (!item) {
    return { ok: false, reason: 'unavailable' };
  }

  const relic = getRelic(item.relic.id) || item.relic;
  if (!spendRunGold(runState, relic.priceGold)) {
    return { ok: false, reason: 'insufficient_gold' };
  }

  item.sold = true;
  addRelic(runState, relic.id);
  emit(EVENTS.RELIC_ACQUIRED, { relic, source: 'shop' });
  return { ok: true, relic };
}

export function buyShopHeal(shopState, runState, player) {
  if (!shopState || !runState) {
    return { ok: false, reason: 'invalid' };
  }
  if (shopState.healBought) {
    return { ok: false, reason: 'already_bought' };
  }
  if (!player || player.hp >= player.maxHp) {
    return { ok: false, reason: 'full_hp' };
  }
  if (!spendRunGold(runState, shopState.healPrice)) {
    return { ok: false, reason: 'insufficient_gold' };
  }

  player.hp = Math.min(player.maxHp, player.hp + shopState.healAmount);
  shopState.healBought = true;
  return { ok: true, healed: shopState.healAmount };
}

export function rerollShop(shopState, runState) {
  if (!shopState || !runState) {
    return { ok: false, reason: 'invalid' };
  }
  if (!spendRunGold(runState, shopState.rerollCost)) {
    return { ok: false, reason: 'insufficient_gold' };
  }

  const nextRerollCount = Math.max(0, Math.floor(Number(shopState.rerollCount) || 0)) + 1;
  const fresh = createShopInventory(runState.activeRelics, nextRerollCount);
  const healBought = Boolean(shopState.healBought);

  shopState.items = fresh.items;
  shopState.rerollCount = fresh.rerollCount;
  shopState.rerollCost = fresh.rerollCost;
  shopState.healPrice = fresh.healPrice;
  shopState.healAmount = fresh.healAmount;
  shopState.healBought = healBought;

  runState.shopRerollCount = nextRerollCount;

  return { ok: true, shopState };
}

const shopSystem = {
  HEAL_PRICE_GOLD,
  HEAL_AMOUNT_HP,
  getRerollCost,
  createShopInventory,
  buyShopRelic,
  buyShopHeal,
  rerollShop,
};

if (typeof window !== 'undefined') {
  window.ArenaShopSystem = shopSystem;
}

export default shopSystem;
