/* ============================================================================
   VÒNG LẶP 60FPS — BẢN ĐỒ RỘNG 2400×1600, LEO TẦNG VÔ HẠN, RƯƠNG & 3 THẺ
   - Giữ nguyên 100% cảm giác đánh mượt: event.code (chống Unikey), Space+WASD
     (70ms ân hạn), Shift Smart Auto-Evade, đẩy lùi từng chữ, Hitstop, Shake
   - 3 Luật UX Bản Đồ Rộng: Khóa trong tầm mắt, Mũi tên biên, Sinh quái ngoài mép
   - Rương Cổ Ngữ (3 Viên Ngọc ngay trên rương) & Chọn 1/3 Thẻ giữa các tầng
   ============================================================================ */
(function (global) {
  'use strict';

  const WASD_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
  const ARROW_CODES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

  class ArenaGame {
    constructor(canvas, ui) {
      this.cfg = global.ArenaConfig;
      this.canvas = canvas;
      this.ui = ui;

      this.worldW = this.cfg.worldWidth;
      this.worldH = this.cfg.worldHeight;
      this.cx = this.worldW / 2;
      this.cy = this.worldH / 2;
      this.obstacles = this.cfg.obstacles.map((o) => Object.assign({}, o));

      this.wordStore = new global.ArenaWordStore(this.cfg);
      this.renderer = new global.ArenaRenderer(canvas, this.cfg);
      this.audio = new global.ArenaAudio();
      this.combatPool = null;
      this.runMode = 'endless';     // 'endless' | 'practice'
      this.practiceWords = [];
      this.practiceIncludeWeak = true;
      this.runLearnedMistakes = new Map();
      this.runWeakCandidates = new Map();
      this.unlearnedBlockerLesson = null;

      // Trạng thái: 'READY' | 'PLAYING' | 'CARD_PICK' | 'ENDED'
      this.phase = 'READY';
      this.time = 0;
      this.floor = 1;
      this.totalKills = 0;
      this.combo = 0;
      this.bestCombo = 0;
      this.pendingSpawns = 0;
      this.spawnTimer = 0;
      this.floorClearDelay = 0;
      this.totalFloorEnemies = 0;
      this.killedInFloor = 0;
      this.wavePhase = 1;
      this.surgeAnnounced = false;
      this.waveBanner = null;
      this.spawnSector = 0;

      // Thẻ nâng cấp Roguelite (reset khi chết)
      this.cards = {};
      this.cardOrder = [];
      this.cardChoices = [];
      this.cardLockTimer = 0;

      // Bàn phím event.code
      this.spaceHeld = false;
      this.spaceGraceTimer = 0;
      this.wasdDown = new Set();
      this.heldMoveKeys = new Set();
      this.arrowsDown = new Set();
      this.dashBufferTimer = 0;

      // Juice & Camera mượt
      this.hitstopTimer = 0;
      this.shakeTimer = 0;
      this.shakeAmp = 0;
      this.shake = { x: 0, y: 0 };
      this.cam = { x: this.cx, y: this.cy };

      // Object Pools
      this.bolts = this._makePool(52, () => ({
        active: false, x: 0, y: 0, vx: 0, vy: 0, color: '#ffd43b', target: null,
      }));
      this.particles = this._makePool(200, () => ({
        active: false, x: 0, y: 0, vx: 0, vy: 0, size: 3, color: '#ffffff', life: 0, maxLife: 0.3,
      }));

      this.slimes = [];
      this.chests = [];
      this.activeChest = null;
      this.lockedChestGem = null;
      this.lockedTarget = null;
      this.arcs = [];
      this.shockwaves = [];
      this.afterimages = [];
      this.popups = [];

      this._initPlayer();
      this._bindInput();
      this._handleResize();

      this.lastMs = performance.now();
      this._loop = this._loop.bind(this);
      global.requestAnimationFrame(this._loop);
    }

    _makePool(size, factory) {
      const arr = [];
      for (let i = 0; i < size; i++) arr.push(factory());
      return arr;
    }

    _acquire(pool) {
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) {
          pool[i].active = true;
          return pool[i];
        }
      }
      pool[0].active = true;
      return pool[0];
    }

    hasCard(id) {
      return (this.cards[id] || 0) > 0;
    }

    cardCount(id) {
      return this.cards[id] || 0;
    }

    _initPlayer() {
      const c = this.cfg;
      const vr = c.playerVisualRadius;
      this.player = {
        x: this.cx,
        y: this.cy,
        vx: 0,
        vy: 0,
        visualRadius: vr,
        hitboxRadius: Math.round(vr * c.hitboxRatio),
        hp: c.playerMaxHp,
        maxHp: c.playerMaxHp,
        shield: 0,
        aimAngle: -Math.PI / 2,
        leanAngle: 0,
        weaponSwing: 0,
        walkTime: 0,
        dustTimer: 0,
        inMoveMode: false,
        dashTimer: 0,
        dashCd: 0,
        dashDirX: 0,
        dashDirY: -1,
        dashGhostInterval: 0,
        dashGhostTimer: 0,
        invulnTimer: 0,
        hitFlash: 0,
      };
    }

    startRun() {
      this.audio.unlock();
      this.audio.tts.stop();
      this.runMode = 'endless';
      this.practiceWords = [];
      this.floor = 1;
      this.totalKills = 0;
      this.combo = 0;
      this.bestCombo = 0;
      this.cards = {};
      this.cardOrder = [];
      this.cardChoices = [];
      this.cardLockTimer = 0;
      this.hitstopTimer = 0;
      this.shakeTimer = 0;
      this.shakeAmp = 0;
      this.dashBufferTimer = 0;
      this.runLearnedMistakes = new Map();
      this.runWeakCandidates = new Map();
      this.unlearnedBlockerLesson = null;
      this.combatPool = this.wordStore.buildCombatPool();
      this._clearKeys();
      this._initPlayer();
      this._startFloor(1);
    }

    startPracticeRun(opts) {
      const includeWeak = !opts || opts.includeWeak !== false;
      let list = [];
      if (opts && Array.isArray(opts.wordIds) && opts.wordIds.length > 0) {
        const seen = new Set();
        for (const id of opts.wordIds) {
          const w = this.wordStore.getWordById(id);
          if (w && !seen.has(w.id)) {
            seen.add(w.id);
            list.push(w);
          }
        }
      } else {
        list = this.wordStore.getPracticeWords(includeWeak).words;
      }
      if (!list || list.length === 0) return false;

      this.audio.unlock();
      this.audio.tts.stop();
      this.runMode = 'practice';
      this.practiceIncludeWeak = includeWeak;
      this.practiceWords = list.slice();
      this.floor = 1;
      this.totalKills = 0;
      this.combo = 0;
      this.bestCombo = 0;
      this.cards = {};
      this.cardOrder = [];
      this.cardChoices = [];
      this.cardLockTimer = 0;
      this.hitstopTimer = 0;
      this.shakeTimer = 0;
      this.shakeAmp = 0;
      this.dashBufferTimer = 0;
      this.runLearnedMistakes = new Map();
      this.runWeakCandidates = new Map();
      this.unlearnedBlockerLesson = null;
      this.combatPool = null;
      this._clearKeys();
      this._initPlayer();
      this._startFloor(1);
      return true;
    }

    stopPracticeRun() {
      if (this.phase === 'PLAYING' && this.runMode === 'practice') {
        this._endRun(true);
      }
    }

    returnToHome() {
      this.phase = 'READY';
      this._clearKeys();
      this.audio.tts.stop();
      this.ui.showHomeScreen();
    }

    _startFloor(floorNum) {
      this.floor = floorNum;
      this.phase = 'PLAYING';
      this.floorClearDelay = 0;
      this._clearKeys();

      // Đặt Hiệp Sĩ về quảng trường trung tâm (trống vật cản)
      this.player.x = this.cx;
      this.player.y = this.cy;
      this.player.vx = 0;
      this.player.vy = 0;
      this.cam.x = this.cx;
      this.cam.y = this.cy;

      // Thẻ Khiên Tầng Mới: mỗi tầng nhận khiên đỡ miễn phí!
      const shieldLv = this.cardCount('floor_shield');
      if (shieldLv > 0) {
        this.player.shield = Math.max(this.player.shield, shieldLv);
        this._addPopup(this.player.x, this.player.y - 40, '🛡️ Khiên Tầng Mới!', '#38d9a9', false);
      }

      this.slimes = [];
      this.chests = [];
      this.activeChest = null;
      this.lockedChestGem = null;
      this.lockedTarget = null;
      this.arcs = [];
      this.shockwaves = [];
      this.afterimages = [];
      this.popups = [];
      for (const b of this.bolts) b.active = false;
      for (const p of this.particles) p.active = false;

      this.killedInFloor = 0;
      this.wavePhase = 1;
      this.surgeAnnounced = false;
      this.waveBanner = null;
      this.spawnSector = Math.floor(Math.random() * 8);

      if (this.runMode === 'practice') {
        this.totalFloorEnemies = 0;
        this.pendingSpawns = 999999;
        this.floorSpawnedCount = 0;
        this.kingPendingOnFloor = false;
        this.spawnTimer = 0.6;
        this._addPopup(this.player.x, this.player.y - 46, `🎯 Sân Luyện Tập · ${this.practiceWords.length} từ đang tràn vào!`, '#ffd43b', true);
      } else {
        const c = this.cfg;
        // Tổng số Slime tăng mạnh theo từng tầng (Tầng 1: 18, Tầng 2: 24, ..., trần 60)
        const isKingFloor = floorNum % 5 === 0;
        const totalForFloor = Math.min(
          c.maxFloorEnemies || 60,
          (c.baseFloorEnemies || 18) + (floorNum - 1) * (c.enemiesPerFloorStep || 6)
        );

        // Sinh sẵn 1–2 Rương Cổ Ngữ ở các khu vực xa trung tâm
        this._spawnFloorChests(floorNum >= 2 ? 2 : 1);

        this.totalFloorEnemies = totalForFloor;
        this.pendingSpawns = totalForFloor;
        this.floorSpawnedCount = 0;
        this.kingPendingOnFloor = isKingFloor;

        // Pha 1 mở màn: chỉ thả đúng 1–2 con Slime thường ở vành đai an toàn quanh người chơi
        const openCount = Math.min(c.startConcurrent || 2, this.pendingSpawns);
        for (let i = 0; i < openCount; i++) {
          this._spawnSlimeFromMapEdge('normal', false, { warmup: true, angleOffset: i * Math.PI });
          this.pendingSpawns -= 1;
          this.floorSpawnedCount += 1;
          this.spawnSector = (this.spawnSector + 4) % 8;
        }
        this.spawnTimer = c.spawnIntervalStart || 2.6;

        if (isKingFloor) {
          this._addPopup(this.player.x, this.player.y - 50, `👑 Tầng ${floorNum} · Boss Slime Vua ẩn mình cuối đợt!`, '#ffd43b', true);
        } else {
          this._addPopup(this.player.x, this.player.y - 46, `Tầng ${floorNum} · ${totalForFloor} Slime`, '#ffd43b', true);
        }
      }

      this.ui.hideOverlays();
      this._syncHud(false);
    }

    _openCardDraft() {
      this.phase = 'CARD_PICK';
      this._clearKeys();
      this.cardLockTimer = this.cfg.cardLockSec;

      const pool = this.cfg.UPGRADE_CARDS.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }
      this.cardChoices = pool.slice(0, 3);
      this.ui.showCardDraft(this.floor, this.cardChoices, true);
    }

    selectCard(index) {
      if (this.phase !== 'CARD_PICK' || this.cardLockTimer > 0) return;
      const card = this.cardChoices[index];
      if (!card) return;
      this._applyUpgradeCard(card);
      this.audio.playCardPick();
      this._startFloor(this.floor + 1);
    }

    _applyUpgradeCard(card) {
      this.cards[card.id] = (this.cards[card.id] || 0) + 1;
      if (!this.cardOrder.includes(card.id)) this.cardOrder.push(card.id);

      if (card.id === 'vitality_heart') {
        if (this.player.hp >= this.player.maxHp) {
          this.player.maxHp += 20;
          this.player.hp = this.player.maxHp;
        } else {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
        }
      } else if (card.id === 'keen_eye') {
        // Hé lộ ngay chữ cuối cho các từ Đã học đang hiện
        for (const s of this.slimes) {
          if (s.alive && s.word && s.word.learned && s.word.en.length >= 2) {
            s.word.visible[s.word.en.length - 1] = true;
          }
        }
      }
    }

    _endRun(manualStop) {
      if (this.phase === 'ENDED') return;
      this.phase = 'ENDED';
      this._clearKeys();
      this.audio.playRoundEnd();

      const isPractice = this.runMode === 'practice';
      const isManual = Boolean(manualStop);

      // Khi không phải chủ động dừng: đánh dấu các Slime còn sống là từ yếu & đưa vào danh sách đề xuất
      if (!isManual) {
        for (const s of this.slimes) {
          if (!s.alive || !s.word) continue;
          this._recordWeakCandidate(s.word, 1);
          if (s.word.learned) {
            this.wordStore.markWeak(s.word.id, 1);
            this._recordRunLearnedMistake(s.word);
          } else if (!isPractice && !this.unlearnedBlockerLesson) {
            this.unlearnedBlockerLesson = s.word.lesson;
          }
        }
      }

      if (!isPractice) {
        this.wordStore.recordBestFloor(this.floor);
      }

      const reviewWords = isPractice
        ? []
        : Array.from(this.runLearnedMistakes.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 3)
            .map((r) => r.word);

      const weakCandidates = Array.from(this.runWeakCandidates.values())
        .sort((a, b) => b.misses - a.misses)
        .slice(0, 12)
        .map((item) => Object.assign({}, item, {
          inReviewDeck: this.wordStore.isInReviewDeck(item.id),
        }));

      const practicedWords = (isPractice && weakCandidates.length === 0)
        ? this.practiceWords.slice(0, 12).map((w) => ({
            id: w.id,
            en: w.en,
            vi: w.vi,
            inReviewDeck: this.wordStore.isInReviewDeck(w.id),
          }))
        : [];

      this.ui.showEndScreen({
        isPractice,
        manualStop: isManual,
        floor: this.floor,
        bestFloor: this.wordStore.getBestFloor(),
        kills: this.totalKills,
        bestCombo: this.bestCombo,
        blockerLesson: isPractice ? null : this.unlearnedBlockerLesson,
        nextLesson: this.wordStore.getNextLessonNumber(),
        reviewWords,
        weakCandidates,
        practicedWords,
        practiceWordCount: this.practiceWords.length,
      });
    }

    _recordRunLearnedMistake(w) {
      if (!w || !w.learned) return;
      const cur = this.runLearnedMistakes.get(w.id);
      if (cur) cur.count += 1;
      else this.runLearnedMistakes.set(w.id, { word: { id: w.id, en: w.en, vi: w.vi }, count: 1 });
    }

    _recordWeakCandidate(w, weight) {
      if (!w || !w.id || !w.en) return;
      const inc = Math.max(1, weight || 1);
      const cur = this.runWeakCandidates.get(w.id);
      if (cur) {
        cur.misses += inc;
      } else {
        this.runWeakCandidates.set(w.id, {
          id: w.id,
          en: w.en,
          vi: w.vi,
          misses: inc,
          learned: Boolean(w.learned),
        });
      }
    }

    _clearKeys() {
      this.spaceHeld = false;
      this.spaceGraceTimer = 0;
      this.wasdDown.clear();
      this.heldMoveKeys.clear();
      this.arrowsDown.clear();
    }

    _handleResize() {
      this.renderer.resize(global.innerWidth, global.innerHeight);
    }

    // =========================================================================
    // ĐIỀU KHIỂN ZERO-CONFLICT (event.code + GIỮ SPACE + WASD + TAB + 1/2/3)
    // =========================================================================
    _bindInput() {
      global.addEventListener('resize', () => this._handleResize());
      global.addEventListener('blur', () => this._clearKeys());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this._clearKeys();
      });

      global.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (this.ui.isModalTyping && this.ui.isModalTyping()) return;
        const code = e.code || '';

        if (code === 'Enter') {
          if (this.phase === 'ENDED') {
            e.preventDefault();
            this.startRun();
          }
          return;
        }

        // Chọn 1 trong 3 thẻ nâng cấp bằng phím 1 / 2 / 3 (sau 0.4s chống bấm nhầm)
        if (this.phase === 'CARD_PICK') {
          if (this.cardLockTimer <= 0 && !e.repeat) {
            if (code === 'Digit1') { e.preventDefault(); this.selectCard(0); }
            else if (code === 'Digit2') { e.preventDefault(); this.selectCard(1); }
            else if (code === 'Digit3') { e.preventDefault(); this.selectCard(2); }
          }
          return;
        }

        if (this.phase !== 'PLAYING') return;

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
          this.triggerDash();
          return;
        }

        if (code === 'Escape') {
          e.preventDefault();
          this.lockedTarget = null;
          this.lockedChestGem = null;
          return;
        }

        if (code === 'Tab') {
          this._handleTabHint();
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
          const ch = code.charAt(3).toLowerCase();
          this._handleTypeChar(ch);
        }
      });

      global.addEventListener('keyup', (e) => {
        const code = e.code || '';
        if (code === 'Space') {
          if (this.spaceHeld) {
            this.spaceHeld = false;
            this.spaceGraceTimer = this.cfg.spaceGraceMs / 1000;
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
      });
    }

    _getMoveInput() {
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

    _isInViewport(ent) {
      const hw = this.renderer.viewW / 2 + 24;
      const hh = this.renderer.viewH / 2 + 24;
      return Math.abs(ent.x - this.cam.x) <= hw && Math.abs(ent.y - this.cam.y) <= hh;
    }

    // Phím Tab: CHỈ dùng được cho từ ĐÃ HỌC (phát âm + hé 1 chữ kế tiếp); khóa hoàn toàn với từ CHƯA HỌC!
    _handleTabHint() {
      let target = this.lockedTarget && this.lockedTarget.alive && this._isInViewport(this.lockedTarget)
        ? this.lockedTarget
        : null;
      if (!target) {
        // Tìm Slime gần nhất trong tầm mắt
        let bestD = Infinity;
        for (const s of this.slimes) {
          if (!s.alive || !this._isInViewport(s)) continue;
          const d = Math.hypot(s.x - this.player.x, s.y - this.player.y);
          if (d < bestD) { bestD = d; target = s; }
        }
      }
      if (!target || !target.word) return;

      if (!target.word.learned) {
        // Từ CHƯA HỌC: khóa hoàn toàn gợi ý Tab!
        target.wrongFlash = 0.14;
        this.audio.playWrongKey();
        this._addPopup(target.x, target.y - target.radius - 58, 'Từ chưa học — không có gợi ý!', '#d2a8ff', false);
        return;
      }

      // Từ ĐÃ HỌC: đọc phát âm + hé lộ 1 chữ ẩn kế tiếp (đánh dấu cần ôn thêm!)
      const w = target.word;
      target.usedTab = true;
      this.wordStore.markWeak(w.id, 1);
      this._recordWeakCandidate(w, 1);
      this._recordRunLearnedMistake(w);
      this.audio.speakWord(w.en);
      this.audio.playHintChime();
      for (let i = target.typedIdx; i < w.en.length; i++) {
        if (!w.visible[i] && !w.tabRevealed[i] && !w.antiStuckRevealed[i]) {
          w.tabRevealed[i] = true;
          break;
        }
      }
    }

    // =========================================================================
    // GÕ PHÉP: RƯƠNG CỔ NGỮ (3 VIÊN NGỌC) + KHÓA SLIME TRONG TẦM MẮT
    // =========================================================================
    _handleTypeChar(ch) {
      // 1) Nếu đang đứng cạnh Rương Cổ Ngữ mở: ưu tiên Viên Ngọc đang khóa hoặc chọn Viên Ngọc khi chưa gõ dở quái
      if (this.activeChest && this.activeChest.state === 'CLOSED' && this.activeChest.puzzle) {
        const puz = this.activeChest.puzzle;
        if (this.lockedChestGem) {
          this._handleChestGemChar(this.activeChest, this.lockedChestGem, ch);
          return;
        }
        const midWordSlime = this.lockedTarget && this.lockedTarget.alive && this.lockedTarget.typedIdx > 0;
        if (!midWordSlime) {
          const matchGem = puz.gems.find((g) => g.en[0] === ch);
          if (matchGem) {
            this.lockedTarget = null;
            this.lockedChestGem = matchGem;
            this._handleChestGemChar(this.activeChest, matchGem, ch);
            return;
          }
        }
      }

      // 2) Nếu mục tiêu đang khóa trôi ra khỏi tầm mắt hoặc đã chết -> bỏ khóa
      if (this.lockedTarget && (!this.lockedTarget.alive || !this._isInViewport(this.lockedTarget))) {
        this.lockedTarget = null;
      }

      // 3) Khóa Slime gần nhất TRONG TẦM MẮT khớp chữ cái đầu (Viewport Targeting!)
      if (!this.lockedTarget) {
        let best = null;
        let bestD = Infinity;
        for (const s of this.slimes) {
          if (!s.alive || !s.word || !this._isInViewport(s)) continue;
          if (s.word.en[0] === ch) {
            const d = Math.hypot(s.x - this.player.x, s.y - this.player.y);
            if (d < bestD) { bestD = d; best = s; }
          }
        }
        if (!best) {
          this.audio.playWrongKey();
          this.combo = 0;
          this._syncHud(false);
          return;
        }
        this.lockedTarget = best;
        best.wrongStreakAtChar = 0;
      }

      const target = this.lockedTarget;
      const w = target.word;
      const expected = w.en[target.typedIdx];

      if (ch === expected) {
        const charIdx = target.typedIdx;
        target.typedIdx += 1;
        target.wrongStreakAtChar = 0;

        this.player.aimAngle = Math.atan2(target.y - this.player.y, target.x - this.player.x);
        this.player.weaponSwing = 1.0;
        this.audio.playKeyHit(charIdx, this.combo);
        this._spawnRuneBolt(target, charIdx);

        if (target.typedIdx >= w.en.length) {
          this._finishWordOnSlime(target);
        }
      } else {
        target.wrongFlash = this.cfg.wrongFlashMs / 1000;
        target.hadMistake = true;
        this.combo = 0;
        this._recordWeakCandidate(w, 1);
        if (w.learned) {
          this.wordStore.markWeak(w.id, 1);
          this._recordRunLearnedMistake(w);
        }

        // Chống kẹt (CHỈ áp dụng cho từ ĐÃ HỌC đang ẩn ở vị trí này!)
        const isHidden = w.learned && !w.visible[target.typedIdx] && !w.tabRevealed[target.typedIdx] && !w.antiStuckRevealed[target.typedIdx];
        if (isHidden) {
          target.wrongStreakAtChar = (target.wrongStreakAtChar || 0) + 1;
          if (target.wrongStreakAtChar >= 3) {
            w.antiStuckRevealed[target.typedIdx] = true;
            target.usedTab = true;
            target.wrongStreakAtChar = 0;
            this._recordWeakCandidate(w, 1);
            this.audio.playHintChime();
          } else {
            this.audio.playWrongKey();
          }
        } else {
          this.audio.playWrongKey();
        }
      }

      this._syncHud(false);
    }

    _handleChestGemChar(chest, gem, ch) {
      const expected = gem.en[gem.typedIdx];
      if (ch === expected) {
        const idx = gem.typedIdx;
        gem.typedIdx += 1;
        this.player.aimAngle = Math.atan2(chest.y - this.player.y, chest.x - this.player.x);
        this.player.weaponSwing = 1.0;
        this.audio.playKeyHit(idx, this.combo);
        this._spawnBurst(chest.x, chest.y - 12, '#ffd43b', 4);

        if (gem.typedIdx >= gem.en.length) {
          this._resolveChestGem(chest, gem);
        }
      } else {
        gem.wrongFlash = 0.16;
        this.combo = 0;
        this.audio.playWrongKey();
      }
      this._syncHud(false);
    }

    _resolveChestGem(chest, gem) {
      const puz = chest.puzzle;
      this.lockedChestGem = null;
      if (this.activeChest === chest) this.activeChest = null;

      if (gem.isCorrect) {
        chest.state = 'OPENED';
        this.wordStore.recordCombatSuccess(puz.targetWordId, true, false);
        this.audio.playChestReward();
        this.audio.speakWord(gem.en);
        this.shockwaves.push({ x: chest.x, y: chest.y, startR: 12, maxR: 120, color: '#ffd43b', life: 0.34, maxLife: 0.34 });
        this._spawnBurst(chest.x, chest.y, '#ffd43b', 18);

        // Thưởng ngẫu nhiên: +30 Máu | 1 lớp Khiên chắn đòn | +1 Thẻ nâng cấp nhỏ
        const roll = Math.random();
        if (roll < 0.34 && this.player.hp < this.player.maxHp) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 30);
          this._addPopup(chest.x, chest.y - 38, '❤️ +30 Máu!', '#ff7a6b', true);
        } else if (roll < 0.67) {
          this.player.shield += 1;
          this._addPopup(chest.x, chest.y - 38, '🛡️ +1 Khiên Chắn Đòn!', '#38d9a9', true);
        } else {
          const randCard = this.cfg.UPGRADE_CARDS[Math.floor(Math.random() * this.cfg.UPGRADE_CARDS.length)];
          this._applyUpgradeCard(randCard);
          this._addPopup(chest.x, chest.y - 38, `${randCard.icon} Nhận thẻ ${randCard.name}!`, '#ffd43b', true);
        }
      } else {
        // Viên ngọc giả: rương nổ đẩy lùi nhẹ và biến mất, ghi nhớ từ yếu!
        chest.state = 'TRAPPED';
        this.wordStore.markWeak(puz.targetWordId, 2);
        const wObj = this.wordStore.getWordById(puz.targetWordId);
        if (wObj) {
          this._recordWeakCandidate({ id: wObj.id, en: wObj.en, vi: wObj.vi, learned: true }, 2);
          this._recordRunLearnedMistake({ id: wObj.id, en: wObj.en, vi: wObj.vi, learned: true });
        }
        this.audio.playChestTrap();
        this._triggerShake(8, 0.2);
        this.shockwaves.push({ x: chest.x, y: chest.y, startR: 10, maxR: 105, color: '#e8594f', life: 0.3, maxLife: 0.3 });
        this._spawnBurst(chest.x, chest.y, '#e8594f', 16);
        const ang = Math.atan2(this.player.y - chest.y, this.player.x - chest.x);
        this.player.vx += Math.cos(ang) * 340;
        this.player.vy += Math.sin(ang) * 340;
        this._addPopup(chest.x, chest.y - 38, `💥 Rương Bẫy! (${puz.correctEn})`, '#ff7a6b', true);
      }
      this._syncHud(false);
    }

    _finishWordOnSlime(slime) {
      const c = this.cfg;
      const finished = slime.word;
      const combatRes = this.wordStore.recordCombatSuccess(finished.id, !slime.hadMistake, Boolean(slime.usedTab));
      if (combatRes && combatRes.wasRevenge) {
        this._addPopup(slime.x, slime.y - slime.radius - 42, '⚔️ PHỤC THÙ!', '#ffd43b', true);
      }

      // Thẻ Đạn Xuyên Giáp: đòn hoàn thành từ đánh thấm hơn trên Slime To & Slime Vua!
      const pierce = this.cardCount('armor_pierce');
      const wordStrike = (slime.isBig || slime.isKing) && pierce > 0 ? Math.min(slime.wordsLeft, 1 + pierce) : 1;
      slime.wordsLeft -= wordStrike;
      const killed = slime.wordsLeft <= 0;

      this.combo += 1;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this.audio.playWordFinisher(killed);
      this.audio.speakWord(finished.en);

      this._spawnLightningFinisher(this.player.x, this.player.y - 8, slime.x, slime.y - 4);
      this._spawnWordShatter(slime.x, slime.y - slime.radius - 36, slime.x, slime.y);

      this.hitstopTimer = c.hitstopMs / 1000;
      this._triggerShake(killed ? c.shakeIntensity : c.shakeIntensity * 0.72, c.shakeDuration);

      // Thẻ Sét Lan: giật tia sét làm suy yếu 1 Slime gần bên (KHÔNG tự giết, chỉ kéo về hấp hối!)
      if (this.hasCard('chain_lightning')) {
        this._triggerChainLightning(slime);
      }

      if (killed) {
        slime.alive = false;
        this.totalKills += 1;
        this.killedInFloor += 1;
        if (this.lockedTarget === slime) this.lockedTarget = null;
        this.shockwaves.push({
          x: slime.x, y: slime.y, startR: 10, maxR: slime.isKing ? 130 : slime.isBig ? 94 : 64,
          color: slime.isKing ? '#ffd43b' : '#7ef2a6', life: 0.28, maxLife: 0.28,
        });
        this._spawnBurst(slime.x, slime.y, slime.isKing ? '#38d9a9' : '#52e07c', slime.isKing ? 22 : 12);
        this._spawnBurst(slime.x, slime.y, '#ffd43b', 6);
      } else {
        const ang = Math.atan2(slime.y - this.player.y, slime.x - this.player.x);
        slime.vx += Math.cos(ang) * c.finisherKnockback;
        slime.vy += Math.sin(ang) * c.finisherKnockback;
        slime.hitFlash = (c.hitFlashMs * 1.4) / 1000;
        slime.hitBounce = 1.0;
        slime.state = 'MOVE';
        slime.telegraph = null;
        slime.attackCd = Math.max(slime.attackCd, 1.0);
        this.shockwaves.push({ x: slime.x, y: slime.y, startR: 8, maxR: 58, color: '#ffd43b', life: 0.22, maxLife: 0.22 });
        this._spawnBurst(slime.x, slime.y, '#ffd43b', 9);

        const firstStats = this._collectUsedFirstLetters(slime);
        slime.word = this.runMode === 'practice'
          ? this.wordStore.buildPracticePrompt(this.practiceWords, firstStats.set, this.hasCard('keen_eye'), firstStats.counts)
          : this.wordStore.buildEnemyPrompt(slime.species || 'slime', this.combatPool, this.floor, firstStats.set, this.hasCard('keen_eye'), false, firstStats.counts);
        slime.typedIdx = 0;
        slime.hadMistake = false;
        slime.usedTab = false;
        slime.wrongStreakAtChar = 0;
      }

      this._syncHud(true);
    }

    _triggerChainLightning(origin) {
      let best = null;
      let bestD = 290;
      for (const s of this.slimes) {
        if (!s.alive || s === origin) continue;
        const d = Math.hypot(s.x - origin.x, s.y - origin.y);
        if (d < bestD) { bestD = d; best = s; }
      }
      if (!best) return;

      this._spawnArc(origin.x, origin.y - 6, best.x, best.y - 6, '#76deff');
      this._spawnBurst(best.x, best.y, '#76deff', 8);
      best.hitFlash = 0.1;
      best.hitBounce = 0.85;
      best.slowTimer = Math.max(best.slowTimer, 2.0);
      // Kéo về hấp hối (tối thiểu còn 1 từ — người chơi VẪN phải gõ từ của nó để hạ!)
      if (best.wordsLeft > 1) {
        best.wordsLeft = Math.max(1, best.wordsLeft - 1);
      }
      best.weakened = true;
      this._addPopup(best.x, best.y - best.radius - 12, '⚡ Suy yếu!', '#8ce8ff', false);
    }

    // =========================================================================
    // LƯỚT NÉ THÔNG MINH (SHIFT — CÓ TÁC DỤNG CỦA THẺ BƯỚC CHÂN GIÓ)
    // =========================================================================
    triggerDash() {
      const p = this.player;
      const c = this.cfg;
      if (p.dashCd > 0 || p.dashTimer > 0) {
        this.dashBufferTimer = c.dashInputBuffer;
        return;
      }
      this.dashBufferTimer = 0;

      const windLv = this.cardCount('wind_step');
      const dashCd = Math.max(0.8, c.dashCooldown * Math.pow(0.72, windLv));

      const mv = this._getMoveInput();
      if (mv.active) {
        p.dashDirX = mv.dx;
        p.dashDirY = mv.dy;
      } else {
        const ang = this._chooseSmartEvadeAngle();
        p.dashDirX = Math.cos(ang);
        p.dashDirY = Math.sin(ang);
      }

      p.dashTimer = c.dashDuration;
      p.dashCd = dashCd;
      p.dashCdMax = dashCd;
      p.invulnTimer = Math.max(p.invulnTimer, c.dashIFrames);
      p.dashGhostInterval = c.dashDuration / (c.dashAfterimages + 0.4);
      p.dashGhostTimer = 0;
      p.vx = p.dashDirX * c.playerSpeed;
      p.vy = p.dashDirY * c.playerSpeed;

      this.audio.playDash();
      this._spawnBurst(p.x, p.y + 4, '#6cf2c2', 8);
    }

    _chooseSmartEvadeAngle() {
      const p = this.player;
      const c = this.cfg;
      const dashSpd = c.dashSpeed * (1 + this.cardCount('wind_step') * 0.22);
      const dashDist = dashSpd * c.dashDuration;
      const m = c.worldMargin + 16;
      let bestAng = p.aimAngle + Math.PI;
      let bestScore = -1e9;

      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        const lx = p.x + Math.cos(ang) * dashDist;
        const ly = p.y + Math.sin(ang) * dashDist;

        let score = 100;
        if (lx < m || lx > this.worldW - m || ly < m || ly > this.worldH - m) score -= 180;

        for (const obs of this.obstacles) {
          if (Math.hypot(lx - obs.x, ly - obs.y) < obs.r + p.hitboxRadius + 14) score -= 140;
        }

        let nearest = 999;
        for (const s of this.slimes) {
          if (!s.alive) continue;
          if (s.state === 'WINDUP' && s.telegraph) {
            const td = Math.hypot(lx - s.telegraph.x, (ly - s.telegraph.y) / 0.78);
            if (td < s.telegraph.radius + p.hitboxRadius + 18) score -= 210;
          }
          const d = Math.hypot(lx - s.x, ly - s.y);
          if (d < nearest) nearest = d;
          if (d < s.radius + 72) score -= 95;
        }
        score += Math.min(45, nearest * 0.16);
        if (score > bestScore) { bestScore = score; bestAng = ang; }
      }
      return bestAng;
    }

    // =========================================================================
    // SINH QUÁI ĐA HƯỚNG QUANH VÀNH ĐAI CAMERA & SINH RƯƠNG CỔ NGỮ
    // =========================================================================
    _collectUsedFirstLetters(excludeSlime) {
      const set = new Set();
      const counts = {};
      let inViewCount = 0;
      // Ưu tiên chống trùng chữ cái đầu với các Slime đang nằm trong khung nhìn camera
      for (const s of this.slimes) {
        if (!s.alive || s === excludeSlime || !s.word) continue;
        if (!this._isInViewport(s)) continue;
        const c0 = s.word.en[0];
        set.add(c0);
        counts[c0] = (counts[c0] || 0) + 1;
        inViewCount += 1;
      }
      // Nếu trong khung nhìn còn thoáng (< 14 con), gộp thêm cả Slime sắp bước vào màn hình
      if (inViewCount < 14) {
        for (const s of this.slimes) {
          if (!s.alive || s === excludeSlime || !s.word) continue;
          if (this._isInViewport(s)) continue;
          const c0 = s.word.en[0];
          set.add(c0);
          counts[c0] = (counts[c0] || 0) + 1;
        }
      }
      if (this.activeChest && this.activeChest.state === 'CLOSED' && this.activeChest.puzzle) {
        for (const g of this.activeChest.puzzle.gems) {
          const c0 = g.en[0];
          set.add(c0);
          counts[c0] = (counts[c0] || 0) + 1;
        }
      }
      return { set, counts };
    }

    _getWaveDirectorState() {
      const c = this.cfg;
      const progress = this.totalFloorEnemies > 0
        ? Math.min(1, this.killedInFloor / this.totalFloorEnemies)
        : 0;
      const startCap = c.startConcurrent || 2;
      const midCap = Math.min(8, (c.midConcurrentBase || 4) + Math.floor(this.floor * 0.5));
      const peakCap = Math.min(c.maxPeakConcurrent || 12, (c.peakConcurrentBase || 6) + (this.floor - 1));
      const startInt = c.spawnIntervalStart || 2.6;
      const peakInt = c.spawnIntervalPeak || 0.9;
      const midInt = (startInt + peakInt) * 0.5;

      if (progress < 0.15) {
        return { phase: 1, progress, currentCap: startCap, interval: startInt, burstMax: 1, bigChance: 0 };
      }
      if (progress < 0.70) {
        const t = (progress - 0.15) / 0.55;
        return {
          phase: 2,
          progress,
          currentCap: Math.round(startCap + (midCap - startCap) * t),
          interval: startInt + (midInt - startInt) * t,
          burstMax: this.slimes.length <= 1 ? 2 : 1,
          bigChance: this.floor >= 2 ? Math.min(0.28, 0.12 + (this.floor - 2) * 0.05) : 0.08,
        };
      }
      const t = Math.min(1, (progress - 0.70) / 0.30);
      return {
        phase: 3,
        progress,
        currentCap: Math.round(midCap + (peakCap - midCap) * Math.max(0.55, t)),
        interval: Math.max(peakInt, midInt + (peakInt - midInt) * Math.max(0.45, t)),
        burstMax: 2,
        bigChance: Math.min(0.42, 0.22 + (this.floor - 1) * 0.05),
      };
    }

    _isFreeOfObstacles(x, y, pad) {
      const m = this.cfg.worldMargin + pad;
      if (x < m || x > this.worldW - m || y < m || y > this.worldH - m) return false;
      for (const obs of this.obstacles) {
        if (Math.hypot(x - obs.x, y - obs.y) < obs.r + pad + 18) return false;
      }
      return true;
    }

    _spawnFloorChests(count) {
      const spots = [
        { x: 430,  y: 350 },
        { x: 1960, y: 360 },
        { x: 440,  y: 1240 },
        { x: 1950, y: 1230 },
        { x: 1200, y: 210 },
        { x: 1200, y: 1390 },
      ];
      for (let i = spots.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = spots[i]; spots[i] = spots[j]; spots[j] = tmp;
      }
      for (let i = 0; i < Math.min(count, spots.length); i++) {
        this.chests.push({
          x: spots[i].x,
          y: spots[i].y,
          radius: this.cfg.chestActivateRadius,
          state: 'CLOSED',
          puzzle: null,
        });
      }
    }

    // Sinh quái đa hướng quanh vành đai mép camera (hoặc mở màn gần an toàn), fallback 4 biên bản đồ
    _spawnSlimeFromMapEdge(kind, forceUnlearned, spawnOpts) {
      const c = this.cfg;
      const isPractice = this.runMode === 'practice';
      const isKing = !isPractice && kind === 'king';
      const isBig = !isPractice && kind === 'big';
      const rad = isKing ? 38 : isBig ? 27 : 20;
      const edgePad = c.worldMargin + rad + 12;
      const opts = spawnOpts || null;
      const clampX = (x) => Math.max(edgePad, Math.min(this.worldW - edgePad, x));
      const clampY = (y) => Math.max(edgePad, Math.min(this.worldH - edgePad, y));

      let sx = edgePad;
      let sy = this.cy;
      let placed = false;

      if (opts && opts.warmup) {
        const baseAng = (this.spawnSector / 8) * Math.PI * 2 + (opts.angleOffset || 0);
        for (let attempt = 0; attempt < 16; attempt++) {
          const ang = baseAng + attempt * (Math.PI / 8);
          const dist = 340 + Math.random() * 130;
          const tx = clampX(this.player.x + Math.cos(ang) * dist);
          const ty = clampY(this.player.y + Math.sin(ang) * dist);
          if (this._isFreeOfObstacles(tx, ty, rad) && Math.hypot(tx - this.player.x, ty - this.player.y) >= 290) {
            sx = tx;
            sy = ty;
            placed = true;
            break;
          }
        }
      } else {
        const hw = (this.renderer ? this.renderer.viewW : 1280) / 2;
        const hh = (this.renderer ? this.renderer.viewH : 800) / 2;
        const baseAng = (this.spawnSector / 8) * Math.PI * 2;
        for (let attempt = 0; attempt < 16; attempt++) {
          const ang = baseAng + (attempt * Math.PI) / 4 + (Math.random() - 0.5) * 0.25;
          const rx = hw + 45 + Math.random() * 65;
          const ry = hh + 45 + Math.random() * 55;
          const tx = clampX(this.cam.x + Math.cos(ang) * rx);
          const ty = clampY(this.cam.y + Math.sin(ang) * ry);
          if (this._isFreeOfObstacles(tx, ty, rad) && Math.hypot(tx - this.player.x, ty - this.player.y) >= 290) {
            sx = tx;
            sy = ty;
            placed = true;
            break;
          }
        }
      }

      if (!placed) {
        for (let attempt = 0; attempt < 16; attempt++) {
          const side = Math.floor(Math.random() * 4);
          let tx, ty;
          if (side === 0) {
            tx = edgePad + Math.random() * (this.worldW - edgePad * 2);
            ty = edgePad + Math.random() * 45;
          } else if (side === 1) {
            tx = edgePad + Math.random() * (this.worldW - edgePad * 2);
            ty = this.worldH - edgePad - Math.random() * 45;
          } else if (side === 2) {
            tx = edgePad + Math.random() * 45;
            ty = edgePad + Math.random() * (this.worldH - edgePad * 2);
          } else {
            tx = this.worldW - edgePad - Math.random() * 45;
            ty = edgePad + Math.random() * (this.worldH - edgePad * 2);
          }
          if (this._isFreeOfObstacles(tx, ty, rad) && Math.hypot(tx - this.player.x, ty - this.player.y) > 260) {
            sx = tx;
            sy = ty;
            break;
          }
        }
      }

      const speed = (c.slimeSpeedBase + (this.floor - 1) * c.slimeSpeedPerFloor) * (isKing ? 0.8 : isBig ? 0.88 : 1.0);
      const baseWords = isKing ? (this.floor >= 10 ? 5 : 4) : isBig ? 2 : 1;
      const wordsNeed = (isKing || isBig) ? Math.max(1, baseWords - (this.hasCard('armor_pierce') ? 1 : 0)) : 1;
      const firstStats = this._collectUsedFirstLetters(null);

      const slime = {
        species: 'slime',
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        radius: rad,
        isKing,
        isBig,
        maxWords: wordsNeed,
        wordsLeft: wordsNeed,
        speed,
        alive: true,
        weakened: false,
        seed: Math.random() * 10,
        word: isPractice
          ? this.wordStore.buildPracticePrompt(this.practiceWords, firstStats.set, this.hasCard('keen_eye'), firstStats.counts)
          : this.wordStore.buildEnemyPrompt('slime', this.combatPool, this.floor, firstStats.set, this.hasCard('keen_eye'), forceUnlearned, firstStats.counts),
        typedIdx: 0,
        hadMistake: false,
        usedTab: false,
        wrongStreakAtChar: 0,
        hitFlash: 0,
        hitBounce: 0,
        wrongFlash: 0,
        slowTimer: 0,
        state: 'MOVE',
        stateTimer: 0,
        attackCd: 1.0 + Math.random() * 0.9,
        summonCd: 6.0,
        telegraph: null,
      };
      this.slimes.push(slime);
      return slime;
    }

    // =========================================================================
    // VÒNG LẶP 60FPS & VA CHẠM MƯỢT
    // =========================================================================
    _loop(now) {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastMs) / 1000));
      this.lastMs = now;
      this._step(rawDt);
      this.renderer.render(this);
      global.requestAnimationFrame(this._loop);
    }

    _step(rawDt) {
      this.time += rawDt;

      // Đếm khóa bấm nhầm 0.4s ở màn hình chọn 3 thẻ
      if (this.phase === 'CARD_PICK') {
        if (this.cardLockTimer > 0) {
          this.cardLockTimer = Math.max(0, this.cardLockTimer - rawDt);
          if (this.cardLockTimer <= 0) {
            this.ui.unlockCardDraft();
          }
        }
        return;
      }

      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - rawDt);
        const ratio = this.shakeTimer / Math.max(0.01, this.cfg.shakeDuration);
        const amp = this.shakeAmp * ratio;
        this.shake.x = (Math.random() - 0.5) * 2 * amp;
        this.shake.y = (Math.random() - 0.5) * 2 * amp;
      } else {
        this.shake.x = 0;
        this.shake.y = 0;
      }

      if (this.waveBanner) {
        this.waveBanner.timer -= rawDt;
        if (this.waveBanner.timer <= 0) this.waveBanner = null;
      }

      if (this.phase !== 'PLAYING') return;

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
        return;
      }

      const dt = rawDt;
      if (this.spaceGraceTimer > 0) this.spaceGraceTimer = Math.max(0, this.spaceGraceTimer - dt);
      if (this.dashBufferTimer > 0) this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);

      this._stepPlayer(dt);
      this._stepChests(dt);
      this._stepSlimes(dt);
      this._stepBoltsAndFx(dt);
      this._stepFloorSpawner(dt);
      this._stepCamera(dt);

      this._syncHud(false);
    }

    _stepCamera(dt) {
      const hw = this.renderer.viewW / 2;
      const hh = this.renderer.viewH / 2;
      const minX = Math.min(this.cx, hw);
      const maxX = Math.max(this.cx, this.worldW - hw);
      const minY = Math.min(this.cy, hh);
      const maxY = Math.max(this.cy, this.worldH - hh);

      const tx = Math.max(minX, Math.min(maxX, this.player.x));
      const ty = Math.max(minY, Math.min(maxY, this.player.y));
      const k = Math.min(1, dt * this.cfg.cameraLerp);
      this.cam.x += (tx - this.cam.x) * k;
      this.cam.y += (ty - this.cam.y) * k;
    }

    _stepPlayer(dt) {
      const p = this.player;
      const c = this.cfg;

      if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
      if (p.weaponSwing > 0) p.weaponSwing = Math.max(0, p.weaponSwing - dt * 7.2);

      if (this.dashBufferTimer > 0 && p.dashCd <= 0 && p.dashTimer <= 0) {
        this.triggerDash();
      }

      const mv = this._getMoveInput();
      p.inMoveMode = this.spaceHeld || mv.active;

      if (p.dashTimer > 0) {
        p.dashTimer = Math.max(0, p.dashTimer - dt);
        const dashSpd = c.dashSpeed * (1 + this.cardCount('wind_step') * 0.22);
        p.vx = p.dashDirX * dashSpd;
        p.vy = p.dashDirY * dashSpd;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        p.dashGhostTimer -= dt;
        if (p.dashGhostTimer <= 0) {
          p.dashGhostTimer = p.dashGhostInterval;
          this.afterimages.push({ x: p.x, y: p.y, aimAngle: p.aimAngle, walkTime: p.walkTime, life: 0.22, maxLife: 0.22 });
        }
      } else {
        if (mv.active) {
          const tvx = mv.dx * c.playerSpeed;
          const tvy = mv.dy * c.playerSpeed;
          const dvx = tvx - p.vx, dvy = tvy - p.vy;
          const dvLen = Math.hypot(dvx, dvy);
          const maxStep = (c.playerSpeed / Math.max(0.01, c.accel)) * dt;
          if (dvLen <= maxStep) { p.vx = tvx; p.vy = tvy; }
          else { p.vx += (dvx / dvLen) * maxStep; p.vy += (dvy / dvLen) * maxStep; }
          if (!this.lockedTarget) p.aimAngle = Math.atan2(mv.dy, mv.dx);
        } else {
          const spd = Math.hypot(p.vx, p.vy);
          const brake = (c.playerSpeed / Math.max(0.01, c.friction)) * dt;
          if (spd <= brake) { p.vx = 0; p.vy = 0; }
          else { const k = (spd - brake) / spd; p.vx *= k; p.vy *= k; }
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        const spd = Math.hypot(p.vx, p.vy);
        if (spd > 32) {
          p.walkTime += dt * (spd / c.playerSpeed);
          p.dustTimer -= dt;
          if (p.dustTimer <= 0) {
            p.dustTimer = 0.11;
            this._spawnFootDust(p.x, p.y + 12);
          }
        }
      }

      const normVx = Math.max(-1, Math.min(1, p.vx / c.playerSpeed));
      const targetLean = normVx * ((c.maxRunTiltDeg * Math.PI) / 180);
      p.leanAngle += (targetLean - p.leanAngle) * Math.min(1, dt * 15);

      this._resolveObstacleSliding(p, p.hitboxRadius, true);
    }

    _resolveObstacleSliding(ent, radius, projectVelocity) {
      // Trượt mượt qua 6 trụ đá / tàn tích cổ (Smooth Obstacle Sliding!)
      for (const obs of this.obstacles) {
        const dx = ent.x - obs.x;
        const dy = ent.y - obs.y;
        const dist = Math.hypot(dx, dy);
        const minD = obs.r + radius;
        if (dist < minD) {
          const nx = dist > 0.001 ? dx / dist : 1;
          const ny = dist > 0.001 ? dy / dist : 0;
          ent.x = obs.x + nx * minD;
          ent.y = obs.y + ny * minD;
          if (projectVelocity) {
            const vn = ent.vx * nx + ent.vy * ny;
            if (vn < 0) { ent.vx -= vn * nx; ent.vy -= vn * ny; }
          }
        }
      }

      // Kẹp gọn trong biên rừng 2400×1600
      const m = this.cfg.worldMargin + radius;
      if (ent.x < m) { ent.x = m; if (projectVelocity && ent.vx < 0) ent.vx = 0; }
      if (ent.x > this.worldW - m) { ent.x = this.worldW - m; if (projectVelocity && ent.vx > 0) ent.vx = 0; }
      if (ent.y < m) { ent.y = m; if (projectVelocity && ent.vy < 0) ent.vy = 0; }
      if (ent.y > this.worldH - m) { ent.y = this.worldH - m; if (projectVelocity && ent.vy > 0) ent.vy = 0; }
    }

    _stepChests(dt) {
      const p = this.player;
      let nearestOpen = null;
      let nearestD = Infinity;

      for (const ch of this.chests) {
        if (ch.state !== 'CLOSED') continue;
        if (ch.puzzle) {
          for (const g of ch.puzzle.gems) {
            if (g.wrongFlash > 0) g.wrongFlash = Math.max(0, g.wrongFlash - dt);
          }
        }
        const d = Math.hypot(p.x - ch.x, (p.y - ch.y) / 0.8);
        if (d <= ch.radius && d < nearestD) {
          nearestD = d;
          nearestOpen = ch;
        }
      }

      if (nearestOpen !== this.activeChest) {
        this.lockedChestGem = null;
        this.activeChest = nearestOpen;
        if (nearestOpen && !nearestOpen.puzzle) {
          nearestOpen.puzzle = this.wordStore.pickChestPuzzle(this.combatPool, this._collectUsedFirstLetters(null).set);
        }
      }
    }

    _stepSlimes(dt) {
      const p = this.player;
      const c = this.cfg;

      for (let i = this.slimes.length - 1; i >= 0; i--) {
        const s = this.slimes[i];
        if (!s.alive) { this.slimes.splice(i, 1); continue; }

        if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
        if (s.hitBounce > 0) s.hitBounce = Math.max(0, s.hitBounce - dt * 8.5);
        if (s.wrongFlash > 0) s.wrongFlash = Math.max(0, s.wrongFlash - dt);
        if (s.slowTimer > 0) s.slowTimer = Math.max(0, s.slowTimer - dt);

        if (Math.hypot(s.vx, s.vy) > 1) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vx *= Math.pow(0.012, dt);
          s.vy *= Math.pow(0.012, dt);
        }

        // Slime Vua gọi thêm Slime nhỏ tràn vào hỗ trợ định kỳ
        if (s.isKing) {
          s.summonCd -= dt;
          if (s.summonCd <= 0 && this.slimes.length < c.maxActiveOnMap) {
            s.summonCd = 6.5;
            this._spawnSlimeFromMapEdge('normal', false);
            this._addPopup(s.x, s.y - s.radius - 26, '👑 Slime Vua gọi đàn!', '#ffd43b', false);
          }
        }

        const offscreenRush = !this._isInViewport(s) ? 1.65 : 1.0;
        const speedMult = (s.slowTimer > 0 ? 0.62 : 1.0) * (s.weakened ? 0.72 : 1.0) * offscreenRush;
        const dx = p.x - s.x;
        const dy = p.y - s.y;
        const dist = Math.hypot(dx, dy) || 1;

        if (s.state === 'WINDUP') {
          s.stateTimer -= dt;
          if (s.telegraph) s.telegraph.remaining = Math.max(0, s.stateTimer);
          if (s.stateTimer <= 0) {
            const tg = s.telegraph;
            s.telegraph = null;
            s.state = 'MOVE';
            s.attackCd = c.slimeAttackCd;
            if (tg) {
              s.x = tg.x;
              s.y = tg.y;
              s.hitBounce = 0.8;
              this.shockwaves.push({ x: tg.x, y: tg.y, startR: 8, maxR: tg.radius, color: s.isKing ? '#ff7b54' : '#6ce89a', life: 0.25, maxLife: 0.25 });
              const pd = Math.hypot(p.x - tg.x, (p.y - tg.y) / 0.78);
              if (pd <= tg.radius + p.hitboxRadius - 4) {
                this._damagePlayer(s);
              }
            }
          }
        } else {
          if (dist > 50) {
            s.x += (dx / dist) * s.speed * speedMult * dt;
            s.y += (dy / dist) * s.speed * speedMult * dt;
          }

          const sepR = c.slimeSeparationRadius || 68;
          const sepForce = c.slimeSeparationForce || 140;
          for (const o of this.slimes) {
            if (o === s || !o.alive) continue;
            const sdx = s.x - o.x, sdy = s.y - o.y;
            const sd = Math.hypot(sdx, sdy);
            const minD = Math.max(sepR, s.radius + o.radius + 24);
            if (sd < minD) {
              const nx = sd > 0.01 ? sdx / sd : Math.cos(s.seed * 6.28);
              const ny = sd > 0.01 ? sdy / sd : Math.sin(s.seed * 6.28);
              const strength = (minD - sd) / minD;
              s.x += nx * sepForce * strength * dt;
              s.y += ny * sepForce * strength * dt;
            }
          }

          s.attackCd -= dt * speedMult;
          if (s.attackCd <= 0 && dist <= c.slimeAttackRange + s.radius) {
            s.state = 'WINDUP';
            const dur = s.isKing ? 0.75 : c.slimeWindupSec;
            s.stateTimer = dur;
            s.telegraph = {
              x: p.x,
              y: p.y,
              radius: s.isKing ? 98 : s.isBig ? c.slimeJumpRadius + 12 : c.slimeJumpRadius,
              duration: dur,
              remaining: dur,
            };
          }
        }

        this._resolveObstacleSliding(s, s.radius, false);
      }
    }

    _stepFloorSpawner(dt) {
      const c = this.cfg;
      if (this.runMode === 'practice') {
        const practiceMaxActive = Math.min(10, c.maxActiveOnMap);
        if (this.slimes.length < practiceMaxActive) {
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            const burst = (this.slimes.length <= 2) ? 2 : 1;
            for (let b = 0; b < burst && this.slimes.length < practiceMaxActive; b++) {
              this._spawnSlimeFromMapEdge('normal', false);
              this.floorSpawnedCount += 1;
            }
            this.spawnTimer = 1.35 + Math.random() * 0.6;
          }
        }
        return;
      }

      // Wave Director 3 Pha cho chế độ Leo Tầng
      const wd = this._getWaveDirectorState();
      this.wavePhase = wd.phase;

      // Vừa bước vào Pha 3 (70%): thông báo cao trào + triệu hồi Slime Vua ở Tầng Boss
      if (wd.phase === 3 && !this.surgeAnnounced && this.pendingSpawns > 0) {
        this.surgeAnnounced = true;
        this.waveBanner = {
          text: this.kingPendingOnFloor ? '👑 SLIME VUA & ĐỢT QUÁI TRÀN TỚI!' : '🔥 ĐỢT QUÁI TRÀN TỚI!',
          timer: 1.5,
          duration: 1.5,
        };
        this.audio.playCardPick();
        this.spawnTimer = Math.min(this.spawnTimer, 0.25);

        if (this.kingPendingOnFloor && this.pendingSpawns > 0) {
          this._spawnSlimeFromMapEdge('king', false);
          this.kingPendingOnFloor = false;
          this.pendingSpawns -= 1;
          this.floorSpawnedCount += 1;
          this.spawnSector = (this.spawnSector + 3) % 8;
        }
      }

      // Chống trống sân: nếu người chơi gõ quá nhanh hết quái sống -> gọi đợt mới sau 0.35s
      if (this.slimes.length === 0 && this.pendingSpawns > 0) {
        this.spawnTimer = Math.min(this.spawnTimer, c.emptyArenaRespawnDelay || 0.35);
      }

      if (this.pendingSpawns > 0 && this.slimes.length < wd.currentCap) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const room = Math.min(wd.burstMax, wd.currentCap - this.slimes.length, this.pendingSpawns);
          for (let b = 0; b < room; b++) {
            const kind = (wd.bigChance > 0 && Math.random() < wd.bigChance) ? 'big' : 'normal';
            const forceUnlearned = this.floor >= 3 && this.floorSpawnedCount === 2 && this.combatPool && this.combatPool.unlearnedWall.length > 0;
            this._spawnSlimeFromMapEdge(kind, forceUnlearned);
            this.pendingSpawns -= 1;
            this.floorSpawnedCount += 1;
            this.spawnSector = (this.spawnSector + 3) % 8;
          }
          this.spawnTimer = Math.max(c.spawnIntervalPeak || 0.9, wd.interval * (0.88 + Math.random() * 0.24));
        }
      }

      // Hạ hết toàn bộ Slime của tầng -> tạm nghỉ 0.55s rồi mở Chọn 3 Thẻ!
      if (this.pendingSpawns === 0 && this.slimes.length === 0) {
        this.floorClearDelay += dt;
        if (this.floorClearDelay >= 0.55) {
          this._openCardDraft();
        }
      }
    }

    _damagePlayer(attacker) {
      const p = this.player;
      if (p.invulnTimer > 0) return;

      if (attacker && attacker.word && !attacker.word.learned) {
        this.unlearnedBlockerLesson = attacker.word.lesson;
      }

      // Nếu có lớp Khiên Chắn Đòn -> đỡ trọn 1 đòn miễn phí!
      if (p.shield > 0) {
        p.shield -= 1;
        p.invulnTimer = 0.65;
        this.audio.playShieldBlock();
        this.shockwaves.push({ x: p.x, y: p.y, startR: 12, maxR: 72, color: '#38d9a9', life: 0.28, maxLife: 0.28 });
        this._addPopup(p.x, p.y - 34, '🛡️ Chắn Đòn!', '#38d9a9', true);
        this._syncHud(false);
        return;
      }

      const dmg = attacker
        ? (attacker.isKing ? (this.cfg.kingSlimeDamage || 34) : attacker.isBig ? (this.cfg.bigSlimeDamage || 26) : (this.cfg.slimeDamage || 18))
        : (this.cfg.slimeDamage || 18);

      p.hp = Math.max(0, p.hp - dmg);
      p.invulnTimer = this.cfg.playerInvulnHit;
      p.hitFlash = 0.18;
      this.combo = 0;
      this.audio.playPlayerHit();
      this._triggerShake(10, 0.22);
      this._spawnBurst(p.x, p.y, '#e8594f', 10);
      this._addPopup(p.x, p.y - 30, `-${dmg}`, '#ff7a6b', true);
      this._syncHud(false);
      if (p.hp <= 0) {
        this._endRun();
      }
    }

    _stepBoltsAndFx(dt) {
      const c = this.cfg;
      const p = this.player;
      const pushMult = 1 + this.cardCount('rune_push') * 0.75;
      const hasFrost = this.hasCard('frost_bolts');

      for (const b of this.bolts) {
        if (!b.active) continue;
        const tgt = b.target;
        if (!tgt || !tgt.alive) { b.active = false; continue; }
        const dx = tgt.x - b.x, dy = tgt.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < 24) {
          const kx = tgt.x - p.x, ky = tgt.y - p.y;
          const kl = Math.hypot(kx, ky) || 1;
          const basePush = tgt.isKing ? c.knockbackPx * 0.35 : tgt.isBig ? c.knockbackPx * 0.65 : c.knockbackPx;
          tgt.x += (kx / kl) * basePush * pushMult;
          tgt.y += (ky / kl) * basePush * pushMult;
          this._resolveObstacleSliding(tgt, tgt.radius, false);

          tgt.hitFlash = Math.max(tgt.hitFlash, c.hitFlashMs / 1000);
          tgt.hitBounce = 1.0;
          if (hasFrost) tgt.slowTimer = Math.max(tgt.slowTimer, 1.45);
          this._spawnBurst(b.x, b.y, hasFrost ? '#76deff' : b.color, 5);
          b.active = false;
          continue;
        }
        b.vx = (dx / d) * c.boltSpeed;
        b.vy = (dy / d) * c.boltSpeed;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }

      const damp = Math.pow(0.07, dt);
      for (const pt of this.particles) {
        if (!pt.active) continue;
        pt.life -= dt;
        if (pt.life <= 0) { pt.active = false; continue; }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= damp;
        pt.vy *= damp;
      }

      const decay = (arr) => {
        for (let i = arr.length - 1; i >= 0; i--) {
          arr[i].life -= dt;
          if (arr[i].life <= 0) arr.splice(i, 1);
        }
      };
      decay(this.arcs);
      decay(this.shockwaves);
      decay(this.afterimages);
      for (let i = this.popups.length - 1; i >= 0; i--) {
        this.popups[i].life -= dt;
        this.popups[i].y -= 32 * dt;
        if (this.popups[i].life <= 0) this.popups.splice(i, 1);
      }
    }

    // =========================================================================
    // HIỆU ỨNG HẠT & TIA SÉT
    // =========================================================================
    _spawnRuneBolt(target, charIdx) {
      const b = this._acquire(this.bolts);
      const ang = Math.atan2(target.y - this.player.y, target.x - this.player.x);
      b.x = this.player.x + Math.cos(ang) * 18;
      b.y = this.player.y + Math.sin(ang) * 18 - 6;
      b.vx = Math.cos(ang) * this.cfg.boltSpeed;
      b.vy = Math.sin(ang) * this.cfg.boltSpeed;
      b.target = target;
      b.color = this.hasCard('frost_bolts') ? '#76deff' : (charIdx % 2 === 0 ? '#ffd43b' : '#38d9a9');
    }

    _spawnArc(ax, ay, bx, by, color) {
      const pts = [{ x: ax, y: ay }];
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      for (let i = 1; i < 6; i++) {
        const u = i / 6;
        const jit = (Math.random() - 0.5) * 28;
        pts.push({ x: ax + dx * u + nx * jit, y: ay + dy * u + ny * jit });
      }
      pts.push({ x: bx, y: by });
      this.arcs.push({ pts, color, life: 0.2, maxLife: 0.2 });
    }

    _spawnLightningFinisher(x1, y1, x2, y2) {
      this._spawnArc(x1, y1, x2, y2, '#ffd43b');
      this._spawnArc(x2 + (Math.random() - 0.5) * 26, y2 - 175, x2, y2, '#38d9a9');
    }

    _spawnWordShatter(fx, fy, tx, ty) {
      for (let i = 0; i < 8; i++) {
        const pt = this._acquire(this.particles);
        const ox = fx + (Math.random() - 0.5) * 52;
        const oy = fy + (Math.random() - 0.5) * 12;
        const dx = tx - ox, dy = ty - oy;
        const d = Math.hypot(dx, dy) || 1;
        const spd = 210 + Math.random() * 140;
        pt.x = ox; pt.y = oy;
        pt.vx = (dx / d) * spd + (Math.random() - 0.5) * 45;
        pt.vy = (dy / d) * spd + (Math.random() - 0.5) * 35;
        pt.size = 2.6 + Math.random() * 2.2;
        pt.color = i % 2 === 0 ? '#ffd43b' : '#38d9a9';
        pt.maxLife = 0.28 + Math.random() * 0.12;
        pt.life = pt.maxLife;
      }
    }

    _spawnBurst(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const pt = this._acquire(this.particles);
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 200;
        pt.x = x; pt.y = y;
        pt.vx = Math.cos(a) * spd; pt.vy = Math.sin(a) * spd;
        pt.size = 2.6 + Math.random() * 3.4;
        pt.color = color;
        pt.maxLife = 0.28 + Math.random() * 0.22;
        pt.life = pt.maxLife;
      }
    }

    _spawnFootDust(x, y) {
      const pt = this._acquire(this.particles);
      pt.x = x + (Math.random() - 0.5) * 10;
      pt.y = y + (Math.random() - 0.5) * 4;
      pt.vx = (Math.random() - 0.5) * 28;
      pt.vy = -10 - Math.random() * 16;
      pt.size = 2.1 + Math.random() * 1.4;
      pt.color = '#9ca38f';
      pt.maxLife = 0.24;
      pt.life = 0.24;
    }

    _addPopup(x, y, text, color, big) {
      this.popups.push({ x, y, text, color, big: Boolean(big), life: 0.95, maxLife: 0.95 });
    }

    _triggerShake(amp, dur) {
      this.shakeAmp = Math.max(this.shakeAmp, amp);
      this.shakeTimer = Math.max(this.shakeTimer, dur);
    }

    _syncHud(popCombo) {
      const remainingSlimes = this.slimes.length + this.pendingSpawns;
      const cdMax = this.player.dashCdMax || this.cfg.dashCooldown;
      this.ui.updateHud({
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        shield: this.player.shield,
        dashReadyRatio: 1 - this.player.dashCd / Math.max(0.1, cdMax),
        floor: this.floor,
        remainingSlimes,
        isPractice: this.runMode === 'practice',
        kills: this.totalKills,
        practiceWordCount: this.practiceWords.length,
        combo: this.combo,
        popCombo: Boolean(popCombo),
        cards: this.cardOrder.map((id) => {
          const def = this.cfg.UPGRADE_CARDS.find((c) => c.id === id);
          return { id, icon: def.icon, name: def.name, desc: def.desc, count: this.cards[id] };
        }),
      });
    }
  }

  global.ArenaGame = ArenaGame;
})(window);
