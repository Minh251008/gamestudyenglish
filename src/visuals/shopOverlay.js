/* ============================================================================
   TRẠM THƯƠNG NHÂN & PHÒNG SỰ KIỆN (`src/visuals/shopOverlay.js`)
   - Hiển thị cửa hàng 3 Di vật, nút Hồi +1 Tim, Làm mới và Tiếp tục.
   - Hiển thị 3 tình huống sự kiện: Rương Cổ Ngữ, Suối Phục Hồi, Đền Phục Thù.
   - Không hiển thị từ kỹ thuật trên giao diện người chơi.
   ============================================================================ */

import { getRelic } from '../data/relics.js';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRelicStrip(runState) {
  const ids = runState && Array.isArray(runState.activeRelics) ? runState.activeRelics : [];
  if (ids.length === 0) return '';
  const chips = ids
    .map((id) => getRelic(id))
    .filter(Boolean)
    .map(
      (relic) =>
        `<span class="relic-chip" title="${esc(relic.descVi)}">${relic.icon} ${esc(relic.nameVi)}</span>`
    )
    .join('');
  return chips ? `<div class="relic-strip">${chips}</div>` : '';
}

function isPlayerFullHp(shopState, runState, handlers) {
  if (handlers && handlers.player && typeof handlers.player.hp === 'number' && typeof handlers.player.maxHp === 'number') {
    return handlers.player.hp >= handlers.player.maxHp;
  }
  if (handlers && typeof handlers.isFullHp === 'function') {
    return Boolean(handlers.isFullHp());
  }
  if (handlers && typeof handlers.isFullHp === 'boolean') return handlers.isFullHp;
  if (shopState && typeof shopState.isFullHp === 'boolean') return shopState.isFullHp;
  if (runState && typeof runState.hp === 'number' && typeof runState.maxHp === 'number') {
    return runState.hp >= runState.maxHp;
  }
  return false;
}

export class ShopOverlay {
  constructor(shopHostEl, eventHostEl) {
    this.shopHostEl = shopHostEl || null;
    this.eventHostEl = eventHostEl || null;
    this._shopToken = 0;
    this._eventToken = 0;
  }

  showShop(shopState, runState, handlers = {}) {
    if (!this.shopHostEl) return;
    if (this.eventHostEl) {
      this.eventHostEl.classList.add('hidden');
      this.eventHostEl.innerHTML = '';
    }

    const token = ++this._shopToken;
    const safeShop = shopState || {};
    const safeRun = runState || {};
    const items = Array.isArray(safeShop.items) ? safeShop.items : [];
    const gold = Math.max(0, Math.floor(Number(safeRun.gold) || 0));
    const shards = Math.max(0, Math.floor(Number(safeRun.shards) || 0));
    const healPrice = Math.max(0, Math.floor(Number(safeShop.healPrice) || 30));
    const rerollCost = Math.max(0, Math.floor(Number(safeShop.rerollCost) || 15));
    const healBought = Boolean(safeShop.healBought);
    const fullHp = isPlayerFullHp(safeShop, safeRun, handlers);

    const cardsHtml = items.length > 0
      ? items
          .map((entry) => {
            const relic = entry && entry.relic ? entry.relic : null;
            if (!relic) return '';
            const sold = Boolean(entry.sold);
            const price = Math.max(0, Math.floor(Number(relic.priceGold) || 0));
            const disabled = sold || gold < price;
            const btnLabel = sold ? 'Đã mua' : `🪙 ${price}`;
            return `
              <div class="shop-card${sold ? ' sold' : ''}">
                <div class="shop-card-ico">${relic.icon || '✨'}</div>
                <div class="shop-card-name">${esc(relic.nameVi)}</div>
                <div class="shop-card-desc">${esc(relic.descVi)}</div>
                <button
                  type="button"
                  class="shop-buy-btn"
                  data-buy-relic="${esc(relic.id)}"
                  ${disabled ? 'disabled' : ''}
                >${btnLabel}</button>
              </div>
            `;
          })
          .join('')
      : `<div class="shop-card"><div class="shop-card-ico">✨</div><div class="shop-card-name">Đã sở hữu hết</div><div class="shop-card-desc">Bạn đã thu thập toàn bộ Di vật hiện có.</div></div>`;

    const healDisabled = healBought || gold < healPrice || fullHp;
    const healLabel = healBought
      ? '❤️ Đã hồi máu'
      : fullHp
        ? '❤️ Đã đầy máu'
        : `❤️ Hồi +1 Tim (🪙 ${healPrice})`;

    this.shopHostEl.innerHTML = `
      <div class="pill run-card">
        <div class="run-head">
          <h2 class="run-title">🛒 Trạm Thương Nhân</h2>
          <div class="run-currencies">
            <span class="curr-chip">🪙 ${gold}</span>
            <span class="curr-chip shard">💎 ${shards}</span>
          </div>
        </div>
        <div class="shop-grid">${cardsHtml}</div>
        <div class="shop-actions-bar">
          <button type="button" class="btn-secondary" id="shop-btn-heal" ${healDisabled ? 'disabled' : ''}>${healLabel}</button>
          <button type="button" class="btn-secondary" id="shop-btn-reroll" ${gold < rerollCost ? 'disabled' : ''}>🔄 Làm mới (🪙 ${rerollCost})</button>
          <button type="button" class="btn-primary" id="shop-btn-continue">Tiếp tục →</button>
        </div>
        ${renderRelicStrip(safeRun)}
      </div>
    `;

    this.shopHostEl.classList.remove('hidden');

    const maybeRefresh = (result = null) => {
      let nextHandlers = handlers;
      if (result && typeof result === 'object') {
        if (result.reason === 'full_hp' || result.isFullHp === true) {
          safeShop.isFullHp = true;
          nextHandlers = typeof handlers.isFullHp === 'boolean' ? { ...handlers, isFullHp: true } : handlers;
        } else if (typeof result.isFullHp === 'boolean') {
          safeShop.isFullHp = result.isFullHp;
          nextHandlers = typeof handlers.isFullHp === 'boolean' ? { ...handlers, isFullHp: result.isFullHp } : handlers;
        }
      }
      if (this._shopToken === token && this.shopHostEl && !this.shopHostEl.classList.contains('hidden')) {
        this.showShop(safeShop, safeRun, nextHandlers);
      }
    };

    this.shopHostEl.querySelectorAll('[data-buy-relic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        let res = null;
        if (typeof handlers.onBuyRelic === 'function') {
          res = handlers.onBuyRelic(btn.dataset.buyRelic);
        }
        maybeRefresh(res);
      });
    });

    const healBtn = this.shopHostEl.querySelector('#shop-btn-heal');
    if (healBtn) {
      healBtn.addEventListener('click', () => {
        let res = null;
        if (typeof handlers.onBuyHeal === 'function') {
          res = handlers.onBuyHeal();
        }
        maybeRefresh(res);
      });
    }

    const rerollBtn = this.shopHostEl.querySelector('#shop-btn-reroll');
    if (rerollBtn) {
      rerollBtn.addEventListener('click', () => {
        let res = null;
        if (typeof handlers.onReroll === 'function') {
          res = handlers.onReroll();
        }
        maybeRefresh(res);
      });
    }

    const continueBtn = this.shopHostEl.querySelector('#shop-btn-continue');
    if (continueBtn) {
      continueBtn.addEventListener('click', () => {
        if (typeof handlers.onContinue === 'function') {
          handlers.onContinue();
        }
      });
    }
  }

  showEvent(scenario, runState, handlers = {}, feedback = null) {
    if (!this.eventHostEl) return;
    if (this.shopHostEl) {
      this.shopHostEl.classList.add('hidden');
      this.shopHostEl.innerHTML = '';
    }

    const token = ++this._eventToken;
    const safeScenario = scenario || {};
    const safeRun = runState || {};
    const gold = Math.max(0, Math.floor(Number(safeRun.gold) || 0));
    const shards = Math.max(0, Math.floor(Number(safeRun.shards) || 0));
    const choices = Array.isArray(safeScenario.choices) ? safeScenario.choices : [];
    const icon = safeScenario.icon || '❓';
    const titleVi = safeScenario.titleVi || 'Sự kiện';
    const descVi = safeScenario.descVi || '';
    const isResolved = Boolean(feedback || safeScenario.resolved);

    const wordHtml = safeScenario.id === 'rune_chest' && safeScenario.wordEn
      ? `<div class="evt-word">${esc(safeScenario.wordEn)}</div>`
      : '';

    let bodyHtml = '';
    if (isResolved) {
      const msg = (feedback && feedback.messageVi) || safeScenario.resultMessageVi || 'Đã hoàn tất sự kiện.';
      const isWarn = Boolean(feedback && feedback.correct === false);
      bodyHtml = `
        <div class="evt-result-box${isWarn ? ' warn' : ''}">${esc(msg)}</div>
        <div class="shop-actions-bar">
          <button type="button" class="btn-primary" id="evt-btn-continue">Tiếp tục →</button>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="evt-choices">
          ${choices
            .map(
              (choice, idx) =>
                `<button type="button" class="evt-choice-btn" data-evt-choice="${idx}">${esc(choice && choice.label ? choice.label : `Lựa chọn ${idx + 1}`)}</button>`
            )
            .join('')}
        </div>
      `;
    }

    this.eventHostEl.innerHTML = `
      <div class="pill run-card">
        <div class="run-head">
          <h2 class="run-title">${icon} ${esc(titleVi)}</h2>
          <div class="run-currencies">
            <span class="curr-chip">🪙 ${gold}</span>
            <span class="curr-chip shard">💎 ${shards}</span>
          </div>
        </div>
        ${descVi ? `<div class="home-tip" style="text-align:center; max-width:520px;">${esc(descVi)}</div>` : ''}
        ${wordHtml}
        ${bodyHtml}
        ${renderRelicStrip(safeRun)}
      </div>
    `;

    this.eventHostEl.classList.remove('hidden');

    if (isResolved) {
      const contBtn = this.eventHostEl.querySelector('#evt-btn-continue');
      if (contBtn) {
        contBtn.addEventListener('click', () => {
          if (typeof handlers.onContinue === 'function') {
            handlers.onContinue();
          }
        });
      }
      return;
    }

    this.eventHostEl.querySelectorAll('[data-evt-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.evtChoice, 10);
        let result = null;
        if (typeof handlers.onChoose === 'function') {
          result = handlers.onChoose(idx);
        }
        if (this._eventToken !== token || !this.eventHostEl || this.eventHostEl.classList.contains('hidden')) {
          return;
        }
        if (result && result.startCombatWave) {
          return;
        }
        if (result && typeof result === 'object' && result.messageVi) {
          this.showEvent(safeScenario, safeRun, handlers, result);
        } else if (safeScenario.resolved) {
          this.showEvent(safeScenario, safeRun, handlers, { messageVi: safeScenario.resultMessageVi || 'Đã hoàn tất!' });
        }
      });
    });
  }

  hideAll() {
    this._shopToken++;
    this._eventToken++;
    if (this.shopHostEl) {
      this.shopHostEl.classList.add('hidden');
      this.shopHostEl.innerHTML = '';
    }
    if (this.eventHostEl) {
      this.eventHostEl.classList.add('hidden');
      this.eventHostEl.innerHTML = '';
    }
  }
}

if (typeof window !== 'undefined') {
  window.ArenaShopOverlay = ShopOverlay;
}

export default ShopOverlay;
