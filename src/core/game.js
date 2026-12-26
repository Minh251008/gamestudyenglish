/* ============================================================================
   VÒNG LẶP 60FPS — BẢN ĐỒ RỘNG 2400×1600, LEO TẦNG 49 TẦNG (A1–C2), RƯƠNG & 3 THẺ
   - Giữ nguyên 100% cảm giác đánh mượt: event.code (chống Unikey), Space+WASD
     (70ms ân hạn), Shift Smart Auto-Evade, đẩy lùi từng chữ, Hitstop, Shake
   - Tích hợp sạch toàn bộ module Cửa 1:
       + layoutLoader (DEFAULT_LAYOUT tức thì + async loadLayout)
       + InputController (zero-conflict keyboard)
       + wordStore (49 tầng getFloorMeta + getWordForSpawn)
       + slimeSystem (rollSlimeTier, handleSlimeHint, handleWrongFirstChar)
       + eventBus (SLIME_SHELL_CRACKED, WORD_MARKED_WEAK, FLOOR_CLEARED)
       + skinRegistry (async manifest loader)
   ============================================================================ */
import {
  ArenaConfig,
  BASE_ROOM_ENEMIES,
  ENEMIES_PER_FLOOR_STEP,
  MAX_ROOM_ENEMIES,
  MAX_CONCURRENT_EARLY,
  MAX_CONCURRENT_LATE,
  MAX_BATS_ON_SCREEN,
  MAX_MAGES_ON_SCREEN,
  MAX_WOLVES_ON_SCREEN,
  SPAWN_DELAY_OPENING,
  SPAWN_DELAY_REFILL_MIN,
  SPAWN_DELAY_REFILL_MAX,
  SPAWN_DELAY_EMPTY,
  SOFT_SEPARATION_RADIUS,
  SOFT_SEPARATION_FORCE,
  FLOOR_TRANSITION_SEC,
  FLOOR_CLEAR_HEAL_HP,
} from './config.js';
import { on, off, emit, EVENTS } from './eventBus.js';
import { ArenaAudio } from './audio.js';
import { InputController } from './input.js';
import { dictationQueue } from './dictationQueue.js';
import {
  createRunState,
  loadMetaShards,
  addMetaShards,
  recordRunVictory,
  addRunGold,
  hasRelic,
  addRelic,
  selectMapNode,
  markCurrentNodeCompleted,
  getNextSelectableNodes,
  getEquippedWeaponId,
  loadSettings,
  saveSettings,
} from './runState.js';
import { getWeapon, getWeaponPassive } from '../data/weapons.js';
import {
  createPracticeState,
  switchToPhase2,
  stepPracticeState,
  onPracticeKill,
  onPracticeHit,
  pickPracticeSourcePool,
} from './practiceDirector.js';
import {
  createShopInventory,
  buyShopRelic,
  buyShopHeal,
  rerollShop,
} from './shopSystem.js';
import { ArenaWordStore } from '../data/wordStore.js';
import { generateRunMap } from '../data/mapGenerator.js';
import { getRelic } from '../data/relics.js';
import {
  DEFAULT_LAYOUT,
  resolveLayout,
  loadLayout,
  loadRoomPack,
  pickRoomForNodeType,
  isPointInPolygon,
  clampPointToPolygon,
} from '../data/layoutLoader.js';
import { getEliteRoomProfile, rollEventScenario, resolveEventChoice } from '../rooms/specialRooms.js';
import { rollSlimeTier, handleSlimeHint, handleWrongFirstChar } from '../enemies/slimeSystem.js';
import { getArchetype } from '../enemies/enemyRegistry.js';
import { nextEnemyId } from '../enemies/enemyBase.js';
import { fireBatOrb, cleanupBat } from '../enemies/batDictation.js';
import { getClozeBannerPayload } from '../enemies/mageCloze.js';
import {
  getBossForFloor,
  getBossByNumber,
  onOrbReflected,
  cleanupBatLord,
  onPillarDestroyed,
  getBossClozeBannerPayload,
} from '../enemies/bosses/index.js';
import { ArenaRenderer } from '../visuals/renderer.js';
import { skinRegistry } from '../visuals/skinRegistry.js';

const _canvasInstances = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

export class ArenaGame {
  constructor(canvas, ui) {
    if (_canvasInstances && canvas && _canvasInstances.has(canvas)) {
      const prev = _canvasInstances.get(canvas);
      if (prev && typeof prev.destroy === 'function') prev.destroy();
    }

    this._destroyed = false;
    this._rafId = null;
    this._eventsBound = false;

    this.cfg = ArenaConfig;
    this.canvas = canvas;
    this.ui = ui;

    this.worldW = this.cfg.worldWidth;
    this.worldH = this.cfg.worldHeight;
    this.cx = this.worldW / 2;
    this.cy = this.worldH / 2;

    // Khởi tạo ngay bố cục mặc định (0 khung hình undefined trước khi fetch xong)
    const initialLayout = resolveLayout(DEFAULT_LAYOUT, this.worldW, this.worldH);
    this.roomPack = null;
    this.activeLayout = initialLayout;
    this._fallbackLayout = DEFAULT_LAYOUT;
    this.walkablePolygon = [];
    this.zones = [];
    this._combatRoomCursor = 0;
    this._roomChanged = false;
    this._pendingPlayerSpawn = null;
    this._renderDirty = true;
    this.obstacles = initialLayout.obstacles;
    this.spawnAnchors = initialLayout.spawnAnchors;
    this.chestSpot = initialLayout.chestSpot;

    this.wordStore = new ArenaWordStore(this.cfg);
    this.renderer = new ArenaRenderer(canvas, this.cfg);
    this.audio = new ArenaAudio();
    this.equippedWeaponId = getEquippedWeaponId();
    this.weaponId = this.equippedWeaponId;
    this.settings = loadSettings();
    this.screenShakeEnabled = this.settings.screenShake !== false;
    if (this.audio && typeof this.audio.applySettings === 'function') {
      this.audio.applySettings(this.settings);
    }
    this.input = null;
    this.combatPool = null;

    this.runMode = 'endless'; // 'endless' | 'practice'
    this.isPractice = false;
    this.practiceWords = [];
    this.practiceWeakWords = [];
    this.practiceOldWords = [];
    this.practiceState = null;
    this.practiceIncludeWeak = true;
    this._cleanWordStreak = 0;
    this.runLearnedMistakes = new Map();
    this.runWeakCandidates = new Map();
    this.unlearnedBlockerLesson = null;

    // Trạng thái: 'READY' | 'PLAYING' | 'CARD_PICK' | 'MAP' | 'SHOP' | 'EVENT' | 'ENDED'
    this.phase = 'READY';
    this.runState = null;
    this.goldCoins = [];
    this.activeBoss = null;
    this.anagramOrbs = [];
    this.bossPillars = [];
    this.roomClearDelay = 0;
    this.pendingPostRoomMap = false;
    this.revengeWaveActive = false;
    this.revengeWaveRewardGold = 0;
    this.revengeWaveWords = [];
    this.bossOverrideNum = null;
    this.memoryBellRemaining = 0;
    this.currentShopState = null;
    this.currentEventScenario = null;
    this.goldMultiplier = 1;
    this.eliteProfile = null;
    this.bossVictoryTimer = 0;
    this.bossVictoryActive = false;
    this.bossVictoryPullCoins = false;
    this._bossVictoryInfo = null;
    this.time = 0;
    this.floor = 1;
    this.floorMeta = this._getFloorInfo(1);
    this.floorInfo = this.floorMeta;
    this.totalKills = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.pendingSpawns = 0;
    this.floorSpawnedCount = 0;
    this.kingPendingOnFloor = false;
    this.spawnTimer = 0;
    this.floorClearDelay = 0;
    this.floorTransitionTimer = 0;
    this.floorTransitionActive = false;
    this.wasAtPeakCap = false;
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

    this.dashBufferTimer = 0;

    // Juice & Camera mượt
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.shakeAmp = 0;
    this.shakeMaxDuration = this.cfg.shakeDuration;
    this.shake = { x: 0, y: 0 };
    this.cam = { x: this.cx, y: this.cy };

    // Object Pools
    this.bolts = this._makePool(52, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, speed: 0, vfxType: 'sword', color: '#ffd43b', target: null,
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
    this.enemyProjectiles = [];
    this.hazardRings = [];
    this.sonicWaves = [];
    this.activeClozeBanner = null;
    this._lastClozeBannerKey = '';
    this.floorSeenWolf = false;
    this.floorSeenBat = false;
    this.floorSeenMage = false;

    // Lưu tham chiếu handler để gỡ sạch khi hủy / khởi tạo lại
    this._onResize = () => this._handleResize();
    this._onShellCracked = (payload) => this._handleShellCracked(payload);
    this._onWordMarkedWeak = (payload) => this._handleWordMarkedWeak(payload);
    this._onEnemyProjectileSpawn = (payload) => this._handleEnemyProjectileSpawn(payload);
    this._onHazardRingSpawn = (payload) => this._handleHazardRingSpawn(payload);
    this._onDictationSpeakStart = (payload) => this._handleDictationSpeakStart(payload);
    this._onEnemyCounterBreak = (payload) => this._handleEnemyCounterBreak(payload);
    this._onBossMinionSpawn = (payload) => this._handleBossMinionSpawn(payload);
    this._onBossAnagramOrbSpawn = (payload) => this._handleBossAnagramOrbSpawn(payload);
    this._onBossPillarSpawn = (payload) => this._handleBossPillarSpawn(payload);
    this._onBossBarBroken = (payload) => this._handleBossBarBroken(payload);
    this._onBossDefeated = (payload) => this._handleBossDefeated(payload);

    this._initPlayer();
    this._bindEventBus();
    this._bindInput();
    this._handleResize();

    // Tải bất đồng bộ gói 7 phòng A1 Meadow & manifest sprite (fallback an toàn nếu chưa có)
    loadRoomPack('./data/layouts/a1-meadow/a1_meadow_pack.json', this.worldW, this.worldH)
      .then((pack) => {
        if (this._destroyed) return;
        if (pack) {
          this.roomPack = pack;
          if (!this._roomChanged && (this.phase === 'READY' || this.phase === 'PLAYING')) {
            const prevCursor = this._combatRoomCursor;
            this._applyRoomLayout(this.activeBoss ? 'boss' : 'combat');
            if (this.phase === 'READY') this._combatRoomCursor = prevCursor;
            if (this.phase === 'PLAYING' && this.player) {
              this._resolveObstacleSliding(this.player, this.player.hitboxRadius, true);
            }
          }
          this._renderDirty = true;
          return;
        }
        return loadLayout('./data/layouts/a1_default.json', this.worldW, this.worldH)
          .then((layout) => {
            if (!layout || this._destroyed) return;
            this._fallbackLayout = layout;
            if (Array.isArray(layout.obstacles) && layout.obstacles.length > 0) {
              this.obstacles = layout.obstacles;
            }
            if (Array.isArray(layout.spawnAnchors) && layout.spawnAnchors.length > 0) {
              this.spawnAnchors = layout.spawnAnchors;
            }
            if (layout.chestSpot) {
              this.chestSpot = layout.chestSpot;
            }
            if (!this._roomChanged && (this.phase === 'READY' || this.phase === 'PLAYING')) {
              this.activeLayout = layout;
              this.walkablePolygon = Array.isArray(layout.walkablePolygon) ? layout.walkablePolygon : [];
              this.zones = Array.isArray(layout.zones) ? layout.zones : [];
              if (this.renderer && typeof this.renderer.setLayout === 'function') {
                this.renderer.setLayout(layout, this.floorMeta);
              }
            }
            this._renderDirty = true;
          });
      })
      .catch(() => {});
    skinRegistry.loadManifest('a1', './assets')
      .then(() => {
        if (this._destroyed) return;
        if (skinRegistry.getFloorTile() && this.renderer && typeof this.renderer.setLayout === 'function') {
          this.renderer.setLayout(this.activeLayout, this.floorMeta);
          this._renderDirty = true;
        }
      })
      .catch(() => {});

    if (_canvasInstances && canvas) {
      _canvasInstances.set(canvas, this);
    }

    this.lastMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._loop = this._loop.bind(this);
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      this._rafId = window.requestAnimationFrame(this._loop);
    }
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    if (this._rafId != null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this.input && typeof this.input.unbind === 'function') {
      this.input.unbind();
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
    }
    if (Array.isArray(this.slimes)) {
      for (const s of this.slimes) {
        if (s && s.species === 'bat') cleanupBat(s);
      }
    }
    if (this.audio && typeof this.audio.destroy === 'function') {
      this.audio.destroy();
    } else if (this.audio && this.audio.tts) {
      this.audio.tts.stop();
    }
    this._clearDictationAndHazards();
    this._clearBossEntities();
    this.goldCoins = [];
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this.revengeWaveActive = false;
    this.revengeWaveRewardGold = 0;
    this.revengeWaveWords = [];
    this.bossOverrideNum = null;
    this.memoryBellRemaining = 0;
    this.currentShopState = null;
    this.currentEventScenario = null;
    this.goldMultiplier = 1;
    this.eliteProfile = null;
    this.bossVictoryTimer = 0;
    this.bossVictoryActive = false;
    this.bossVictoryPullCoins = false;
    this._bossVictoryInfo = null;
    this.runState = null;
    if (this._eventsBound) {
      off('SLIME_SHELL_CRACKED', this._onShellCracked);
      off('WORD_MARKED_WEAK', this._onWordMarkedWeak);
      off(EVENTS.ENEMY_PROJECTILE_SPAWN, this._onEnemyProjectileSpawn);
      off(EVENTS.HAZARD_RING_SPAWN, this._onHazardRingSpawn);
      off(EVENTS.DICTATION_SPEAK_START, this._onDictationSpeakStart);
      off(EVENTS.ENEMY_COUNTER_BREAK, this._onEnemyCounterBreak);
      off(EVENTS.BOSS_MINION_SPAWN, this._onBossMinionSpawn);
      off(EVENTS.BOSS_ANAGRAM_ORB_SPAWN, this._onBossAnagramOrbSpawn);
      off(EVENTS.BOSS_PILLAR_SPAWN, this._onBossPillarSpawn);
      off(EVENTS.BOSS_BAR_BROKEN, this._onBossBarBroken);
      off(EVENTS.BOSS_DEFEATED, this._onBossDefeated);
      this._eventsBound = false;
    }
  }

  _clearBossEntities() {
    if (this.activeBoss && this.activeBoss.species === 'boss_bat_lord') {
      cleanupBatLord(this.activeBoss);
    }
    this.activeBoss = null;
    this.anagramOrbs = [];
    this.bossPillars = [];
  }

  _clearDictationAndHazards() {
    dictationQueue.clear();
    this.enemyProjectiles = [];
    this.hazardRings = [];
    this.sonicWaves = [];
    if (this.activeClozeBanner !== null || this._lastClozeBannerKey !== '') {
      this.activeClozeBanner = null;
      this._lastClozeBannerKey = '';
      emit(EVENTS.CLOZE_BANNER_SET, null);
    }
  }

  _bindEventBus() {
    if (this._eventsBound) return;
    this._eventsBound = true;
    on('SLIME_SHELL_CRACKED', this._onShellCracked);
    on('WORD_MARKED_WEAK', this._onWordMarkedWeak);
    on(EVENTS.ENEMY_PROJECTILE_SPAWN, this._onEnemyProjectileSpawn);
    on(EVENTS.HAZARD_RING_SPAWN, this._onHazardRingSpawn);
    on(EVENTS.DICTATION_SPEAK_START, this._onDictationSpeakStart);
    on(EVENTS.ENEMY_COUNTER_BREAK, this._onEnemyCounterBreak);
    on(EVENTS.BOSS_MINION_SPAWN, this._onBossMinionSpawn);
    on(EVENTS.BOSS_ANAGRAM_ORB_SPAWN, this._onBossAnagramOrbSpawn);
    on(EVENTS.BOSS_PILLAR_SPAWN, this._onBossPillarSpawn);
    on(EVENTS.BOSS_BAR_BROKEN, this._onBossBarBroken);
    on(EVENTS.BOSS_DEFEATED, this._onBossDefeated);
  }

  _handleEnemyProjectileSpawn(p) {
    if (this._destroyed || this.phase !== 'PLAYING' || !p) return;
    this.enemyProjectiles.push({
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      radius: p.radius || 9,
      ownerId: p.ownerId,
      color: p.color || '#6ce8ff',
      life: 6.0,
    });
  }

  _handleHazardRingSpawn(r) {
    if (this._destroyed || this.phase !== 'PLAYING' || !r) return;
    const delay = r.delay || 1.35;
    this.hazardRings.push({
      x: r.x,
      y: r.y,
      radius: r.radius || 62,
      delay,
      remaining: delay,
      ownerId: r.ownerId,
    });
  }

  _handleDictationSpeakStart(e) {
    if (this._destroyed || this.phase !== 'PLAYING' || !e) return;
    this.sonicWaves.push({
      x: e.x,
      y: e.y,
      enemyId: e.enemyId,
      radius: 18,
      maxR: 118,
      life: 0.72,
      maxLife: 0.72,
    });
  }

  _handleEnemyCounterBreak(e) {
    if (this._destroyed || this.phase === 'ENDED' || !e) return;
    const cx = Number.isFinite(e.x) ? e.x : this.player.x;
    const cy = Number.isFinite(e.y) ? e.y : this.player.y;
    const radius = e.radius || 160;

    for (const other of this.slimes) {
      if (!other || !other.alive) continue;
      if (other.id === e.enemyId) continue;
      if (Math.hypot(other.x - cx, other.y - cy) <= radius) {
        other.stunTimer = Math.max(other.stunTimer || 0, 1.35);
        other.dashLine = null;
        if (other.species === 'slime' && other.state === 'WINDUP') {
          other.state = 'MOVE';
          other.telegraph = null;
        }
        other.hitFlash = 0.14;
      }
    }

    this.shockwaves.push({
      x: cx,
      y: cy,
      startR: 14,
      maxR: radius,
      color: '#ffd43b',
      life: 0.36,
      maxLife: 0.36,
    });
    this._spawnBurst(cx, cy, '#ffd43b', 16);
    this._spawnBurst(cx, cy, '#6ce8ff', 10);
    this._triggerShake(9, 0.2);
    this.audio.playWordFinisher(true);
    this._addPopup(cx, cy - 34, '⚡ PHÁ ĐÒN!', '#ffd43b', true);
  }

  _handleShellCracked(payload) {
    if (this._destroyed || this.phase === 'ENDED') return;
    const slime = payload && payload.enemy ? payload.enemy : null;
    if (!slime || !slime.alive || !this.slimes.includes(slime)) return;
    const w = (payload && payload.word) || slime.word;

    if (w && w.en) {
      this.audio.speakWord(w.en);
    }
    this.audio.playHintChime();
    this._spawnBurst(slime.x, slime.y, '#ffd43b', 10);
    this._spawnBurst(slime.x, slime.y, '#ffffff', 9);
    this.shockwaves.push({
      x: slime.x,
      y: slime.y,
      startR: Math.max(8, slime.radius * 0.5),
      maxR: slime.radius + 46,
      color: '#ffd43b',
      life: 0.26,
      maxLife: 0.26,
    });
    this._addPopup(slime.x, slime.y + slime.radius + 28, '💥 Nứt vỏ! Hé gợi ý', '#ffd43b', true);
  }

  _getArchetypeForEntity(ent) {
    if (!ent) return getArchetype('slime');
    const sp = ent.species || 'slime';
    if (sp === 'boss_king_slime') return getBossByNumber(1);
    if (sp === 'boss_bat_lord') return getBossByNumber(2);
    if (sp === 'boss_arch_mage') return getBossByNumber(3);
    return getArchetype(sp);
  }

  _spawnGoldCoin(x, y, value, spread) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (spread != null ? spread : 120) * (0.45 + Math.random() * 0.65);
    const val = Math.max(1, Math.round(Number(value) || 8));
    this.goldCoins.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      value: val,
      size: val >= 14 ? 9 : 7,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  _playCoinChime() {
    if (this.audio && typeof this.audio._tone === 'function') {
      this.audio._tone(987.77, 0.08, 'sine', 0.085, 1318.5);
    } else if (this.audio && typeof this.audio.playHintChime === 'function') {
      this.audio.playHintChime();
    }
  }

  _triggerRelicChainLightning(origin) {
    if (!this.runState || !hasRelic(this.runState, 'chain_lightning')) return;
    const ox = origin ? origin.x : this.player.x;
    const oy = origin ? origin.y : this.player.y;
    const candidates = [];
    for (const s of this.slimes) {
      if (!s.alive || s === origin) continue;
      const d = Math.hypot(s.x - ox, s.y - oy);
      candidates.push({ enemy: s, dist: d });
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const hits = candidates.slice(0, 2);
    for (const h of hits) {
      const target = h.enemy;
      if (target.isBoss) {
        target.stunTimer = Math.max(target.stunTimer || 0, 0.35);
        target.hitFlash = Math.max(target.hitFlash || 0, 0.12);
        target.hitBounce = Math.max(target.hitBounce || 0, 0.65);
      } else {
        target.stunTimer = Math.max(target.stunTimer || 0, 0.5);
        target.hitFlash = Math.max(target.hitFlash || 0, 0.12);
        target.hitBounce = Math.max(target.hitBounce || 0, 0.65);
        if (target.species === 'slime' && target.state === 'WINDUP') {
          target.state = 'MOVE';
          target.telegraph = null;
        }
      }
      this._spawnArc(ox, oy - 6, target.x, target.y - 6, '#76deff');
      this._spawnBurst(target.x, target.y, '#76deff', 6);
    }
  }

  _pickBossWord(requireCloze) {
    const firstStats = this._collectUsedFirstLetters(null);
    const raw = this.wordStore.getWordForSpawn(
      this.floorMeta,
      firstStats.set,
      'green',
      requireCloze ? { requireCloze: true } : null
    );
    return this._normalizeWordForSlime(raw);
  }

  _buildBossContext() {
    const c = this.cfg;
    return {
      player: this.player,
      obstacles: this.obstacles,
      worldW: this.worldW,
      worldH: this.worldH,
      worldMargin: c.worldMargin,
      audio: this.audio,
      livingMinionCount: this.slimes.filter((s) => s.alive && s.isMinion).length,
      onPlayerHit: (atk) => this._damagePlayer(atk),
      onSlamImpact: (x, y, radius) => {
        this.shockwaves.push({
          x,
          y,
          startR: 12,
          maxR: radius || 130,
          color: '#ff7b54',
          life: 0.34,
          maxLife: 0.34,
        });
        this._spawnBurst(x, y, '#ff7b54', 14);
        this._triggerShake(8, 0.18);
      },
      pickDictationWord: () => this._pickBossWord(false),
      pickOrbWord: () => this._pickBossWord(false),
      pickWord: () => this._pickBossWord(false),
    };
  }

  _handleBossMinionSpawn(e) {
    if (this._destroyed || this.phase !== 'PLAYING' || !e || this.bossVictoryActive) return;
    const livingMinions = this.slimes.filter((s) => s.alive && s.isMinion).length;
    const allowed = Math.max(0, Math.min(Number(e.count) || 1, 2 - livingMinions));
    if (allowed <= 0) return;

    const c = this.cfg;
    const bx = Number.isFinite(e.x) ? e.x : this.cx;
    const by = Number.isFinite(e.y) ? e.y : this.cy;
    for (let i = 0; i < allowed; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sx = Math.max(c.worldMargin + 30, Math.min(this.worldW - c.worldMargin - 30, bx + Math.cos(ang) * 78));
      const sy = Math.max(c.worldMargin + 30, Math.min(this.worldH - c.worldMargin - 30, by + Math.sin(ang) * 78));
      const firstStats = this._collectUsedFirstLetters(null);
      const raw = this.wordStore.getWordForSpawn(this.floorMeta, firstStats.set, 'green');
      const word = this._normalizeWordForSlime(raw);
      const baseSpeed = c.slimeSpeedBase + (this.floor - 1) * c.slimeSpeedPerFloor;
      this.slimes.push({
        id: nextEnemyId('slime_minion'),
        species: 'slime',
        skinKey: 'slime_green',
        slimeTier: 'green',
        isMinion: true,
        shellCracked: false,
        wrongFirstCharCount: 0,
        x: sx,
        y: sy,
        vx: Math.cos(ang) * 110,
        vy: Math.sin(ang) * 110,
        baseRadius: 18,
        baseSpeed,
        radius: 18,
        isKing: false,
        isBig: false,
        maxWords: 1,
        wordsLeft: 1,
        speed: baseSpeed * 0.95,
        alive: true,
        weakened: false,
        seed: Math.random() * 10,
        word,
        typedIdx: 0,
        hadMistake: false,
        usedTab: false,
        markedWeakInWord: false,
        wrongStreakAtChar: 0,
        hitFlash: 0,
        hitBounce: 0,
        wrongFlash: 0,
        slowTimer: 0,
        state: 'MOVE',
        stateTimer: 0,
        attackCd: 1.4 + Math.random() * 0.8,
        summonCd: 99,
        telegraph: null,
      });
      this._spawnBurst(sx, sy, '#7ef2a6', 7);
    }
  }

  _handleBossAnagramOrbSpawn(e) {
    if (this._destroyed || this.phase !== 'PLAYING' || !e || this.bossVictoryActive) return;
    if (!e.word || !e.word.en) return;
    const ox = Number.isFinite(e.x) ? e.x : this.cx;
    const oy = Number.isFinite(e.y) ? e.y : this.cy;
    const speed = Number.isFinite(e.speed) ? e.speed : 145;
    const dx = this.player.x - ox;
    const dy = this.player.y - oy;
    const len = Math.hypot(dx, dy) || 1;
    const word = this._normalizeWordForSlime(e.word);
    this.anagramOrbs.push({
      id: nextEnemyId('orb'),
      x: ox,
      y: oy,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      speed,
      radius: 22,
      word,
      scrambledLetters: Array.isArray(e.scrambledLetters) ? e.scrambledLetters.slice() : [],
      typedIdx: 0,
      alive: true,
      reflected: false,
      markedWeakInWord: false,
      bossId: e.bossId,
      wrongFlash: 0,
      hitFlash: 0,
      hitBounce: 0,
      isAnagramOrb: true,
    });
    this._spawnBurst(ox, oy, '#ff9f43', 7);
  }

  _handleBossPillarSpawn(e) {
    if (this._destroyed || this.phase !== 'PLAYING' || !e || this.bossVictoryActive) return;
    const positions = Array.isArray(e.positions) ? e.positions : [];
    const c = this.cfg;
    for (const pos of positions) {
      if (!pos) continue;
      const firstStats = this._collectUsedFirstLetters(null);
      const raw = this.wordStore.getWordForSpawn(this.floorMeta, firstStats.set, 'orange');
      const word = this._normalizeWordForSlime(raw);
      const px = Math.max(c.worldMargin + 40, Math.min(this.worldW - c.worldMargin - 40, pos.x));
      const py = Math.max(c.worldMargin + 40, Math.min(this.worldH - c.worldMargin - 40, pos.y));
      this.bossPillars.push({
        id: nextEnemyId('pillar'),
        side: pos.side || 'left',
        x: px,
        y: py,
        radius: 28,
        word,
        slimeTier: 'orange',
        typedIdx: 0,
        alive: true,
        markedWeakInWord: false,
        bossId: e.bossId,
        wrongFlash: 0,
        hitFlash: 0,
        hitBounce: 0,
        isPillar: true,
      });
      this.shockwaves.push({ x: px, y: py, startR: 8, maxR: 62, color: '#a78bfa', life: 0.3, maxLife: 0.3 });
      this._spawnBurst(px, py, '#a78bfa', 10);
    }
    this._addPopup(this.cx, this.cy - 180, '🛡️ Boss dựng 2 Trụ Cổ Ngữ! Phá trụ để tấn công!', '#a78bfa', true);
    this._syncClozeBanner();
  }

  _handleBossBarBroken(e) {
    if (this._destroyed || this.phase === 'ENDED') return;
    const bx = e && Number.isFinite(e.x) ? e.x : (this.activeBoss ? this.activeBoss.x : this.cx);
    const by = e && Number.isFinite(e.y) ? e.y : (this.activeBoss ? this.activeBoss.y : this.cy);
    for (let i = 0; i < 5; i++) {
      this._spawnGoldCoin(bx, by, 10, 155);
    }
    this.shockwaves.push({ x: bx, y: by, startR: 16, maxR: 155, color: '#ffd43b', life: 0.4, maxLife: 0.4 });
    this._spawnBurst(bx, by, '#ffd43b', 18);
    this._spawnBurst(bx, by, '#ff7b54', 12);
    this._triggerShake(11, 0.28);
    this.audio.playWordFinisher(true);
    this._addPopup(bx, by - 58, '💥 VỠ THANH MÁU BOSS!', '#ffd43b', true);
  }

  _handleBossDefeated(e) {
    if (this._destroyed || this.phase === 'ENDED' || this.bossVictoryActive) return;
    this.bossVictoryActive = true;
    this.bossVictoryTimer = 1.6;
    this.bossVictoryPullCoins = true;

    addMetaShards(15);
    const totalShards = loadMetaShards();
    if (this.runState) {
      this.runState.shards = totalShards;
    }

    const floorGate = (this.wordStore && typeof this.wordStore.getFloorMasteryProgress === 'function')
      ? this.wordStore.getFloorMasteryProgress(this.floor)
      : null;
    const isBossTest = this.bossOverrideNum != null;
    const allowUnlockNext = !isBossTest && Boolean(!floorGate || floorGate.unlocked);
    if (!isBossTest) {
      recordRunVictory(this.floor, allowUnlockNext);
    }

    const bx = e && Number.isFinite(e.x) ? e.x : (this.activeBoss ? this.activeBoss.x : this.cx);
    const by = e && Number.isFinite(e.y) ? e.y : (this.activeBoss ? this.activeBoss.y : this.cy);
    const fi = this.floorMeta || this._getFloorInfo(this.floor);
    const bossLabel = (e && e.bossNameVi) || (this.activeBoss && this.activeBoss.bossNameVi) || 'BOSS';

    this._bossVictoryInfo = {
      bossNameVi: bossLabel,
      cefr: fi.cefr,
      floor: this.floor,
      floorInCefr: fi.floorInCefr,
      totalFloorsInCefr: fi.totalFloorsInCefr,
      shardsEarned: 15,
      totalShards,
      isBossTest,
      bossTestNum: this.bossOverrideNum,
      floorGate,
      allowUnlockNext,
    };

    if (this.activeBoss) {
      if (this.activeBoss.species === 'boss_bat_lord') {
        cleanupBatLord(this.activeBoss);
      }
      this.activeBoss.alive = false;
    }
    this.slimes = [];
    this.anagramOrbs = [];
    this.bossPillars = [];
    this.lockedTarget = null;
    this._clearDictationAndHazards();

    this.shockwaves.push({ x: bx, y: by, startR: 20, maxR: 220, color: '#ffd43b', life: 0.55, maxLife: 0.55 });
    this._spawnBurst(bx, by, '#ffd43b', 28);
    this._spawnBurst(bx, by, '#38d9a9', 20);
    this._triggerShake(14, 0.35);
    this.audio.playChestReward();

    this.waveBanner = {
      text: `👑 ĐÃ HẠ ${bossLabel}! +15 Tinh Thạch 💎`,
      timer: 1.6,
      duration: 1.6,
      kind: 'clear',
    };
    this._syncHud(false);
  }

  _handleWordMarkedWeak(payload) {
    if (this._destroyed || this.phase === 'ENDED') return;
    const word = payload && payload.word ? payload.word : null;
    const enemy = payload && payload.enemy ? payload.enemy : null;
    if (enemy && !this.slimes.includes(enemy)) return;
    if (!word || !word.id) return;

    if (enemy) enemy.markedWeakInWord = true;
    this.wordStore.markWeak(word.id, 1);
    this._recordWeakCandidate(word, 1);
    this._recordRunLearnedMistake(word);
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

  _getFloorInfo(globalFloor) {
    const f = Math.max(1, globalFloor || 1);
    if (this.wordStore && typeof this.wordStore.getFloorMeta === 'function') {
      return this.wordStore.getFloorMeta(f);
    }
    if (this.wordStore && typeof this.wordStore.getFloorInfo === 'function') {
      return this.wordStore.getFloorInfo(f);
    }
    return this.cfg.getFloorInfo(f);
  }

  _getStrictPeakCap() {
    return this.floor <= 2 ? MAX_CONCURRENT_EARLY : MAX_CONCURRENT_LATE;
  }

  _getFloorProgress() {
    return this.totalFloorEnemies > 0
      ? Math.min(1, this.killedInFloor / this.totalFloorEnemies)
      : 0;
  }

  _normalizeWordForSlime(word) {
    if (!word || typeof word.en !== 'string') return word;
    const len = word.en.length;

    if (!Array.isArray(word.visible)) {
      const visArr = new Array(len).fill(false);
      if (word.visible && typeof word.visible === 'object') {
        for (let i = 0; i < len; i++) visArr[i] = Boolean(word.visible[i]);
      }
      word.visible = visArr;
    }

    if (!Array.isArray(word.tabRevealed)) {
      const tabArr = new Array(len).fill(false);
      if (word.tabRevealed && typeof word.tabRevealed === 'object') {
        for (let i = 0; i < len; i++) tabArr[i] = Boolean(word.tabRevealed[i]);
      }
      word.tabRevealed = tabArr;
    }

    if (!Array.isArray(word.antiStuckRevealed)) {
      const antiArr = new Array(len).fill(false);
      if (word.antiStuckRevealed && typeof word.antiStuckRevealed === 'object') {
        for (let i = 0; i < len; i++) antiArr[i] = Boolean(word.antiStuckRevealed[i]);
      }
      word.antiStuckRevealed = antiArr;
    }

    const keenEyeActive = Boolean(this.runState && hasRelic(this.runState, 'keen_eye'));
    if (keenEyeActive && word.learned && len >= 2) {
      word.visible[len - 1] = true;
    }

    if (word.slimeTier === 'red' && keenEyeActive && len >= 1) {
      word.visible[0] = true;
    }

    return word;
  }

  hasCard(id) {
    return (this.cards[id] || 0) > 0;
  }

  cardCount(id) {
    return this.cards[id] || 0;
  }

  applySettings(settings) {
    const saved = saveSettings(settings || {});
    this.settings = saved;
    this.screenShakeEnabled = saved.screenShake !== false;
    if (this.audio && typeof this.audio.applySettings === 'function') {
      this.audio.applySettings(saved);
    }
    return saved;
  }

  _applyRoomLayout(nodeType = 'combat') {
    const cefr = (this.floorMeta && this.floorMeta.cefr) ? String(this.floorMeta.cefr).toUpperCase() : 'A1';
    const layout = (this.roomPack && (cefr === 'A1' || this.bossOverrideNum != null))
      ? pickRoomForNodeType(this.roomPack, nodeType, nodeType === 'combat' ? this._combatRoomCursor++ : 0)
      : resolveLayout(this._fallbackLayout || DEFAULT_LAYOUT, this.worldW, this.worldH);
    this.activeLayout = layout;
    this.obstacles = layout.obstacles;
    this.spawnAnchors = layout.spawnAnchors;
    this.chestSpot = layout.chestSpot;
    this.walkablePolygon = Array.isArray(layout.walkablePolygon) ? layout.walkablePolygon : [];
    this.zones = Array.isArray(layout.zones) ? layout.zones : [];
    if (this.renderer && typeof this.renderer.setLayout === 'function') {
      this.renderer.setLayout(layout, this.floorMeta);
    }
    this._renderDirty = true;
    return layout;
  }

  setEquippedWeapon(weaponId) {
    const weapon = getWeapon(weaponId);
    this.equippedWeaponId = weapon.id;
    this.weaponId = weapon.id;
    if (this.player) this.player.weaponId = weapon.id;
    if (this.runState) this.runState.weaponId = weapon.id;
    this._renderDirty = true;
    emit(EVENTS.WEAPON_EQUIPPED, { weaponId: weapon.id, weapon });
    this._syncHud(false);
    return weapon;
  }

  _getActiveWeapon() {
    return getWeapon(this.equippedWeaponId);
  }

  _getActiveWeaponPassive() {
    return getWeaponPassive(this.equippedWeaponId);
  }

  _initPlayer() {
    const c = this.cfg;
    const vr = c.playerVisualRadius;
    this.player = {
      x: this.cx,
      y: this.cy,
      vx: 0,
      vy: 0,
      weaponId: this.equippedWeaponId || 'rune_sword',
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

  startRun(floorNum = 1) {
    this._renderDirty = true;
    this._roomChanged = true;
    this.audio.unlock();
    this.audio.tts.stop();
    const targetFloor = Math.max(1, Math.floor(Number(floorNum) || 1));
    this.runMode = 'endless';
    this.isPractice = false;
    this.practiceWords = [];
    this.practiceWeakWords = [];
    this.practiceOldWords = [];
    this.practiceState = null;
    this._cleanWordStreak = 0;
    this.weaponId = this.equippedWeaponId;
    this.floor = targetFloor;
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
    this.shakeMaxDuration = this.cfg.shakeDuration;
    this.dashBufferTimer = 0;
    this.runLearnedMistakes = new Map();
    this.runWeakCandidates = new Map();
    this.unlearnedBlockerLesson = null;
    this.bossOverrideNum = null;
    this.bossVictoryActive = false;
    this.bossVictoryTimer = 0;
    this.bossVictoryPullCoins = false;
    this._bossVictoryInfo = null;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this.revengeWaveActive = false;
    this.revengeWaveRewardGold = 0;
    this.revengeWaveWords = [];
    this.currentShopState = null;
    this.currentEventScenario = null;
    this.goldCoins = [];
    this._clearBossEntities();
    this.floorMeta = this._getFloorInfo(targetFloor);
    this.floorInfo = this.floorMeta;
    this.combatPool = this.wordStore.buildCombatPool(this.floorMeta);
    this.runState = createRunState(this.floorMeta, generateRunMap());
    this.runState.weaponId = this.equippedWeaponId;
    this._clearKeys();
    this._initPlayer();
    this.player.weaponId = this.equippedWeaponId;
    const startNode = selectMapNode(this.runState, 't1_c1');
    if (this.ui && typeof this.ui.hideRunOverlays === 'function') {
      this.ui.hideRunOverlays();
    }
    if (startNode) {
      this._startRoomForNode(startNode);
    } else {
      this._startFloor(targetFloor);
    }
  }

  startBossTest(bossNum = 1) {
    this._renderDirty = true;
    this._roomChanged = true;
    this.audio.unlock();
    this.audio.tts.stop();
    const num = [1, 2, 3].includes(Number(bossNum)) ? Number(bossNum) : 1;
    this.runMode = 'endless';
    this.isPractice = false;
    this.practiceWords = [];
    this.practiceWeakWords = [];
    this.practiceOldWords = [];
    this.practiceState = null;
    this._cleanWordStreak = 0;
    this.weaponId = this.equippedWeaponId;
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
    this.shakeMaxDuration = this.cfg.shakeDuration;
    this.dashBufferTimer = 0;
    this.runLearnedMistakes = new Map();
    this.runWeakCandidates = new Map();
    this.unlearnedBlockerLesson = null;
    this.bossOverrideNum = num;
    this.bossVictoryActive = false;
    this.bossVictoryTimer = 0;
    this.bossVictoryPullCoins = false;
    this._bossVictoryInfo = null;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this.revengeWaveActive = false;
    this.revengeWaveRewardGold = 0;
    this.revengeWaveWords = [];
    this.currentShopState = null;
    this.currentEventScenario = null;
    this.goldCoins = [];
    this._clearBossEntities();
    this.floorMeta = this._getFloorInfo(1);
    this.floorInfo = this.floorMeta;
    this.combatPool = this.wordStore.buildCombatPool(this.floorMeta);
    this.runState = createRunState(this.floorMeta, generateRunMap());
    this.runState.weaponId = this.equippedWeaponId;
    this.runState.currentTier = 5;
    this.runState.roomType = 'boss';
    this._clearKeys();
    this._initPlayer();
    this.player.weaponId = this.equippedWeaponId;
    if (this.ui && typeof this.ui.hideRunOverlays === 'function') {
      this.ui.hideRunOverlays();
    }
    this._startBossRoom(num);
  }

  enterMapNode(nodeId) {
    if (!this.runState) return null;
    const node = selectMapNode(this.runState, nodeId);
    if (!node) return null;
    if (this.ui && typeof this.ui.hideRunOverlays === 'function') {
      this.ui.hideRunOverlays();
    }
    this._startRoomForNode(node);
    return node;
  }

  _startRoomForNode(node) {
    if (!node) return;
    this._roomChanged = true;
    this._pendingPlayerSpawn = null;
    this.revengeWaveActive = false;
    this.revengeWaveRewardGold = 0;
    this.revengeWaveWords = [];
    this.eliteProfile = null;
    this.goldMultiplier = 1;
    this.bossVictoryActive = false;
    this.bossVictoryTimer = 0;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this.currentShopState = null;
    this.currentEventScenario = null;

    if (node.type === 'combat') {
      this.goldMultiplier = 1;
      this.eliteProfile = null;
      const roomLayout = this._applyRoomLayout('combat');
      this._pendingPlayerSpawn = (roomLayout && roomLayout.playerSpawn) ? roomLayout.playerSpawn : null;
      this._startFloor(this.floor);
      return;
    }

    if (node.type === 'elite') {
      const baseCount = Math.min(
        MAX_ROOM_ENEMIES,
        BASE_ROOM_ENEMIES + (this.floor - 1) * ENEMIES_PER_FLOOR_STEP
      );
      this.eliteProfile = getEliteRoomProfile(baseCount);
      this.goldMultiplier = this.eliteProfile.goldMultiplier || 2;
      const roomLayout = this._applyRoomLayout('elite');
      this._pendingPlayerSpawn = (roomLayout && roomLayout.playerSpawn) ? roomLayout.playerSpawn : null;
      this._startFloor(this.floor);
      return;
    }

    if (node.type === 'event') {
      this.phase = 'EVENT';
      this._renderDirty = true;
      this._clearKeys();
      this._clearBossEntities();
      this._clearDictationAndHazards();
      this.slimes = [];
      this.goldCoins = [];
      const weakArr = this._collectWeakWordsForEvent();
      const scenario = rollEventScenario(this.wordStore, this.runState, weakArr);
      this.currentEventScenario = scenario;
      if (this.ui && typeof this.ui.showEvent === 'function') {
        this.ui.showEvent(scenario, this.runState, {
          onChoose: (idx) => {
            const res = resolveEventChoice(scenario, idx, this.runState, this.player);
            if (res && res.relic) {
              if (res.relic.id === 'arcane_shield') {
                this.player.shield = Math.max(this.player.shield, 1);
              } else if (res.relic.id === 'memory_bell') {
                this.memoryBellRemaining = 2;
                if (this.runState) this.runState.freeTabCharges = 2;
              }
              this.audio.playChestReward();
            } else if (res && res.ok && !res.startCombatWave) {
              this.audio.playCardPick();
            }
            if (res && res.startCombatWave) {
              this.revengeWaveActive = true;
              this.revengeWaveRewardGold = res.startCombatWave.rewardGold || 60;
              this.revengeWaveWords = Array.isArray(res.startCombatWave.words)
                ? res.startCombatWave.words.slice()
                : [];
              this.goldMultiplier = 1;
              this.eliteProfile = null;
              if (this.ui && typeof this.ui.hideRunOverlays === 'function') {
                this.ui.hideRunOverlays();
              }
              this._startFloor(this.floor);
              return res;
            }
            this._syncHud(false);
            return res;
          },
          onContinue: () => this._openRunMap(),
        });
      }
      this._syncHud(false);
      return;
    }

    if (node.type === 'shop') {
      this.phase = 'SHOP';
      this._renderDirty = true;
      this._clearKeys();
      this._clearBossEntities();
      this._clearDictationAndHazards();
      this.slimes = [];
      this.goldCoins = [];
      const shopState = createShopInventory(
        this.runState ? this.runState.activeRelics : [],
        this.runState ? (this.runState.shopRerollCount || 0) : 0
      );
      this.currentShopState = shopState;
      if (this.ui && typeof this.ui.showShop === 'function') {
        this.ui.showShop(shopState, this.runState, {
          player: this.player,
          isFullHp: () => this.player.hp >= this.player.maxHp,
          onBuyRelic: (relicId) => {
            const res = buyShopRelic(shopState, this.runState, relicId);
            if (res && res.ok) {
              this.audio.playCardPick();
              if (relicId === 'arcane_shield') {
                this.player.shield = Math.max(this.player.shield, 1);
              } else if (relicId === 'memory_bell') {
                this.memoryBellRemaining = 2;
                if (this.runState) this.runState.freeTabCharges = 2;
              }
            } else {
              this.audio.playWrongKey();
            }
            this._syncHud(false);
            return res;
          },
          onBuyHeal: () => {
            const res = buyShopHeal(shopState, this.runState, this.player);
            if (res && res.ok) this.audio.playChestReward();
            else this.audio.playWrongKey();
            this._syncHud(false);
            return res;
          },
          onReroll: () => {
            const res = rerollShop(shopState, this.runState);
            if (res && res.ok) this.audio.playHintChime();
            else this.audio.playWrongKey();
            this._syncHud(false);
            return res;
          },
          onContinue: () => this._openRunMap(),
        });
      }
      this._syncHud(false);
      return;
    }

    if (node.type === 'boss') {
      this._startBossRoom(this.bossOverrideNum);
      return;
    }

    this._startFloor(this.floor);
  }

  _collectWeakWordsForEvent() {
    const list = [];
    const seen = new Set();
    for (const entry of this.runWeakCandidates.values()) {
      if (entry && entry.id && !seen.has(entry.id)) {
        seen.add(entry.id);
        list.push(entry);
      }
    }
    for (const entry of this.runLearnedMistakes.values()) {
      const w = entry && entry.word;
      if (w && w.id && !seen.has(w.id)) {
        seen.add(w.id);
        list.push(w);
      }
    }
    return list;
  }

  _openRunMap() {
    this.phase = 'MAP';
    this._renderDirty = true;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this._clearKeys();
    this._clearDictationAndHazards();
    this._clearBossEntities();
    this.goldCoins = [];
    if (this.runState && getNextSelectableNodes(this.runState).length === 0) {
      this.startRun(this.floor + 1);
      return;
    }
    if (this.ui && typeof this.ui.showRunMap === 'function') {
      this.ui.showRunMap(this.runState, (nodeId) => this.enterMapNode(nodeId));
    }
    this._syncHud(false);
  }

  _applyRoomStartRelics() {
    if (this.runMode === 'practice' || !this.runState) {
      this.memoryBellRemaining = 0;
      return;
    }
    if (hasRelic(this.runState, 'arcane_shield')) {
      this.player.shield = Math.max(this.player.shield, 1);
      this._addPopup(this.player.x, this.player.y - 44, '🛡️ Khiên Phép!', '#38d9a9', false);
    }
    if (hasRelic(this.runState, 'memory_bell')) {
      this.memoryBellRemaining = 2;
      this.runState.freeTabCharges = 2;
    } else {
      this.memoryBellRemaining = 0;
      this.runState.freeTabCharges = 0;
    }
    if (hasRelic(this.runState, 'keen_eye')) {
      for (const s of this.slimes) {
        if (s.alive && (!s.species || s.species === 'slime') && s.slimeTier === 'red' && !s.shellCracked && s.word && Array.isArray(s.word.visible)) {
          s.word.visible[0] = true;
        }
      }
    }
  }

  _startBossRoom(bossNum) {
    this._roomChanged = true;
    this.floorMeta = this._getFloorInfo(this.floor);
    this.floorInfo = this.floorMeta;
    const bossLayout = this._applyRoomLayout('boss');
    this.phase = 'PLAYING';
    this.floorClearDelay = 0;
    this.floorTransitionTimer = 0;
    this.floorTransitionActive = false;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this.bossVictoryActive = false;
    this.bossVictoryTimer = 0;
    this.wasAtPeakCap = false;
    this.eliteProfile = null;
    this.revengeWaveActive = false;
    this.goldMultiplier = 1;
    this._clearKeys();

    if (this.runState) {
      this.runState.currentTier = 5;
      this.runState.roomType = 'boss';
    }

    this.combatPool = this.wordStore.buildCombatPool(this.floorMeta);

    this.player.x = this.cx;
    this.player.y = this.cy + 130;
    this._resolveObstacleSliding(this.player, this.player.hitboxRadius, true);
    this.player.vx = 0;
    this.player.vy = 0;
    this.cam.x = this.cx;
    this.cam.y = this.cy;

    this.slimes = [];
    this.chests = [];
    this.goldCoins = [];
    this.activeChest = null;
    this.lockedChestGem = null;
    this.lockedTarget = null;
    this.arcs = [];
    this.shockwaves = [];
    this.afterimages = [];
    this.popups = [];
    this._clearDictationAndHazards();
    this._clearBossEntities();
    for (const b of this.bolts) b.active = false;
    for (const pt of this.particles) pt.active = false;

    this.totalFloorEnemies = 0;
    this.pendingSpawns = 0;
    this.floorSpawnedCount = 0;
    this.killedInFloor = 0;
    this.kingPendingOnFloor = false;

    const arch = bossNum ? getBossByNumber(bossNum) : getBossForFloor(this.floor);
    const bossWord = this._pickBossWord(arch.id === 'boss_arch_mage');
    const spawnY = arch.id === 'boss_arch_mage' ? this.cy - 165 : this.cy - 210;
    const boss = arch.create(bossWord, this.cx, spawnY, this.floorMeta);
    boss.id = boss.id || nextEnemyId(arch.id);
    boss.species = boss.species || arch.id;
    boss.isBoss = true;
    boss.alive = true;
    boss.typedIdx = 0;
    boss.hadMistake = false;
    boss.usedTab = false;
    boss.markedWeakInWord = false;
    boss.wrongStreakAtChar = 0;

    this.activeBoss = boss;
    this.slimes.push(boss);

    this._applyRoomStartRelics();

    this.waveBanner = {
      text: `👑 ${boss.bossNameVi.toUpperCase()}`,
      timer: 1.8,
      duration: 1.8,
      kind: 'surge',
    };
    this._addPopup(boss.x, boss.y - boss.radius - 30, `👑 ${boss.bossNameVi}!`, '#ffd43b', true);
    this.audio.playCardPick();

    if (this.ui && typeof this.ui.hideOverlays === 'function') {
      this.ui.hideOverlays();
    }
    this._syncClozeBanner();
    this._syncHud(false);
  }

  startPracticeRun(opts) {
    const hasValidText = (w) => Boolean(w && w.en && w.vi);
    const includeWeak = !opts || opts.includeWeak !== false;
    let reviewAndWeak = [];
    if (opts && Array.isArray(opts.wordIds) && opts.wordIds.length > 0) {
      const seen = new Set();
      for (const id of opts.wordIds) {
        const w = this.wordStore.getWordById(id);
        if (hasValidText(w) && !seen.has(w.id)) {
          seen.add(w.id);
          reviewAndWeak.push(w);
        }
      }
    } else {
      const res = this.wordStore.getPracticeWords(includeWeak);
      reviewAndWeak = (res && Array.isArray(res.words) ? res.words : []).filter(hasValidText);
    }

    const reviewIds = new Set(reviewAndWeak.map((w) => w.id));
    const allLearned = (typeof this.wordStore.getLearnedWords === 'function' ? this.wordStore.getLearnedWords() : []).filter(hasValidText);
    let learnedPool = allLearned.filter((w) => !reviewIds.has(w.id));

    if (reviewAndWeak.length === 0) {
      reviewAndWeak = allLearned.length > 0
        ? allLearned.slice()
        : this.wordStore.words.filter(hasValidText).slice(0, 10);
    }
    if (learnedPool.length === 0) {
      learnedPool = this.wordStore.words.filter(hasValidText).slice(0, 20);
    }

    const mergedSeen = new Set();
    const mergedList = [];
    for (const w of reviewAndWeak.concat(learnedPool)) {
      if (hasValidText(w) && !mergedSeen.has(w.id)) {
        mergedSeen.add(w.id);
        mergedList.push(w);
      }
    }
    if (mergedList.length === 0) return false;

    this.audio.unlock();
    this.audio.tts.stop();
    this._renderDirty = true;
    this._roomChanged = true;
    this.runMode = 'practice';
    this.isPractice = true;
    this.practiceIncludeWeak = includeWeak;
    this.practiceWeakWords = reviewAndWeak.slice();
    this.practiceOldWords = learnedPool.slice();
    this.practiceWords = mergedList;
    this.practiceState = createPracticeState({ startPhase: opts && opts.startPhase === 2 ? 2 : 1 });
    this._cleanWordStreak = 0;
    this.weaponId = this.equippedWeaponId;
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
    this.shakeMaxDuration = this.cfg.shakeDuration;
    this.dashBufferTimer = 0;
    this.runLearnedMistakes = new Map();
    this.runWeakCandidates = new Map();
    this.unlearnedBlockerLesson = null;
    this.combatPool = null;
    this.runState = null;
    this.goldCoins = [];
    this.memoryBellRemaining = 0;
    this.eliteProfile = null;
    this.revengeWaveActive = false;
    this.goldMultiplier = 1;
    this._clearBossEntities();
    this._clearKeys();
    this._initPlayer();
    this.player.weaponId = this.equippedWeaponId;
    this._startFloor(1);
    return true;
  }

  advancePracticeToPhase2() {
    if (this.runMode !== 'practice' || !this.practiceState) return false;
    const changed = switchToPhase2(this.practiceState);
    if (changed) {
      this.audio.playCardPick();
      this.waveBanner = { text: '🔥 PHA 2: THỬ THÁCH 5 TIM!', timer: 1.8, duration: 1.8, kind: 'surge' };
      this._addPopup(this.player.x, this.player.y - 46, '🔥 Pha 2 · 5 Tim!', '#ffd43b', true);
      emit(EVENTS.PRACTICE_PHASE_CHANGED, { phase: 2, state: Object.assign({}, this.practiceState) });
      this._syncHud(false);
    }
    return changed;
  }

  stopPracticeRun() {
    if (this.phase === 'PLAYING' && this.runMode === 'practice') {
      this._endRun(true);
    }
  }

  returnToHome() {
    this.phase = 'READY';
    this._renderDirty = true;
    this.isPractice = false;
    this.practiceState = null;
    this.bossVictoryActive = false;
    this.bossVictoryTimer = 0;
    this.bossVictoryPullCoins = false;
    this._bossVictoryInfo = null;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this._clearBossEntities();
    this._clearDictationAndHazards();
    this.goldCoins = [];
    this._clearKeys();
    this.audio.tts.stop();
    if (this.ui && typeof this.ui.hideRunOverlays === 'function') {
      this.ui.hideRunOverlays();
    }
    this.ui.showHomeScreen();
  }

  _startFloor(floorNum) {
    this._roomChanged = true;
    this.floor = floorNum;
    this.floorMeta = this._getFloorInfo(floorNum);
    this.floorInfo = this.floorMeta;
    if (this.runMode === 'practice' || !this.runState) {
      this._applyRoomLayout('combat');
    }
    this.phase = 'PLAYING';
    this.floorClearDelay = 0;
    this.floorTransitionTimer = 0;
    this.floorTransitionActive = false;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this.bossVictoryActive = false;
    this.bossVictoryTimer = 0;
    this.wasAtPeakCap = false;
    this._clearKeys();

    if (this.runMode !== 'practice') {
      this.combatPool = this.wordStore.buildCombatPool(this.floorMeta);
    }

    // Đặt Hiệp Sĩ về quảng trường trung tâm (hoặc playerSpawn của phòng)
    const spawnPt = this._pendingPlayerSpawn;
    this._pendingPlayerSpawn = null;
    if (spawnPt && Number.isFinite(spawnPt.x) && Number.isFinite(spawnPt.y)) {
      this.player.x = spawnPt.x;
      this.player.y = spawnPt.y;
      this._resolveObstacleSliding(this.player, this.player.hitboxRadius, true);
    } else {
      this.player.x = this.cx;
      this.player.y = this.cy;
    }
    this.player.vx = 0;
    this.player.vy = 0;
    const hwCam = this.renderer.viewW / 2;
    const hhCam = this.renderer.viewH / 2;
    this.cam.x = Math.max(Math.min(this.cx, hwCam), Math.min(Math.max(this.cx, this.worldW - hwCam), this.player.x));
    this.cam.y = Math.max(Math.min(this.cy, hhCam), Math.min(Math.max(this.cy, this.worldH - hhCam), this.player.y));

    // Thẻ Khiên Tầng Mới: mỗi tầng nhận khiên đỡ miễn phí
    const shieldLv = this.cardCount('floor_shield');
    if (shieldLv > 0) {
      this.player.shield = Math.max(this.player.shield, shieldLv);
      this._addPopup(this.player.x, this.player.y - 40, '🛡️ Khiên Tầng Mới!', '#38d9a9', false);
    }

    this.slimes = [];
    this.chests = [];
    this.goldCoins = [];
    this.activeChest = null;
    this.lockedChestGem = null;
    this.lockedTarget = null;
    this.arcs = [];
    this.shockwaves = [];
    this.afterimages = [];
    this.popups = [];
    this._clearDictationAndHazards();
    this._clearBossEntities();
    this.floorSeenWolf = false;
    this.floorSeenBat = false;
    this.floorSeenMage = false;
    for (const b of this.bolts) b.active = false;
    for (const p of this.particles) p.active = false;

    this._applyRoomStartRelics();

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
      this._addPopup(
        this.player.x,
        this.player.y - 46,
        `🎯 Sân Luyện Tập · ${this.practiceWords.length} từ đang tràn vào!`,
        '#ffd43b',
        true
      );
    } else if (this.revengeWaveActive) {
      const waveTotal = this.revengeWaveWords.length > 0 ? this.revengeWaveWords.length : 8;
      this.totalFloorEnemies = waveTotal;
      this.pendingSpawns = waveTotal;
      this.floorSpawnedCount = 0;
      this.kingPendingOnFloor = false;
      const openCount = Math.min(2, this.pendingSpawns);
      for (let i = 0; i < openCount; i++) {
        this._spawnSlimeFromMapEdge('normal', false, { warmup: true, angleOffset: i * Math.PI });
        this.pendingSpawns -= 1;
        this.floorSpawnedCount += 1;
        this.spawnSector = (this.spawnSector + 4) % 8;
      }
      this.spawnTimer = SPAWN_DELAY_OPENING;
      this._addPopup(
        this.player.x,
        this.player.y - 46,
        `⛩️ Đền Phục Thù · ${waveTotal} quái (+${this.revengeWaveRewardGold} Vàng)`,
        '#ffd43b',
        true
      );
    } else {
      const isElite = Boolean(this.eliteProfile);
      const baseTotal = Math.min(
        MAX_ROOM_ENEMIES,
        BASE_ROOM_ENEMIES + (floorNum - 1) * ENEMIES_PER_FLOOR_STEP
      );
      const totalForFloor = isElite ? this.eliteProfile.totalEnemies : baseTotal;
      const isKingFloor = !isElite && !this.runState && floorNum % 5 === 0;

      // Sinh sẵn 1–2 Rương Cổ Ngữ ở các khu vực xa trung tâm
      this._spawnFloorChests(floorNum >= 2 ? 2 : 1);

      this.totalFloorEnemies = totalForFloor;
      this.pendingSpawns = totalForFloor;
      this.floorSpawnedCount = 0;
      this.kingPendingOnFloor = isKingFloor;

      // Pha 1 mở màn: thả 2 Slime ở vành đai an toàn quanh người chơi
      const openCount = Math.min(this.cfg.startConcurrent || 2, this.pendingSpawns);
      for (let i = 0; i < openCount; i++) {
        this._spawnSlimeFromMapEdge('normal', false, { warmup: true, angleOffset: i * Math.PI });
        this.pendingSpawns -= 1;
        this.floorSpawnedCount += 1;
        this.spawnSector = (this.spawnSector + 4) % 8;
      }
      this.spawnTimer = SPAWN_DELAY_OPENING;

      const fi = this.floorMeta;
      const floorLabel = `${fi.cefr} · Tầng ${fi.floorInCefr}/${fi.totalFloorsInCefr}`;
      if (isElite) {
        this._addPopup(this.player.x, this.player.y - 50, `⚔️ Phòng Tinh Anh · ${totalForFloor} quái (×2 Vàng)`, '#ff9f43', true);
      } else if (isKingFloor) {
        this._addPopup(this.player.x, this.player.y - 50, `👑 ${floorLabel} · Boss Slime Vua ẩn mình cuối đợt!`, '#ffd43b', true);
      } else {
        this._addPopup(this.player.x, this.player.y - 46, `${floorLabel} · ${totalForFloor} Slime`, '#ffd43b', true);
      }
    }

    this.ui.hideOverlays();
    this._syncHud(false);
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
        if (s.alive && s.word && s.word.learned && Array.isArray(s.word.visible) && s.word.en.length >= 2) {
          s.word.visible[s.word.en.length - 1] = true;
        }
      }
    }
  }

  _endRun(manualStop) {
    if (this.phase === 'ENDED') return;
    this.phase = 'ENDED';
    this._renderDirty = true;
    this._clearKeys();
    this._clearDictationAndHazards();
    this._clearBossEntities();
    this.bossVictoryActive = false;
    this.bossVictoryTimer = 0;
    this.pendingPostRoomMap = false;
    this.roomClearDelay = 0;
    this.audio.playRoundEnd();

    const isPractice = this.runMode === 'practice';
    const isManual = Boolean(manualStop);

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
    if (this.input && typeof this.input.clear === 'function') {
      this.input.clear();
    }
  }

  _handleResize() {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    this.renderer.resize(w, h);
    this._renderDirty = true;
  }

  // =========================================================================
  // ĐIỀU KHIỂN ZERO-CONFLICT (ỦY QUYỀN CHO InputController)
  // =========================================================================
  _bindInput() {
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
    }

    this.input = new InputController({
      spaceGraceMs: this.cfg.spaceGraceMs,
      isModalTyping: () => Boolean(this.ui.isModalTyping && this.ui.isModalTyping()),
      getPhase: () => this.phase,
      canPickCard: () => this.cardLockTimer <= 0,
      onDash: () => this.triggerDash(),
      onTab: () => this._handleTabHint(),
      onEscape: () => {
        this.lockedTarget = null;
        this.lockedChestGem = null;
      },
      onEnter: () => this.startRun(),
      onCardPick: (i) => this.selectCard(i),
      onTypeChar: (ch) => this._handleTypeChar(ch),
    });
    this.input.bind();
  }

  _getMoveInput() {
    if (!this.input) return { dx: 0, dy: 0, active: false };
    return this.input.getMoveInput();
  }

  _isInViewport(ent) {
    const hw = this.renderer.viewW / 2 + 24;
    const hh = this.renderer.viewH / 2 + 24;
    return Math.abs(ent.x - this.cam.x) <= hw && Math.abs(ent.y - this.cam.y) <= hh;
  }

  // Phím Tab: ủy quyền cho slimeSystem (slime) hoặc archetype (wolf / bat / mage / boss / pillar)
  _revealFreeHintLetter(target) {
    if (!target || !target.word || !target.word.en) return false;
    const w = target.word;
    const en = String(w.en || '');
    this._normalizeWordForSlime(w);
    const typedIdx = Math.max(0, Math.min(en.length, target.typedIdx || 0));
    const vis = Array.isArray(w.visible) ? w.visible : [];
    const tab = Array.isArray(w.tabRevealed) ? w.tabRevealed : [];
    const anti = Array.isArray(w.antiStuckRevealed) ? w.antiStuckRevealed : [];

    for (let i = typedIdx; i < en.length; i++) {
      if (!/[a-z0-9]/i.test(en[i])) continue;
      if (!vis[i] && !tab[i] && !anti[i]) {
        w.tabRevealed[i] = true;
        return true;
      }
    }
    if (target.species === 'boss_arch_mage' && target.clozeHard && !target.clozeHintVisible) {
      target.clozeHintVisible = true;
      target.clozeHintVi = w.vi || '';
      return true;
    }
    return false;
  }

  _handleTabHint() {
    let target = this.lockedTarget && this.lockedTarget.alive && this._isInViewport(this.lockedTarget)
      ? this.lockedTarget
      : null;
    if (!target) {
      let bestD = Infinity;
      const pool = [];
      for (const s of this.slimes) {
        if (!s.alive || !this._isInViewport(s)) continue;
        pool.push(s);
      }
      for (const pl of this.bossPillars) {
        if (!pl.alive || !this._isInViewport(pl)) continue;
        pool.push(pl);
      }
      for (const orb of this.anagramOrbs) {
        if (!orb.alive || orb.reflected || !this._isInViewport(orb)) continue;
        pool.push(orb);
      }
      for (const s of pool) {
        const d = Math.hypot(s.x - this.player.x, s.y - this.player.y);
        if (d < bestD) { bestD = d; target = s; }
      }
    }
    if (!target || !target.word) return;

    const species = target.species || 'slime';
    const isBatDictation = species === 'bat' || (species === 'boss_bat_lord' && target.inDictationPhase);

    // Dơi Sóng Âm / Dơi Chúa pha Nghe Gõ: nghe lại MIỄN PHÍ (không tốn Chuông Gợi Nhớ)
    if (isBatDictation) {
      const arch = this._getArchetypeForEntity(target);
      const res = arch.onHint(target, { audio: this.audio });
      if (res && res.freeHint && res.keepCombo) {
        this._addPopup(target.x, target.y + target.radius + 28, '🔊 Nghe lại miễn phí!', '#6ce8ff', false);
      }
      return;
    }

    const isRegularSlime = !target.isPillar && !target.isAnagramOrb && !target.isBoss && (!target.species || target.species === 'slime');

    // Khóa cứng Slime Tím / từ chưa học TRƯỚC khi đụng vào Chuông Gợi Nhớ
    if (isRegularSlime && (target.slimeTier === 'wall' || !target.word.learned)) {
      target.wrongFlash = 0.14;
      this.audio.playWrongKey();
      this._addPopup(target.x, target.y + target.radius + 28, 'Từ chưa học — khóa gợi ý!', '#d2a8ff', false);
      return;
    }

    // Boss Đại Pháp Sư đang bất tử sau khiên trụ: không trừ Chuông, không gọi gợi ý
    if (target.species === 'boss_arch_mage' && target.invulnerable) {
      return;
    }

    // Slime Đỏ chưa nứt vỏ với Chuông Gợi Nhớ: nứt vỏ qua handleSlimeHint
    if (isRegularSlime && target.slimeTier === 'red' && !target.shellCracked && this.memoryBellRemaining > 0) {
      const res = handleSlimeHint(target);
      if (res && res.consumeBell) {
        this.memoryBellRemaining -= 1;
        if (this.runState) this.runState.freeTabCharges = this.memoryBellRemaining;
        this._addPopup(
          target.x,
          target.y + target.radius + 28,
          `🔔 Gợi nhớ miễn phí! (Còn ${this.memoryBellRemaining})`,
          '#ffd43b',
          false
        );
      }
      return;
    }

    // Di vật Chuông Gợi Nhớ: 2 lần Tab miễn phí mỗi phòng (không markWeak, không đứt combo, không gán usedTab)
    if (this.memoryBellRemaining > 0) {
      const revealed = this._revealFreeHintLetter(target);
      if (revealed) {
        this.memoryBellRemaining -= 1;
        if (this.runState) this.runState.freeTabCharges = this.memoryBellRemaining;
        if (species === 'boss_arch_mage' && target.clozeHard && !target.clozeHintVisible) {
          target.clozeHintVisible = true;
          target.clozeHintVi = target.word.vi || '';
        }
        if (species === 'mage' || species === 'boss_arch_mage') this._syncClozeBanner();
        this.audio.speakWord(target.word.en);
        this.audio.playHintChime();
        this._addPopup(
          target.x,
          target.y + target.radius + 28,
          `🔔 Gợi nhớ miễn phí! (Còn ${this.memoryBellRemaining})`,
          '#ffd43b',
          false
        );
        return;
      }
    }

    if (target.isPillar || target.isAnagramOrb) {
      this._revealFreeHintLetter(target);
      target.usedTab = true;
      target.markedWeakInWord = true;
      this.wordStore.markWeak(target.word.id, 1);
      this._recordWeakCandidate(target.word, 1);
      this.audio.speakWord(target.word.en);
      this.audio.playHintChime();
      return;
    }

    if (species !== 'slime') {
      const arch = this._getArchetypeForEntity(target);
      const res = arch.onHint(target, { audio: this.audio });
      if (res && res.freeHint && res.keepCombo) {
        this._addPopup(target.x, target.y + target.radius + 28, '🔊 Nghe lại miễn phí!', '#6ce8ff', false);
        return;
      }
      if (res && res.allowed) {
        if (species === 'mage' || species === 'boss_arch_mage') this._syncClozeBanner();
        this.audio.speakWord(target.word.en);
        this.audio.playHintChime();
      }
      return;
    }

    const res = handleSlimeHint(target);
    if (!res.allowed) {
      target.wrongFlash = 0.14;
      this.audio.playWrongKey();
      this._addPopup(target.x, target.y + target.radius + 28, 'Từ chưa học — khóa gợi ý!', '#d2a8ff', false);
      return;
    }
    if (res.allowed && !res.cracked) {
      this.audio.speakWord(target.word.en);
      this.audio.playHintChime();
    }
    // Khi res.cracked === true, listener 'SLIME_SHELL_CRACKED' sẽ phát âm thanh, hạt nổ, sóng xung kích & popup
  }

  _advanceAutoChars(target) {
    if (!target || !target.word || !target.word.en) return;
    const en = target.word.en;
    while (target.typedIdx < en.length && (en[target.typedIdx] === ' ' || en[target.typedIdx] === '-')) {
      target.typedIdx += 1;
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

    // 2) Nếu mục tiêu đang khóa trôi ra khỏi tầm mắt hoặc đã chết / đã phản cầu -> bỏ khóa
    if (
      this.lockedTarget &&
      (
        !this.lockedTarget.alive ||
        this.lockedTarget.reflected ||
        this.lockedTarget.invulnerable ||
        !this._isInViewport(this.lockedTarget)
      )
    ) {
      this.lockedTarget = null;
    }

    // 3) Khóa mục tiêu gần nhất TRONG TẦM MẮT khớp chữ cái đầu (Cầu Chữ Xáo / Trụ Cổ Ngữ / Quái / Boss)
    if (!this.lockedTarget) {
      let best = null;
      let bestD = Infinity;
      let blockedByInvulnBoss = false;

      const consider = (ent) => {
        if (!ent || !ent.alive || !ent.word || !ent.word.en) return;
        if (ent.reflected) return;
        if (!this._isInViewport(ent)) return;
        if (ent.species === 'boss_bat_lord' && !ent.inDictationPhase) return;
        if (ent.word.en[0] !== ch) return;
        if (ent.isBoss && ent.invulnerable) {
          blockedByInvulnBoss = true;
          return;
        }
        const d = Math.hypot(ent.x - this.player.x, ent.y - this.player.y);
        if (d < bestD) { bestD = d; best = ent; }
      };

      for (const orb of this.anagramOrbs) consider(orb);
      for (const pl of this.bossPillars) consider(pl);
      for (const s of this.slimes) consider(s);

      if (!best) {
        if (blockedByInvulnBoss && this.activeBoss) {
          this.activeBoss.wrongFlash = this.cfg.wrongFlashMs / 1000;
          if (this.audio && typeof this.audio.playShieldBlock === 'function') {
            this.audio.playShieldBlock();
          } else {
            this.audio.playWrongKey();
          }
          this._addPopup(this.activeBoss.x, this.activeBoss.y - this.activeBoss.radius - 26, '🛡️ Phá 2 Trụ trước!', '#a78bfa', true);
          this._syncHud(false);
          return;
        }
        // Gõ sai chữ đầu không khớp Slime nào: tìm Slime Đỏ chưa nứt gần nhất trong tầm mắt
        let nearRed = null;
        let nearRedD = Infinity;
        for (const s of this.slimes) {
          if (!s.alive || !s.word || s.slimeTier !== 'red' || s.shellCracked || !this._isInViewport(s)) continue;
          const d = Math.hypot(s.x - this.player.x, s.y - this.player.y);
          if (d < nearRedD) { nearRedD = d; nearRed = s; }
        }
        if (nearRed) {
          nearRed.wrongFlash = this.cfg.wrongFlashMs / 1000;
          const res = handleWrongFirstChar(nearRed);
          if (!res.cracked) {
            this.audio.playWrongKey();
          }
        } else {
          this.audio.playWrongKey();
        }
        this.combo = 0;
        this._cleanWordStreak = 0;
        this._syncHud(false);
        return;
      }
      this.lockedTarget = best;
      best.wrongStreakAtChar = 0;
    }

    const target = this.lockedTarget;
    const w = target.word;
    let expected = w.en[target.typedIdx];

    if ((expected === ' ' || expected === '-') && ch !== expected) {
      this._advanceAutoChars(target);
      if (target.typedIdx >= w.en.length) {
        this._finishWordOnSlime(target);
        this._syncHud(false);
        return;
      }
      expected = w.en[target.typedIdx];
    }

    if (ch === '-' && expected !== '-' && target.typedIdx > 0 && w.en[target.typedIdx - 1] === '-') {
      this._syncHud(false);
      return;
    }

    if (ch === expected) {
      const charIdx = target.typedIdx;
      target.typedIdx += 1;
      target.wrongStreakAtChar = 0;

      this.player.aimAngle = Math.atan2(target.y - this.player.y, target.x - this.player.x);
      this.player.weaponSwing = 1.0;
      this.audio.playKeyHit(charIdx, this.combo);
      this._spawnRuneBolt(target, charIdx);

      this._advanceAutoChars(target);
      if (target.typedIdx >= w.en.length) {
        this._finishWordOnSlime(target);
      }
    } else {
      target.wrongFlash = this.cfg.wrongFlashMs / 1000;
      target.hadMistake = true;
      this.combo = 0;
      this._cleanWordStreak = 0;
      this._recordWeakCandidate(w, 1);
      if (w.learned) {
        this.wordStore.markWeak(w.id, 1);
        target.markedWeakInWord = true;
        this._recordRunLearnedMistake(w);
      }

      // Slime Tím (wall): KHÔNG BAO GIỜ tự hé chữ!
      const isSpecialTarget = Boolean(target.isAnagramOrb || target.isPillar || target.isBoss);
      const isSlime = !isSpecialTarget && (!target.species || target.species === 'slime');
      const isWall = isSlime && (target.slimeTier === 'wall' || !w.learned);
      if (isWall) {
        this.audio.playWrongKey();
      } else if (isSlime && target.slimeTier === 'red' && !target.shellCracked) {
        if (target.typedIdx === 0) {
          // Slime Đỏ chưa nứt vỏ: ủy quyền cho handleWrongFirstChar (sai 3 lần tự nứt & phát sự kiện)
          const res = handleWrongFirstChar(target);
          if (!res.cracked) {
            this.audio.playWrongKey();
          }
        } else {
          this.audio.playWrongKey();
        }
      } else if (isSlime) {
        const isVis = Array.isArray(w.visible) ? w.visible[target.typedIdx] : Boolean(w.visible && w.visible[target.typedIdx]);
        const isTab = Array.isArray(w.tabRevealed) ? w.tabRevealed[target.typedIdx] : Boolean(w.tabRevealed && w.tabRevealed[target.typedIdx]);
        const isAnti = Array.isArray(w.antiStuckRevealed) ? w.antiStuckRevealed[target.typedIdx] : Boolean(w.antiStuckRevealed && w.antiStuckRevealed[target.typedIdx]);
        const isHidden = !isVis && !isTab && !isAnti;
        if (isHidden) {
          target.wrongStreakAtChar = (target.wrongStreakAtChar || 0) + 1;
          if (target.wrongStreakAtChar >= 3) {
            target.wrongStreakAtChar = 0;
            this._normalizeWordForSlime(w);
            w.antiStuckRevealed[target.typedIdx] = true;
            target.usedTab = true;
            this._recordWeakCandidate(w, 1);
            this.audio.playHintChime();
          } else {
            this.audio.playWrongKey();
          }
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

    // 1) Phản hồi Cầu Chữ Xáo của Dơi Chúa
    if (slime.isAnagramOrb) {
      slime.reflected = true;
      slime.hitFlash = 0.2;
      slime.hitBounce = 1.0;
      this.combo += 1;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this.audio.playWordFinisher(false);
      if (finished && finished.en) {
        this.wordStore.recordCombatSuccess(finished.id, !slime.hadMistake, Boolean(slime.usedTab), Boolean(slime.markedWeakInWord));
        this.audio.speakWord(finished.en);
      }
      this._spawnLightningFinisher(this.player.x, this.player.y - 8, slime.x, slime.y - 4);
      this._spawnBurst(slime.x, slime.y, '#6ce8ff', 10);
      this.hitstopTimer = c.hitstopMs / 1000;
      this._triggerShake(6, 0.14);
      this._triggerRelicChainLightning(slime);
      if (this.lockedTarget === slime) this.lockedTarget = null;
      this._addPopup(slime.x, slime.y - 30, '🔄 Phản cầu!', '#6ce8ff', true);
      this._syncHud(true);
      return;
    }

    // 2) Phá Trụ Cổ Ngữ của Đại Pháp Sư
    if (slime.isPillar) {
      slime.alive = false;
      this.combo += 1;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this.audio.playWordFinisher(true);
      if (finished && finished.en) {
        this.wordStore.recordCombatSuccess(finished.id, !slime.hadMistake, Boolean(slime.usedTab), Boolean(slime.markedWeakInWord));
        this.audio.speakWord(finished.en);
      }
      this._spawnLightningFinisher(this.player.x, this.player.y - 8, slime.x, slime.y - 4);
      this._spawnWordShatter(slime.x, slime.y - slime.radius - 30, slime.x, slime.y);
      this.shockwaves.push({ x: slime.x, y: slime.y, startR: 12, maxR: 105, color: '#a78bfa', life: 0.34, maxLife: 0.34 });
      this._spawnBurst(slime.x, slime.y, '#a78bfa', 16);
      this.hitstopTimer = c.hitstopMs / 1000;
      this._triggerShake(9, 0.2);
      this._triggerRelicChainLightning(slime);
      if (this.lockedTarget === slime) this.lockedTarget = null;

      if (this.activeBoss && this.activeBoss.alive && this.activeBoss.species === 'boss_arch_mage') {
        const pr = onPillarDestroyed(this.activeBoss);
        if (pr && pr.shieldBroken) {
          this.shockwaves.push({ x: this.activeBoss.x, y: this.activeBoss.y, startR: 18, maxR: 150, color: '#ffd43b', life: 0.4, maxLife: 0.4 });
          this._addPopup(this.activeBoss.x, this.activeBoss.y - this.activeBoss.radius - 34, '🛡️ Khiên Boss Vỡ!', '#ffd43b', true);
        } else {
          this._addPopup(slime.x, slime.y - 36, '💥 Phá Trụ Cổ Ngữ!', '#a78bfa', true);
        }
        this._syncClozeBanner();
      }
      this._syncHud(true);
      return;
    }

    // 3) Hoàn thành 1 từ trực tiếp trên Boss
    if (slime.isBoss) {
      const combatRes = this.wordStore.recordCombatSuccess(finished.id, !slime.hadMistake, Boolean(slime.usedTab), Boolean(slime.markedWeakInWord));
      if (combatRes && combatRes.wasRevenge) {
        this._addPopup(slime.x, slime.y - slime.radius - 42, '⚔️ PHỤC THÙ!', '#ffd43b', true);
      }
      this.combo += 1;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this.audio.playWordFinisher(false);
      this.audio.speakWord(finished.en);
      this._spawnLightningFinisher(this.player.x, this.player.y - 8, slime.x, slime.y - 4);
      this._spawnWordShatter(slime.x, slime.y - slime.radius - 36, slime.x, slime.y);
      this.hitstopTimer = c.hitstopMs / 1000;
      this._triggerShake(c.shakeIntensity, c.shakeDuration);
      this._triggerRelicChainLightning(slime);
      slime.hitFlash = (c.hitFlashMs * 1.4) / 1000;
      slime.hitBounce = 1.0;

      const arch = this._getArchetypeForEntity(slime);
      const bossCtx = this._buildBossContext();
      const bRes = arch.onWordCompleted(slime, bossCtx);

      if (!bRes || !bRes.defeated) {
        if (slime.alive) {
          const nextWord = this._pickBossWord(slime.species === 'boss_arch_mage');
          if (nextWord) {
            slime.word = nextWord;
            if (slime.species === 'boss_arch_mage') {
              const isHard = Boolean(slime.clozeHard);
              slime.clozeSentence = isHard
                ? (nextWord.clozeHard || nextWord.clozeEasy || '___')
                : (nextWord.clozeEasy || nextWord.clozeHard || '___');
              slime.clozeHintVi = slime.clozeHintVisible ? (nextWord.vi || '') : '';
            }
          }
          slime.typedIdx = 0;
          slime.hadMistake = false;
          slime.usedTab = false;
          slime.markedWeakInWord = false;
          slime.wrongStreakAtChar = 0;
          if (slime.invulnerable || (slime.species === 'boss_bat_lord' && !slime.inDictationPhase)) {
            if (this.lockedTarget === slime) this.lockedTarget = null;
          }
        }
      }
      this._syncClozeBanner();
      this._syncHud(true);
      return;
    }

    const combatRes = this.wordStore.recordCombatSuccess(finished.id, !slime.hadMistake, Boolean(slime.usedTab), Boolean(slime.markedWeakInWord));
    if (combatRes && combatRes.wasRevenge) {
      this._addPopup(slime.x, slime.y - slime.radius - 42, '⚔️ PHỤC THÙ!', '#ffd43b', true);
    }

    const pierce = this.cardCount('armor_pierce');
    const wordStrike = (slime.isBig || slime.isKing) && pierce > 0 ? Math.min(slime.wordsLeft, 1 + pierce) : 1;
    slime.wordsLeft -= wordStrike;
    const killed = slime.wordsLeft <= 0;

    const passive = this._getActiveWeaponPassive();
    this.combo += 1;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (!slime.hadMistake && !slime.usedTab) {
      this._cleanWordStreak += 1;
      if (passive.cleanComboBonusEvery > 0 && this._cleanWordStreak % passive.cleanComboBonusEvery === 0) {
        this.combo += 1;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this._addPopup(slime.x, slime.y - slime.radius - 26, '🏹 +1 Chuỗi!', '#b197fc', true);
      }
    } else {
      this._cleanWordStreak = 0;
    }
    this.audio.playWordFinisher(killed);
    this.audio.speakWord(finished.en);

    this._spawnLightningFinisher(this.player.x, this.player.y - 8, slime.x, slime.y - 4);
    this._spawnWordShatter(slime.x, slime.y - slime.radius - 36, slime.x, slime.y);

    this.hitstopTimer = c.hitstopMs / 1000;
    this._triggerShake(killed ? c.shakeIntensity : c.shakeIntensity * 0.72, c.shakeDuration);

    this._triggerRelicChainLightning(slime);

    if (passive.finisherPushRadius > 0 && passive.finisherPushForce > 0) {
      const pr = passive.finisherPushRadius;
      const pf = passive.finisherPushForce;
      for (const o of this.slimes) {
        if (!o.alive || o === slime || o.isBoss || o.isPillar || o.isAnagramOrb) continue;
        if (o.species === 'wolf' && (o.state === 'telegraph' || o.state === 'dash')) continue;
        const dx = o.x - slime.x;
        const dy = o.y - slime.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d <= pr) {
          o.x += (dx / d) * pf * (1 - d / (pr * 1.2));
          o.y += (dy / d) * pf * (1 - d / (pr * 1.2));
          this._resolveObstacleSliding(o, o.radius, false);
        }
      }
      this.shockwaves.push({ x: slime.x, y: slime.y, startR: 12, maxR: pr, color: '#ff922b', life: 0.25, maxLife: 0.25 });
    }

    if (killed) {
      const species = slime.species || 'slime';
      if (species !== 'slime') {
        getArchetype(species).onWordCompleted(slime, { audio: this.audio });
        if (species === 'bat') cleanupBat(slime);
      }
      slime.alive = false;
      this.totalKills += 1;
      if (!slime.isMinion) this.killedInFloor += 1;
      if (this.runMode === 'practice' && this.practiceState) {
        const pr = onPracticeKill(this.practiceState);
        if (pr && pr.phaseChanged) {
          this.audio.playCardPick();
          this.waveBanner = { text: '🔥 PHA 2: THỬ THÁCH 5 TIM!', timer: 1.8, duration: 1.8, kind: 'surge' };
          this._addPopup(this.player.x, this.player.y - 46, '🔥 Pha 2 · 5 Tim!', '#ffd43b', true);
          emit(EVENTS.PRACTICE_PHASE_CHANGED, { phase: 2, state: Object.assign({}, this.practiceState) });
        }
      }
      if (this.lockedTarget === slime) this.lockedTarget = null;
      if (species === 'mage') {
        this.hazardRings = this.hazardRings.filter((r) => !r || r.ownerId !== slime.id);
        this._syncClozeBanner();
      }
      if (this.runMode !== 'practice' && this.runState && !slime.isMinion) {
        const baseGold = this.combo >= 10 ? 14 : 8;
        this._spawnGoldCoin(slime.x, slime.y, baseGold * (this.goldMultiplier || 1), 115);
      }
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
      const nextTier = this.runMode === 'practice'
        ? 'green'
        : rollSlimeTier(this.floor, this._getFloorProgress(), this.floorSpawnedCount);
      const keenEyeActive = Boolean(this.runState && hasRelic(this.runState, 'keen_eye'));
      const nextPracPool = this.runMode === 'practice'
        ? pickPracticeSourcePool(this.practiceWeakWords, this.practiceOldWords)
        : null;
      const rawNextWord = this.runMode === 'practice'
        ? this.wordStore.buildPracticePrompt((nextPracPool && nextPracPool.length > 0) ? nextPracPool : this.practiceWords, firstStats.set, keenEyeActive, firstStats.counts)
        : this.wordStore.getWordForSpawn(this.floorMeta, firstStats.set, nextTier);
      const nextWord = this._normalizeWordForSlime(rawNextWord);

      slime.word = nextWord;
      slime.slimeTier = (nextWord && nextWord.slimeTier) ? nextWord.slimeTier : nextTier;
      if (slime.slimeTier === 'red' && this.runState && hasRelic(this.runState, 'keen_eye') && slime.word && Array.isArray(slime.word.visible)) {
        slime.word.visible[0] = true;
      }
      slime.shellCracked = false;
      slime.wrongFirstCharCount = 0;

      const br = slime.baseRadius || slime.radius;
      const bs = slime.baseSpeed || slime.speed;
      if (slime.slimeTier === 'orange') {
        slime.radius = br;
        slime.speed = bs * 1.15;
      } else if (slime.slimeTier === 'red') {
        slime.radius = br + 3;
        slime.speed = bs * 1.04;
      } else if (slime.slimeTier === 'wall') {
        slime.radius = br + 1;
        slime.speed = bs * 0.96;
      } else {
        slime.radius = br;
        slime.speed = bs;
      }
      slime.typedIdx = 0;
      slime.hadMistake = false;
      slime.usedTab = false;
      slime.markedWeakInWord = false;
      slime.wrongStreakAtChar = 0;
    }

    this._syncHud(true);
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

    const passive = this._getActiveWeaponPassive();
    const windLv = this.cardCount('wind_step');
    const phantomMult = (this.runState && hasRelic(this.runState, 'phantom_step')) ? 0.70 : 1.0;
    const dashCd = Math.max(0.55, c.dashCooldown * Math.pow(0.72, windLv) * phantomMult * (passive.dashCdMult || 1));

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
    const phantomSpd = (this.runState && hasRelic(this.runState, 'phantom_step')) ? 1.20 : 1.0;
    const dashSpd = c.dashSpeed * (1 + this.cardCount('wind_step') * 0.22) * phantomSpd;
    const dashDist = dashSpd * c.dashDuration;
    const m = c.worldMargin + 16;
    let bestAng = p.aimAngle + Math.PI;
    let bestScore = -1e9;

    const distToSeg = (px, py, x1, y1, x2, y2) => {
      const sdx = x2 - x1;
      const sdy = y2 - y1;
      const l2 = sdx * sdx + sdy * sdy;
      if (l2 <= 0.0001) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * sdx + (py - y1) * sdy) / l2));
      return Math.hypot(px - (x1 + t * sdx), py - (y1 + t * sdy));
    };

    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const lx = p.x + Math.cos(ang) * dashDist;
      const ly = p.y + Math.sin(ang) * dashDist;

      let score = 100;
      if (lx < m || lx > this.worldW - m || ly < m || ly > this.worldH - m) score -= 180;
      if (this.walkablePolygon && this.walkablePolygon.length >= 3 && !isPointInPolygon(lx, ly, this.walkablePolygon)) {
        score -= 180;
      }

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
        if (s.species === 'wolf' && (s.state === 'telegraph' || s.state === 'dash') && s.dashLine) {
          const dl = s.dashLine;
          const segD = distToSeg(lx, ly, dl.x1, dl.y1, dl.x2, dl.y2);
          if (segD < s.radius + p.hitboxRadius + 24) score -= 220;
        }
        const d = Math.hypot(lx - s.x, ly - s.y);
        if (d < nearest) nearest = d;
        if (d < s.radius + 72) score -= 95;
      }
      if (this.activeBoss && this.activeBoss.alive && this.activeBoss.slamRing) {
        const sr = this.activeBoss.slamRing;
        const sd = Math.hypot(lx - sr.x, (ly - sr.y) / 0.78);
        if (sd < (sr.radius || 110) + p.hitboxRadius + 18) score -= 230;
      }
      for (const ring of this.hazardRings) {
        const rd = Math.hypot(lx - ring.x, (ly - ring.y) / 0.78);
        if (rd < ring.radius + p.hitboxRadius + 16) score -= 210;
      }
      for (const proj of this.enemyProjectiles) {
        const pr = (proj.radius || 9) + p.hitboxRadius + 22;
        const dNow = Math.hypot(lx - proj.x, ly - proj.y);
        const pxNext = proj.x + (proj.vx || 0) * 0.18;
        const pyNext = proj.y + (proj.vy || 0) * 0.18;
        const dNext = Math.hypot(lx - pxNext, ly - pyNext);
        if (dNow < pr || dNext < pr) score -= 180;
      }
      for (const orb of this.anagramOrbs) {
        if (!orb.alive || orb.reflected) continue;
        const orad = (orb.radius || 22) + p.hitboxRadius + 24;
        const dNow = Math.hypot(lx - orb.x, ly - orb.y);
        const oxNext = orb.x + (orb.vx || 0) * 0.18;
        const oyNext = orb.y + (orb.vy || 0) * 0.18;
        const dNext = Math.hypot(lx - oxNext, ly - oyNext);
        if (dNow < orad || dNext < orad) score -= 190;
      }
      score += Math.min(45, nearest * 0.16);
      if (score > bestScore) { bestScore = score; bestAng = ang; }
    }
    return bestAng;
  }

  // =========================================================================
  // WAVE DIRECTOR 3 PHA, SINH QUÁI QUA spawnAnchors & RƯƠNG CỔ NGỮ
  // =========================================================================
  _collectUsedFirstLetters(excludeSlime) {
    const set = new Set();
    const counts = {};
    let inViewCount = 0;

    for (const s of this.slimes) {
      if (!s.alive || s === excludeSlime || !s.word) continue;
      if (!this._isInViewport(s)) continue;
      const c0 = s.word.en[0];
      set.add(c0);
      counts[c0] = (counts[c0] || 0) + 1;
      inViewCount += 1;
    }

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
    for (const orb of this.anagramOrbs) {
      if (!orb.alive || orb.reflected || !orb.word || !orb.word.en) continue;
      const c0 = orb.word.en[0];
      set.add(c0);
      counts[c0] = (counts[c0] || 0) + 1;
    }
    for (const pl of this.bossPillars) {
      if (!pl.alive || !pl.word || !pl.word.en) continue;
      const c0 = pl.word.en[0];
      set.add(c0);
      counts[c0] = (counts[c0] || 0) + 1;
    }
    return { set, counts };
  }

  _getWaveDirectorState() {
    const progress = this._getFloorProgress();
    const strictPeakCap = this._getStrictPeakCap();
    const peakInt = SPAWN_DELAY_REFILL_MIN + (SPAWN_DELAY_REFILL_MAX - SPAWN_DELAY_REFILL_MIN) * 0.5;

    if (progress < 0.15) {
      return {
        phase: 1,
        progress,
        currentCap: Math.min(strictPeakCap, 2),
        interval: SPAWN_DELAY_OPENING,
        burstMax: 1,
        bigChance: 0,
        strictPeakCap,
        refillMin: SPAWN_DELAY_REFILL_MIN,
        refillMax: SPAWN_DELAY_REFILL_MAX,
      };
    }
    if (progress < 0.65) {
      const t = (progress - 0.15) / 0.50;
      return {
        phase: 2,
        progress,
        currentCap: Math.min(strictPeakCap, Math.round(3 + 2 * t)),
        interval: 2.1 - 0.95 * t,
        burstMax: 1,
        bigChance: this.floor >= 2 ? 0.16 : 0.08,
        strictPeakCap,
        refillMin: SPAWN_DELAY_REFILL_MIN,
        refillMax: SPAWN_DELAY_REFILL_MAX,
      };
    }
    return {
      phase: 3,
      progress,
      currentCap: strictPeakCap,
      interval: peakInt,
      burstMax: 1,
      bigChance: Math.min(0.35, 0.2 + (this.floor - 1) * 0.04),
      strictPeakCap,
      refillMin: SPAWN_DELAY_REFILL_MIN,
      refillMax: SPAWN_DELAY_REFILL_MAX,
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
    const fallbackSpots = [
      { x: 430,  y: 350 },
      { x: 1960, y: 360 },
      { x: 440,  y: 1240 },
      { x: 1950, y: 1230 },
      { x: 1200, y: 210 },
      { x: 1200, y: 1390 },
    ];
    for (let i = fallbackSpots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = fallbackSpots[i]; fallbackSpots[i] = fallbackSpots[j]; fallbackSpots[j] = tmp;
    }

    const chosen = [];
    if (
      this.chestSpot &&
      this._isFreeOfObstacles(this.chestSpot.x, this.chestSpot.y, 28) &&
      Math.hypot(this.chestSpot.x - this.cx, this.chestSpot.y - this.cy) > 240
    ) {
      chosen.push({ x: this.chestSpot.x, y: this.chestSpot.y });
    }
    for (const sp of fallbackSpots) {
      if (chosen.length >= count) break;
      if (chosen.some((c) => Math.hypot(c.x - sp.x, c.y - sp.y) < 320)) continue;
      chosen.push(sp);
    }

    for (let i = 0; i < Math.min(count, chosen.length); i++) {
      this.chests.push({
        x: chosen[i].x,
        y: chosen[i].y,
        radius: this.cfg.chestActivateRadius,
        state: 'CLOSED',
        puzzle: null,
      });
    }
  }

  _pickEnemySpeciesForSpawn() {
    if (this.runMode === 'practice') return 'slime';
    if (this.revengeWaveActive) return 'slime';
    if (this.eliteProfile && typeof this.eliteProfile.pickSpecies === 'function') {
      const picked = this.eliteProfile.pickSpecies();
      let wolves = 0, bats = 0, mages = 0;
      for (const s of this.slimes) {
        if (!s.alive) continue;
        if (s.species === 'wolf') wolves += 1;
        else if (s.species === 'bat') bats += 1;
        else if (s.species === 'mage') mages += 1;
      }
      if (picked === 'wolf' && wolves >= MAX_WOLVES_ON_SCREEN) return 'slime';
      if (picked === 'bat' && bats >= MAX_BATS_ON_SCREEN) return 'slime';
      if (picked === 'mage' && mages >= MAX_MAGES_ON_SCREEN) return 'slime';
      return picked;
    }

    let wolves = 0;
    let bats = 0;
    let mages = 0;
    for (const s of this.slimes) {
      if (!s.alive) continue;
      if (s.species === 'wolf') wolves += 1;
      else if (s.species === 'bat') bats += 1;
      else if (s.species === 'mage') mages += 1;
    }

    const progress = this._getFloorProgress();
    const idx = this.floorSpawnedCount;

    if (this.floor === 1) {
      // Mở màn đa dạng có kiểm soát: 0:green, 1:orange, 2:red, 3:wolf, 7:bat, 9:mage
      if (idx <= 2) return 'slime';
      if (idx === 3 && wolves < 1) return 'wolf';
      if (idx === 7 && bats < 1) return 'bat';
      if (idx === 9 && mages < 1) return 'mage';

      if (progress < 0.30) {
        if (!this.floorSeenWolf && wolves < 1) return 'wolf';
        if (wolves < 1 && Math.random() < 0.25) return 'wolf';
        return 'slime';
      }

      if (!this.floorSeenBat && bats < 1) return 'bat';
      if (!this.floorSeenMage && mages < 1) return 'mage';

      const r = Math.random();
      if (r < 0.44) return 'slime';
      if (r < 0.68) return wolves < MAX_WOLVES_ON_SCREEN ? 'wolf' : 'slime';
      if (r < 0.84) return bats < 1 ? 'bat' : 'slime';
      return mages < 1 ? 'mage' : 'slime';
    }

    // Floor 2+: cân bằng 4 loài (slime ~42%, wolf ~22%, bat ~18%, mage ~18%)
    const r = Math.random();
    if (r < 0.42) return 'slime';
    if (r < 0.64) return wolves < MAX_WOLVES_ON_SCREEN ? 'wolf' : 'slime';
    if (r < 0.82) return bats < MAX_BATS_ON_SCREEN ? 'bat' : 'slime';
    return mages < MAX_MAGES_ON_SCREEN ? 'mage' : 'slime';
  }

  // Sinh quái ưu tiên từ spawnAnchors ngoài tầm nhìn -> vành đai camera -> 4 biên bản đồ
  _spawnSlimeFromMapEdge(kind, forceUnlearned, spawnOpts) {
    const c = this.cfg;
    const isPractice = this.runMode === 'practice';
    const isKing = !isPractice && kind === 'king';
    let isBig = !isPractice && kind === 'big';
    const opts = spawnOpts || null;
    const species = (!isPractice && !isKing && !forceUnlearned && !(opts && opts.warmup))
      ? this._pickEnemySpeciesForSpawn()
      : 'slime';
    if (species !== 'slime') {
      isBig = false;
    }
    const rad = isKing ? 38 : isBig ? 27 : (species === 'wolf' || species === 'mage') ? 22 : species === 'bat' ? 19 : 20;
    const edgePad = c.worldMargin + rad + 12;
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
      // 1) Ưu tiên dùng spawnAnchors của layout đang nạp (ngoài viewport & không bị cản)
      if (Array.isArray(this.spawnAnchors) && this.spawnAnchors.length > 0) {
        const n = this.spawnAnchors.length;
        const startIdx = this.spawnSector % n;
        for (let k = 0; k < n; k++) {
          const anc = this.spawnAnchors[(startIdx + k) % n];
          if (!anc) continue;
          const tx = clampX(anc.x);
          const ty = clampY(anc.y);
          if (
            !this._isInViewport({ x: tx, y: ty }) &&
            this._isFreeOfObstacles(tx, ty, rad) &&
            Math.hypot(tx - this.player.x, ty - this.player.y) >= 290
          ) {
            sx = tx;
            sy = ty;
            placed = true;
            break;
          }
        }
      }

      // 2) Fallback: vành đai ngay ngoài khung nhìn camera
      if (!placed) {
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
    }

    // 3) Fallback cuối: 4 biên bản đồ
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

    const firstStats = this._collectUsedFirstLetters(null);

    if (species !== 'slime') {
      const rawSpecialWord = this.wordStore.getWordForSpawn(
        this.floorMeta,
        firstStats.set,
        'green',
        species === 'mage' ? { requireCloze: true } : null
      );
      const specialWord = this._normalizeWordForSlime(rawSpecialWord);
      const enemy = getArchetype(species).create(specialWord, sx, sy, this.floorMeta);
      enemy.id = enemy.id || nextEnemyId(species);
      enemy.species = species;
      enemy.skinKey = enemy.skinKey || species;
      enemy.word = specialWord;
      enemy.typedIdx = 0;
      enemy.markedWeakInWord = false;
      enemy.alive = true;
      if (species === 'wolf') this.floorSeenWolf = true;
      else if (species === 'bat') this.floorSeenBat = true;
      else if (species === 'mage') this.floorSeenMage = true;
      this.slimes.push(enemy);
      return enemy;
    }

    const baseSpeed = (c.slimeSpeedBase + (this.floor - 1) * c.slimeSpeedPerFloor) * (isKing ? 0.8 : isBig ? 0.88 : 1.0);
    const baseWords = isKing ? (this.floor >= 10 ? 5 : 4) : isBig ? 2 : 1;
    const wordsNeed = (isKing || isBig) ? Math.max(1, baseWords - (this.hasCard('armor_pierce') ? 1 : 0)) : 1;

    const requestedTier = isPractice
      ? 'green'
      : forceUnlearned
        ? 'wall'
        : this.revengeWaveActive
          ? 'orange'
          : (this.eliteProfile && typeof this.eliteProfile.pickSlimeTier === 'function')
            ? this.eliteProfile.pickSlimeTier()
            : rollSlimeTier(this.floor, this._getFloorProgress(), this.floorSpawnedCount);
    const keenEyeActive = Boolean(this.runState && hasRelic(this.runState, 'keen_eye'));
    let rawWord = null;
    if (isPractice) {
      const pracPool = pickPracticeSourcePool(this.practiceWeakWords, this.practiceOldWords);
      rawWord = this.wordStore.buildPracticePrompt(pracPool.length > 0 ? pracPool : this.practiceWords, firstStats.set, keenEyeActive, firstStats.counts);
    } else if (this.revengeWaveActive && this.revengeWaveWords.length > 0) {
      rawWord = this.wordStore.buildPracticePrompt(this.revengeWaveWords, firstStats.set, keenEyeActive, firstStats.counts);
    } else if (this.combatPool && typeof this.wordStore.pickCombatWord === 'function') {
      rawWord = this.wordStore.pickCombatWord(
        this.combatPool,
        this.floorMeta,
        firstStats.set,
        keenEyeActive,
        forceUnlearned,
        firstStats.counts,
        requestedTier
      );
    }
    if (!rawWord || !rawWord.en) {
      rawWord = this.wordStore.getWordForSpawn(this.floorMeta, firstStats.set, requestedTier);
    }
    const word = this._normalizeWordForSlime(rawWord);
    const slimeTier = (word && word.slimeTier) ? word.slimeTier : requestedTier;
    if (slimeTier === 'red' && this.runState && hasRelic(this.runState, 'keen_eye') && word && Array.isArray(word.visible)) {
      word.visible[0] = true;
    }

    let finalRad = rad;
    let finalSpeed = baseSpeed;
    if (slimeTier === 'orange') {
      finalSpeed *= 1.15;
    } else if (slimeTier === 'red') {
      finalRad += 3;
      finalSpeed *= 1.04;
    } else if (slimeTier === 'wall') {
      finalRad += 1;
      finalSpeed *= 0.96;
    }

    const slime = {
      id: nextEnemyId('slime'),
      species: 'slime',
      skinKey: 'slime_' + slimeTier,
      slimeTier,
      shellCracked: false,
      wrongFirstCharCount: 0,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      baseRadius: rad,
      baseSpeed,
      radius: finalRad,
      isKing,
      isBig,
      maxWords: wordsNeed,
      wordsLeft: wordsNeed,
      speed: finalSpeed,
      alive: true,
      weakened: false,
      seed: Math.random() * 10,
      word,
      typedIdx: 0,
      hadMistake: false,
      usedTab: false,
      markedWeakInWord: false,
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
    if (this._destroyed) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastMs) / 1000));
    this.lastMs = now;
    this._step(rawDt);
    if (this.phase === 'PLAYING' || this._renderDirty) {
      this.renderer.render(this);
      this._renderDirty = false;
    }
    this._rafId = window.requestAnimationFrame(this._loop);
  }

  _step(rawDt) {
    this.time += rawDt;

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
      const ratio = this.shakeTimer / Math.max(0.01, this.shakeMaxDuration || this.cfg.shakeDuration);
      const amp = this.shakeAmp * ratio;
      this.shake.x = (Math.random() - 0.5) * 2 * amp;
      this.shake.y = (Math.random() - 0.5) * 2 * amp;
    } else {
      this.shakeAmp = 0;
      this.shakeMaxDuration = this.cfg.shakeDuration;
      this.shake.x = 0;
      this.shake.y = 0;
    }

    if (this.waveBanner) {
      this.waveBanner.timer -= rawDt;
      if (this.waveBanner.timer <= 0) this.waveBanner = null;
    }

    if (this.phase !== 'PLAYING') return;

    if (this.bossVictoryActive) {
      this.bossVictoryTimer -= rawDt;
      this._stepBoltsAndFx(rawDt);
      this._stepGoldCoins(rawDt);
      if (this.bossVictoryTimer <= -0.8 && this.goldCoins.length > 0) {
        if (this.runState) {
          for (const coin of this.goldCoins) {
            const val = Math.max(1, Math.round(Number(coin.value) || 0));
            addRunGold(this.runState, val);
            emit(EVENTS.GOLD_COLLECTED, {
              amount: val,
              totalGold: this.runState.gold,
              x: coin.x,
              y: coin.y,
            });
          }
        }
        this.goldCoins = [];
      }
      if ((this.bossVictoryTimer <= 0 && this.goldCoins.length === 0) || this.bossVictoryTimer <= -0.8) {
        const fallbackFloorGate = (this.wordStore && typeof this.wordStore.getFloorMasteryProgress === 'function')
          ? this.wordStore.getFloorMasteryProgress(this.floor)
          : null;
        const info = this._bossVictoryInfo || {
          bossNameVi: 'BOSS',
          cefr: (this.floorMeta && this.floorMeta.cefr) || 'A1',
          floor: this.floor,
          floorInCefr: (this.floorMeta && this.floorMeta.floorInCefr) || 1,
          totalFloorsInCefr: (this.floorMeta && this.floorMeta.totalFloorsInCefr) || 5,
          shardsEarned: 15,
          totalShards: loadMetaShards(),
          isBossTest: this.bossOverrideNum != null,
          bossTestNum: this.bossOverrideNum,
          floorGate: fallbackFloorGate,
          allowUnlockNext: this.bossOverrideNum == null && Boolean(!fallbackFloorGate || fallbackFloorGate.unlocked),
        };
        const bossTestNum = info.bossTestNum != null ? info.bossTestNum : this.bossOverrideNum;
        const gateLocked = Boolean(info.floorGate && !info.floorGate.unlocked);
        const allowUnlockNext = info.allowUnlockNext != null
          ? Boolean(info.allowUnlockNext)
          : (!info.isBossTest && !gateLocked);
        info.gold = this.runState ? this.runState.gold : 0;
        this.bossVictoryActive = false;
        this.bossVictoryPullCoins = false;
        this.phase = 'ENDED';
        this._renderDirty = true;
        this._clearKeys();
        this._syncHud(false);
        const onNext = () => {
          if (info.isBossTest) return this.startBossTest(bossTestNum);
          if (gateLocked) return this.startRun(this.floor);
          return this.startRun(this.floor + 1);
        };
        const onHome = () => this.returnToHome();
        const onStudy = (gateLocked && this.ui && typeof this.ui.openNextStudyLesson === 'function')
          ? () => {
              this.returnToHome();
              this.ui.openNextStudyLesson();
            }
          : undefined;
        if (this.ui && typeof this.ui.showBossVictory === 'function') {
          this.ui.showBossVictory(info, onNext, onHome, onStudy);
        } else if (info.isBossTest) {
          this.returnToHome();
        } else if (allowUnlockNext) {
          this.startRun(this.floor + 1);
        } else {
          this.returnToHome();
        }
      }
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      return;
    }

    const dt = rawDt;
    if (this.runMode === 'practice' && this.practiceState) {
      const pr = stepPracticeState(this.practiceState, dt);
      if (pr && pr.speedIncreased) {
        const pct = Math.round((pr.speedMultiplier - 1) * 100);
        this.waveBanner = { text: '⚡ Quái tăng tốc (+' + pct + '%)!', timer: 1.5, duration: 1.5, kind: 'surge' };
        this._syncHud(false);
      }
    }
    if (this.input && typeof this.input.step === 'function') {
      this.input.step(dt);
    }
    if (this.dashBufferTimer > 0) this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);

    this._stepPlayer(dt);
    this._stepChests(dt);
    this._stepSlimes(dt);
    this._stepGoldCoins(dt);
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
    const k = 1 - Math.exp(-this.cfg.cameraLerp * dt);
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
    p.inMoveMode = Boolean((this.input && this.input.isInMoveMode()) || mv.active);

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      const phantomSpd = (this.runState && hasRelic(this.runState, 'phantom_step')) ? 1.20 : 1.0;
      const dashSpd = c.dashSpeed * (1 + this.cardCount('wind_step') * 0.22) * phantomSpd;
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
      const passive = this._getActiveWeaponPassive();
      const targetSpeed = c.playerSpeed * (passive.moveSpeedMult || 1);
      if (mv.active) {
        const tvx = mv.dx * targetSpeed;
        const tvy = mv.dy * targetSpeed;
        const dvx = tvx - p.vx, dvy = tvy - p.vy;
        const dvLen = Math.hypot(dvx, dvy);
        const maxStep = (targetSpeed / Math.max(0.01, c.accel)) * dt;
        if (dvLen <= maxStep) { p.vx = tvx; p.vy = tvy; }
        else { p.vx += (dvx / dvLen) * maxStep; p.vy += (dvy / dvLen) * maxStep; }
        if (!this.lockedTarget) p.aimAngle = Math.atan2(mv.dy, mv.dx);
      } else {
        const spd = Math.hypot(p.vx, p.vy);
        const brake = (targetSpeed / Math.max(0.01, c.friction)) * dt;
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
    // Trượt tròn mượt quanh các trụ đá (không kẹt góc!)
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
          if (vn < 0) {
            ent.vx -= vn * nx;
            ent.vy -= vn * ny;
          }
        }
      }
    }

    // Kẹp gọn trong biên rừng 2400×1600
    const m = this.cfg.worldMargin + radius;
    if (ent.x < m) { ent.x = m; if (projectVelocity && ent.vx < 0) ent.vx = 0; }
    if (ent.x > this.worldW - m) { ent.x = this.worldW - m; if (projectVelocity && ent.vx > 0) ent.vx = 0; }
    if (ent.y < m) { ent.y = m; if (projectVelocity && ent.vy < 0) ent.vy = 0; }
    if (ent.y > this.worldH - m) { ent.y = this.worldH - m; if (projectVelocity && ent.vy > 0) ent.vy = 0; }

    if (this.walkablePolygon && this.walkablePolygon.length >= 3) {
      const clamped = clampPointToPolygon(ent.x, ent.y, this.walkablePolygon, radius + 8);
      if (clamped.clamped) {
        ent.x = clamped.x;
        ent.y = clamped.y;
      }
    }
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

    const archetypeCtx = {
      player: p,
      obstacles: this.obstacles,
      worldW: this.worldW,
      worldH: this.worldH,
      worldMargin: c.worldMargin,
      audio: this.audio,
      onPlayerHit: (atk) => this._damagePlayer(atk),
    };

    dictationQueue.step(dt, this.audio, (bat) => {
      if (bat && bat.alive) fireBatOrb(bat, archetypeCtx);
    });

    for (let i = this.slimes.length - 1; i >= 0; i--) {
      const s = this.slimes[i];
      if (!s.alive) {
        if (s.species === 'bat') cleanupBat(s);
        this.slimes.splice(i, 1);
        continue;
      }

      if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
      if (s.hitBounce > 0) s.hitBounce = Math.max(0, s.hitBounce - dt * 8.5);
      if (s.wrongFlash > 0) s.wrongFlash = Math.max(0, s.wrongFlash - dt);
      if (s.slowTimer > 0) s.slowTimer = Math.max(0, s.slowTimer - dt);

      const species = s.species || 'slime';
      if (species === 'slime') {
        if (Math.hypot(s.vx, s.vy) > 1) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vx *= Math.pow(0.012, dt);
          s.vy *= Math.pow(0.012, dt);
        }

        if (s.stunTimer > 0) {
          s.stunTimer = Math.max(0, s.stunTimer - dt);
          s.state = 'MOVE';
          s.telegraph = null;
          this._resolveObstacleSliding(s, s.radius, false);
          continue;
        }

        // Slime Vua gọi thêm đàn hỗ trợ (giữ đúng trần strictPeakCap)
        if (s.isKing) {
          s.summonCd -= dt;
          const strictPeakCap = this._getStrictPeakCap();
          if (s.summonCd <= 0 && this.slimes.length < strictPeakCap) {
            s.summonCd = 6.5;
            this._spawnSlimeFromMapEdge('normal', false);
            this._addPopup(s.x, s.y - s.radius - 26, '👑 Slime Vua gọi đàn!', '#ffd43b', false);
          }
        }

        const offscreenRush = !this._isInViewport(s) ? 1.65 : 1.0;
        const slowFactor = (this.runState && hasRelic(this.runState, 'frost_rune')) ? 0.70 : 0.85;
        const practiceSpdMult = (this.runMode === 'practice' && this.practiceState) ? this.practiceState.speedMultiplier : 1.0;
        const speedMult = (s.slowTimer > 0 ? slowFactor : 1.0) * (s.weakened ? 0.72 : 1.0) * offscreenRush * practiceSpdMult;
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

          this._applySoftSeparation(s, dt);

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
      } else if (s.isBoss) {
        const bossArch = this._getArchetypeForEntity(s);
        const bossCtx = this._buildBossContext();
        bossArch.update(s, dt, bossCtx);
      } else {
        // Sói Đảo Chữ / Dơi Sóng Âm / Pháp Sư Điền Câu
        getArchetype(species).update(s, dt, archetypeCtx);

        // Giãn mềm giữa quái (KHÔNG đẩy Sói đang gồng hoặc lao để giữ nguyên đường lao đỏ sắc nét)
        if (!(species === 'wolf' && (s.state === 'telegraph' || s.state === 'dash'))) {
          this._applySoftSeparation(s, dt);
        }
      }

      this._resolveObstacleSliding(s, s.radius, false);
    }

    this._stepAnagramOrbs(dt);
    this._stepBossPillars(dt);
    this._stepEnemyProjectiles(dt);
    this._stepHazardRings(dt);
    this._stepSonicWaves(dt);
    this._syncClozeBanner();
  }

  _stepAnagramOrbs(dt) {
    const p = this.player;
    const boss = this.activeBoss;
    const m = this.cfg.worldMargin;
    for (let i = this.anagramOrbs.length - 1; i >= 0; i--) {
      const orb = this.anagramOrbs[i];
      if (!orb.alive) {
        this.anagramOrbs.splice(i, 1);
        continue;
      }
      if (orb.wrongFlash > 0) orb.wrongFlash = Math.max(0, orb.wrongFlash - dt);
      if (orb.hitFlash > 0) orb.hitFlash = Math.max(0, orb.hitFlash - dt);
      if (orb.hitBounce > 0) orb.hitBounce = Math.max(0, orb.hitBounce - dt * 8);

      if (orb.reflected) {
        if (!boss || !boss.alive) {
          this.anagramOrbs.splice(i, 1);
          continue;
        }
        const dx = boss.x - orb.x;
        const dy = boss.y - orb.y;
        const dist = Math.hypot(dx, dy) || 1;
        const spd = 560;
        orb.vx = (dx / dist) * spd;
        orb.vy = (dy / dist) * spd;
        orb.x += orb.vx * dt;
        orb.y += orb.vy * dt;
        if (dist <= boss.radius + orb.radius) {
          const bossCtx = this._buildBossContext();
          onOrbReflected(boss, bossCtx);
          this.shockwaves.push({ x: boss.x, y: boss.y, startR: 12, maxR: 96, color: '#6ce8ff', life: 0.3, maxLife: 0.3 });
          this._spawnBurst(boss.x, boss.y, '#6ce8ff', 14);
          this._triggerShake(8, 0.18);
          this.audio.playWordFinisher(false);
          this.anagramOrbs.splice(i, 1);
        }
        continue;
      }

      const dx = p.x - orb.x;
      const dy = p.y - orb.y;
      const dist = Math.hypot(dx, dy) || 1;
      const spd = orb.speed || 145;
      orb.vx = (dx / dist) * spd;
      orb.vy = (dy / dist) * spd;
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      if (dist <= orb.radius + p.hitboxRadius) {
        if (this.lockedTarget === orb) this.lockedTarget = null;
        this._spawnBurst(orb.x, orb.y, '#ff7b54', 10);
        if (p.invulnTimer <= 0) {
          this._damagePlayer({ species: 'boss_bat_lord', customDamage: 20 });
        }
        this.anagramOrbs.splice(i, 1);
        continue;
      }

      if (orb.x < m - 80 || orb.x > this.worldW - m + 80 || orb.y < m - 80 || orb.y > this.worldH - m + 80) {
        if (this.lockedTarget === orb) this.lockedTarget = null;
        this.anagramOrbs.splice(i, 1);
      }
    }
  }

  _stepBossPillars(dt) {
    for (let i = this.bossPillars.length - 1; i >= 0; i--) {
      const pl = this.bossPillars[i];
      if (!pl.alive) {
        this.bossPillars.splice(i, 1);
        continue;
      }
      if (pl.wrongFlash > 0) pl.wrongFlash = Math.max(0, pl.wrongFlash - dt);
      if (pl.hitFlash > 0) pl.hitFlash = Math.max(0, pl.hitFlash - dt);
      if (pl.hitBounce > 0) pl.hitBounce = Math.max(0, pl.hitBounce - dt * 8);
    }
  }

  _stepGoldCoins(dt) {
    if (!this.goldCoins || this.goldCoins.length === 0) return;
    const p = this.player;
    const m = this.cfg.worldMargin + 16;
    const passive = this._getActiveWeaponPassive();
    const hasMagnet = Boolean(this.runState && hasRelic(this.runState, 'gold_magnet'));
    const pullAllCoins = Boolean(this.pendingPostRoomMap || this.bossVictoryActive || this.bossVictoryPullCoins);
    const magnetRadius = pullAllCoins ? 9999 : ((hasMagnet ? 300 : 120) * (passive.goldMagnetMult || 1));
    const damp = Math.pow(0.06, dt);

    for (let i = this.goldCoins.length - 1; i >= 0; i--) {
      const coin = this.goldCoins[i];
      coin.bobPhase = (coin.bobPhase || 0) + dt * 5;
      const dx = p.x - coin.x;
      const dy = p.y - coin.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 24) {
        if (this.runState) {
          addRunGold(this.runState, coin.value);
          emit(EVENTS.GOLD_COLLECTED, {
            amount: coin.value,
            totalGold: this.runState.gold,
            x: coin.x,
            y: coin.y,
          });
        }
        this._playCoinChime();
        this._spawnBurst(coin.x, coin.y, '#ffd43b', 4);
        this.goldCoins.splice(i, 1);
        continue;
      }

      if (dist <= magnetRadius && dist > 0.01) {
        const pullSpd = pullAllCoins ? 900 : (hasMagnet ? 520 : 400);
        coin.vx = (dx / dist) * pullSpd;
        coin.vy = (dy / dist) * pullSpd;
      } else {
        coin.vx *= damp;
        coin.vy *= damp;
      }

      coin.x = Math.max(m, Math.min(this.worldW - m, coin.x + coin.vx * dt));
      coin.y = Math.max(m, Math.min(this.worldH - m, coin.y + coin.vy * dt));
    }
  }

  _applySoftSeparation(s, dt) {
    for (const o of this.slimes) {
      if (o === s || !o.alive) continue;
      const sdx = s.x - o.x;
      const sdy = s.y - o.y;
      const sd = Math.hypot(sdx, sdy);
      const minD = Math.max(SOFT_SEPARATION_RADIUS, s.radius + o.radius + 24);
      if (sd < minD) {
        const nx = sd > 0.01 ? sdx / sd : Math.cos((s.seed || 0) * 6.28);
        const ny = sd > 0.01 ? sdy / sd : Math.sin((s.seed || 0) * 6.28);
        const strength = (minD - sd) / minD;
        s.x += nx * SOFT_SEPARATION_FORCE * strength * dt;
        s.y += ny * SOFT_SEPARATION_FORCE * strength * dt;
      }
    }
  }

  _stepEnemyProjectiles(dt) {
    const p = this.player;
    const m = this.cfg.worldMargin;
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const proj = this.enemyProjectiles[i];
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.life -= dt;

      let remove = proj.life <= 0
        || proj.x < m - proj.radius
        || proj.x > this.worldW - m + proj.radius
        || proj.y < m - proj.radius
        || proj.y > this.worldH - m + proj.radius;

      if (!remove) {
        for (const obs of this.obstacles) {
          if (Math.hypot(proj.x - obs.x, proj.y - obs.y) < obs.r + proj.radius) {
            this._spawnBurst(proj.x, proj.y, proj.color || '#6ce8ff', 6);
            remove = true;
            break;
          }
        }
      }

      if (!remove) {
        const hitDist = proj.radius + p.hitboxRadius;
        if (Math.hypot(p.x - proj.x, p.y - proj.y) <= hitDist) {
          if (p.invulnTimer <= 0) {
            this._damagePlayer({ species: 'bat', customDamage: 20 });
            remove = true;
          }
        }
      }

      if (remove) {
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }

  _stepHazardRings(dt) {
    const p = this.player;
    for (let i = this.hazardRings.length - 1; i >= 0; i--) {
      const ring = this.hazardRings[i];
      ring.remaining -= dt;
      if (ring.remaining <= 0) {
        this.shockwaves.push({
          x: ring.x,
          y: ring.y,
          startR: 10,
          maxR: ring.radius,
          color: '#ff5c5c',
          life: 0.28,
          maxLife: 0.28,
        });
        this._spawnBurst(ring.x, ring.y, '#ff5c5c', 12);
        const pd = Math.hypot(p.x - ring.x, (p.y - ring.y) / 0.78);
        if (pd <= ring.radius + p.hitboxRadius - 6 && p.invulnTimer <= 0) {
          this._damagePlayer({ species: 'mage', customDamage: 20 });
        }
        this.hazardRings.splice(i, 1);
      }
    }
  }

  _stepSonicWaves(dt) {
    for (let i = this.sonicWaves.length - 1; i >= 0; i--) {
      const w = this.sonicWaves[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.sonicWaves.splice(i, 1);
        continue;
      }
      if (w.enemyId) {
        for (const e of this.slimes) {
          if (e.alive && e.id === w.enemyId) {
            w.x = e.x;
            w.y = e.y;
            break;
          }
        }
      }
      const u = 1 - w.life / Math.max(0.01, w.maxLife);
      w.radius = 18 + (w.maxR - 18) * u;
    }
  }

  _syncClozeBanner() {
    let payload = null;
    if (this.activeBoss && this.activeBoss.alive && this.activeBoss.species === 'boss_arch_mage') {
      payload = getBossClozeBannerPayload(this.activeBoss);
    } else {
      let targetMage = null;
      if (this.lockedTarget && this.lockedTarget.alive && this.lockedTarget.species === 'mage') {
        targetMage = this.lockedTarget;
      } else {
        let bestD = Infinity;
        for (const e of this.slimes) {
          if (!e.alive || e.species !== 'mage' || !this._isInViewport(e)) continue;
          const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
          if (d < bestD) {
            bestD = d;
            targetMage = e;
          }
        }
      }
      payload = targetMage ? getClozeBannerPayload(targetMage) : null;
    }

    const key = payload
      ? `${payload.enemyId}|${payload.typedCount}|${payload.hintVi}|${payload.hard ? 1 : 0}|${payload.sentence || ''}`
      : '';

    if (key !== this._lastClozeBannerKey) {
      this._lastClozeBannerKey = key;
      this.activeClozeBanner = payload;
      emit(EVENTS.CLOZE_BANNER_SET, payload);
    } else if (payload) {
      this.activeClozeBanner = payload;
    }
  }

  _stepFloorSpawner(dt) {
    const c = this.cfg;
    if (this.runMode === 'practice') {
      const practiceMaxActive = this.practiceState ? this.practiceState.maxActive : 4;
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

    // Wave Director 3 Pha (trần cứng 6 ở Tầng 1–2, 7 ở Tầng 3+)
    const wd = this._getWaveDirectorState();
    this.wavePhase = wd.phase;

    // Vừa bước vào Pha 3 (65%): thông báo cao trào + triệu hồi Slime Vua ở Tầng Boss
    if (wd.phase === 3 && !this.surgeAnnounced && this.pendingSpawns > 0) {
      this.surgeAnnounced = true;
      this.waveBanner = {
        text: this.kingPendingOnFloor ? '👑 SLIME VUA & ĐỢT QUÁI TRÀN TỚI!' : '🔥 ĐỢT QUÁI TRÀN TỚI!',
        timer: 1.5,
        duration: 1.5,
        kind: 'surge',
      };
      this.audio.playCardPick();
      this.spawnTimer = Math.min(this.spawnTimer, 0.25);

      if (this.kingPendingOnFloor && this.pendingSpawns > 0 && this.slimes.length < wd.strictPeakCap) {
        this._spawnSlimeFromMapEdge('king', false);
        this.kingPendingOnFloor = false;
        this.pendingSpawns -= 1;
        this.floorSpawnedCount += 1;
        this.spawnSector = (this.spawnSector + 3) % 8;
      }
    }

    // Chống trống sân: hết quái sống -> gọi đợt mới sau 0.35s
    if (this.slimes.length === 0 && this.pendingSpawns > 0) {
      this.wasAtPeakCap = false;
      this.spawnTimer = Math.min(this.spawnTimer, SPAWN_DELAY_EMPTY);
    }

    if (this.pendingSpawns > 0) {
      if (this.slimes.length >= wd.currentCap) {
        this.wasAtPeakCap = true;
      } else {
        if (this.wasAtPeakCap) {
          this.wasAtPeakCap = false;
          this.spawnTimer = wd.refillMin + Math.random() * (wd.refillMax - wd.refillMin);
        }
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const room = Math.min(wd.burstMax, wd.currentCap - this.slimes.length, this.pendingSpawns);
          for (let b = 0; b < room; b++) {
            const spawnKingNow = this.kingPendingOnFloor && wd.phase === 3;
            const kind = spawnKingNow ? 'king' : ((wd.bigChance > 0 && Math.random() < wd.bigChance) ? 'big' : 'normal');
            const forceUnlearned = !spawnKingNow && this.floor >= 3 && this.floorSpawnedCount === 2;
            this._spawnSlimeFromMapEdge(kind, forceUnlearned);
            if (spawnKingNow) this.kingPendingOnFloor = false;
            this.pendingSpawns -= 1;
            this.floorSpawnedCount += 1;
            this.spawnSector = (this.spawnSector + 3) % 8;
          }
          if (this.slimes.length >= wd.currentCap) {
            this.wasAtPeakCap = true;
          }
          this.spawnTimer = Math.max(wd.refillMin, wd.interval * (0.88 + Math.random() * 0.24));
        }
      }
    }

    // Phòng Boss không dùng Wave Director thường
    if (this.activeBoss && this.activeBoss.alive) return;

    // Hạ hết toàn bộ quái của phòng -> mở Bản đồ 5 tầng (hoặc chuyển tầng nếu không có runState)
    if (this.pendingSpawns === 0 && this.slimes.length === 0) {
      if (this.runState) {
        if (!this.pendingPostRoomMap) {
          this.pendingPostRoomMap = true;
          this.roomClearDelay = 0.85;

          if (this.revengeWaveActive) {
            const reward = this.revengeWaveRewardGold || 60;
            addRunGold(this.runState, reward);
            this._addPopup(this.player.x, this.player.y - 52, `⛩️ Đền Phục Thù Hoàn Tất! +${reward} Vàng`, '#ffd43b', true);
            this.revengeWaveActive = false;
            this.revengeWaveRewardGold = 0;
            this.revengeWaveWords = [];
          } else {
            this._addPopup(this.player.x, this.player.y - 48, '✨ Dọn sạch phòng! Mở bản đồ...', '#ffd43b', true);
          }

          markCurrentNodeCompleted(this.runState);
          this.audio.playChestReward();
          emit('FLOOR_CLEARED', { floor: this.floor, floorMeta: this.floorMeta });
          this._syncHud(false);
        } else {
          this.roomClearDelay -= dt;
          if (this.roomClearDelay <= 0) {
            this._openRunMap();
          }
        }
        return;
      }

      if (!this.floorTransitionActive) {
        this.floorTransitionActive = true;
        this.floorTransitionTimer = FLOOR_TRANSITION_SEC;

        if (this.player.hp < this.player.maxHp) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + FLOOR_CLEAR_HEAL_HP);
          this._addPopup(this.player.x, this.player.y - 44, `❤️ +${FLOOR_CLEAR_HEAL_HP} Máu`, '#ff7a6b', true);
        }

        const cur = this.floorMeta || this._getFloorInfo(this.floor);
        const nxt = this._getFloorInfo(this.floor + 1);
        this.waveBanner = {
          text: `✨ VƯỢT QUA ${cur.cefr} · TẦNG ${cur.floorInCefr}/${cur.totalFloorsInCefr} → ${nxt.cefr} · TẦNG ${nxt.floorInCefr}/${nxt.totalFloorsInCefr}`,
          timer: FLOOR_TRANSITION_SEC,
          duration: FLOOR_TRANSITION_SEC,
          kind: 'clear',
        };
        this.audio.playChestReward();
        emit('FLOOR_CLEARED', { floor: this.floor, floorMeta: this.floorMeta });
        this._syncHud(false);
      } else {
        this.floorTransitionTimer -= dt;
        if (this.floorTransitionTimer <= 0) {
          this._startFloor(this.floor + 1);
        }
      }
    }
  }

  _damagePlayer(attacker) {
    const p = this.player;
    if (p.invulnTimer > 0) return;

    if (attacker && attacker.word && !attacker.word.learned) {
      this.unlearnedBlockerLesson = attacker.word.lesson;
    }

    if (this.runMode === 'practice' && this.practiceState) {
      const hr = onPracticeHit(this.practiceState);
      if (hr.blockedByArmor) {
        p.invulnTimer = 0.65;
        this.audio.playShieldBlock();
        if (attacker && attacker.x != null && attacker.y != null) {
          const ax = attacker.x - p.x;
          const ay = attacker.y - p.y;
          const al = Math.hypot(ax, ay) || 1;
          attacker.x += (ax / al) * 55;
          attacker.y += (ay / al) * 55;
          this._resolveObstacleSliding(attacker, attacker.radius || 20, false);
        }
        this.shockwaves.push({ x: p.x, y: p.y, startR: 12, maxR: 72, color: '#ffd43b', life: 0.28, maxLife: 0.28 });
        this._addPopup(p.x, p.y - 34, '🛡️ Giáp Bất Tử!', '#ffd43b', true);
        this._syncHud(false);
        return;
      }
      p.invulnTimer = this.cfg.playerInvulnHit;
      p.hitFlash = 0.18;
      this.combo = 0;
      this._cleanWordStreak = 0;
      this.audio.playPlayerHit();
      this._triggerShake(10, 0.22);
      this._spawnBurst(p.x, p.y, '#e8594f', 10);
      this._addPopup(p.x, p.y - 30, '-1 ❤️', '#ff7a6b', true);
      p.hp = Math.round((hr.heartsLeft / (this.practiceState.maxHearts || 5)) * p.maxHp);
      this._syncHud(false);
      if (hr.gameOver) this._endRun(false);
      return;
    }

    if (p.shield > 0) {
      p.shield -= 1;
      p.invulnTimer = 0.65;
      this.audio.playShieldBlock();
      this.shockwaves.push({ x: p.x, y: p.y, startR: 12, maxR: 72, color: '#38d9a9', life: 0.28, maxLife: 0.28 });
      this._addPopup(p.x, p.y - 34, '🛡️ Chắn Đòn!', '#38d9a9', true);
      this._syncHud(false);
      return;
    }

    const dmg = attacker && Number.isFinite(attacker.customDamage)
      ? attacker.customDamage
      : attacker
        ? (attacker.isKing ? (this.cfg.kingSlimeDamage || 34) : attacker.isBig ? (this.cfg.bigSlimeDamage || 26) : (this.cfg.slimeDamage || 18))
        : (this.cfg.slimeDamage || 18);

    p.hp = Math.max(0, p.hp - dmg);
    p.invulnTimer = this.cfg.playerInvulnHit;
    p.hitFlash = 0.18;
    this.combo = 0;
    this._cleanWordStreak = 0;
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
    const passive = this._getActiveWeaponPassive();
    const galeMult = (this.runState && hasRelic(this.runState, 'gale_knockback')) ? 1.45 : 1.0;
    const pushMult = (1 + this.cardCount('rune_push') * 0.75) * galeMult * (passive.knockbackMult || 1);
    const hasFrost = Boolean(this.runState && hasRelic(this.runState, 'frost_rune'));

    for (const b of this.bolts) {
      if (!b.active) continue;
      const tgt = b.target;
      if (!tgt || !tgt.alive) { b.active = false; continue; }
      const bSpd = b.speed || (c.boltSpeed * (passive.boltSpeedMult || 1));
      const dx = tgt.x - b.x, dy = tgt.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d < Math.max(24, bSpd * dt)) {
        if (!tgt.isPillar && !tgt.isAnagramOrb) {
          const isWolfLocked = tgt.species === 'wolf' && (tgt.state === 'telegraph' || tgt.state === 'dash');
          if (!isWolfLocked) {
            const kx = tgt.x - p.x, ky = tgt.y - p.y;
            const kl = Math.hypot(kx, ky) || 1;
            const basePush = (tgt.isKing || tgt.isBoss) ? c.knockbackPx * 0.35 : tgt.isBig ? c.knockbackPx * 0.65 : c.knockbackPx;
            const tierKbMult = tgt.slimeTier === 'red' ? (tgt.shellCracked ? 0.95 : 0.55) : 1.0;
            tgt.x += (kx / kl) * basePush * pushMult * tierKbMult;
            tgt.y += (ky / kl) * basePush * pushMult * tierKbMult;
            this._resolveObstacleSliding(tgt, tgt.radius, false);
          }
          if (hasFrost) tgt.slowTimer = Math.max(tgt.slowTimer || 0, 2.5);
          else if (passive.hitSlowSec > 0) tgt.slowTimer = Math.max(tgt.slowTimer || 0, passive.hitSlowSec);
        }

        tgt.hitFlash = Math.max(tgt.hitFlash || 0, c.hitFlashMs / 1000);
        tgt.hitBounce = 1.0;
        this._spawnBurst(b.x, b.y, (hasFrost || passive.hitSlowSec > 0) ? '#76deff' : b.color, 5);
        b.active = false;
        continue;
      }
      b.vx = (dx / d) * bSpd;
      b.vy = (dy / d) * bSpd;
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
    const weapon = this._getActiveWeapon();
    const passive = (weapon && weapon.passive) ? weapon.passive : {};
    const spd = this.cfg.boltSpeed * (passive.boltSpeedMult || 1);
    const ang = Math.atan2(target.y - this.player.y, target.x - this.player.x);
    b.x = this.player.x + Math.cos(ang) * 18;
    b.y = this.player.y + Math.sin(ang) * 18 - 6;
    b.speed = spd;
    b.vx = Math.cos(ang) * spd;
    b.vy = Math.sin(ang) * spd;
    b.target = target;
    b.vfxType = (weapon && weapon.vfxType) ? weapon.vfxType : 'sword';
    const hasFrost = Boolean(this.runState && hasRelic(this.runState, 'frost_rune'));
    b.color = hasFrost ? '#76deff' : ((weapon && weapon.boltColor) || (charIdx % 2 === 0 ? '#ffd43b' : '#38d9a9'));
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
    if (this.screenShakeEnabled === false) return;
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    if (dur >= this.shakeTimer) {
      this.shakeMaxDuration = Math.max(0.01, dur);
      this.shakeTimer = dur;
    }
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
      floorInfo: this.floorInfo,
      remainingSlimes,
      isPractice: this.runMode === 'practice',
      weaponId: this.equippedWeaponId || 'rune_sword',
      practiceState: (this.runMode === 'practice' && this.practiceState) ? {
        phase: this.practiceState.phase,
        immortalArmor: this.practiceState.immortalArmor,
        hearts: this.practiceState.hearts,
        maxHearts: this.practiceState.maxHearts,
        phase1Kills: this.practiceState.phase1Kills,
        phase1TargetKills: this.practiceState.phase1TargetKills,
        speedSteps: this.practiceState.speedSteps,
        speedMultiplier: this.practiceState.speedMultiplier,
      } : null,
      kills: this.totalKills,
      practiceWordCount: this.practiceWords.length,
      combo: this.combo,
      popCombo: Boolean(popCombo),
      gold: this.runState ? this.runState.gold : 0,
      shards: this.runState ? this.runState.shards : loadMetaShards(),
      activeRelics: this.runState && Array.isArray(this.runState.activeRelics) ? this.runState.activeRelics.slice() : [],
      roomType: this.runState ? this.runState.roomType : 'combat',
      boss: this.activeBoss && this.activeBoss.alive ? {
        nameVi: this.activeBoss.bossNameVi,
        maxBars: this.activeBoss.maxBars,
        currentBar: this.activeBoss.currentBar,
        barProgress: this.activeBoss.barProgress,
        barTarget: this.activeBoss.barTarget,
        invulnerable: Boolean(this.activeBoss.invulnerable),
      } : null,
      cards: this.cardOrder.map((id) => {
        const def = this.cfg.UPGRADE_CARDS.find((c) => c.id === id);
        return { id, icon: def.icon, name: def.name, desc: def.desc, count: this.cards[id] };
      }),
    });
  }
}

if (typeof window !== 'undefined') {
  window.ArenaGame = ArenaGame;
}

export default ArenaGame;
