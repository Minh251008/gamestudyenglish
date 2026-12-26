/* ============================================================================
   PHÒNG LUYỆN NGHE RIÊNG (`src/listeningRoom.js`)
   Tách độc lập khỏi Bài Tập 3 Cấp để dễ mở rộng sau (nghe câu, hội thoại,
   file âm thanh thật...).

   Cách thêm chế độ nghe mới sau này:
   1) Khai báo thêm 1 mục trong `LISTENING_MODES` bên dưới (id, icon, name, ...).
   2) Thêm cấu hình số câu / thời gian / lượt nghe trong `config.js -> listening.modes`.
   3) Thêm nhánh dựng câu hỏi trong `_buildQuestions(modeId, pool)` và render nếu là dạng mới.
   ============================================================================ */
(function (global) {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D'];

  const LISTENING_MODES = [
    {
      id: 'listen_mcq',
      icon: '🔊',
      name: 'Nghe Chọn Từ',
      summary: 'Nghe phát âm và chọn đúng từ & nghĩa tiếng Việt trong 4 đáp án.',
      goal: 'Nghe lại thoải mái · Phù hợp luyện phản xạ nhận diện âm',
      defaultCount: 8,
      defaultTimerSec: 35,
      defaultMaxReplays: 99,
      questionTypes: ['listen_mcq'],
    },
    {
      id: 'listen_type',
      icon: '🎧',
      name: 'Nghe Chép Từ',
      summary: 'Nghe phát âm và tự gõ lại đúng chính tả (chống lỗi Unikey, có nút Gợi ý từng chữ).',
      goal: 'Giới hạn 3 lượt nghe lại · Rèn nhớ mặt chữ qua tai nghe',
      defaultCount: 8,
      defaultTimerSec: 30,
      defaultMaxReplays: 3,
      questionTypes: ['listen_type'],
    },
    {
      id: 'listen_mix',
      icon: '⚡',
      name: 'Nghe Tổng Hợp',
      summary: 'Trộn ngẫu nhiên câu Nghe Chọn Từ và Nghe Chép Từ trong cùng một phiên luyện.',
      goal: '2 lượt nghe lại cho câu chép · Phù hợp ôn luyện toàn diện',
      defaultCount: 10,
      defaultTimerSec: 30,
      defaultMaxReplays: 2,
      questionTypes: ['listen_mcq', 'listen_type'],
    },
  ];

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function formatMMSS(totalSec) {
    const s = Math.max(0, Math.floor(totalSec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function highlightWordInSentence(sentence, wordEn) {
    const s = String(sentence || '');
    if (!s || !wordEn) return esc(s);
    const escaped = wordEn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('(\\b' + escaped + '\\b)', 'gi');
    return esc(s).replace(re, '<mark class="ff-mark">$1</mark>');
  }

  function formatHintPattern(en, revealCount) {
    const chars = [];
    for (let i = 0; i < en.length; i++) {
      chars.push(i < revealCount ? en[i] : '•');
    }
    return chars.join(' ');
  }

  class ArenaListeningRoom {
    constructor(opts) {
      this.hostEl = opts.hostEl;
      this.wordStore = opts.wordStore;
      this.audio = opts.audio;
      this.cfg = (opts.wordStore && opts.wordStore.cfg) || global.ArenaConfig || {};
      this.onCloseToHome = opts.onCloseToHome;

      const lCfg = this.cfg.listening || {};
      this.rate = typeof lCfg.defaultRate === 'number' ? lCfg.defaultRate : 1.0;
      this.source = 'current'; // 'current' | 'learned' | 'review'

      this.open = false;
      this.view = 'hub'; // 'hub' | 'session' | 'result'
      this.modeId = 'listen_mcq';

      // Đồng hồ thời gian học thực tế
      this.sessionStudySec = 0;
      this.unsavedStudySec = 0;
      this.studyClockId = null;

      // Trạng thái phiên luyện nghe
      this.questions = [];
      this.qIdx = 0;
      this.correct = 0;
      this.wrongLog = [];
      this.qState = null;
      this.result = null;
      this.elapsedSec = 0;
      this.qTimeLeft = 0;
      this.qTimerId = null;

      this._onKeyDown = this._handleKeyDown.bind(this);
      global.addEventListener('keydown', this._onKeyDown);
    }

    _getListeningCfg() {
      const lCfg = this.cfg.listening || {};
      return {
        defaultRate: typeof lCfg.defaultRate === 'number' ? lCfg.defaultRate : 1.0,
        rates: Array.isArray(lCfg.rates) && lCfg.rates.length > 0
          ? lCfg.rates
          : [
              { value: 0.75, label: '0.75× Chậm' },
              { value: 1.0, label: '1.0× Chuẩn' },
              { value: 1.15, label: '1.15× Nhanh' },
            ],
        modes: lCfg.modes || {},
      };
    }

    _getModeCfg(modeId) {
      const meta = LISTENING_MODES.find((m) => m.id === modeId) || LISTENING_MODES[0];
      const override = this._getListeningCfg().modes[meta.id] || {};
      return {
        id: meta.id,
        icon: meta.icon,
        name: meta.name,
        summary: meta.summary,
        goal: meta.goal,
        questionTypes: meta.questionTypes.slice(),
        count: override.count != null ? override.count : meta.defaultCount,
        timerSec: override.timerSec != null ? override.timerSec : meta.defaultTimerSec,
        maxReplays: override.maxReplays != null ? override.maxReplays : meta.defaultMaxReplays,
      };
    }

    _getSourcePool(sourceId) {
      const ws = this.wordStore;
      if (sourceId === 'learned') return ws.getLearnedWords();
      if (sourceId === 'review') return ws.getPracticeWords(true).words;
      return ws.getLessonWords(ws.getNextLessonNumber());
    }

    _ensureValidSource() {
      if (this.source !== 'current' && this._getSourcePool(this.source).length === 0) {
        this.source = 'current';
      }
    }

    _startStudyClock() {
      this._stopStudyClock(false);
      this.studyClockId = setInterval(() => {
        if (!this.open) return;
        this.sessionStudySec += 1;
        this.unsavedStudySec += 1;
        if (this.view === 'session' && this.qState && !this.qState.locked) {
          this.elapsedSec += 1;
        }
        const clk = this.hostEl.querySelector('#lr-study-clock');
        if (clk) clk.textContent = `🕒 ${formatMMSS(this.sessionStudySec)}`;
        if (this.unsavedStudySec >= 10) {
          this.wordStore.addStudySeconds(this.unsavedStudySec);
          this.unsavedStudySec = 0;
        }
      }, 1000);
    }

    _stopStudyClock(flush) {
      if (this.studyClockId) {
        clearInterval(this.studyClockId);
        this.studyClockId = null;
      }
      if (flush && this.unsavedStudySec > 0) {
        this.wordStore.addStudySeconds(this.unsavedStudySec);
        this.unsavedStudySec = 0;
      }
    }

    _clearQuestionTimer() {
      if (this.qTimerId) {
        clearInterval(this.qTimerId);
        this.qTimerId = null;
      }
    }

    _startQuestionTimer(seconds) {
      this._clearQuestionTimer();
      this.qTimeLeft = seconds || 0;
      if (this.qTimeLeft <= 0) return;
      this.qTimerId = setInterval(() => {
        if (!this.open || this.view !== 'session' || !this.qState || this.qState.locked) {
          this._clearQuestionTimer();
          return;
        }
        this.qTimeLeft = Math.max(0, this.qTimeLeft - 1);
        const badge = this.hostEl.querySelector('#lr-q-timer');
        if (badge) {
          badge.textContent = `⏱ ${formatMMSS(this.qTimeLeft)}`;
          badge.classList.toggle('urgent', this.qTimeLeft <= 10);
        }
        if (this.qTimeLeft <= 0) {
          this._clearQuestionTimer();
          this._finalizeQuestion(false, '(Hết giờ)', true);
        }
      }, 1000);
    }

    openHub() {
      if (this.audio && this.audio.unlock) this.audio.unlock();
      this._clearQuestionTimer();
      this.open = true;
      this.view = 'hub';
      this.sessionStudySec = 0;
      this.unsavedStudySec = 0;
      this.result = null;
      this._ensureValidSource();
      this._startStudyClock();
      this._render();
      this.hostEl.classList.remove('hidden');
    }

    close() {
      this.open = false;
      this._clearQuestionTimer();
      this._stopStudyClock(true);
      if (this.audio && this.audio.tts) this.audio.tts.stop();
      this.hostEl.classList.add('hidden');
      this.hostEl.innerHTML = '';
    }

    _speakAtRate(text) {
      if (!this.audio || !text) return;
      this.audio.speakWord(text, { rate: this.rate });
    }

    _setSource(sourceId) {
      if (sourceId !== 'current' && this._getSourcePool(sourceId).length === 0) return;
      this.source = sourceId;
      this._render();
    }

    _setRate(val) {
      if (typeof val !== 'number' || Number.isNaN(val)) return;
      this.rate = val;
      this._render();
    }

    _buildQuestions(modeId, pool) {
      const mCfg = this._getModeCfg(modeId);
      const count = mCfg.count;
      const types = mCfg.questionTypes;
      const allWords = this.wordStore.words || [];

      const deck = [];
      while (deck.length < count) {
        const batch = shuffle(pool);
        for (let i = 0; i < batch.length && deck.length < count; i++) {
          deck.push(batch[i]);
        }
      }

      const getDistractors = (word, needed) => {
        const preferred = pool.filter((o) => o.id !== word.id && o.vi !== word.vi);
        const picked = shuffle(preferred).slice(0, needed);
        if (picked.length < needed) {
          const usedIds = new Set([word.id, ...picked.map((x) => x.id)]);
          const usedVi = new Set([word.vi, ...picked.map((x) => x.vi)]);
          const extras = shuffle(allWords.filter((o) => !usedIds.has(o.id) && !usedVi.has(o.vi)));
          for (const ex of extras) {
            if (picked.length >= needed) break;
            picked.push(ex);
          }
        }
        return picked;
      };

      const modePlan = [];
      if (types.length === 1) {
        for (let i = 0; i < count; i++) modePlan.push(types[0]);
      } else {
        for (let i = 0; i < count; i++) modePlan.push(types[i % types.length]);
        // Trộn đều nhưng tránh lặp quá 2 lần cùng dạng liên tiếp
        for (let attempt = 0; attempt < 16; attempt++) {
          const cand = shuffle(modePlan);
          let bad = false;
          for (let i = 2; i < cand.length; i++) {
            if (cand[i] === cand[i - 1] && cand[i] === cand[i - 2]) { bad = true; break; }
          }
          if (!bad) { modePlan.splice(0, modePlan.length, ...cand); break; }
        }
      }

      return modePlan.map((qType, i) => {
        const w = deck[i];
        const baseExpl = `“${w.en}” (${w.pos}) = ${w.viFull || w.vi}.${w.sentenceEn ? ` Ví dụ: ${w.sentenceEn}` : ''}`;

        if (qType === 'listen_mcq') {
          const dists = getDistractors(w, 3);
          const choices = shuffle([
            { label: `${w.en} — ${w.vi}`, isCorrect: true },
            ...dists.map((d) => ({ label: `${d.en} — ${d.vi}`, isCorrect: false })),
          ]);
          return {
            type: 'listen_mcq',
            modeLabel: '🔊 Nghe Chọn Từ',
            timerSec: mCfg.timerSec,
            maxReplays: 99,
            word: w,
            choices,
            correctText: `${w.en} (${w.vi})`,
            explanation: baseExpl,
          };
        }

        // 'listen_type'
        return {
          type: 'listen_type',
          modeLabel: '🎧 Nghe Chép Từ',
          timerSec: mCfg.timerSec,
          maxReplays: mCfg.maxReplays,
          word: w,
          correctText: `${w.en} (${w.vi})`,
          explanation: baseExpl,
        };
      });
    }

    _startMode(modeId) {
      if (this.audio && this.audio.unlock) this.audio.unlock();
      this._ensureValidSource();
      const pool = this._getSourcePool(this.source);
      if (pool.length === 0) return;

      this._clearQuestionTimer();
      this.modeId = modeId;
      this.questions = this._buildQuestions(modeId, pool);
      this.qIdx = 0;
      this.correct = 0;
      this.wrongLog = [];
      this.elapsedSec = 0;
      this.result = null;
      this.view = 'session';
      this._prepareQuestion();
      this._render();
    }

    _prepareQuestion() {
      this._clearQuestionTimer();
      const q = this.questions[this.qIdx];
      if (!q) return;
      this.qState = {
        locked: false,
        picked: -1,
        wasCorrect: null,
        timedOut: false,
        typedBuf: '',
        hintCount: 0,
        wrongShake: false,
        replaysLeft: q.maxReplays != null ? q.maxReplays : 99,
      };
      this._startQuestionTimer(q.timerSec || 0);
      this._speakAtRate(q.word.en);
    }

    _replayAudio() {
      const q = this.questions[this.qIdx];
      const qs = this.qState;
      if (!q || !qs || !q.word) return;
      if (q.type === 'listen_type' && !qs.locked) {
        if (qs.replaysLeft <= 0) return;
        qs.replaysLeft -= 1;
        this._speakAtRate(q.word.en);
        this._render();
        return;
      }
      this._speakAtRate(q.word.en);
    }

    _triggerHint() {
      const q = this.questions[this.qIdx];
      const qs = this.qState;
      if (!q || !qs || qs.locked || q.type !== 'listen_type') return;
      const cap = Math.max(1, q.word.en.length - 1);
      if (qs.hintCount >= cap) return;
      qs.hintCount += 1;
      qs.wrongShake = false;
      this.audio.playHintChime();
      this._render();
    }

    _answerChoice(idx) {
      const q = this.questions[this.qIdx];
      const qs = this.qState;
      if (!q || !qs || qs.locked || q.type !== 'listen_mcq') return;
      const ch = q.choices[idx];
      if (!ch) return;
      qs.picked = idx;
      this._finalizeQuestion(Boolean(ch.isCorrect), ch.label, false);
    }

    _submitTyping() {
      const q = this.questions[this.qIdx];
      const qs = this.qState;
      if (!q || !qs || qs.locked || q.type !== 'listen_type') return;
      const attempt = qs.typedBuf.trim().toLowerCase();
      if (!attempt) return;
      this._finalizeQuestion(attempt === q.word.en, attempt, false);
    }

    _finalizeQuestion(isCorrect, userAnswer, timedOut) {
      const q = this.questions[this.qIdx];
      const qs = this.qState;
      if (!q || !qs || qs.locked) return;

      this._clearQuestionTimer();
      qs.locked = true;
      qs.wasCorrect = isCorrect;
      qs.timedOut = Boolean(timedOut);

      if (isCorrect) {
        this.correct += 1;
        this.audio.playWordFinisher(true);
      } else {
        qs.wrongShake = true;
        this.audio.playWrongKey();
        this.wrongLog.push({
          num: this.qIdx + 1,
          modeLabel: q.modeLabel,
          userAnswer: userAnswer || '(Chưa trả lời)',
          correctText: q.correctText,
          explanation: q.explanation,
          word: q.word,
        });
      }
      this._speakAtRate(q.word.en);
      this._render();
    }

    _nextQuestion() {
      const qs = this.qState;
      if (!qs || !qs.locked) return;
      this.qIdx += 1;
      if (this.qIdx >= this.questions.length) {
        this._finishSession();
        return;
      }
      this._prepareQuestion();
      this._render();
    }

    _finishSession() {
      this._clearQuestionTimer();
      this.wordStore.addStudySeconds(this.unsavedStudySec);
      this.unsavedStudySec = 0;

      const total = this.questions.length;
      const pct = Math.round((this.correct / Math.max(1, total)) * 100);
      if (pct >= 70) this.audio.playChestReward();
      else this.audio.playRoundEnd();

      this.result = {
        modeId: this.modeId,
        correct: this.correct,
        wrong: total - this.correct,
        total,
        pct,
        elapsedSec: this.elapsedSec,
        wrongLog: this.wrongLog.slice(),
      };
      this.view = 'result';
      this._render();
    }

    // =========================================================================
    // XỬ LÝ PHÍM (`event.code` — CHỐNG UNIKEY 100%)
    // =========================================================================
    _handleKeyDown(e) {
      if (!this.open) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const code = e.code || '';

      if (code === 'Escape') {
        e.preventDefault();
        this.close();
        if (this.onCloseToHome) this.onCloseToHome();
        return;
      }

      if (this.view === 'session') {
        this._handleSessionKey(e, code);
        return;
      }

      if (this.view === 'result' && code === 'Enter' && !e.repeat) {
        e.preventDefault();
        this._startMode(this.modeId);
      }
    }

    _handleSessionKey(e, code) {
      const q = this.questions[this.qIdx];
      const qs = this.qState;
      if (!q || !qs) return;

      if (code === 'Tab') {
        e.preventDefault();
        this._replayAudio();
        return;
      }

      if (qs.locked) {
        if (code === 'Enter' && !e.repeat) {
          e.preventDefault();
          this._nextQuestion();
        }
        return;
      }

      if (q.type === 'listen_mcq' && !e.repeat) {
        const idxMap = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3 };
        if (code in idxMap) {
          e.preventDefault();
          this._answerChoice(idxMap[code]);
        }
        return;
      }

      if (q.type === 'listen_type') {
        if (code === 'Backspace') {
          e.preventDefault();
          if (qs.typedBuf.length > 0) {
            qs.typedBuf = qs.typedBuf.slice(0, -1);
            this._render();
          }
          return;
        }
        if (code === 'Enter' && !e.repeat) {
          e.preventDefault();
          this._submitTyping();
          return;
        }
        if (code === 'Space') {
          e.preventDefault();
          return;
        }
        if (!e.repeat && code.length === 4 && code.startsWith('Key')) {
          e.preventDefault();
          e.stopPropagation();
          if (qs.typedBuf.length < 18) {
            qs.typedBuf += code.charAt(3).toLowerCase();
            this.audio.playKeyHit(qs.typedBuf.length - 1, 1);
            this._render();
          }
        }
      }
    }

    // =========================================================================
    // RENDER GIAO DIỆN PHÒNG LUYỆN NGHE
    // =========================================================================
    _renderHeader() {
      const clockPill = `<span id="lr-study-clock" class="ff-clock-pill" title="Thời gian luyện nghe phiên hiện tại">🕒 ${formatMMSS(this.sessionStudySec)}</span>`;
      const sfxMuted = Boolean(this.audio && this.audio.sfxMuted);
      const bellBtn = `<button type="button" id="lr-sfx-toggle" class="sr-close-btn ff-bell-btn${sfxMuted ? ' muted' : ''}" title="${sfxMuted ? 'Bật âm báo đúng/sai' : 'Tắt âm báo đúng/sai'}">${sfxMuted ? '🔕' : '🔔'}</button>`;

      return `
        <div class="sr-head">
          <span class="sr-kicker">🎧 PHÒNG LUYỆN NGHE</span>
          <div class="sr-head-right">
            ${clockPill}
            ${bellBtn}
            <button type="button" id="lr-close" class="sr-close-btn">Thoát</button>
          </div>
        </div>
      `;
    }

    _renderHubBody() {
      const nextLesson = this.wordStore.getNextLessonNumber();
      const currentCnt = this._getSourcePool('current').length;
      const learnedCnt = this._getSourcePool('learned').length;
      const reviewCnt = this._getSourcePool('review').length;
      const rates = this._getListeningCfg().rates;

      const sourcePills = [
        { id: 'current', label: `Bài ${nextLesson} đang học (${currentCnt} từ)`, disabled: currentCnt === 0 },
        { id: 'learned', label: `Từ đã thuộc (${learnedCnt} từ)`, disabled: learnedCnt === 0 },
        { id: 'review', label: `Ôn tập & Từ yếu (${reviewCnt} từ)`, disabled: reviewCnt === 0 },
      ].map((s) => `
        <button type="button" class="lr-pill-btn${this.source === s.id ? ' active' : ''}" data-lr-src="${s.id}" ${s.disabled ? 'disabled' : ''}>
          ${esc(s.label)}
        </button>
      `).join('');

      const rateBtns = rates.map((r) => `
        <button type="button" class="lr-pill-btn${Math.abs(this.rate - r.value) < 0.01 ? ' active' : ''}" data-lr-rate="${r.value}">
          ${esc(r.label)}
        </button>
      `).join('');

      const modeCards = LISTENING_MODES.map((m) => {
        const mc = this._getModeCfg(m.id);
        return `
          <button type="button" class="ff-tier-card" data-lr-mode="${esc(mc.id)}">
            <div class="ff-tier-top">
              <span class="ff-tier-stars">${mc.icon}</span>
              <span class="ff-tier-name">${esc(mc.name)}</span>
              <span class="ff-tier-count">${mc.count} câu</span>
            </div>
            <div class="ff-tier-sum">${esc(mc.summary)}</div>
            <div class="ff-tier-goal">${esc(mc.goal)}</div>
          </button>
        `;
      }).join('');

      return `
        <div class="lr-section">
          <div class="lr-section-label">Nguồn từ luyện nghe</div>
          <div class="lr-pill-row">${sourcePills}</div>
        </div>
        <div class="lr-section">
          <div class="lr-section-label">Tốc độ đọc</div>
          <div class="lr-rate-row">
            <div class="lr-pill-row">${rateBtns}</div>
            <button type="button" id="lr-sample-btn" class="sr-spk-btn sm">🔊 Nghe thử</button>
          </div>
        </div>
        <div class="ff-tier-list">${modeCards}</div>
      `;
    }

    _renderSessionBody() {
      const q = this.questions[this.qIdx];
      const qs = this.qState;
      const mCfg = this._getModeCfg(this.modeId);
      if (!q || !qs) return '';

      const pct = Math.round(((this.qIdx + (qs.locked ? 1 : 0)) / Math.max(1, this.questions.length)) * 100);
      const timerHtml = q.timerSec > 0
        ? `<span id="lr-q-timer" class="ff-q-timer${this.qTimeLeft <= 10 ? ' urgent' : ''}">⏱ ${formatMMSS(this.qTimeLeft)}</span>`
        : `<span class="ff-q-timer inf">∞ Không tính giờ</span>`;

      const header = `
        <div class="ff-subbar">
          <div class="ff-prog-wrap">
            <div class="ff-prog-txt">
              <b>${mCfg.icon} ${esc(mCfg.name)}</b> · CÂU ${this.qIdx + 1}/${this.questions.length} · Đúng ${this.correct}
            </div>
            <div class="ff-prog-track"><div class="ff-prog-fill" style="width:${pct}%"></div></div>
          </div>
          <div class="ff-ex-badges">
            <span class="ff-mode-pill">${esc(q.modeLabel)}</span>
            ${timerHtml}
          </div>
        </div>
      `;

      let qBody = '';
      if (q.type === 'listen_mcq') {
        qBody = `
          <div class="ff-ex-card">
            <div class="ff-listen-icon">🔊</div>
            <div class="ff-tf-meaning">Nghe phát âm và chọn đúng từ bạn vừa nghe</div>
            <button type="button" id="lr-spk" class="btn-secondary ff-listen-btn">🔊 Nghe lại phát âm (Tab)</button>
          </div>
          <div class="sr-mcq-grid">
            ${q.choices.map((c, i) => {
              let cls = 'sr-mcq-btn';
              if (qs.locked) {
                if (c.isCorrect) cls += ' right';
                else if (i === qs.picked) cls += ' wrong';
              }
              return `<button type="button" class="${cls}" data-lr-choice="${i}" ${qs.locked ? 'disabled' : ''}>
                <kbd>${LETTERS[i]}</kbd><span>${esc(c.label)}</span>
              </button>`;
            }).join('')}
          </div>
          ${!qs.locked ? '<div class="sr-sub-note">Chọn đáp án hoặc bấm phím 1–4 / A–D</div>' : ''}
        `;
      } else {
        const replayLabel = qs.locked
          ? '🔊 Nghe lại (Tab)'
          : qs.replaysLeft > 0
            ? `🔊 Nghe lại (còn ${qs.replaysLeft} lượt · Tab)`
            : '🔇 Đã hết lượt nghe lại';
        const hintStrip = !qs.locked && qs.hintCount > 0
          ? `<div class="ff-hint-strip">
              <span class="ff-hint-dots">${esc(formatHintPattern(q.word.en, qs.hintCount))}</span>
              <span class="ff-hint-len">${q.word.en.length} chữ cái</span>
            </div>`
          : '';
        const hintLabel = qs.hintCount === 0 ? '💡 Gợi ý' : '💡 Thêm một chữ';
        const hintDisabled = qs.hintCount >= Math.max(1, q.word.en.length - 1);

        qBody = `
          <div class="ff-ex-card">
            <div class="ff-listen-icon">🎧</div>
            <div class="ff-tf-meaning">Nghe phát âm và gõ lại đúng từ tiếng Anh</div>
            <button type="button" id="lr-spk" class="btn-secondary ff-listen-btn" ${!qs.locked && qs.replaysLeft <= 0 ? 'disabled' : ''}>${replayLabel}</button>
          </div>
          ${hintStrip}
          <div class="ff-input-box${qs.wrongShake ? ' shake' : ''}${qs.locked ? (qs.wasCorrect ? ' ok' : ' err') : ''}">
            <span class="ff-typed">${esc(qs.typedBuf)}</span>${qs.locked ? '' : '<span class="ff-caret"></span>'}
            ${qs.typedBuf.length === 0 && !qs.locked ? '<span class="ff-placeholder">Gõ từ tiếng Anh rồi nhấn Enter...</span>' : ''}
          </div>
          ${!qs.locked ? `
            <div class="ff-input-actions">
              <button type="button" id="lr-submit" class="ff-btn-check">Kiểm tra (Enter)</button>
              <button type="button" id="lr-hint" class="ff-btn-util" ${hintDisabled ? 'disabled' : ''}>${hintLabel}</button>
            </div>
          ` : ''}
        `;
      }

      let explainBox = '';
      if (qs.locked) {
        const isOk = qs.wasCorrect;
        const headText = isOk
          ? '✓ Chính xác!'
          : qs.timedOut
            ? `⏱ Hết giờ! Đáp án đúng: ${q.correctText}`
            : `✕ Chưa đúng! Đáp án đúng: ${q.correctText}`;
        const nextLabel = this.qIdx + 1 >= this.questions.length
          ? 'Xem kết quả → (Enter)'
          : 'Câu tiếp theo → (Enter)';
        const inDeck = this.wordStore.isInReviewDeck(q.word.id);

        explainBox = `
          <div class="ff-explain-box ${isOk ? 'ok' : 'err'}">
            <div class="ff-explain-head-row">
              <div class="ff-explain-head">${esc(headText)}</div>
              <div class="ff-wrong-q-actions">
                <button type="button" id="lr-toggle-review" class="ff-pin-btn sm${inDeck ? ' pinned' : ''}">${inDeck ? '✓ Trong Ôn tập' : '📌 + Ôn tập'}</button>
                <button type="button" id="lr-expl-spk" class="sr-spk-btn sm">🔊 Nghe từ</button>
                ${q.word.sentenceEn ? '<button type="button" id="lr-expl-sent" class="sr-spk-btn sm">🔊 Nghe câu</button>' : ''}
              </div>
            </div>
            <div class="ff-explain-body">
              <b>${esc(q.word.en)}</b>${q.word.ipa ? ` <span>${esc(q.word.ipa)}</span>` : ''} (${esc(q.word.pos)}) = ${esc(q.word.viFull || q.word.vi)}.
              ${q.word.sentenceEn ? `<br/>Ví dụ: “${highlightWordInSentence(q.word.sentenceEn, q.word.en)}”` : ''}
            </div>
          </div>
          <div class="ff-next-row">
            <button type="button" id="lr-next" class="btn-primary ff-next-btn">${nextLabel}</button>
          </div>
        `;
      }

      return `${header}${qBody}${explainBox}`;
    }

    _renderResultBody() {
      const r = this.result;
      if (!r) return '';
      const mCfg = this._getModeCfg(r.modeId);

      const unpinnedWrongIds = [];
      const seen = new Set();
      for (const item of r.wrongLog) {
        if (item.word && item.word.id && !seen.has(item.word.id)) {
          seen.add(item.word.id);
          if (!this.wordStore.isInReviewDeck(item.word.id)) unpinnedWrongIds.push(item.word.id);
        }
      }

      const wrongListHtml = r.wrongLog.length > 0
        ? `<div class="ff-wrong-review">
            <div class="ff-wrong-head-row">
              <div class="ff-wrong-title">Xem lại ${r.wrongLog.length} câu chưa đúng</div>
              ${unpinnedWrongIds.length > 0
                ? `<button type="button" id="lr-add-all-wrong" class="ff-pin-btn sm">📌 Cho toàn bộ câu sai vào Ôn tập (${unpinnedWrongIds.length})</button>`
                : `<span class="ff-all-pinned-note">✓ Đã có trong Ôn tập</span>`}
            </div>
            ${r.wrongLog.map((item, wi) => {
              const inDeck = item.word && this.wordStore.isInReviewDeck(item.word.id);
              const pinBtn = item.word
                ? `<button type="button" class="ff-pin-btn sm${inDeck ? ' pinned' : ''}" data-lr-wtoggle="${esc(item.word.id)}">${inDeck ? '✓ Trong Ôn tập' : '📌 + Ôn tập'}</button>`
                : '';
              return `
                <div class="ff-wrong-item">
                  <div class="ff-wrong-q-row">
                    <div class="ff-wrong-q"><b>Câu ${item.num}</b> · ${esc(item.modeLabel)}</div>
                    <div class="ff-wrong-q-actions">
                      ${pinBtn}
                      ${item.word ? `<button type="button" class="sr-spk-btn sm" data-lr-wspk="${wi}">🔊 Nghe</button>` : ''}
                    </div>
                  </div>
                  <div class="ff-wrong-meta">
                    <span class="bad">Bạn chọn: ${esc(item.userAnswer)}</span>
                    <span class="good">Đáp án: ${esc(item.correctText)}</span>
                  </div>
                  <div class="ff-wrong-expl">${esc(item.explanation)}</div>
                </div>
              `;
            }).join('')}
          </div>`
        : `<div class="ff-perfect-note">✨ Nghe chuẩn 100%! Hãy thử tăng tốc độ đọc hoặc chuyển sang chế độ khác.</div>`;

      return `
        <div class="ff-result-box">
          <div class="sr-stars">${r.pct >= 90 ? '🏆' : r.pct >= 70 ? '🎧' : '📖'}</div>
          <h2 class="sr-done-title">Hoàn Tất ${esc(mCfg.name)}!</h2>
          <div class="ff-res-metrics">
            <div><strong>${r.correct}/${r.total}</strong><span>Câu đúng (${r.pct}%)</span></div>
            <div><strong>${r.wrong}</strong><span>Câu sai</span></div>
            <div><strong>${formatMMSS(r.elapsedSec)}</strong><span>Thời gian</span></div>
          </div>
          ${wrongListHtml}
          <div class="sr-done-actions">
            <button type="button" id="lr-retry" class="btn-primary">↺ Luyện lại (Enter)</button>
            <button type="button" id="lr-back-hub" class="btn-secondary">🎧 Chọn chế độ nghe khác</button>
            <button type="button" id="lr-go-home" class="btn-ghost">Về màn hình chính</button>
          </div>
        </div>
      `;
    }

    _render() {
      let body = '';
      if (this.view === 'hub') body = this._renderHubBody();
      else if (this.view === 'session') body = this._renderSessionBody();
      else if (this.view === 'result') body = this._renderResultBody();

      this.hostEl.innerHTML = `
        <div class="pill sr-card ff-shell">
          ${this._renderHeader()}
          ${body}
        </div>
      `;

      this._bindDomEvents();
    }

    _bindDomEvents() {
      const q = (sel) => this.hostEl.querySelector(sel);

      const bellBtn = q('#lr-sfx-toggle');
      if (bellBtn && this.audio && typeof this.audio.toggleSfxMute === 'function') {
        bellBtn.addEventListener('click', () => {
          this.audio.toggleSfxMute();
          bellBtn.blur();
          this._render();
        });
      }

      const closeBtn = q('#lr-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => {
          this.close();
          if (this.onCloseToHome) this.onCloseToHome();
        });
      }

      // --- Hub ---
      this.hostEl.querySelectorAll('[data-lr-src]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._setSource(btn.dataset.lrSrc);
        });
      });

      this.hostEl.querySelectorAll('[data-lr-rate]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._setRate(parseFloat(btn.dataset.lrRate));
        });
      });

      const sampleBtn = q('#lr-sample-btn');
      if (sampleBtn) {
        sampleBtn.addEventListener('click', () => {
          sampleBtn.blur();
          const pool = this._getSourcePool(this.source);
          const sampleWord = pool[0] ? pool[0].en : 'Hello, welcome back';
          this._speakAtRate(sampleWord);
        });
      }

      this.hostEl.querySelectorAll('[data-lr-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._startMode(btn.dataset.lrMode);
        });
      });

      // --- Session ---
      const spk = q('#lr-spk');
      if (spk) spk.addEventListener('click', () => { spk.blur(); this._replayAudio(); });

      this.hostEl.querySelectorAll('[data-lr-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._answerChoice(parseInt(btn.dataset.lrChoice, 10));
        });
      });

      const submitBtn = q('#lr-submit');
      if (submitBtn) submitBtn.addEventListener('click', () => { submitBtn.blur(); this._submitTyping(); });

      const hintBtn = q('#lr-hint');
      if (hintBtn) hintBtn.addEventListener('click', () => { hintBtn.blur(); this._triggerHint(); });

      const toggleRev = q('#lr-toggle-review');
      if (toggleRev && this.questions[this.qIdx]) {
        toggleRev.addEventListener('click', () => {
          toggleRev.blur();
          this.wordStore.toggleReviewDeck(this.questions[this.qIdx].word.id);
          this.audio.playCardPick();
          this._render();
        });
      }

      const explSpk = q('#lr-expl-spk');
      if (explSpk && this.questions[this.qIdx]) {
        explSpk.addEventListener('click', () => {
          explSpk.blur();
          this._speakAtRate(this.questions[this.qIdx].word.en);
        });
      }

      const explSent = q('#lr-expl-sent');
      if (explSent && this.questions[this.qIdx] && this.questions[this.qIdx].word.sentenceEn) {
        explSent.addEventListener('click', () => {
          explSent.blur();
          this._speakAtRate(this.questions[this.qIdx].word.sentenceEn);
        });
      }

      const nextBtn = q('#lr-next');
      if (nextBtn) nextBtn.addEventListener('click', () => { nextBtn.blur(); this._nextQuestion(); });

      // --- Result ---
      this.hostEl.querySelectorAll('[data-lr-wspk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.dataset.lrWspk, 10);
          const item = this.result && this.result.wrongLog && this.result.wrongLog[idx];
          if (item && item.word) this._speakAtRate(item.word.en);
          btn.blur();
        });
      });

      this.hostEl.querySelectorAll('[data-lr-wtoggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this.wordStore.toggleReviewDeck(btn.dataset.lrWtoggle);
          this.audio.playCardPick();
          this._render();
        });
      });

      const addAllWrongBtn = q('#lr-add-all-wrong');
      if (addAllWrongBtn && this.result && Array.isArray(this.result.wrongLog)) {
        addAllWrongBtn.addEventListener('click', () => {
          addAllWrongBtn.blur();
          const ids = this.result.wrongLog.map((item) => item.word && item.word.id).filter(Boolean);
          this.wordStore.addToReviewDeck(ids);
          this.audio.playCardPick();
          this._render();
        });
      }

      const retryBtn = q('#lr-retry');
      if (retryBtn) retryBtn.addEventListener('click', () => { retryBtn.blur(); this._startMode(this.modeId); });

      const backHubBtn = q('#lr-back-hub');
      if (backHubBtn) {
        backHubBtn.addEventListener('click', () => {
          this._clearQuestionTimer();
          this._ensureValidSource();
          this.view = 'hub';
          this._render();
        });
      }

      const goHomeBtn = q('#lr-go-home');
      if (goHomeBtn) {
        goHomeBtn.addEventListener('click', () => {
          this.close();
          if (this.onCloseToHome) this.onCloseToHome();
        });
      }
    }
  }

  ArenaListeningRoom.LISTENING_MODES = LISTENING_MODES;
  global.ArenaListeningRoom = ArenaListeningRoom;
})(window);
