/* ============================================================================
   KHO VŨ KHÍ & CÀI ĐẶT TRẠI (`src/visuals/campOverlay.js`)
   - Hiển thị Kho 5 Vũ Khí: xem nội tại, mở khóa bằng Tinh Thạch, trang bị.
   - Hiển thị bảng Cài Đặt gồm 4 điều khiển đơn giản, tiếng Việt tự nhiên.
   - Không hiển thị từ kỹ thuật trên giao diện người chơi.
   ============================================================================ */

import { WEAPONS, getWeapon } from '../data/weapons.js';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeMeta(meta) {
  const safe = meta && typeof meta === 'object' ? meta : {};
  const shards = Math.max(0, Math.floor(Number(safe.shards) || 0));
  const unlockedWeapons = Array.isArray(safe.unlockedWeapons)
    ? safe.unlockedWeapons.slice()
    : [];
  const equippedWeapon = getWeapon(safe.equippedWeapon).id;
  return {
    shards,
    unlockedWeapons,
    equippedWeapon,
  };
}

function resolveNextMeta(currentMeta, result) {
  if (!result || typeof result !== 'object') return currentMeta;
  if (result.meta && typeof result.meta === 'object') {
    return normalizeMeta({
      ...currentMeta,
      ...result.meta,
    });
  }
  const hasDirectMeta =
    Object.prototype.hasOwnProperty.call(result, 'shards') ||
    Object.prototype.hasOwnProperty.call(result, 'unlockedWeapons') ||
    Object.prototype.hasOwnProperty.call(result, 'equippedWeapon');
  if (hasDirectMeta) {
    return normalizeMeta({
      shards: result.shards !== undefined ? result.shards : currentMeta.shards,
      unlockedWeapons: result.unlockedWeapons !== undefined ? result.unlockedWeapons : currentMeta.unlockedWeapons,
      equippedWeapon: result.equippedWeapon !== undefined ? result.equippedWeapon : currentMeta.equippedWeapon,
    });
  }
  return currentMeta;
}

function clampVolume(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.max(0, Math.min(1, num));
}

function normalizeSettings(settings) {
  const safe = settings && typeof settings === 'object' ? settings : {};
  return {
    sfxMuted: Boolean(safe.sfxMuted),
    ttsEnabled: safe.ttsEnabled === undefined ? true : Boolean(safe.ttsEnabled),
    ttsVolume: clampVolume(safe.ttsVolume),
    screenShake: safe.screenShake === undefined ? true : Boolean(safe.screenShake),
  };
}

export class CampOverlay {
  constructor(armoryHostEl, settingsHostEl) {
    this.armoryHostEl = armoryHostEl || null;
    this.settingsHostEl = settingsHostEl || null;
    this._armoryToken = 0;
    this._settingsToken = 0;
  }

  showArmory(meta, handlers = {}, notice = null) {
    if (!this.armoryHostEl) return;
    if (this.settingsHostEl) {
      this._settingsToken++;
      this.settingsHostEl.classList.add('hidden');
      this.settingsHostEl.innerHTML = '';
    }

    const token = ++this._armoryToken;
    const safeHandlers = handlers && typeof handlers === 'object' ? handlers : {};
    const safeMeta = normalizeMeta(meta);
    const unlockedSet = new Set(safeMeta.unlockedWeapons);
    const equippedId = safeMeta.equippedWeapon;
    const shards = safeMeta.shards;

    const cardsHtml = WEAPONS.map((w) => {
      const cost = Math.max(0, Math.floor(Number(w.costShards) || 0));
      const isEquipped = w.id === equippedId;
      const isUnlocked = Boolean(w.starter) || unlockedSet.has(w.id) || isEquipped;
      const canAfford = shards >= cost;

      const cardClasses = ['armory-card'];
      if (isEquipped) cardClasses.push('equipped');
      if (!isUnlocked) cardClasses.push('locked');

      let btnHtml = '';
      if (isEquipped) {
        btnHtml = `<button type="button" class="btn-secondary armory-action-btn" disabled>✓ Đang trang bị</button>`;
      } else if (isUnlocked) {
        btnHtml = `<button type="button" class="btn-primary armory-action-btn" data-equip-weapon="${esc(w.id)}">Trang bị</button>`;
      } else {
        btnHtml = `<button type="button" class="btn-secondary armory-action-btn" data-unlock-weapon="${esc(w.id)}" ${canAfford ? '' : 'disabled'}>Mở khóa · 💎 ${cost}</button>`;
      }

      return `
        <div class="${cardClasses.join(' ')}">
          <div class="armory-swatch" style="background: ${esc(w.boltColor)}; border: 2px solid ${esc(w.accentColor)};"></div>
          <div class="armory-card-ico">${esc(w.icon)}</div>
          <div class="armory-card-name">${esc(w.nameVi)}</div>
          <div class="armory-card-desc">${esc(w.descVi)}</div>
          ${btnHtml}
        </div>
      `;
    }).join('');

    const noticeText = notice && typeof notice === 'object' ? String(notice.text || '').trim() : '';
    const noticeHtml = noticeText
      ? `<div class="armory-notice${notice.warn ? ' warn' : ''}" role="status">${esc(noticeText)}</div>`
      : '';

    this.armoryHostEl.innerHTML = `
      <div class="pill run-card armory-card-shell">
        <div class="run-head">
          <h2 class="run-title">🗡️ Kho Vũ Khí</h2>
          <div class="run-currencies">
            <span class="curr-chip shard">💎 ${shards}</span>
          </div>
        </div>
        <div class="armory-grid">${cardsHtml}</div>
        ${noticeHtml}
        <div class="shop-actions-bar">
          <button type="button" class="btn-secondary" id="armory-btn-close">Đóng</button>
        </div>
      </div>
    `;

    this.armoryHostEl.classList.remove('hidden');

    const isStale = () => (
      this._armoryToken !== token ||
      !this.armoryHostEl ||
      this.armoryHostEl.classList.contains('hidden')
    );

    const handleActionResult = (res, failFallbackText) => {
      if (isStale()) return;
      if (!res || typeof res !== 'object') return;
      if (res.ok === true) {
        const nextMeta = resolveNextMeta(safeMeta, res);
        const okMsg = typeof res.messageVi === 'string' && res.messageVi.trim()
          ? { text: res.messageVi.trim(), warn: false }
          : null;
        this.showArmory(nextMeta, safeHandlers, okMsg);
      } else if (res.ok === false) {
        const errText = (typeof res.messageVi === 'string' && res.messageVi.trim())
          ? res.messageVi.trim()
          : (typeof res.message === 'string' && res.message.trim())
            ? res.message.trim()
            : failFallbackText;
        this.showArmory(safeMeta, safeHandlers, { text: errText, warn: true });
      }
    };

    this.armoryHostEl.querySelectorAll('[data-equip-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isStale()) return;
        const weapon = getWeapon(btn.dataset.equipWeapon);
        if (typeof safeHandlers.onEquip !== 'function') return;
        const res = safeHandlers.onEquip(weapon);
        handleActionResult(res, 'Chưa thể trang bị vũ khí này');
      });
    });

    this.armoryHostEl.querySelectorAll('[data-unlock-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isStale()) return;
        const weapon = getWeapon(btn.dataset.unlockWeapon);
        if (typeof safeHandlers.onUnlock !== 'function') return;
        const res = safeHandlers.onUnlock(weapon);
        handleActionResult(res, 'Chưa đủ Tinh Thạch');
      });
    });

    const closeBtn = this.armoryHostEl.querySelector('#armory-btn-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.hideAll();
        if (typeof safeHandlers.onClose === 'function') {
          safeHandlers.onClose();
        }
      });
    }
  }

  showSettings(settings, handlers = {}) {
    if (!this.settingsHostEl) return;
    if (this.armoryHostEl) {
      this._armoryToken++;
      this.armoryHostEl.classList.add('hidden');
      this.armoryHostEl.innerHTML = '';
    }

    const token = ++this._settingsToken;
    const safeHandlers = handlers && typeof handlers === 'object' ? handlers : {};
    let current = normalizeSettings(settings);

    const sfxOn = !current.sfxMuted;
    const ttsOn = current.ttsEnabled;
    const volPct = Math.round(current.ttsVolume * 100);
    const shakeOn = current.screenShake;

    const toggleClass = (on) => (on ? 'btn-primary settings-toggle is-on' : 'btn-secondary settings-toggle');
    const toggleLabel = (on) => (on ? 'Đang bật' : 'Đang tắt');

    this.settingsHostEl.innerHTML = `
      <div class="pill run-card settings-card">
        <div class="run-head">
          <h2 class="run-title">⚙️ Cài Đặt</h2>
        </div>
        <div class="settings-list">
          <div class="settings-row">
            <span class="settings-label">🔊 Âm thanh hiệu ứng</span>
            <button type="button" class="${toggleClass(sfxOn)}" id="settings-toggle-sfx" aria-pressed="${sfxOn ? 'true' : 'false'}">${toggleLabel(sfxOn)}</button>
          </div>
          <div class="settings-row">
            <span class="settings-label">🗣️ Giọng đọc tiếng Anh</span>
            <button type="button" class="${toggleClass(ttsOn)}" id="settings-toggle-tts" aria-pressed="${ttsOn ? 'true' : 'false'}">${toggleLabel(ttsOn)}</button>
          </div>
          <div class="settings-row">
            <span class="settings-label">🎚️ Âm lượng giọng đọc</span>
            <div class="settings-range-wrap">
              <input type="range" class="settings-range" id="settings-tts-volume" min="0" max="100" step="5" value="${volPct}" aria-label="Âm lượng giọng đọc" />
              <span class="curr-chip settings-range-val" id="settings-tts-volume-val">${volPct}%</span>
            </div>
          </div>
          <div class="settings-row">
            <span class="settings-label">📳 Rung màn hình khi ra đòn</span>
            <button type="button" class="${toggleClass(shakeOn)}" id="settings-toggle-shake" aria-pressed="${shakeOn ? 'true' : 'false'}">${toggleLabel(shakeOn)}</button>
          </div>
        </div>
        <div class="settings-backup-box">
          <div class="settings-backup-title">📦 Sao lưu & Khôi phục tiến độ</div>
          <div class="settings-backup-actions">
            <button type="button" class="btn-secondary" id="settings-btn-export">💾 Tải bản sao lưu</button>
            <button type="button" class="btn-secondary" id="settings-btn-import">📂 Khôi phục tiến độ</button>
            <input type="file" id="settings-import-file" accept=".json,application/json" style="display:none">
          </div>
          <div class="settings-backup-msg" id="settings-backup-msg" role="status"></div>
        </div>
        <div class="shop-actions-bar">
          <button type="button" class="btn-secondary" id="settings-btn-close">Đóng</button>
        </div>
      </div>
    `;

    this.settingsHostEl.classList.remove('hidden');

    const isStale = () => (
      this._settingsToken !== token ||
      !this.settingsHostEl ||
      this.settingsHostEl.classList.contains('hidden')
    );

    const emitChange = () => {
      if (isStale()) return;
      if (typeof safeHandlers.onChange === 'function') {
        safeHandlers.onChange({ ...current });
      }
    };

    const syncToggleBtn = (btn, isOn) => {
      if (!btn) return;
      btn.className = toggleClass(isOn);
      btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      btn.textContent = toggleLabel(isOn);
    };

    const sfxBtn = this.settingsHostEl.querySelector('#settings-toggle-sfx');
    if (sfxBtn) {
      sfxBtn.addEventListener('click', () => {
        if (isStale()) return;
        current = { ...current, sfxMuted: !current.sfxMuted };
        syncToggleBtn(sfxBtn, !current.sfxMuted);
        emitChange();
      });
    }

    const ttsBtn = this.settingsHostEl.querySelector('#settings-toggle-tts');
    if (ttsBtn) {
      ttsBtn.addEventListener('click', () => {
        if (isStale()) return;
        current = { ...current, ttsEnabled: !current.ttsEnabled };
        syncToggleBtn(ttsBtn, current.ttsEnabled);
        emitChange();
      });
    }

    const volInput = this.settingsHostEl.querySelector('#settings-tts-volume');
    const volLabel = this.settingsHostEl.querySelector('#settings-tts-volume-val');
    if (volInput) {
      volInput.addEventListener('input', () => {
        if (isStale()) return;
        const pct = Math.max(0, Math.min(100, Math.round(Number(volInput.value) || 0)));
        const nextVol = clampVolume(pct / 100);
        current = { ...current, ttsVolume: nextVol };
        if (volLabel) {
          volLabel.textContent = `${Math.round(nextVol * 100)}%`;
        }
        emitChange();
      });
    }

    const shakeBtn = this.settingsHostEl.querySelector('#settings-toggle-shake');
    if (shakeBtn) {
      shakeBtn.addEventListener('click', () => {
        if (isStale()) return;
        current = { ...current, screenShake: !current.screenShake };
        syncToggleBtn(shakeBtn, current.screenShake);
        emitChange();
      });
    }

    const backupMsg = this.settingsHostEl.querySelector('#settings-backup-msg');
    const applyBackupMsg = (res, fallbackOk, fallbackErr) => {
      if (isStale() || !backupMsg) return;
      if (res && typeof res === 'object') {
        const isOk = res.ok !== false;
        const text = (typeof res.messageVi === 'string' && res.messageVi.trim())
          ? res.messageVi.trim()
          : (isOk ? fallbackOk : fallbackErr);
        backupMsg.textContent = text;
        backupMsg.classList.toggle('is-error', !isOk);
        backupMsg.classList.toggle('is-ok', isOk);
        return;
      }
      if (res === false) {
        backupMsg.textContent = fallbackErr;
        backupMsg.classList.add('is-error');
        backupMsg.classList.remove('is-ok');
        return;
      }
      backupMsg.textContent = fallbackOk;
      backupMsg.classList.add('is-ok');
      backupMsg.classList.remove('is-error');
    };

    const exportBtn = this.settingsHostEl.querySelector('#settings-btn-export');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        if (isStale()) return;
        if (typeof safeHandlers.onExport !== 'function') {
          applyBackupMsg({ ok: false, messageVi: 'Chưa thể sao lưu tiến độ lúc này.' }, '', '');
          return;
        }
        try {
          const res = safeHandlers.onExport();
          if (res && typeof res.then === 'function') {
            res.then(
              (resolved) => applyBackupMsg(resolved, 'Đã tải bản sao lưu.', 'Chưa thể tải bản sao lưu.'),
              () => applyBackupMsg({ ok: false }, 'Đã tải bản sao lưu.', 'Chưa thể tải bản sao lưu.'),
            );
          } else {
            applyBackupMsg(res, 'Đã tải bản sao lưu.', 'Chưa thể tải bản sao lưu.');
          }
        } catch (_err) {
          applyBackupMsg({ ok: false }, 'Đã tải bản sao lưu.', 'Chưa thể tải bản sao lưu.');
        }
      });
    }

    const importBtn = this.settingsHostEl.querySelector('#settings-btn-import');
    const fileInput = this.settingsHostEl.querySelector('#settings-import-file');
    if (importBtn && fileInput) {
      importBtn.addEventListener('click', () => {
        if (isStale()) return;
        fileInput.click();
      });

      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file || isStale()) return;
        if (typeof safeHandlers.onImport !== 'function') {
          applyBackupMsg({ ok: false, messageVi: 'Chưa thể khôi phục tiến độ lúc này.' }, '', '');
          return;
        }
        file.text().then((text) => {
          if (isStale()) return;
          try {
            const res = safeHandlers.onImport(text);
            if (res && typeof res.then === 'function') {
              res.then(
                (resolved) => applyBackupMsg(resolved, 'Đã khôi phục tiến độ.', 'Tệp sao lưu không hợp lệ.'),
                () => applyBackupMsg({ ok: false }, 'Đã khôi phục tiến độ.', 'Không thể đọc tệp sao lưu.'),
              );
            } else {
              applyBackupMsg(res, 'Đã khôi phục tiến độ.', 'Tệp sao lưu không hợp lệ.');
            }
          } catch (_err) {
            applyBackupMsg({ ok: false }, 'Đã khôi phục tiến độ.', 'Tệp sao lưu không hợp lệ.');
          }
        }).catch(() => {
          applyBackupMsg({ ok: false }, 'Đã khôi phục tiến độ.', 'Không thể đọc tệp sao lưu.');
        });
      });
    }

    const closeBtn = this.settingsHostEl.querySelector('#settings-btn-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.hideAll();
        if (typeof safeHandlers.onClose === 'function') {
          safeHandlers.onClose();
        }
      });
    }
  }

  isOpen() {
    const armoryOpen = Boolean(this.armoryHostEl && !this.armoryHostEl.classList.contains('hidden'));
    const settingsOpen = Boolean(this.settingsHostEl && !this.settingsHostEl.classList.contains('hidden'));
    return armoryOpen || settingsOpen;
  }

  hideAll() {
    this._armoryToken++;
    this._settingsToken++;
    if (this.armoryHostEl) {
      this.armoryHostEl.classList.add('hidden');
      this.armoryHostEl.innerHTML = '';
    }
    if (this.settingsHostEl) {
      this.settingsHostEl.classList.add('hidden');
      this.settingsHostEl.innerHTML = '';
    }
  }
}

if (typeof window !== 'undefined') {
  window.ArenaCampOverlay = CampOverlay;
}

export default CampOverlay;
