/* ============================================================================
   RENDERER CANVAS 2D HIGH-DPI — BẢN ĐỒ RỘNG 2400×1600, RƯƠNG CỔ NGỮ & 4 HẠNG SLIME
   - Nền tĩnh 2400×1600 vẽ sẵn 1 lần lên Offscreen Canvas 1x (60fps siêu nhẹ)
   - Vẽ nhân vật, Slime 4 hạng & trụ đá qua skinRegistry (có fallback tương phản cao)
   - Bảng từ dùng getSlimePrompt(slime), luôn cố định PHÍA TRÊN đầu Slime
   - KHÔNG dùng ctx.shadowBlur trong vòng lặp 60fps để giữ mượt 1280×800
   ============================================================================ */
import { getSlimePrompt } from '../enemies/slimeSystem.js';
import { getArchetype } from '../enemies/enemyRegistry.js';
import { kingSlime } from '../enemies/bosses/kingSlime.js';
import { batLordBoss } from '../enemies/bosses/batLord.js';
import { archMage } from '../enemies/bosses/archMage.js';
import { scrambleWord } from '../data/wordStore.js';
import { skinRegistry, fallbackDraw } from './skinRegistry.js';

const INK = '#332013';

function resolveArchetype(species) {
  if (species === 'boss_king_slime') return kingSlime;
  if (species === 'boss_bat_lord') return batLordBoss;
  if (species === 'boss_arch_mage') return archMage;
  return getArchetype(species);
}

function resolveSkinKey(entity) {
  const sp = (entity && entity.species) || 'slime';
  if (sp === 'boss_king_slime') return 'slime_green';
  if (sp === 'boss_bat_lord') return 'bat';
  if (sp === 'boss_arch_mage') return 'mage';
  if (sp === 'wolf') return 'wolf';
  if (sp === 'bat') return 'bat';
  if (sp === 'mage') return 'mage';
  return 'slime_' + ((entity && entity.slimeTier) || (entity && entity.word && !entity.word.learned ? 'wall' : 'green'));
}

function getActiveBoss(state) {
  if (!state) return null;
  if (state.boss && state.boss.alive !== false) return state.boss;
  if (Array.isArray(state.slimes)) {
    for (let i = 0; i < state.slimes.length; i++) {
      const s = state.slimes[i];
      if (s && s.alive && s.isBoss) return s;
    }
  }
  return null;
}

function getBossIcon(species) {
  if (species === 'boss_king_slime') return '👑';
  if (species === 'boss_bat_lord') return '🦇';
  if (species === 'boss_arch_mage') return '🧙';
  return '👑';
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class ArenaRenderer {
  constructor(canvas, cfg) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cfg = cfg;
    this.worldW = cfg.worldWidth;
    this.worldH = cfg.worldHeight;
    this.cx = this.worldW / 2;
    this.cy = this.worldH / 2;

    this.viewW = 1280;
    this.viewH = 800;
    this.dpr = 1;

    this.fireflies = [];
    for (let i = 0; i < 65; i++) {
      this.fireflies.push({
        bx: 140 + Math.random() * (this.worldW - 280),
        by: 140 + Math.random() * (this.worldH - 280),
        ph: Math.random() * Math.PI * 2,
        spd: 0.5 + Math.random() * 0.7,
        r: 1.6 + Math.random() * 1.6,
      });
    }

    this._vignetteGrad = null;
    this._activeLayout = null;
    this._activeBiome = 'A1';

    // Vẽ sẵn nền tĩnh 2400×1600 ở tỷ lệ 1x đúng 1 lần duy nhất
    this._bgCanvas = this._bakeWorldBackground();
  }

  setLayout(layout, floorMeta) {
    this._activeLayout = layout || null;
    this._activeBiome = (floorMeta && floorMeta.cefr)
      ? String(floorMeta.cefr).toUpperCase()
      : (this._activeBiome || 'A1');
    this._bgCanvas = this._bakeWorldBackground();
  }

  resize(w, h) {
    const rawDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    this.dpr = Math.min(rawDpr, 2);
    this.viewW = Math.max(320, w);
    this.viewH = Math.max(240, h);
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
    this.canvas.style.width = this.viewW + 'px';
    this.canvas.style.height = this.viewH + 'px';
    this._vignetteGrad = this.ctx.createRadialGradient(
      this.viewW / 2,
      this.viewH / 2,
      Math.min(this.viewW, this.viewH) * 0.36,
      this.viewW / 2,
      this.viewH / 2,
      Math.max(this.viewW, this.viewH) * 0.76
    );
    this._vignetteGrad.addColorStop(0, 'rgba(0,0,0,0)');
    this._vignetteGrad.addColorStop(1, 'rgba(24, 17, 11, 0.36)');
  }

  _traceSmoothPath(ctx, pts) {
    if (!pts || pts.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) return;
    if (pts.length === 2) {
      ctx.lineTo(pts[1].x, pts[1].y);
      return;
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  _bakeWorldBackground() {
    const c = document.createElement('canvas');
    c.width = this.worldW;
    c.height = this.worldH;
    const ctx = c.getContext('2d');
    const cx = this.cx;
    const cy = this.cy;
    const layout = this._activeLayout;
    const biomeKey = String(this._activeBiome || 'A1').toUpperCase();

    const BIOME_PALETTES = {
      A1: ['#618555', '#4c6e46', '#334d31'],
      A2: ['#86944f', '#667a41', '#425230'],
      B1: ['#7b8473', '#5c6656', '#3e473b'],
      B2: ['#56738a', '#40596e', '#2b3e4f'],
      C1: ['#7c6c56', '#5a4e42', '#39322c'],
      C2: ['#9b9272', '#746c54', '#4d4637'],
    };
    const pal = BIOME_PALETTES[biomeKey] || BIOME_PALETTES.A1;

    const refW = (layout && Number(layout.width) > 0) ? Number(layout.width) : this.worldW;
    const refH = (layout && Number(layout.height) > 0) ? Number(layout.height) : this.worldH;
    const sxScale = this.worldW / refW;
    const syScale = this.worldH / refH;
    const sAvg = (sxScale + syScale) * 0.5;

    const resolvePt = (pt) => {
      if (!pt) return { x: cx, y: cy };
      const x = typeof pt.x === 'number' ? pt.x : (Number(pt.xRatio) || 0) * this.worldW;
      const y = typeof pt.y === 'number' ? pt.y : (Number(pt.yRatio) || 0) * this.worldH;
      return { x, y };
    };
    const resolvePts = (arr) => (Array.isArray(arr) ? arr.map(resolvePt) : []);

    // 1) Nền bãi cỏ sáng rõ theo CEFR (CONTRACT.md)
    const bg = ctx.createRadialGradient(cx, cy, 120, cx, cy, this.worldW * 0.65);
    bg.addColorStop(0, pal[0]);
    bg.addColorStop(0.55, pal[1]);
    bg.addColorStop(1, pal[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.worldW, this.worldH);

    // 2) Lát lặp floor_tile.png nếu có; ngược lại vẽ mảng cỏ hữu cơ
    const tileImg = (skinRegistry && typeof skinRegistry.getFloorTile === 'function')
      ? skinRegistry.getFloorTile()
      : null;
    if (tileImg) {
      const pat = ctx.createPattern(tileImg, 'repeat');
      if (pat) {
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, this.worldW, this.worldH);
        ctx.restore();
      }
    } else {
      for (let i = 0; i < 240; i++) {
        const px = 90 + ((i * 227) % (this.worldW - 180));
        const py = 90 + ((i * 353) % (this.worldH - 180));
        const rad = 32 + (i % 5) * 20;
        const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
        g.addColorStop(
          0,
          i % 3 === 0
            ? 'rgba(136, 174, 108, 0.22)'
            : i % 3 === 1
              ? 'rgba(42, 66, 42, 0.16)'
              : 'rgba(148, 126, 86, 0.12)'
        );
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
    }

    // 2b) Phủ sắc độ ánh sáng dịu theo lightingPreset (alpha <= 0.14)
    const LIGHTING_TINTS = {
      morningDew: 'rgba(182, 232, 224, 0.10)',
      brightNoon: 'rgba(255, 245, 200, 0.08)',
      goldenHour: 'rgba(255, 190, 108, 0.12)',
      mysticTwilight: 'rgba(116, 104, 196, 0.12)',
    };
    const preset = layout && layout.lightingPreset ? String(layout.lightingPreset) : '';
    if (preset && LIGHTING_TINTS[preset]) {
      ctx.save();
      ctx.fillStyle = LIGHTING_TINTS[preset];
      ctx.fillRect(0, 0, this.worldW, this.worldH);
      ctx.restore();
    }

    // 3) Vẽ các vùng đặc trưng (ground layer) từ layout.zones
    const zones = (layout && Array.isArray(layout.zones)) ? layout.zones : [];
    const drawZoneWheat = (z) => {
      ctx.save();
      if (Array.isArray(z.polygon) && z.polygon.length >= 3) {
        const poly = resolvePts(z.polygon);
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
        ctx.closePath();
        ctx.fillStyle = '#d9a441';
        ctx.fill();
        ctx.save();
        ctx.clip();
        let minX = poly[0].x;
        let maxX = poly[0].x;
        let minY = poly[0].y;
        let maxY = poly[0].y;
        for (let i = 1; i < poly.length; i++) {
          if (poly[i].x < minX) minX = poly[i].x;
          if (poly[i].x > maxX) maxX = poly[i].x;
          if (poly[i].y < minY) minY = poly[i].y;
          if (poly[i].y > maxY) maxY = poly[i].y;
        }
        const rowGap = Math.max(12, Math.round(16 * sAvg));
        for (let y = minY; y <= maxY; y += rowGap) {
          ctx.fillStyle = 'rgba(244, 197, 83, 0.55)';
          ctx.fillRect(minX - 10, y, maxX - minX + 20, rowGap * 0.48);
          ctx.strokeStyle = 'rgba(138, 88, 22, 0.35)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(minX - 10, y + rowGap * 0.72);
          ctx.lineTo(maxX + 10, y + rowGap * 0.72);
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(116, 76, 26, 0.58)';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        const pt = resolvePt(z);
        const zw = (Number(z.width) || 260) * sxScale;
        const zh = (Number(z.height) || 150) * syScale;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(Number(z.angle) || 0);
        roundRectPath(ctx, -zw / 2, -zh / 2, zw, zh, 14);
        ctx.fillStyle = '#d9a441';
        ctx.fill();
        const rowGap = Math.max(12, Math.round(16 * sAvg));
        for (let y = -zh / 2 + 8; y < zh / 2 - 4; y += rowGap) {
          ctx.fillStyle = 'rgba(244, 197, 83, 0.58)';
          ctx.fillRect(-zw / 2 + 6, y, zw - 12, rowGap * 0.46);
          ctx.strokeStyle = 'rgba(138, 88, 22, 0.35)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-zw / 2 + 6, y + rowGap * 0.72);
          ctx.lineTo(zw / 2 - 6, y + rowGap * 0.72);
          ctx.stroke();
        }
        roundRectPath(ctx, -zw / 2, -zh / 2, zw, zh, 14);
        ctx.strokeStyle = 'rgba(116, 76, 26, 0.58)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawZoneDaisOrCrater = (z) => {
      const pt = resolvePt(z);
      const isCrater = z.kind === 'crater_ring' || z.kind === 'boss_crater';
      const outerRx = Number(z.rx != null ? z.rx * sxScale : (z.radius != null ? z.radius * sAvg : 240));
      const outerRy = Number(z.ry != null ? z.ry * syScale : outerRx * 0.74);
      const innerRx = Number(z.innerRx != null ? z.innerRx * sxScale : (z.innerRadius != null ? z.innerRadius * sAvg : outerRx * 0.58));
      const innerRy = Number(z.innerRy != null ? z.innerRy * syScale : innerRx * 0.74);

      ctx.save();
      ctx.translate(pt.x, pt.y);

      // Nền đá vòng ngoài
      ctx.fillStyle = isCrater ? 'rgba(84, 72, 62, 0.52)' : 'rgba(148, 142, 126, 0.58)';
      ctx.beginPath();
      ctx.ellipse(0, 0, outerRx, outerRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isCrater ? 'rgba(46, 32, 22, 0.55)' : 'rgba(58, 48, 36, 0.45)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Vòng trong
      ctx.fillStyle = isCrater ? 'rgba(112, 96, 78, 0.34)' : 'rgba(176, 168, 146, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 0, innerRx, innerRy, 0, 0, Math.PI * 2);
      ctx.fill();

      // Họa tiết cổ ngữ vàng / tím nhẹ
      const runeCol = isCrater ? 'rgba(224, 174, 72, 0.42)' : 'rgba(182, 134, 240, 0.44)';
      ctx.strokeStyle = runeCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, innerRx, innerRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isCrater ? 'rgba(244, 197, 83, 0.28)' : 'rgba(232, 196, 108, 0.34)';
      ctx.lineWidth = 2;
      ctx.setLineDash([14, 12]);
      ctx.beginPath();
      ctx.ellipse(0, 0, (outerRx + innerRx) * 0.5, (outerRy + innerRy) * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const x1 = Math.cos(ang) * (innerRx * 0.92);
        const y1 = Math.sin(ang) * (innerRy * 0.92);
        const x2 = Math.cos(ang) * (outerRx * 0.94);
        const y2 = Math.sin(ang) * (outerRy * 0.94);
        ctx.strokeStyle = 'rgba(51, 32, 19, 0.24)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawZoneSacredSpring = (z) => {
      const pt = resolvePt(z);
      const rx = Number(z.rx != null ? z.rx * sxScale : (z.radius != null ? z.radius * sAvg : 190));
      const ry = Number(z.ry != null ? z.ry * syScale : rx * 0.72);

      ctx.save();
      ctx.translate(pt.x, pt.y);

      // Viền sáng dịu quanh hồ
      ctx.fillStyle = 'rgba(122, 224, 240, 0.18)';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx + 26, ry + 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // Đá bờ hồ xếp tròn
      const stoneCount = 16;
      for (let i = 0; i < stoneCount; i++) {
        const ang = (i / stoneCount) * Math.PI * 2;
        const bx = Math.cos(ang) * (rx + 8);
        const by = Math.sin(ang) * (ry + 6);
        ctx.fillStyle = i % 2 === 0 ? '#9fa596' : '#858d7c';
        ctx.strokeStyle = 'rgba(46, 36, 26, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(bx, by, 22 + (i % 3) * 4, 15 + ((i + 1) % 3) * 3, ang, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Lòng hồ xanh ngọc sáng
      const poolGrad = ctx.createRadialGradient(0, -ry * 0.12, 12, 0, 0, Math.max(rx, ry));
      poolGrad.addColorStop(0, '#9ef0f8');
      poolGrad.addColorStop(0.55, '#4ac0d8');
      poolGrad.addColorStop(1, '#2b7d94');
      ctx.fillStyle = poolGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(232, 252, 255, 0.52)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.66, ry * 0.66, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const drawZoneWaterStream = (z) => {
      const pts = resolvePts(z.points);
      if (pts.length < 2) return;
      const w = Math.max(40, (Number(z.width) || 140) * sAvg);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Bờ đá nâu nhạt
      this._traceSmoothPath(ctx, pts);
      ctx.strokeStyle = '#9c8b6f';
      ctx.lineWidth = w + 26;
      ctx.stroke();

      this._traceSmoothPath(ctx, pts);
      ctx.strokeStyle = '#c4b191';
      ctx.lineWidth = w + 14;
      ctx.stroke();

      // Dòng suối xanh ngọc
      this._traceSmoothPath(ctx, pts);
      ctx.strokeStyle = '#4aa8c2';
      ctx.lineWidth = w;
      ctx.stroke();

      // Dải nước sáng giữa suối
      this._traceSmoothPath(ctx, pts);
      ctx.strokeStyle = '#7ad2e6';
      ctx.lineWidth = w * 0.54;
      ctx.stroke();

      // Gợn sóng mảnh
      this._traceSmoothPath(ctx, pts);
      ctx.strokeStyle = 'rgba(230, 250, 255, 0.48)';
      ctx.lineWidth = Math.max(3, w * 0.08);
      ctx.setLineDash([28, 36]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    };

    const drawZoneStoneBridge = (z) => {
      const pt = resolvePt(z);
      const bw = (Number(z.width) || 240) * sxScale;
      const bh = (Number(z.height) || 110) * syScale;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(Number(z.angle) || 0);

      // Bóng cầu đổ xuống mặt nước
      ctx.fillStyle = 'rgba(18, 42, 52, 0.34)';
      roundRectPath(ctx, -bw / 2 + 4, -bh / 2 + 12, bw, bh, 8);
      ctx.fill();

      // Mặt cầu đá sáng
      roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 8);
      ctx.fillStyle = '#c2b9a5';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Mạch gạch đá ngang
      ctx.strokeStyle = 'rgba(72, 58, 42, 0.35)';
      ctx.lineWidth = 1.8;
      const plankStep = 26;
      for (let x = -bw / 2 + plankStep; x < bw / 2 - 8; x += plankStep) {
        ctx.beginPath();
        ctx.moveTo(x, -bh / 2 + 12);
        ctx.lineTo(x, bh / 2 - 12);
        ctx.stroke();
      }

      // Lan can gỗ/đá hai bên
      ctx.fillStyle = '#8b6844';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, -bw / 2 - 4, -bh / 2 - 6, bw + 8, 14, 4);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, -bw / 2 - 4, bh / 2 - 8, bw + 8, 14, 4);
      ctx.fill();
      ctx.stroke();

      // Cọc trụ lan can
      for (let x = -bw / 2 + 6; x <= bw / 2 - 6; x += Math.max(46, bw / 4)) {
        ctx.fillStyle = '#a89f8c';
        roundRectPath(ctx, x - 7, -bh / 2 - 9, 14, 18, 3);
        ctx.fill();
        ctx.stroke();
        roundRectPath(ctx, x - 7, bh / 2 - 9, 14, 18, 3);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawZoneSteppingStones = (z) => {
      const pt = resolvePt(z);
      const sw = (Number(z.width) || 220) * sxScale;
      const sh = (Number(z.height) || 96) * syScale;
      const count = 5;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(Number(z.angle) || 0);
      for (let i = 0; i < count; i++) {
        const u = count === 1 ? 0 : i / (count - 1) - 0.5;
        const x = u * (sw * 0.78);
        const y = (i % 2 === 0 ? -1 : 1) * (sh * 0.12);
        const rx = 20 + (i % 2) * 5;
        const ry = 15 + ((i + 1) % 2) * 4;

        ctx.strokeStyle = 'rgba(232, 252, 255, 0.55)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(x, y + 3, rx + 5, ry + 4, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#bdb5a2';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, (i % 3 - 1) * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(250, 245, 232, 0.35)';
        ctx.beginPath();
        ctx.ellipse(x - 4, y - 3, rx * 0.45, ry * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    for (const z of zones) {
      if (!z) continue;
      if (z.kind === 'wheat_field') drawZoneWheat(z);
      else if (z.kind === 'stone_dais' || z.kind === 'crater_ring' || z.kind === 'boss_crater') drawZoneDaisOrCrater(z);
      else if (z.kind === 'sacred_spring') drawZoneSacredSpring(z);
    }

    // 4) Đường mòn uốn lượn từ layout.paths (hoặc đường chữ thập + quảng trường mặc định)
    if (layout && Array.isArray(layout.paths) && layout.paths.length > 0) {
      for (const p of layout.paths) {
        const pts = resolvePts(p && p.points);
        if (pts.length < 2) continue;
        const pw = Math.max(24, (Number(p.width) || 96) * sAvg);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Viền đất đậm
        this._traceSmoothPath(ctx, pts);
        ctx.strokeStyle = 'rgba(92, 70, 46, 0.62)';
        ctx.lineWidth = pw + 12;
        ctx.stroke();

        // Lõi đá cát sáng
        this._traceSmoothPath(ctx, pts);
        ctx.strokeStyle = 'rgba(182, 162, 128, 0.68)';
        ctx.lineWidth = pw;
        ctx.stroke();

        // Dải mòn sáng ở giữa đường
        this._traceSmoothPath(ctx, pts);
        ctx.strokeStyle = 'rgba(226, 212, 180, 0.32)';
        ctx.lineWidth = pw * 0.44;
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const drawStonePath = (x1, y1, x2, y2, steps) => {
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = x1 + (x2 - x1) * u + Math.sin(u * 9) * 18;
          const y = y1 + (y2 - y1) * u + Math.cos(u * 7) * 12;
          const sw = 44 + (i % 3) * 10;
          const sh = 30 + ((i + 1) % 3) * 7;
          ctx.fillStyle = 'rgba(138, 131, 110, 0.58)';
          roundRectPath(ctx, x - sw / 2, y - sh / 2, sw, sh, 8);
          ctx.fill();
          ctx.strokeStyle = 'rgba(51, 32, 19, 0.35)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = 'rgba(246, 235, 212, 0.12)';
          ctx.fillRect(x - sw / 2 + 5, y - sh / 2 + 3, sw - 10, 3);
        }
      };
      drawStonePath(260, cy, this.worldW - 260, cy, 30);
      drawStonePath(cx, 220, cx, this.worldH - 220, 22);

      // Quảng trường đá tròn cổ ở trung tâm xuất phát (chỉ khi không có layout.paths riêng)
      ctx.save();
      ctx.fillStyle = 'rgba(132, 124, 104, 0.65)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 225, 175, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(51, 32, 19, 0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(224, 174, 72, 0.42)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 160, 124, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4b) Vẽ suối trên lớp đường, sau đó mới vẽ cầu đá & đá bước chân lên trên suối
    for (const z of zones) {
      if (z && z.kind === 'water_stream') drawZoneWaterStream(z);
    }
    for (const z of zones) {
      if (!z) continue;
      if (z.kind === 'stone_bridge') drawZoneStoneBridge(z);
      else if (z.kind === 'stepping_stones') drawZoneSteppingStones(z);
    }

    // 4c) Viền ranh giới tự nhiên rất nhẹ dọc walkablePolygon
    if (layout && Array.isArray(layout.walkablePolygon) && layout.walkablePolygon.length >= 3) {
      const poly = resolvePts(layout.walkablePolygon);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(34, 48, 28, 0.28)';
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(138, 118, 86, 0.26)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();
    }

    // 5) Cụm hoa dại & bụi cỏ nhỏ làm điểm mốc rải khắp bản đồ
    for (let i = 0; i < 140; i++) {
      const fx = 140 + ((i * 193) % (this.worldW - 280));
      const fy = 140 + ((i * 271) % (this.worldH - 280));
      ctx.strokeStyle = '#314c2f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx, fy); ctx.lineTo(fx - 4, fy - 7);
      ctx.moveTo(fx, fy); ctx.lineTo(fx + 1, fy - 9);
      ctx.moveTo(fx, fy); ctx.lineTo(fx + 5, fy - 6);
      ctx.stroke();
      if (i % 3 === 0) {
        ctx.fillStyle = i % 6 === 0 ? '#f4c553' : '#f6ebd4';
        ctx.beginPath();
        ctx.arc(fx + 6, fy - 4, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6) Rặng cây cổ thụ bao quanh 4 biên bản đồ 2400×1600
    const rimTrees = [];
    for (let x = 40; x <= this.worldW - 40; x += 92) {
      rimTrees.push({ x, y: 46 + (x % 3) * 10, r: 46 + (x % 4) * 5, seed: x });
      rimTrees.push({ x, y: this.worldH - 52 - (x % 3) * 10, r: 48 + (x % 3) * 5, seed: x + 9 });
    }
    for (let y = 120; y <= this.worldH - 120; y += 88) {
      rimTrees.push({ x: 46 + (y % 3) * 8, y, r: 46 + (y % 4) * 5, seed: y + 3 });
      rimTrees.push({ x: this.worldW - 48 - (y % 3) * 8, y, r: 46 + (y % 3) * 5, seed: y + 17 });
    }
    rimTrees.sort((a, b) => a.y - b.y);
    for (const tr of rimTrees) this._paintTree(ctx, tr.x, tr.y, tr.r, tr.seed);

    return c;
  }

  _paintTree(ctx, x, y, r, seed) {
    ctx.fillStyle = 'rgba(20, 14, 10, 0.36)';
    ctx.beginPath();
    ctx.ellipse(x + 9, y + 17, r * 1.05, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4a3220';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, x - 8, y + 4, 16, 24, 4);
    ctx.fill();
    ctx.stroke();

    const shades = seed % 5 === 0
      ? ['#6e4122', '#9c5c2c', '#c8833a']
      : ['#2c442e', '#3e5f3d', '#58804e'];
    for (let layer = 0; layer < 3; layer++) {
      const lr = r * (1.0 - layer * 0.24);
      ctx.fillStyle = shades[layer];
      ctx.lineWidth = layer === 0 ? 2.4 : 1.5;
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + seed * 0.7 + layer * 0.5;
        const ox = Math.cos(ang) * lr * 0.38;
        const oy = Math.sin(ang) * lr * 0.3 - layer * 7;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, lr * 0.52, lr * 0.39, ang, 0, Math.PI * 2);
        ctx.fill();
        if (layer === 0 || layer === 2) ctx.stroke();
      }
    }
  }

  _drawObstacle(ctx, obs) {
    if (skinRegistry && typeof skinRegistry.draw === 'function') {
      skinRegistry.draw(ctx, 'pillar', obs, { radius: obs.r, kind: obs.kind || 'pillar' });
    } else {
      fallbackDraw(ctx, 'pillar', obs, { radius: obs.r, kind: obs.kind || 'pillar' });
    }
  }

  _drawChest(ctx, ch, time, isActive) {
    if (ch.state !== 'CLOSED') return;
    const pulse = 1 + Math.sin(time * 4.5) * 0.05;

    ctx.save();
    ctx.translate(ch.x, ch.y);

    // Vòng sáng vàng báo phạm vi mở rương
    ctx.strokeStyle = isActive ? 'rgba(255, 212, 59, 0.92)' : 'rgba(217, 164, 65, 0.42)';
    ctx.fillStyle = isActive ? 'rgba(255, 212, 59, 0.14)' : 'rgba(217, 164, 65, 0.05)';
    ctx.lineWidth = isActive ? 2.6 : 1.6;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(0, 6, ch.radius * pulse, ch.radius * 0.76 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Bóng rương
    ctx.fillStyle = 'rgba(22, 16, 10, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Thân rương gỗ cổ + viền vàng đồng
    ctx.fillStyle = '#6d4524';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -20, -14, 40, 26, 6);
    ctx.fill();
    ctx.stroke();

    // Nắp rương cong
    ctx.fillStyle = '#8c5a30';
    roundRectPath(ctx, -21, -20, 42, 13, 5);
    ctx.fill();
    ctx.stroke();

    // Đai vàng & ổ khóa cổ ngữ phát sáng
    ctx.fillStyle = '#f4c553';
    ctx.fillRect(-14, -20, 5, 32);
    ctx.fillRect(9, -20, 5, 32);
    ctx.beginPath();
    ctx.arc(0, -6, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  render(state) {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#283b28';
    ctx.fillRect(0, 0, w, h);

    const camX = state.cam.x + state.shake.x;
    const camY = state.cam.y + state.shake.y;
    const offX = Math.round(w / 2 - camX);
    const offY = Math.round(h / 2 - camY);

    ctx.save();
    ctx.translate(offX, offY);

    // 1) Nền tĩnh 2400×1600 vẽ sẵn 1x (1 lệnh drawImage cắt đúng vùng nhìn)
    const sx = Math.max(0, Math.floor(camX - w / 2 - 4));
    const sy = Math.max(0, Math.floor(camY - h / 2 - 4));
    const sw = Math.min(this.worldW - sx, Math.ceil(w + 8));
    const sh = Math.min(this.worldH - sy, Math.ceil(h + 8));
    if (sw > 0 && sh > 0) {
      ctx.drawImage(this._bgCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
    }

    // 2) Vòng cảnh báo đỏ dưới mặt đất (Slime WINDUP)
    for (const s of state.slimes) {
      if (!s.alive || s.state !== 'WINDUP' || !s.telegraph) continue;
      const tg = s.telegraph;
      const p = Math.max(0.05, Math.min(1, 1 - tg.remaining / tg.duration));
      ctx.save();
      ctx.fillStyle = `rgba(217, 78, 52, ${0.16 + p * 0.24})`;
      ctx.beginPath();
      ctx.ellipse(tg.x, tg.y, tg.radius, tg.radius * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 89, 79, 0.95)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 212, 59, 0.92)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(tg.x, tg.y, tg.radius * p, tg.radius * 0.78 * p, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2b) Hành lang báo lao đỏ của Sói Đảo Chữ (`dashLine`)
    for (const s of state.slimes) {
      if (!s.alive || s.species !== 'wolf' || !s.dashLine) continue;
      const dl = s.dashLine;
      const dx = dl.x2 - dl.x1;
      const dy = dl.y2 - dl.y1;
      const len = Math.hypot(dx, dy);
      if (len < 2) continue;
      const ang = Math.atan2(dy, dx);
      const prog = Math.max(0, Math.min(1, dl.progress || 0));
      const laneHalfW = 20;

      ctx.save();
      ctx.translate(dl.x1, dl.y1);
      ctx.rotate(ang);

      // Nền hành lang đỏ trong mờ
      ctx.fillStyle = 'rgba(232, 68, 58, 0.18)';
      ctx.fillRect(0, -laneHalfW, len, laneHalfW * 2);

      // Lõi nạp lực sáng dần theo tiến độ gồng lao
      if (prog > 0.01) {
        ctx.fillStyle = `rgba(255, 92, 92, ${0.24 + prog * 0.34})`;
        ctx.fillRect(0, -laneHalfW + 3, len * prog, (laneHalfW - 3) * 2);
      }

      // Viền nét đứt đỏ thẫm hai bên
      ctx.strokeStyle = '#ff5c5c';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.moveTo(0, -laneHalfW);
      ctx.lineTo(len, -laneHalfW);
      ctx.moveTo(0, laneHalfW);
      ctx.lineTo(len, laneHalfW);
      ctx.stroke();
      ctx.setLineDash([]);

      // Mũi tên chevron sắc nét ở cuối hành lang
      ctx.strokeStyle = prog > 0.72 ? '#ffe066' : '#ff6b6b';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(len - 18, -14);
      ctx.lineTo(len - 2, 0);
      ctx.lineTo(len - 18, 14);
      ctx.stroke();
      ctx.restore();
    }

    // 2c) Vòng đếm ngược nguy hiểm của Pháp Sư (`hazardRings`)
    if (Array.isArray(state.hazardRings) && state.hazardRings.length > 0) {
      for (const ring of state.hazardRings) {
        const delay = Math.max(0.01, ring.delay || 1.35);
        const p = Math.max(0.02, Math.min(1, 1 - ring.remaining / delay));
        const imminent = ring.remaining < 0.25;
        const flash = imminent && Math.floor(state.time * 24) % 2 === 0;
        ctx.save();
        // Vùng nền đỏ mờ + vòng trong nở đều theo tiến độ
        ctx.fillStyle = flash
          ? 'rgba(255, 224, 102, 0.42)'
          : `rgba(255, 92, 92, ${0.12 + p * 0.16})`;
        ctx.beginPath();
        ctx.ellipse(ring.x, ring.y, ring.radius, ring.radius * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = flash ? 'rgba(255, 110, 96, 0.56)' : 'rgba(255, 92, 92, 0.28)';
        ctx.beginPath();
        ctx.ellipse(ring.x, ring.y, ring.radius * p, ring.radius * 0.78 * p, 0, 0, Math.PI * 2);
        ctx.fill();

        // Viền ngoài nét đứt đỏ `#ff5c5c`
        ctx.strokeStyle = flash ? '#fff3bf' : '#ff5c5c';
        ctx.lineWidth = flash ? 3.4 : 2.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(ring.x, ring.y, ring.radius, ring.radius * 0.78, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // 2d) Sóng âm đồng tâm quanh Dơi đang đọc từ (`sonicWaves`)
    if (Array.isArray(state.sonicWaves) && state.sonicWaves.length > 0) {
      for (const sw of state.sonicWaves) {
        const a = Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
        ctx.save();
        ctx.strokeStyle = '#6ce8ff';
        ctx.globalAlpha = a * 0.85;
        ctx.lineWidth = 3.2 * a + 1;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();

        const innerR = Math.max(6, sw.radius * 0.62);
        ctx.globalAlpha = a * 0.55;
        ctx.lineWidth = 2.0 * a + 0.6;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, innerR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2e) Vòng cảnh báo dậm sàn 130px của Slime Vua Nuốt Chữ (`boss.slamRing`)
    const activeBoss = getActiveBoss(state);
    const bossInSlimes = Boolean(activeBoss && Array.isArray(state.slimes) && state.slimes.includes(activeBoss));
    if (activeBoss && activeBoss.alive !== false && activeBoss.slamRing) {
      this._drawBossSlamRing(ctx, activeBoss.slamRing, state.time);
    }

    // 2f) Tia liên kết khiên giữa Trụ Cổ Ngữ và Đại Pháp Sư
    if (activeBoss && activeBoss.alive !== false && Array.isArray(state.bossPillars) && state.bossPillars.length > 0) {
      this._drawBossPillarBeams(ctx, activeBoss, state.bossPillars, state.time);
    }

    // 3) Sóng xung kích
    for (const swObj of state.shockwaves) {
      const u = 1 - swObj.life / swObj.maxLife;
      const rad = swObj.startR + (swObj.maxR - swObj.startR) * u;
      ctx.save();
      ctx.strokeStyle = swObj.color;
      ctx.globalAlpha = Math.max(0, 1 - u);
      ctx.lineWidth = 5.5 * (1 - u * 0.65);
      ctx.beginPath();
      ctx.ellipse(swObj.x, swObj.y, rad, rad * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3b) Đồng vàng rơi trên sân (`state.goldCoins`)
    if (Array.isArray(state.goldCoins) && state.goldCoins.length > 0) {
      this._drawGoldCoins(ctx, state);
    }

    // 4) Bóng mờ Dash (qua skinRegistry)
    for (const gh of state.afterimages) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, gh.life / gh.maxLife) * 0.45;
      skinRegistry.draw(ctx, 'player', gh, { time: state.time, isGhost: true });
      ctx.restore();
    }

    // 5) Y-Sort thực thể: Trụ đá + Rương Cổ Ngữ + Trụ Boss + Hiệp Sĩ + Quái & Boss
    const drawables = [];
    for (const obs of state.obstacles) drawables.push({ kind: 'obs', y: obs.y, obj: obs });
    for (const ch of state.chests) {
      if (ch.state === 'CLOSED') drawables.push({ kind: 'chest', y: ch.y, obj: ch });
    }
    if (Array.isArray(state.bossPillars)) {
      for (const pil of state.bossPillars) {
        if (pil && pil.alive !== false) drawables.push({ kind: 'pillar', y: pil.y, obj: pil });
      }
    }
    drawables.push({ kind: 'player', y: state.player.y, obj: state.player });
    for (const s of state.slimes) {
      if (s.alive) drawables.push({ kind: 'slime', y: s.y, obj: s });
    }
    if (activeBoss && activeBoss.alive !== false && !bossInSlimes) {
      drawables.push({ kind: 'slime', y: activeBoss.y, obj: activeBoss });
    }
    drawables.sort((a, b) => a.y - b.y);

    for (const d of drawables) {
      if (d.kind === 'obs') {
        this._drawObstacle(ctx, d.obj);
      } else if (d.kind === 'chest') {
        this._drawChest(ctx, d.obj, state.time, d.obj === state.activeChest);
      } else if (d.kind === 'pillar') {
        this._drawBossPillar(
          ctx,
          d.obj,
          state.time,
          d.obj === state.lockedTarget || d.obj === state.lockedPillar
        );
      } else if (d.kind === 'player') {
        const isImmortalPractice = Boolean(
          state.isPractice && state.practiceState && state.practiceState.immortalArmor
        );
        if (isImmortalPractice) {
          const t = state.time || 0;
          const pulse = 1 + Math.sin(t * 4.2) * 0.04;
          ctx.save();
          ctx.translate(d.obj.x, d.obj.y + 8);
          // Vòng nền vàng-ngọc dịu dưới chân
          ctx.strokeStyle = 'rgba(255, 212, 59, 0.34)';
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.ellipse(0, 0, 34 * pulse, 21 * pulse, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Vòng nét đứt ngọc xoay nhẹ
          ctx.save();
          ctx.scale(1, 0.62);
          ctx.rotate(t * 0.9);
          ctx.strokeStyle = '#56f0b8';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([10, 7]);
          ctx.beginPath();
          ctx.arc(0, 0, 35 * pulse, 0, Math.PI * 2);
          ctx.stroke();
          // Vòng nét đứt vàng xoay ngược chiều
          ctx.rotate(-t * 1.6);
          ctx.strokeStyle = '#ffd43b';
          ctx.lineWidth = 1.9;
          ctx.setLineDash([6, 9]);
          ctx.beginPath();
          ctx.arc(0, 0, 29 * pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
          ctx.restore();
        } else if ((d.obj.shield || 0) > 0) {
          this._drawArcaneShieldBarrier(ctx, d.obj, state.time);
        }
        skinRegistry.draw(ctx, 'player', d.obj, {
          time: state.time,
          isGhost: false,
          weaponId: d.obj.weaponId || state.weaponId || 'rune_sword',
        });
      } else {
        const entity = d.obj;
        const isLocked = entity === state.lockedTarget;
        if (entity.isBoss) {
          this._drawBossEntity(ctx, entity, state.time, state.player, isLocked);
        } else {
          const skinKey = resolveSkinKey(entity);
          skinRegistry.draw(ctx, skinKey, entity, {
            time: state.time,
            player: state.player,
            isLocked,
          });
        }
      }
    }

    // 6) Đạn Cổ Ngữ (Pooled), Cầu sóng âm của Dơi (`enemyProjectiles`) & Cầu Chữ Xáo (`anagramOrbs`)
    if (Array.isArray(state.enemyProjectiles) && state.enemyProjectiles.length > 0) {
      for (const ep of state.enemyProjectiles) {
        const r = ep.radius || 9;
        ctx.save();
        // Vòng phát sáng xanh ngọc (sắc nét 2 lớp)
        ctx.fillStyle = 'rgba(108, 232, 255, 0.28)';
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, r + 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = ep.color || '#6ce8ff';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e8fbff';
        ctx.beginPath();
        ctx.arc(ep.x - r * 0.22, ep.y - r * 0.22, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    if (Array.isArray(state.anagramOrbs) && state.anagramOrbs.length > 0) {
      this._drawAnagramOrbs(ctx, state);
    }
    for (const b of state.bolts) {
      if (!b.active) continue;
      const vfxType = b.vfxType || 'sword';
      ctx.save();
      if (vfxType === 'frost') {
        const col = b.color || '#6ce8ff';
        const ang = Math.atan2(b.vy, b.vx);
        const tx = b.x - b.vx * 0.032;
        const ty = b.y - b.vy * 0.032;
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(0, -5.2);
        ctx.lineTo(-7.5, 0);
        ctx.lineTo(0, 5.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(4.8, 0);
        ctx.lineTo(0, -2.6);
        ctx.lineTo(-3.8, 0);
        ctx.lineTo(0, 2.6);
        ctx.closePath();
        ctx.fill();
      } else if (vfxType === 'gale') {
        const col = b.color || '#56f0b8';
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);

        ctx.fillStyle = col;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.quadraticCurveTo(0, -8.5, -9, -7.2);
        ctx.quadraticCurveTo(-2, -1.6, -2, 0);
        ctx.quadraticCurveTo(-2, 1.6, -9, 7.2);
        ctx.quadraticCurveTo(0, 8.5, 10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#c8ffea';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, -4.6);
        ctx.quadraticCurveTo(2.8, 0, -4, 4.6);
        ctx.stroke();
      } else if (vfxType === 'hammer') {
        const tx = b.x - b.vx * 0.036;
        const ty = b.y - b.vy * 0.036;
        const grad = ctx.createLinearGradient(tx, ty, b.x, b.y);
        grad.addColorStop(0, 'rgba(255, 146, 43, 0)');
        grad.addColorStop(1, '#ff922b');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 9.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Lớp hào quang vàng cháy
        ctx.fillStyle = 'rgba(255, 146, 43, 0.38)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 10.2, 0, Math.PI * 2);
        ctx.fill();

        // Cầu nắng hổ phách viền vàng cháy
        ctx.fillStyle = '#ffe066';
        ctx.strokeStyle = '#ff922b';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 6.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fff9db';
        ctx.beginPath();
        ctx.arc(b.x - 1.6, b.y - 1.6, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (vfxType === 'bow') {
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);

        // Vệt sáng mảnh phía sau mũi tên
        ctx.strokeStyle = 'rgba(140, 79, 217, 0.45)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();

        // Đuôi lông tím-vàng
        ctx.fillStyle = '#8c4fd9';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(-15.5, -4.4);
        ctx.lineTo(-12.2, 0);
        ctx.lineTo(-15.5, 4.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Thân tên ánh sáng mảnh dài
        ctx.strokeStyle = '#fff4c2';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-11, 0);
        ctx.lineTo(7, 0);
        ctx.stroke();

        // Đầu nhọn vàng
        ctx.fillStyle = '#ffd43b';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(4.2, -3.6);
        ctx.lineTo(5.6, 0);
        ctx.lineTo(4.2, 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        const tx = b.x - b.vx * 0.036;
        const ty = b.y - b.vy * 0.036;
        const grad = ctx.createLinearGradient(tx, ty, b.x, b.y);
        grad.addColorStop(0, 'rgba(255, 212, 59, 0)');
        grad.addColorStop(1, b.color);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        ctx.fillStyle = '#fffbe8';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7) Tia Sét Kết Liễu & Sét Lan (không dùng shadowBlur — viền sáng 2 lớp siêu nhẹ)
    for (const arc of state.arcs) {
      const a = Math.max(0, arc.life / arc.maxLife);
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      arc.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));

      ctx.globalAlpha = a * 0.36;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 11 * a + 2.5;
      ctx.stroke();

      ctx.globalAlpha = a;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 4.6 * a + 1.2;
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8 * a + 0.4;
      ctx.stroke();
      ctx.restore();
    }

    // 8) Hạt nổ (Pooled)
    for (const pt of state.particles) {
      if (!pt.active) continue;
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * a + 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 9) Đom đóm ấm áp
    for (const ff of this.fireflies) {
      const fx = ff.bx + Math.sin(state.time * ff.spd + ff.ph) * 20;
      const fy = ff.by + Math.cos(state.time * ff.spd * 0.8 + ff.ph) * 14;
      if (fx < sx - 20 || fx > sx + sw + 20 || fy < sy - 20 || fy > sy + sh + 20) continue;
      const glow = 0.28 + (Math.sin(state.time * 2.4 + ff.ph) + 1) * 0.28;
      ctx.fillStyle = `rgba(255, 224, 126, ${glow})`;
      ctx.beginPath();
      ctx.arc(fx, fy, ff.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 10) Chữ nổi ngắn gọn (+1 Tim, Khiên Chắn Đòn, Nứt vỏ...)
    for (const pop of state.popups) {
      const a = Math.max(0, Math.min(1, pop.life / (pop.maxLife * 0.65)));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = pop.big ? '800 18px "Be Vietnam Pro", sans-serif' : '800 14px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color || '#ffd43b';
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();

    // 11) Viền tối ấm nhẹ (tái dùng gradient đã cache trong resize)
    if (!this._vignetteGrad) {
      this._vignetteGrad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.76);
      this._vignetteGrad.addColorStop(0, 'rgba(0,0,0,0)');
      this._vignetteGrad.addColorStop(1, 'rgba(24, 17, 11, 0.36)');
    }
    ctx.fillStyle = this._vignetteGrad;
    ctx.fillRect(0, 0, w, h);

    // 12) Bảng từ cố định phía trên đầu Quái, Boss, Trụ & Cầu Chữ Xáo
    this._drawWordPlates(ctx, state, offX, offY, activeBoss, bossInSlimes);
    this._drawBossExtraPlates(ctx, state, offX, offY, activeBoss);

    // 13) Bảng tương tác Rương Cổ Ngữ (3 Viên Ngọc ngay trên rương)
    if (state.activeChest && state.activeChest.state === 'CLOSED') {
      this._drawActiveChestUI(ctx, state, state.activeChest, offX, offY);
    }

    // 14) Mũi tên chỉ hướng cho quái, Boss, Trụ & Rương ngoài màn hình
    this._drawOffscreenIndicators(ctx, state, offX, offY, activeBoss, bossInSlimes);

    // 14b) Thanh máu 3 nấc cho Boss (trên cùng, dưới HUD tầng)
    if (activeBoss && activeBoss.alive !== false) {
      this._drawBossBar(ctx, activeBoss);
    }

    // 15) Banner câu điền chỗ trống cố định trên cùng cho Pháp Sư (đẩy xuống nếu có thanh Boss)
    this._drawClozeBanner(ctx, state, Boolean(activeBoss && activeBoss.alive !== false), activeBoss);

    // 16) Thông báo cao trào / qua tầng (1.5s, không làm mờ hay dừng game)
    this._drawWaveBanner(ctx, state, Boolean(activeBoss && activeBoss.alive !== false), activeBoss);
  }

  // =========================================================================
  // CHẶNG 3: ĐỒNG VÀNG, KHIÊN PHÉP, 3 BOSS, TRỤ CỔ NGỮ & CẦU CHỮ XÁO
  // =========================================================================
  _drawGoldCoins(ctx, state) {
    const t = state.time || 0;
    const player = state.player || null;
    for (let i = 0; i < state.goldCoins.length; i++) {
      const c = state.goldCoins[i];
      if (!c || c.active === false || c.collected === true) continue;
      const phase = typeof c.bobPhase === 'number' ? c.bobPhase : i * 1.13;
      const bob = Math.sin(t * 6.2 + phase) * 3.2;
      const spinX = Math.max(0.48, Math.abs(Math.cos(t * 4.2 + phase)));
      const vx = c.vx || 0;
      const vy = c.vy || 0;
      const spd = Math.hypot(vx, vy);
      const isVacuum = Boolean(c.vacuuming || c.magnetizing || spd > 35);

      ctx.save();
      // Vệt sáng vàng nhẹ khi đồng xu đang bay về phía Hiệp Sĩ
      if (isVacuum && (spd > 5 || player)) {
        let tx = 0;
        let ty = 0;
        if (spd > 5) {
          tx = (-vx / spd) * Math.min(34, 14 + spd * 0.05);
          ty = (-vy / spd) * Math.min(34, 14 + spd * 0.05);
        } else if (player) {
          const dx = c.x - player.x;
          const dy = c.y - player.y;
          const d = Math.hypot(dx, dy) || 1;
          tx = (dx / d) * 24;
          ty = (dy / d) * 24;
        }
        const grad = ctx.createLinearGradient(c.x + tx, c.y + ty - 6 + bob, c.x, c.y - 6 + bob);
        grad.addColorStop(0, 'rgba(255, 212, 59, 0)');
        grad.addColorStop(1, 'rgba(255, 212, 59, 0.72)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(c.x + tx, c.y + ty - 6 + bob);
        ctx.lineTo(c.x, c.y - 6 + bob);
        ctx.stroke();
      }

      // Bóng nhỏ trên nền cỏ
      ctx.fillStyle = 'rgba(20, 14, 9, 0.34)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 5, 7.2, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(c.x, c.y - 5 + bob);
      // Hào quang vàng nhạt không mờ
      ctx.fillStyle = 'rgba(255, 212, 59, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 11.2, 11.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Viền đồng xu vàng sẫm + viền mực
      ctx.fillStyle = '#b87c24';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.2 * spinX + 1.2, 8.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mặt đồng xu vàng sáng
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.ellipse(0, -0.4, 5.8 * spinX + 0.8, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vạch chạm & tia sáng trắng sắc nét
      ctx.fillStyle = '#fff9db';
      ctx.beginPath();
      ctx.arc(-1.8 * spinX, -2.5, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawArcaneShieldBarrier(ctx, player, time) {
    const pulse = 1 + Math.sin(time * 5.2) * 0.04;
    const outerR = 37 * pulse;
    ctx.save();
    ctx.translate(player.x, player.y - 6);
    ctx.strokeStyle = 'rgba(56, 217, 169, 0.36)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#38d9a9';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -time * 24;
    ctx.beginPath();
    ctx.arc(0, 0, outerR + 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  _drawBossSlamRing(ctx, ring, time) {
    const dur = Math.max(0.01, ring.duration || 1.1);
    const rem = Math.max(0, ring.remaining != null ? ring.remaining : dur);
    const p = Math.max(0.04, Math.min(1, 1 - rem / dur));
    const r = ring.radius || 130;
    const imminent = rem < 0.28;
    const flash = imminent && Math.floor(time * 22) % 2 === 0;

    ctx.save();
    // Vùng cảnh báo đỏ đậm trên mặt đất
    ctx.fillStyle = flash
      ? 'rgba(255, 224, 102, 0.34)'
      : `rgba(224, 62, 48, ${0.14 + p * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y, r, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vòng đếm ngược nở từ tâm ra biên
    ctx.strokeStyle = '#ffd43b';
    ctx.fillStyle = `rgba(255, 107, 107, ${0.12 + p * 0.16})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y, r * p, r * 0.78 * p, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Viền ngoài nét đứt cảnh báo rõ ràng
    ctx.strokeStyle = flash ? '#fff3bf' : '#ff5c5c';
    ctx.lineWidth = flash ? 4 : 3.2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y, r, r * 0.78, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Dấu tâm đáp xuống
    ctx.strokeStyle = 'rgba(255, 243, 191, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ring.x - 10, ring.y); ctx.lineTo(ring.x + 10, ring.y);
    ctx.moveTo(ring.x, ring.y - 8); ctx.lineTo(ring.x, ring.y + 8);
    ctx.stroke();
    ctx.restore();
  }

  _drawBossEntity(ctx, boss, time, player, isLocked) {
    const sp = boss.species || '';
    const skinKey = resolveSkinKey(boss);
    const r = boss.radius || 40;

    // Vòng hào quang nền riêng cho từng Boss
    ctx.save();
    if (sp === 'boss_king_slime') {
      ctx.strokeStyle = 'rgba(255, 212, 59, 0.65)';
      ctx.fillStyle = 'rgba(255, 212, 59, 0.12)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(boss.x, boss.y + r * 0.52, r + 16, (r + 16) * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (sp === 'boss_bat_lord') {
      ctx.strokeStyle = 'rgba(183, 132, 255, 0.65)';
      ctx.fillStyle = 'rgba(120, 74, 214, 0.12)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([9, 6]);
      ctx.lineDashOffset = time * 26;
      ctx.beginPath();
      ctx.ellipse(boss.x, boss.y + r * 0.56, r + 14, (r + 14) * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    const drawProxy = Object.assign({}, boss, { maxWords: 1, isKing: false });
    skinRegistry.draw(ctx, skinKey, drawProxy, {
      time,
      player,
      isLocked,
    });

    if (sp === 'boss_king_slime') {
      this._drawKingMegaCrown(ctx, boss, time);
    } else if (sp === 'boss_arch_mage' && boss.invulnerable) {
      this._drawInvulnDome(ctx, boss, time);
    }
  }

  _drawKingMegaCrown(ctx, boss, time) {
    const r = boss.radius || 44;
    const bob = Math.sin(time * 4.2 + (boss.seed || 0)) * 2.4;
    const baseY = boss.y - r * 0.88 + bob;

    ctx.save();
    ctx.translate(boss.x, baseY);

    // Đáy vành vương miện vàng khổng lồ
    ctx.fillStyle = '#ffd43b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-26, 2);
    ctx.lineTo(-32, -26);
    ctx.lineTo(-14, -12);
    ctx.lineTo(0, -34);
    ctx.lineTo(14, -12);
    ctx.lineTo(32, -26);
    ctx.lineTo(26, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Băng vàng sẫm đáy vương miện tạo khối
    ctx.fillStyle = '#d99a26';
    ctx.fillRect(-24, -6, 48, 7);

    // Đá quý trung tâm & 2 bên
    ctx.fillStyle = '#e04a32';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -10, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5ad1e8';
    ctx.beginPath();
    ctx.arc(-15, -8, 3.6, 0, Math.PI * 2);
    ctx.arc(15, -8, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Chóp tròn sáng trên đỉnh vương miện
    ctx.fillStyle = '#fff9db';
    ctx.beginPath();
    ctx.arc(-32, -27, 3.6, 0, Math.PI * 2);
    ctx.arc(0, -35, 4.4, 0, Math.PI * 2);
    ctx.arc(32, -27, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawInvulnDome(ctx, boss, time) {
    const r = (boss.radius || 40) + 18;
    const pulse = 1 + Math.sin(time * 4.6) * 0.03;
    const rad = r * pulse;

    ctx.save();
    ctx.translate(boss.x, boss.y - 24);

    // Lớp nền vòm vàng bán trong suốt
    ctx.fillStyle = 'rgba(255, 212, 59, 0.16)';
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();

    // Vành vòm kép sắc nét màu vàng cổ ngữ
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.42)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.stroke();

    // Cung năng lượng xoay nhẹ trên vòm
    ctx.strokeStyle = '#fff3bf';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 3; i++) {
      const a0 = time * 1.4 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, rad - 7, a0, a0 + 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawBossPillarBeams(ctx, boss, pillars, time) {
    for (let i = 0; i < pillars.length; i++) {
      const pil = pillars[i];
      if (!pil || pil.alive === false) continue;
      const sx = pil.x;
      const sy = pil.y - 34;
      const ex = boss.x;
      const ey = boss.y - 22;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 212, 59, 0.34)';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = '#fff3bf';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Hạt ánh sáng chạy dọc tia về phía Boss
      const u = (time * 1.25 + i * 0.48) % 1;
      const px = sx + (ex - sx) * u;
      const py = sy + (ey - sy) * u;
      ctx.fillStyle = '#ffd43b';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawBossPillar(ctx, pil, time, isLocked) {
    const r = pil.radius || 24;
    const bob = Math.sin(time * 4.4 + (pil.seed || 0)) * 4;
    const flash = (pil.hitFlash || 0) > 0;

    ctx.save();
    ctx.translate(pil.x, pil.y);

    // Bóng đổ + vòng khóa mục tiêu
    ctx.fillStyle = 'rgba(20, 14, 9, 0.44)';
    ctx.beginPath();
    ctx.ellipse(0, 14, r * 1.15, r * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isLocked ? '#ffd43b' : 'rgba(255, 212, 59, 0.65)';
    ctx.lineWidth = isLocked ? 3 : 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.ellipse(0, 10, r + 10, (r + 10) * 0.56, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Thân trụ đá cổ ngữ sẫm ánh vàng
    ctx.fillStyle = flash ? '#ffffff' : '#3d455e';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -17, -26, 34, 40, 7);
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Ký tự cổ ngữ phát sáng vàng trên mặt trụ
      ctx.strokeStyle = '#ffd43b';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(0, 6);
      ctx.moveTo(-7, -10); ctx.lineTo(0, -17); ctx.lineTo(7, -10);
      ctx.moveTo(-6, -1); ctx.lineTo(6, -1);
      ctx.stroke();
    }

    // Pha lê năng lượng lơ lửng trên đỉnh trụ
    ctx.save();
    ctx.translate(0, -38 + bob);
    ctx.fillStyle = 'rgba(255, 212, 59, 0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = flash ? '#ffffff' : '#ffd43b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(9, 0);
    ctx.lineTo(0, 12);
    ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff9db';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(3.5, -1);
    ctx.lineTo(0, 4);
    ctx.lineTo(-3.5, -1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  _drawAnagramOrbs(ctx, state) {
    const t = state.time || 0;
    for (let i = 0; i < state.anagramOrbs.length; i++) {
      const orb = state.anagramOrbs[i];
      if (!orb || orb.alive === false) continue;
      const r = orb.radius || 18;
      const isLocked = orb === state.lockedTarget || orb === state.lockedOrb;
      const pulse = 1 + Math.sin(t * 7 + i) * 0.08;

      ctx.save();
      ctx.translate(orb.x, orb.y);

      // Vòng năng lượng tím-vàng ngoài (2 lớp, sắc nét)
      ctx.fillStyle = isLocked ? 'rgba(255, 212, 59, 0.32)' : 'rgba(151, 92, 240, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, (r + 7) * pulse, 0, Math.PI * 2);
      ctx.fill();

      if (isLocked) {
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Thân cầu tím đậm
      ctx.fillStyle = '#6c39c9';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Lõi vàng hổ phách sáng
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff9db';
      ctx.beginPath();
      ctx.arc(-r * 0.22, -r * 0.22, r * 0.24, 0, Math.PI * 2);
      ctx.fill();

      // Hai đốm tia xoay quanh cầu
      for (let k = 0; k < 2; k++) {
        const ang = t * 6.5 + i + k * Math.PI;
        ctx.fillStyle = k === 0 ? '#ffd43b' : '#d2a8ff';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * (r + 4), Math.sin(ang) * (r + 4), 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawBossExtraPlates(ctx, state, offX, offY, activeBoss) {
    const minY = activeBoss && activeBoss.alive !== false ? 126 : 66;

    // Bảng từ phía trên mỗi Trụ Cổ Ngữ
    if (Array.isArray(state.bossPillars)) {
      for (let i = 0; i < state.bossPillars.length; i++) {
        const pil = state.bossPillars[i];
        if (!pil || pil.alive === false || !pil.word) continue;
        const sx = pil.x + offX;
        const sy = pil.y + offY;
        if (sx < -80 || sx > this.viewW + 80 || sy < -40 || sy > this.viewH + 80) continue;

        const word = pil.word;
        const en = String(word.en || '');
        const vi = String(word.vi || '');
        const typedIdx = Math.max(0, Math.min(en.length, Number(pil.typedIdx) || 0));
        const isLocked = pil === state.lockedTarget || pil === state.lockedPillar;
        const wrong = (pil.wrongFlash || 0) > 0;
        const shakeX = wrong ? Math.sin(pil.wrongFlash * 70) * 6 : 0;

        ctx.save();
        ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
        const viW = ctx.measureText(vi).width;
        ctx.font = isLocked ? '800 17.5px "JetBrains Mono", monospace' : '700 16px "JetBrains Mono", monospace';
        const chars = [];
        let wordW = 0;
        for (let k = 0; k < en.length; k++) {
          const ch = en[k];
          const isLetter = /[a-z0-9]/i.test(ch);
          const shown = k < typedIdx ? ch : !isLetter ? ch : (k === 0 || k === en.length - 1 || (word.tabRevealed && word.tabRevealed[k]) ? ch : '_');
          const style = k < typedIdx ? 'typed' : (word.tabRevealed && word.tabRevealed[k]) ? 'hint' : (k === typedIdx ? 'next' : (shown === '_' ? 'blank' : 'vis'));
          const cw = ctx.measureText(shown).width + 2.2;
          chars.push({ shown, style, cw });
          wordW += cw;
        }
        const bw = Math.max(96, Math.max(viW, wordW) + 28);
        const bh = 48;
        const bx = Math.round(Math.max(12, Math.min(this.viewW - 12 - bw, sx - bw / 2)) + shakeX);
        const by = Math.round(Math.max(minY, Math.min(this.viewH - 24 - bh, sy - 64 - bh)));

        if (isLocked) {
          roundRectPath(ctx, bx - 2.5, by - 2.5, bw + 5, bh + 5, 10);
          ctx.strokeStyle = 'rgba(255, 212, 59, 0.45)';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        roundRectPath(ctx, bx, by, bw, bh, 8);
        ctx.fillStyle = wrong ? 'rgba(84, 24, 20, 0.96)' : 'rgba(24, 26, 44, 0.96)';
        ctx.fill();
        ctx.strokeStyle = wrong ? '#e8594f' : isLocked ? '#ffd43b' : '#f4c553';
        ctx.lineWidth = isLocked || wrong ? 2.6 : 2.1;
        ctx.stroke();

        ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff3bf';
        ctx.fillText(vi, bx + bw / 2, by + 14);

        ctx.font = isLocked ? '800 17.5px "JetBrains Mono", monospace' : '700 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        let cx = bx + (bw - wordW) / 2;
        for (const m of chars) {
          ctx.fillStyle = m.style === 'typed' ? '#38d9a9' : m.style === 'hint' ? '#ffe46b' : m.style === 'next' ? '#ffd43b' : m.style === 'blank' ? '#a8967c' : '#f6ebd4';
          ctx.fillText(m.shown, cx, by + 34);
          cx += m.cw;
        }
        ctx.restore();
      }
    }

    // Bảng [ ... ] phía trên mỗi Cầu Chữ Xáo (`state.anagramOrbs`)
    if (Array.isArray(state.anagramOrbs)) {
      for (let i = 0; i < state.anagramOrbs.length; i++) {
        const orb = state.anagramOrbs[i];
        if (!orb || orb.alive === false) continue;
        const sx = orb.x + offX;
        const sy = orb.y + offY;
        if (sx < -80 || sx > this.viewW + 80 || sy < -40 || sy > this.viewH + 80) continue;

        const en = orb.word && orb.word.en ? String(orb.word.en) : '';
        const scrambled = Array.isArray(orb.scrambledLetters) && orb.scrambledLetters.length > 0
          ? orb.scrambledLetters
          : (typeof scrambleWord === 'function' && en ? scrambleWord(en) : en.split(''));
        const typedIdx = Math.max(0, Math.min(en.length, Number(orb.typedIdx) || 0));
        const typedLower = en.slice(0, typedIdx).toLowerCase();
        const usedCounts = {};
        for (let k = 0; k < typedLower.length; k++) {
          const ch = typedLower[k];
          usedCounts[ch] = (usedCounts[ch] || 0) + 1;
        }

        const isLocked = orb === state.lockedTarget || orb === state.lockedOrb;
        const wrong = (orb.wrongFlash || 0) > 0;
        const shakeX = wrong ? Math.sin(orb.wrongFlash * 70) * 6 : 0;

        ctx.save();
        ctx.font = isLocked ? '800 16.5px "JetBrains Mono", monospace' : '700 15px "JetBrains Mono", monospace';
        const tokens = [];
        let tw = 0;
        const pushTok = (txt, style) => {
          const cw = ctx.measureText(txt).width + 1;
          tokens.push({ txt, style, cw });
          tw += cw;
        };
        pushTok('[ ', 'vis');
        for (let k = 0; k < scrambled.length; k++) {
          if (k > 0) pushTok('·', 'sep');
          const ch = String(scrambled[k]);
          const low = ch.toLowerCase();
          if (usedCounts[low] > 0) {
            usedCounts[low] -= 1;
            pushTok(ch, 'typed');
          } else {
            pushTok(ch, 'vis');
          }
        }
        pushTok(' ]', 'vis');

        const bw = Math.max(78, tw + 22);
        const bh = 30;
        const r = orb.radius || 18;
        const bx = Math.round(Math.max(12, Math.min(this.viewW - 12 - bw, sx - bw / 2)) + shakeX);
        const by = Math.round(Math.max(minY, Math.min(this.viewH - 24 - bh, sy - r - 12 - bh)));

        roundRectPath(ctx, bx, by, bw, bh, 8);
        ctx.fillStyle = wrong ? 'rgba(84, 24, 20, 0.96)' : 'rgba(34, 20, 56, 0.95)';
        ctx.fill();
        ctx.strokeStyle = wrong ? '#e8594f' : isLocked ? '#ffd43b' : '#b784ff';
        ctx.lineWidth = isLocked || wrong ? 2.4 : 1.9;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        let cx = bx + (bw - tw) / 2;
        for (const tk of tokens) {
          ctx.fillStyle = tk.style === 'typed' ? '#38d9a9' : tk.style === 'sep' ? '#a8967c' : '#fff3bf';
          ctx.fillText(tk.txt, cx, by + bh / 2 + 0.5);
          cx += tk.cw;
        }
        ctx.restore();
      }
    }
  }

  _drawBossBar(ctx, boss) {
    const maxBars = Math.max(1, Number(boss.maxBars) || 3);
    const currentBar = Math.max(0, Math.min(maxBars, Number(boss.currentBar) || 0));
    const barTarget = Math.max(1, Number(boss.barTarget) || 3);
    const barProgress = Math.max(0, Math.min(barTarget, Number(boss.barProgress) || 0));
    const bw = Math.min(460, this.viewW - 48);
    const bh = 52;
    const bx = Math.round((this.viewW - bw) / 2);
    const by = 66;

    ctx.save();
    // Khung gỗ tối viền vàng đồng
    roundRectPath(ctx, bx - 2.5, by - 2.5, bw + 5, bh + 5, 13);
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.32)';
    ctx.lineWidth = 3;
    ctx.stroke();

    roundRectPath(ctx, bx, by, bw, bh, 11);
    ctx.fillStyle = 'rgba(34, 21, 14, 0.96)';
    ctx.fill();
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Hàng trên: Icon + Tên Boss + nhãn Khiên (nếu bất tử)
    const icon = getBossIcon(boss.species);
    ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd43b';
    ctx.fillText(`${icon} ${boss.bossNameVi || 'Boss'}`, bx + 14, by + 15);

    if (boss.invulnerable) {
      const tag = '🛡️ Khiên';
      ctx.font = '800 11.5px "Be Vietnam Pro", system-ui, sans-serif';
      const tw = ctx.measureText(tag).width + 14;
      const tx = bx + bw - tw - 12;
      roundRectPath(ctx, tx, by + 6, tw, 18, 9);
      ctx.fillStyle = 'rgba(255, 212, 59, 0.2)';
      ctx.fill();
      ctx.strokeStyle = '#ffd43b';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff3bf';
      ctx.fillText(tag, tx + tw / 2, by + 15.5);
    }

    // 3 phân đoạn thanh máu rõ rệt
    const gap = 8;
    const innerX = bx + 14;
    const innerW = bw - 28;
    const segW = (innerW - gap * (maxBars - 1)) / maxBars;
    const segY = by + 27;
    const segH = 12;

    for (let i = 0; i < maxBars; i++) {
      const sx = innerX + i * (segW + gap);
      roundRectPath(ctx, sx, segY, segW, segH, 5);
      ctx.fillStyle = '#1f242c';
      ctx.fill();

      if (i < currentBar) {
        const isCurrentSeg = i === currentBar - 1;
        const remainRatio = isCurrentSeg ? Math.max(0.08, 1 - barProgress / barTarget) : 1;
        const fillW = Math.max(4, segW * remainRatio);
        roundRectPath(ctx, sx, segY, fillW, segH, 5);
        const grad = ctx.createLinearGradient(sx, segY, sx, segY + segH);
        if (isCurrentSeg) {
          grad.addColorStop(0, '#ffd43b');
          grad.addColorStop(0.5, '#f06a4d');
          grad.addColorStop(1, '#b82e24');
        } else {
          grad.addColorStop(0, '#ff7a66');
          grad.addColorStop(1, '#b02820');
        }
        ctx.fillStyle = grad;
        ctx.fill();
      }

      roundRectPath(ctx, sx, segY, segW, segH, 5);
      ctx.strokeStyle = i < currentBar ? 'rgba(255, 224, 130, 0.72)' : 'rgba(217, 164, 65, 0.25)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Chấm tiến độ từ dưới thanh máu hiện tại (barProgress / barTarget)
    const pipW = 14;
    const pipGap = 5;
    const totalPipW = barTarget * pipW + (barTarget - 1) * pipGap;
    const pipStartX = bx + (bw - totalPipW) / 2;
    const pipY = by + 43;
    for (let p = 0; p < barTarget; p++) {
      const px = pipStartX + p * (pipW + pipGap);
      roundRectPath(ctx, px, pipY, pipW, 4.5, 2);
      ctx.fillStyle = p < barProgress ? '#ffd43b' : 'rgba(246, 235, 212, 0.22)';
      ctx.fill();
    }

    ctx.restore();
  }

  // =========================================================================
  // BẢNG TỪ 4 HẠNG (qua getSlimePrompt):
  // - Luôn cố định PHÍA TRÊN đầu Slime (chỉ đẩy lên hoặc sang ngang khi trùng)
  // - Viền sắc nét không dùng shadowBlur để giữ cứng 60fps
  // =========================================================================
  _drawWordPlates(ctx, state, offX, offY, activeBoss = null, bossInSlimes = false) {
    const plates = [];
    const padX = 14;
    const minPlateY = activeBoss && activeBoss.alive !== false ? 126 : 66;
    const entities = state.slimes.slice();
    if (activeBoss && activeBoss.alive !== false && !bossInSlimes) {
      entities.push(activeBoss);
    }

    for (const s of entities) {
      if (!s.alive || (!s.word && !s.isBoss)) continue;
      const sx = s.x + offX;
      const sy = s.y + offY;
      // Chỉ vẽ bảng từ cho quái đang nằm trong khung nhìn
      if (sx < -60 || sx > this.viewW + 60 || sy < -40 || sy > this.viewH + 80) continue;

      const wObj = s.word;
      const isLocked = s === state.lockedTarget;
      const species = s.species || 'slime';
      const prompt = species === 'slime'
        ? getSlimePrompt(s)
        : resolveArchetype(species).getPromptDisplay(s);
      const tier = species === 'slime'
        ? (prompt.tier || s.slimeTier || (!wObj || !wObj.learned ? 'wall' : 'green'))
        : (prompt.tier || species);
      const cracked = species === 'slime' && Boolean(prompt.cracked);
      const isWeak = species === 'slime' && Boolean(wObj && wObj.learned && wObj.isWeakWord);
      const showLine2 = Boolean(prompt.showLine2);

      let viLabel = prompt.viText || (species === 'slime' && wObj ? (wObj.promptTop || wObj.vi || '') : '');
      if (isWeak && tier === 'green' && viLabel && !viLabel.startsWith('⚔')) {
        viLabel = `⚔ ${viLabel}`;
      }

      ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
      const viW = ctx.measureText(viLabel).width;

      ctx.font = isLocked ? '800 18px "JetBrains Mono", monospace' : '700 16.5px "JetBrains Mono", monospace';
      const metrics = [];
      let wordW = 0;

      if (species === 'wolf' && showLine2) {
        // Sói Đảo Chữ: hiển thị [ r · e · f · o · s · t ], chữ khớp phần đã gõ sáng xanh lá!
        const scrambled = Array.isArray(prompt.scrambled) ? prompt.scrambled : [];
        const typedLower = String(prompt.typedText || '').toLowerCase();
        const usedCounts = {};
        for (let i = 0; i < typedLower.length; i++) {
          const ch = typedLower[i];
          usedCounts[ch] = (usedCounts[ch] || 0) + 1;
        }
        const pushToken = (shown, style) => {
          const cw = ctx.measureText(shown).width + 1.5;
          metrics.push({ shown, style, cw, i: metrics.length });
          wordW += cw;
        };
        pushToken('[ ', 'vis');
        for (let k = 0; k < scrambled.length; k++) {
          if (k > 0) pushToken(' · ', 'blank');
          const ch = String(scrambled[k]);
          const low = ch.toLowerCase();
          if (usedCounts[low] > 0) {
            usedCounts[low] -= 1;
            pushToken(ch, 'typed');
          } else {
            pushToken(ch, 'vis');
          }
        }
        pushToken(' ]', 'vis');
      } else if (showLine2 && Array.isArray(prompt.chars)) {
        for (let k = 0; k < prompt.chars.length; k++) {
          const item = prompt.chars[k];
          const shown = item.shown != null ? String(item.shown) : '';
          const cw = ctx.measureText(shown).width + 2.4;
          metrics.push({ shown, style: item.style, cw, i: item.i != null ? item.i : k });
          wordW += cw;
        }
      }

      const boxW = Math.max(species === 'mage' ? 62 : 92, Math.max(viW, wordW) + padX * 2);
      const boxH = showLine2 ? 48 : 31;
      const anchorX = sx;
      const anchorY = sy - s.radius - 14;

      plates.push({
        s,
        species,
        isLocked,
        tier,
        cracked,
        isWeak,
        viLabel,
        hasLine2: showLine2,
        anchorX,
        anchorY,
        x: anchorX - boxW / 2,
        y: anchorY - boxH - 8,
        w: boxW,
        h: boxH,
        wordW,
        metrics,
      });
    }

    // Giãn nhẹ tránh chồng bảng chữ (chỉ đẩy lên/ngang, KHÔNG BAO GIỜ đẩy xuống dưới chân)
    const pad = 4;
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < plates.length; i++) {
        for (let j = i + 1; j < plates.length; j++) {
          const a = plates[i];
          const b = plates[j];
          const ox = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
          if (ox > 0 && oy > 0) {
            if (oy < ox * 0.9) {
              if (a.y <= b.y) a.y -= oy * 0.85;
              else b.y -= oy * 0.85;
            } else {
              const push = ox * 0.52;
              if (a.x <= b.x) { a.x -= push; b.x += push; }
              else { a.x += push; b.x -= push; }
            }
          }
        }
      }
      for (const pl of plates) {
        pl.x = Math.max(12, Math.min(this.viewW - 12 - pl.w, pl.x));
        const maxAboveY = Math.max(minPlateY, pl.anchorY - pl.h - 4);
        pl.y = Math.max(minPlateY, Math.min(this.viewH - 24 - pl.h, Math.min(maxAboveY, pl.y)));
      }
    }

    plates.sort((a, b) => (a.isLocked ? 1 : 0) - (b.isLocked ? 1 : 0));

    for (const pl of plates) {
      const s = pl.s;
      const wrong = s.wrongFlash > 0;
      const shakeX = wrong ? Math.sin(s.wrongFlash * 70) * 6.5 : 0;
      const bx = Math.round(pl.x + shakeX);
      const by = Math.round(pl.y);

      ctx.save();
      if (state.player.inMoveMode) ctx.globalAlpha = 0.78;

      let borderCol = '#62b87e';
      let fillCol = 'rgba(24, 34, 26, 0.94)';
      let line1Col = '#fff7e6';
      let outerHighlightCol = null;

      if (wrong) {
        borderCol = '#e8594f';
        fillCol = 'rgba(84, 24, 20, 0.96)';
      } else if (pl.tier === 'wolf') {
        const telegraph = s.state === 'telegraph';
        borderCol = telegraph ? '#ff5c5c' : pl.isLocked ? '#ffd43b' : '#7a8796';
        fillCol = telegraph ? 'rgba(66, 20, 22, 0.96)' : 'rgba(30, 36, 44, 0.95)';
        line1Col = '#f1f5f9';
        if (telegraph) outerHighlightCol = 'rgba(255, 92, 92, 0.48)';
        else if (pl.isLocked) outerHighlightCol = 'rgba(255, 212, 59, 0.45)';
      } else if (pl.tier === 'bat') {
        borderCol = pl.isLocked ? '#ffd43b' : '#5ad1e8';
        fillCol = 'rgba(18, 28, 46, 0.95)';
        line1Col = '#c5f6ff';
        if (pl.isLocked) outerHighlightCol = 'rgba(255, 212, 59, 0.45)';
        else if (s.speakPulseTimer > 0) outerHighlightCol = 'rgba(108, 232, 255, 0.42)';
      } else if (pl.tier === 'mage') {
        borderCol = pl.isLocked ? '#ffd43b' : '#79a8ff';
        fillCol = 'rgba(24, 24, 54, 0.95)';
        line1Col = '#dbeafe';
        if (pl.isLocked) outerHighlightCol = 'rgba(255, 212, 59, 0.45)';
      } else if (pl.tier === 'wall') {
        borderCol = pl.isLocked ? '#d2a8ff' : '#8c4fd9';
        fillCol = 'rgba(38, 20, 62, 0.96)';
        line1Col = '#e8d4ff';
        if (pl.isLocked) outerHighlightCol = 'rgba(210, 168, 255, 0.42)';
      } else if (pl.tier === 'red' && !pl.cracked) {
        borderCol = pl.isLocked ? '#ff9999' : '#ff6b6b';
        fillCol = 'rgba(58, 18, 18, 0.96)';
        line1Col = '#ffe3e3';
        if (pl.isLocked) outerHighlightCol = 'rgba(255, 120, 120, 0.42)';
      } else if (pl.tier === 'red' && pl.cracked) {
        borderCol = '#ffd43b';
        fillCol = 'rgba(62, 34, 14, 0.96)';
        line1Col = '#fff3bf';
        outerHighlightCol = pl.isLocked ? 'rgba(255, 212, 59, 0.5)' : 'rgba(255, 212, 59, 0.32)';
      } else if (pl.tier === 'orange') {
        borderCol = pl.isLocked ? '#ffd43b' : '#f08c2e';
        fillCol = pl.isLocked ? 'rgba(54, 30, 14, 0.97)' : 'rgba(46, 26, 13, 0.94)';
        line1Col = '#fff4e0';
        if (pl.isLocked) outerHighlightCol = 'rgba(255, 196, 92, 0.42)';
      } else {
        borderCol = pl.isWeak
          ? (pl.isLocked ? '#ffd43b' : '#ff7a45')
          : pl.isLocked
            ? '#f4c553'
            : '#62b87e';
        fillCol = pl.isWeak
          ? 'rgba(56, 26, 18, 0.96)'
          : pl.isLocked
            ? 'rgba(28, 38, 28, 0.97)'
            : 'rgba(24, 34, 26, 0.94)';
        if (pl.isLocked) {
          outerHighlightCol = pl.isWeak ? 'rgba(255, 146, 86, 0.45)' : 'rgba(244, 197, 83, 0.42)';
        } else if (pl.isWeak) {
          outerHighlightCol = 'rgba(255, 122, 69, 0.28)';
        }
      }

      // Viền sáng ngoài sắc nét (thay thế shadowBlur)
      if (outerHighlightCol) {
        roundRectPath(ctx, bx - 2.5, by - 2.5, pl.w + 5, pl.h + 5, 10);
        ctx.strokeStyle = outerHighlightCol;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      roundRectPath(ctx, bx, by, pl.w, pl.h, 8);
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.lineWidth = pl.isLocked || wrong || pl.tier === 'wall' || pl.tier === 'red' || pl.tier === 'wolf' || pl.tier === 'bat' || pl.tier === 'mage' || pl.isWeak ? 2.5 : 1.9;
      ctx.strokeStyle = borderCol;
      ctx.stroke();

      // Mũi tên chỉ xuống Slime
      const tipX = Math.max(bx + 12, Math.min(bx + pl.w - 12, pl.anchorX));
      const tipY = by + pl.h;
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.moveTo(tipX - 6, tipY - 1); ctx.lineTo(tipX + 6, tipY - 1); ctx.lineTo(tipX, tipY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = pl.isLocked ? 2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(tipX - 6, tipY); ctx.lineTo(tipX, tipY + 6); ctx.lineTo(tipX + 6, tipY);
      ctx.stroke();

      // DÒNG 1 (TRÊN): Nghĩa Tiếng Việt TO, SÁNG RÕ
      ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = line1Col;
      ctx.fillText(pl.viLabel, bx + pl.w / 2, pl.hasLine2 ? by + 14 : by + pl.h / 2 + 1);

      // DÒNG 2 (DƯỚI): Mặt chữ khuyết / chữ gợi ý / chữ đã gõ đúng
      if (pl.hasLine2) {
        const hasFullSkeleton = pl.tier === 'green' || pl.tier === 'orange' || (pl.tier === 'red' && pl.cracked);
        ctx.font = pl.isLocked
          ? '800 18px "JetBrains Mono", monospace'
          : '700 16.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        let curX = bx + (pl.w - pl.wordW) / 2;
        const wordY = by + 34;

        for (const m of pl.metrics) {
          if (m.style === 'typed') ctx.fillStyle = '#38d9a9';
          else if (m.style === 'hint') ctx.fillStyle = '#ffe46b';
          else if (m.style === 'next' || m.style === 'nextBlank') ctx.fillStyle = '#ffd43b';
          else if (m.style === 'blank') ctx.fillStyle = pl.cracked ? '#ffe46b' : '#a8967c';
          else ctx.fillStyle = '#f6ebd4';

          ctx.fillText(m.shown, curX, wordY);
          if (hasFullSkeleton && (m.style === 'next' || m.style === 'nextBlank')) {
            ctx.fillStyle = '#ffd43b';
            ctx.fillRect(curX, wordY + 9, Math.max(8, m.cw - 2), 2.2);
          }
          curX += m.cw;
        }
      }

      ctx.restore();
    }
  }

  // =========================================================================
  // BẢNG RƯƠNG CỔ NGỮ NGAY TRÊN RƯƠNG: 1 NGHĨA VIỆT TO + 3 VIÊN NGỌC
  // =========================================================================
  _drawActiveChestUI(ctx, state, chest, offX, offY) {
    const puz = chest.puzzle;
    if (!puz) return;
    const cx = Math.max(195, Math.min(this.viewW - 195, chest.x + offX));
    const cy = Math.max(125, Math.min(this.viewH - 95, chest.y + offY - 46));

    ctx.save();

    // Khung Nghĩa Tiếng Việt sáng rõ ở trên rương (viền kép không shadowBlur)
    ctx.font = '800 15.5px "Be Vietnam Pro", system-ui, sans-serif';
    const title = `🗝️  ${puz.meaningVi}`;
    const titleW = Math.max(170, ctx.measureText(title).width + 32);

    roundRectPath(ctx, cx - titleW / 2 - 2.5, cy - 66.5, titleW + 5, 39, 11);
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    roundRectPath(ctx, cx - titleW / 2, cy - 64, titleW, 34, 9);
    ctx.fillStyle = 'rgba(42, 27, 16, 0.96)';
    ctx.fill();
    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff5d6';
    ctx.fillText(title, cx, cy - 47);

    // 3 Viên Ngọc mang 3 từ tiếng Anh nằm ngay dưới bảng nghĩa
    const gemCount = puz.gems.length;
    const gap = 10;
    ctx.font = '800 15.5px "JetBrains Mono", monospace';
    const widths = puz.gems.map((g) => Math.max(76, ctx.measureText(g.en).width + 26));
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * (gemCount - 1);
    let gx = cx - totalW / 2;

    for (let i = 0; i < gemCount; i++) {
      const g = puz.gems[i];
      const gw = widths[i];
      const locked = state.lockedChestGem === g;
      const wrong = g.wrongFlash > 0;
      const sx = wrong ? Math.sin(g.wrongFlash * 70) * 5 : 0;
      const bx = Math.round(gx + sx);
      const by = Math.round(cy - 22);

      roundRectPath(ctx, bx, by, gw, 32, 8);
      ctx.fillStyle = wrong ? 'rgba(92, 24, 20, 0.96)' : locked ? 'rgba(32, 46, 40, 0.97)' : 'rgba(28, 22, 18, 0.94)';
      ctx.fill();
      ctx.strokeStyle = wrong ? '#e8594f' : locked ? '#38d9a9' : '#d9a441';
      ctx.lineWidth = locked ? 2.4 : 1.7;
      ctx.stroke();

      // Chấm ngọc nhỏ bên trái
      ctx.fillStyle = locked ? '#38d9a9' : '#ffd43b';
      ctx.beginPath();
      ctx.arc(bx + 11, by + 16, 3.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'left';
      let tx = bx + 20;
      for (let k = 0; k < g.en.length; k++) {
        const ch = g.en[k];
        ctx.fillStyle = k < g.typedIdx ? '#38d9a9' : k === g.typedIdx ? '#ffd43b' : '#f6ebd4';
        ctx.fillText(ch, tx, by + 16.5);
        tx += ctx.measureText(ch).width + 0.6;
      }
      gx += gw + gap;
    }

    ctx.restore();
  }

  // =========================================================================
  // MŨI TÊN CHỈ HƯỚNG SÁT MÉP MÀN HÌNH (QUÁI, BOSS, TRỤ & RƯƠNG NGOÀI KHUNG NHÌN)
  // =========================================================================
  _drawOffscreenIndicators(ctx, state, offX, offY, activeBoss = null, bossInSlimes = false) {
    const w = this.viewW;
    const h = this.viewH;
    const margin = 22;
    const topMargin = 78;
    const bottomMargin = margin;
    const rawCamX = state.cam ? state.cam.x : this.cx;
    const rawCamY = state.cam ? state.cam.y : this.cy;
    const baseOffX = w / 2 - rawCamX;
    const baseOffY = h / 2 - rawCamY;
    const hw = w / 2 - margin;
    const maxY = h - bottomMargin;
    const centerY = h / 2;

    const drawArrow = (worldX, worldY, color, size) => {
      const sx = worldX + baseOffX;
      const sy = worldY + baseOffY;
      if (sx >= 14 && sx <= w - 14 && sy >= topMargin && sy <= h - 14) return;

      const dx = sx - w / 2;
      const dy = sy - centerY;
      const ang = Math.atan2(dy, dx);
      const scaleX = Math.abs(dx) > 0.01 ? hw / Math.abs(dx) : 999;
      const scaleY = dy < -0.01
        ? (centerY - topMargin) / (-dy)
        : dy > 0.01
          ? (maxY - centerY) / dy
          : 999;
      const scale = Math.min(scaleX, scaleY);
      const px = w / 2 + dx * scale;
      const py = Math.max(topMargin, Math.min(maxY, centerY + dy * scale));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(size, 0);
      ctx.lineTo(-size * 0.75, -size * 0.68);
      ctx.lineTo(-size * 0.35, 0);
      ctx.lineTo(-size * 0.75, size * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    for (const s of state.slimes) {
      if (!s.alive) continue;
      const sp = s.species || 'slime';
      let col;
      if (s.isBoss) col = '#ffd43b';
      else if (sp === 'wolf') col = '#b8c7d9';
      else if (sp === 'bat') col = '#5ad1e8';
      else if (sp === 'mage') col = '#8a7bff';
      else {
        const tier = s.slimeTier || (s.word && !s.word.learned ? 'wall' : 'green');
        col = s.isKing
          ? '#ff5c4d'
          : tier === 'wall'
            ? '#b784ff'
            : tier === 'red'
              ? '#ff5c5c'
              : tier === 'orange'
                ? '#ffa94d'
                : '#52e07c';
      }
      drawArrow(s.x, s.y, col, s.isBoss ? 14 : s.isKing ? 13 : 9.5);
    }

    if (activeBoss && activeBoss.alive !== false && !bossInSlimes) {
      drawArrow(activeBoss.x, activeBoss.y, '#ffd43b', 14);
    }

    if (Array.isArray(state.bossPillars)) {
      for (const pil of state.bossPillars) {
        if (!pil || pil.alive === false) continue;
        drawArrow(pil.x, pil.y, '#ffd43b', 11.5);
      }
    }

    if (Array.isArray(state.anagramOrbs)) {
      for (const orb of state.anagramOrbs) {
        if (!orb || orb.alive === false) continue;
        drawArrow(orb.x, orb.y, '#b784ff', 9);
      }
    }

    for (const ch of state.chests) {
      if (ch.state !== 'CLOSED') continue;
      drawArrow(ch.x, ch.y, '#ffd43b', 11.5);
    }
  }

  _shouldDrawClozeBanner(state, activeBoss = null) {
    const cb = state.activeClozeBanner;
    if (!cb || !cb.sentence || !String(cb.sentence).trim()) return false;
    if (activeBoss && activeBoss.alive !== false && activeBoss.species === 'boss_arch_mage') {
      const isBossBanner = cb.enemyId == null || cb.enemyId === activeBoss.id;
      const bar = activeBoss.currentBar;
      const spawnedMap = activeBoss.pillarsSpawnedForPhase;
      const pendingPhasePillars = (bar === 3 || bar === 1) && !(spawnedMap && spawnedMap[bar]);
      const hasAlivePillars = Array.isArray(state.bossPillars) && state.bossPillars.some((p) => p && p.alive !== false);
      if (isBossBanner && (activeBoss.invulnerable || (pendingPhasePillars && !hasAlivePillars))) {
        return false;
      }
    }
    return true;
  }

  // Banner câu điền chỗ trống cố định dưới thanh A1 · Tầng N (đẩy xuống nếu có thanh Boss)
  _drawClozeBanner(ctx, state, hasBossBar = false, activeBoss = null) {
    if (!this._shouldDrawClozeBanner(state, activeBoss)) return;
    const cb = state.activeClozeBanner;

    const targetWord = String(cb.targetWord || '');
    const typedCount = Math.max(0, Math.min(targetWord.length, Number(cb.typedCount) || 0));
    const typedPart = targetWord.slice(0, typedCount);
    const remainingLen = Math.max(0, targetWord.length - typedCount);
    const cursorPart = remainingLen > 0 ? '_'.repeat(Math.min(12, remainingLen)) : '';

    const parts = String(cb.sentence).split('___');
    const before = parts[0] || '';
    const after = parts.slice(1).join('___') || '';
    const hasBlank = parts.length > 1;
    const showHintVi = Boolean(cb.hintVi);
    const isHard = Boolean(cb.hard);
    const hardTag = isHard ? '🔥 Điền từ khó: ' : '';

    ctx.save();
    let hardTagW = 0;
    if (isHard) {
      ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
      hardTagW = ctx.measureText(hardTag).width;
    }
    ctx.font = '800 17px "Be Vietnam Pro", system-ui, sans-serif';
    const beforeW = ctx.measureText(before).width;
    const afterW = ctx.measureText(after).width;
    ctx.font = '800 18px "JetBrains Mono", monospace';
    const blankW = hasBlank
      ? Math.max(38, ctx.measureText(typedPart + cursorPart).width + 16)
      : 0;
    const sentenceW = hardTagW + beforeW + blankW + afterW;

    let hintW = 0;
    if (showHintVi) {
      ctx.font = '700 13.5px "Be Vietnam Pro", system-ui, sans-serif';
      hintW = ctx.measureText(cb.hintVi).width;
    }

    const bw = Math.max(300, Math.min(this.viewW - 40, Math.max(sentenceW, hintW) + 54));
    const bh = showHintVi ? 64 : 44;
    const bx = Math.round((this.viewW - bw) / 2);
    const by = hasBossBar ? 126 : 70;

    // Viền sáng kép không dùng shadowBlur
    roundRectPath(ctx, bx - 2.5, by - 2.5, bw + 5, bh + 5, 14);
    ctx.strokeStyle = isHard ? 'rgba(255, 135, 135, 0.38)' : 'rgba(121, 168, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    roundRectPath(ctx, bx, by, bw, bh, 12);
    ctx.fillStyle = isHard ? 'rgba(58, 22, 34, 0.96)' : 'rgba(20, 24, 50, 0.96)';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = isHard ? '#ff8787' : '#79a8ff';
    ctx.stroke();

    // Dòng 1: Câu tiếng Anh với ô trống điền live
    const line1Y = showHintVi ? by + 23 : by + bh / 2 + 0.5;
    let curX = Math.round(this.viewW / 2 - sentenceW / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    if (isHard) {
      ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillStyle = '#ffc9c9';
      ctx.fillText(hardTag, curX, line1Y + 0.5);
      curX += hardTagW;
    }

    ctx.font = '800 17px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillStyle = '#eef4ff';
    ctx.fillText(before, curX, line1Y);
    curX += beforeW;

    if (hasBlank) {
      roundRectPath(ctx, curX + 2, line1Y - 13, blankW - 4, 26, 6);
      ctx.fillStyle = 'rgba(56, 217, 169, 0.14)';
      ctx.fill();
      ctx.strokeStyle = typedCount > 0 ? '#38d9a9' : '#ffd43b';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.font = '800 18px "JetBrains Mono", monospace';
      const innerTextW = ctx.measureText(typedPart + cursorPart).width;
      const tx = curX + (blankW - innerTextW) / 2;
      const typedW = ctx.measureText(typedPart).width;
      if (typedPart) {
        ctx.fillStyle = '#38d9a9';
        ctx.fillText(typedPart, tx, line1Y + 0.5);
      }
      if (cursorPart) {
        ctx.fillStyle = '#ffd43b';
        ctx.fillText(cursorPart, tx + typedW, line1Y + 0.5);
      }
      curX += blankW;
    }

    ctx.font = '800 17px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillStyle = '#eef4ff';
    ctx.fillText(after, curX, line1Y);

    // Dòng 2 (chế độ Dễ hoặc sau khi bấm Tab): nghĩa Việt ngắn màu kem ấm
    if (showHintVi) {
      ctx.font = '700 13.5px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff0c2';
      ctx.fillText(cb.hintVi, this.viewW / 2, by + 47);
    }

    ctx.restore();
  }

  // Dải thông báo cao trào / qua tầng gọn nhẹ dưới thanh TẦNG N (1.5s, không chặn tầm nhìn)
  _drawWaveBanner(ctx, state, hasBossBar = false, activeBoss = null) {
    const b = state.waveBanner;
    if (!b || b.timer <= 0) return;
    const dur = b.duration || 1.5;
    const elapsed = dur - b.timer;
    let alpha = 1;
    if (elapsed < 0.15) alpha = Math.max(0, elapsed / 0.15);
    else if (b.timer < 0.35) alpha = Math.max(0, b.timer / 0.35);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '800 14.5px "Be Vietnam Pro", system-ui, sans-serif';
    const txtW = ctx.measureText(b.text).width;
    const bw = Math.max(220, txtW + 38);
    const bh = 34;
    const bx = (this.viewW - bw) / 2;
    const hasCloze = this._shouldDrawClozeBanner(state, activeBoss);
    const clozeTall = hasCloze && Boolean(state.activeClozeBanner.hintVi);
    const by = hasBossBar
      ? (hasCloze ? (clozeTall ? 200 : 180) : 128)
      : (hasCloze ? (clozeTall ? 148 : 128) : 78);

    const isClear = b.kind === 'clear';

    roundRectPath(ctx, bx - 2.5, by - 2.5, bw + 5, bh + 5, 19);
    ctx.strokeStyle = isClear ? 'rgba(56, 217, 169, 0.42)' : 'rgba(255, 196, 60, 0.42)';
    ctx.lineWidth = 3;
    ctx.stroke();

    roundRectPath(ctx, bx, by, bw, bh, 17);
    ctx.fillStyle = isClear ? 'rgba(26, 76, 56, 0.96)' : 'rgba(92, 26, 20, 0.95)';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = isClear ? '#63e6be' : '#ffd43b';
    ctx.stroke();

    ctx.fillStyle = '#fff5dc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, this.viewW / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }
}

if (typeof window !== 'undefined') {
  window.ArenaRenderer = ArenaRenderer;
}

export default ArenaRenderer;
