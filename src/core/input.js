/* ============================================================================
   BỘ QUẢN LÝ BÀN PHÍM ZERO-CONFLICT (`src/core/input.js`)
   - Đọc trực tiếp từ event.code (chống lỗi Unikey / EVKey Telex)
   - Giữ Space + WASD để di chuyển (ân hạn 70ms khi nhả Space)
   - Hỗ trợ phím Mũi tên, Shift Dash, Tab gợi ý, Esc bỏ khóa, Enter & 1/2/3
   - Tự xóa phím kẹt khi cửa sổ mất tiêu điểm (blur / visibilitychange)
   ============================================================================ */
const WASD_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
const ARROW_CODES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class InputController {
  constructor(opts = {}) {
    this.spaceGraceMs = opts.spaceGraceMs != null ? opts.spaceGraceMs : 70;
    this.isModalTyping = opts.isModalTyping || (() => false);
    this.getPhase = opts.getPhase || (() => 'READY');
    this.canPickCard = opts.canPickCard || (() => false);

    this.onDash = opts.onDash || (() => {});
    this.onTab = opts.onTab || (() => {});
    this.onEscape = opts.onEscape || (() => {});
    this.onEnter = opts.onEnter || (() => {});
    this.onCardPick = opts.onCardPick || (() => {});
    this.onTypeChar = opts.onTypeChar || (() => {});

    this.spaceHeld = false;
    this.spaceGraceTimer = 0;
    this.wasdDown = new Set();
    this.heldMoveKeys = new Set();
    this.arrowsDown = new Set();

    this._bound = false;
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this.clear.bind(this);
    this._onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) this.clear();
    };
  }

  bind() {
    if (this._bound || typeof window === 'undefined') return;
    this._bound = true;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }
  }

  unbind() {
    if (!this._bound || typeof window === 'undefined') return;
    this._bound = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
  }

  clear() {
    this.spaceHeld = false;
    this.spaceGraceTimer = 0;
    this.wasdDown.clear();
    this.heldMoveKeys.clear();
    this.arrowsDown.clear();
  }

  step(dt) {
    if (this.spaceGraceTimer > 0) {
      this.spaceGraceTimer = Math.max(0, this.spaceGraceTimer - dt);
    }
  }

  getMoveInput() {
    let dx = 0;
    let dy = 0;
    if (this.spaceHeld) {
      if (this.wasdDown.has('KeyA')) dx -= 1;
      if (this.wasdDown.has('KeyD')) dx += 1;
      if (this.wasdDown.has('KeyW')) dy -= 1;
      if (this.wasdDown.has('KeyS')) dy += 1;
    }
    if (this.arrowsDown.has('ArrowLeft')) dx -= 1;
    if (this.arrowsDown.has('ArrowRight')) dx += 1;
    if (this.arrowsDown.has('ArrowUp')) dy -= 1;
    if (this.arrowsDown.has('ArrowDown')) dy += 1;

    const len = Math.hypot(dx, dy);
    return len > 0 ? { dx: dx / len, dy: dy / len, active: true } : { dx: 0, dy: 0, active: false };
  }

  isInMoveMode() {
    return this.spaceHeld || this.arrowsDown.size > 0;
  }

  _handleKeyDown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (this.isModalTyping()) return;
    const code = e.code || '';
    const phase = this.getPhase();

    if (code === 'Enter') {
      if (phase === 'ENDED') {
        e.preventDefault();
        this.onEnter();
      }
      return;
    }

    if (phase === 'CARD_PICK') {
      if (this.canPickCard() && !e.repeat) {
        if (code === 'Digit1') { e.preventDefault(); this.onCardPick(0); }
        else if (code === 'Digit2') { e.preventDefault(); this.onCardPick(1); }
        else if (code === 'Digit3') { e.preventDefault(); this.onCardPick(2); }
      }
      return;
    }

    if (phase !== 'PLAYING') return;

    if (code === 'Space' || code === 'Tab' || ARROW_CODES.has(code)) {
      e.preventDefault();
    }
    if (e.repeat) return;

    if (code === 'Space') {
      this.spaceHeld = true;
      this.spaceGraceTimer = 0;
      this.wasdDown.forEach((k) => this.heldMoveKeys.add(k));
      return;
    }

    if (ARROW_CODES.has(code)) {
      this.arrowsDown.add(code);
      return;
    }

    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      e.preventDefault();
      this.onDash();
      return;
    }

    if (code === 'Escape') {
      e.preventDefault();
      this.onEscape();
      return;
    }

    if (code === 'Tab') {
      this.onTab();
      return;
    }

    if (code === 'Minus' && !this.spaceHeld) {
      this.onTypeChar('-');
      return;
    }

    if (code.length === 4 && code.startsWith('Key')) {
      if (WASD_CODES.has(code)) {
        this.wasdDown.add(code);
        if (this.spaceHeld) {
          this.heldMoveKeys.add(code);
          return;
        }
        if (this.spaceGraceTimer > 0 || this.heldMoveKeys.has(code)) {
          return;
        }
      }
      if (this.spaceHeld) return;
      this.onTypeChar(code.charAt(3).toLowerCase());
    }
  }

  _handleKeyUp(e) {
    const code = e.code || '';
    if (code === 'Space') {
      if (this.spaceHeld) {
        this.spaceHeld = false;
        this.spaceGraceTimer = this.spaceGraceMs / 1000;
      }
      return;
    }
    if (WASD_CODES.has(code)) {
      this.wasdDown.delete(code);
      this.heldMoveKeys.delete(code);
      return;
    }
    if (ARROW_CODES.has(code)) {
      this.arrowsDown.delete(code);
    }
  }
}

export default InputController;
