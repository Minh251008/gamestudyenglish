/* ============================================================================
   RENDERER CANVAS 2D HIGH-DPI — BẢN ĐỒ RỘNG 2400×1600, RƯƠNG CỔ NGỮ & 2 KIỂU BẢNG TỪ
   - Nền tĩnh 2400×1600 vẽ sẵn 1 lần lên Offscreen Canvas 1x (60fps siêu nhẹ)
   - Tách riêng drawKnight(ctx, player) & drawSlime(ctx, slime) để thay PNG sau
   - Mũi tên chỉ hướng sát mép màn hình cho Slime & Rương Cổ Ngữ ngoài tầm mắt
   - Phân biệt rõ Bảng Từ Đã Học (Nghĩa Việt to ở trên + khuyết chữ)
     vs Bảng Từ Chưa Học (viền tím + "?", chỉ hiện Nghĩa Việt)
   ============================================================================ */
(function (global) {
  'use strict';

  const INK = '#332013';

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  // ==========================================================================
  // HÀM VẼ HIỆP SĨ — Sẵn sàng thay sprite PNG tại đây
  // ==========================================================================
  function drawKnight(ctx, player, time, isGhost) {
    const bob = Math.abs(Math.sin((player.walkTime || 0) * 10)) * 3.5;
    const breath = 1 + Math.sin(time * 3.8) * 0.024;
    const flash = !isGhost && player.hitFlash > 0;
    const aim = player.aimAngle || 0;
    const swing = player.weaponSwing || 0;
    const flutter = Math.sin(time * 9 + (player.walkTime || 0) * 10) * 3.0;

    ctx.save();
    ctx.translate(player.x, player.y);

    if (!isGhost) {
      // Bóng elip mềm dưới chân
      ctx.fillStyle = 'rgba(22, 16, 10, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 15, 20, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vòng Forgiving Hitbox tinh tế dưới chân
      const hr = player.hitboxRadius || 13;
      const invuln = player.invulnTimer > 0;
      ctx.save();
      ctx.strokeStyle = invuln
        ? 'rgba(56, 217, 169, 0.92)'
        : player.inMoveMode
          ? 'rgba(255, 212, 59, 0.78)'
          : 'rgba(244, 197, 83, 0.36)';
      ctx.fillStyle = invuln
        ? 'rgba(56, 217, 169, 0.2)'
        : player.inMoveMode
          ? 'rgba(255, 212, 59, 0.12)'
          : 'rgba(244, 197, 83, 0.04)';
      ctx.lineWidth = invuln ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 11, hr, hr * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Vòng Khiên Chắn Đòn (nếu đang có khiên)
      if (player.shield > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 217, 169, 0.88)';
        ctx.fillStyle = 'rgba(56, 217, 169, 0.12)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, -6, 31 + Math.sin(time * 5) * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    if (!isGhost && player.leanAngle) ctx.rotate(player.leanAngle);
    ctx.scale(1 / breath, breath);

    // Khăn choàng đỏ cam
    const tailX = -Math.cos(aim) * 13;
    const tailY = -Math.sin(aim) * 8;
    ctx.fillStyle = isGhost ? '#56e8bc' : flash ? '#ffffff' : '#d94e34';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(-10, -10 - bob);
    ctx.lineTo(10, -10 - bob);
    ctx.quadraticCurveTo(tailX + 11, tailY + 6 + flutter - bob * 0.4, tailX + 8, tailY + 14 + flutter - bob * 0.4);
    ctx.lineTo(tailX - 8, tailY + 14 - flutter * 0.4 - bob * 0.4);
    ctx.closePath();
    ctx.fill();
    if (!isGhost) ctx.stroke();

    // Đôi ủng
    const stepL = Math.sin((player.walkTime || 0) * 11) * 3.4;
    ctx.fillStyle = isGhost ? '#56e8bc' : '#4a3220';
    ctx.beginPath();
    ctx.ellipse(-6, 9 + stepL * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
    ctx.ellipse(6, 9 - stepL * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!isGhost) ctx.stroke();

    // Thân giáp xanh thép
    ctx.fillStyle = isGhost ? '#8ef5d4' : flash ? '#ffffff' : '#4f6d8a';
    roundRectPath(ctx, -12, -16 - bob, 24, 24, 7);
    ctx.fill();
    if (!isGhost) ctx.stroke();

    if (!isGhost && !flash) {
      ctx.fillStyle = '#4a3220';
      ctx.fillRect(-11, 1 - bob, 22, 4.5);
      ctx.fillStyle = '#f4c553';
      ctx.fillRect(-3.5, 0.5 - bob, 7, 5.5);
    }

    // Vai giáp
    ctx.fillStyle = isGhost ? '#a9fae0' : flash ? '#ffffff' : '#6585a3';
    ctx.beginPath();
    ctx.arc(-12.5, -10 - bob, 6, 0, Math.PI * 2);
    ctx.arc(12.5, -10 - bob, 6, 0, Math.PI * 2);
    ctx.fill();
    if (!isGhost) ctx.stroke();

    // Mũ giáp
    ctx.fillStyle = isGhost ? '#c8ffed' : flash ? '#ffffff' : '#6c8aa6';
    ctx.beginPath();
    ctx.arc(0, -25 - bob, 12.2, 0, Math.PI * 2);
    ctx.fill();
    if (!isGhost) ctx.stroke();

    if (!isGhost && !flash) {
      ctx.fillStyle = '#261810';
      roundRectPath(ctx, -8.2, -26.5 - bob, 16.4, 5.8, 3);
      ctx.fill();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.arc(-3.6, -23.6 - bob, 1.8, 0, Math.PI * 2);
      ctx.arc(3.6, -23.6 - bob, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d94e34';
      ctx.beginPath();
      ctx.moveTo(0, -37 - bob);
      ctx.quadraticCurveTo(-7 - flutter * 0.35, -45 - bob, -1, -39 - bob);
      ctx.quadraticCurveTo(6, -45 - bob, 5, -36 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Kiếm tay phải
    if (!isGhost) {
      const swingOff = swing > 0 ? Math.sin(swing * Math.PI) * 1.15 : 0;
      const wAng = aim + swingOff;
      ctx.save();
      ctx.translate(Math.cos(aim) * 16, Math.sin(aim) * 11 - 6 - bob);
      ctx.rotate(wAng);
      ctx.fillStyle = '#e6f0ec';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -3.4);
      ctx.lineTo(20, -2.8);
      ctx.lineTo(26, 0);
      ctx.lineTo(20, 2.8);
      ctx.lineTo(0, 3.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(-3, -7, 4.5, 14);
      ctx.strokeRect(-3, -7, 4.5, 14);
      ctx.restore();
    }

    ctx.restore();
  }

  // ==========================================================================
  // HÀM VẼ SLIME (Thường / To / Slime Vua) — Sẵn sàng thay sprite PNG tại đây
  // ==========================================================================
  function drawSlime(ctx, slime, time, player, isLocked) {
    const flash = slime.hitFlash > 0;
    const bounce = slime.hitBounce || 0;
    const slowed = slime.slowTimer > 0;
    const ph = time * (slime.isKing ? 4.2 : 5.6) + slime.seed;
    const r = slime.radius;

    ctx.save();
    ctx.translate(slime.x, slime.y);

    // Bóng elip mềm
    ctx.fillStyle = 'rgba(22, 16, 10, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.56, r * 1.05, r * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vòng băng làm chậm
    if (slowed) {
      ctx.save();
      ctx.strokeStyle = 'rgba(116, 224, 255, 0.9)';
      ctx.fillStyle = 'rgba(116, 224, 255, 0.18)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.5, r + 7, (r + 7) * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Vòng mục tiêu đang khóa
    if (isLocked) {
      const pulse = 1 + Math.sin(time * 9) * 0.07;
      ctx.save();
      ctx.strokeStyle = slime.word && !slime.word.learned ? '#b784ff' : '#f4c553';
      ctx.lineWidth = 2.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(0, r * 0.48, (r + 12) * pulse, (r + 12) * 0.62 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Vòng suy yếu (hấp hối) do Sét Lan
    if (slime.weakened) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 110, 96, ${0.5 + Math.sin(time * 14) * 0.4})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, -4, r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Squash & Stretch
    const idleSq = 1 + Math.sin(ph) * 0.1;
    const windupSq = slime.state === 'WINDUP' ? 1.18 : 1.0;
    const hitSqX = 1 + bounce * 0.24;
    const hitSqY = 1 - bounce * 0.2;
    ctx.scale((1 / idleSq) * windupSq * hitSqX, (idleSq / windupSq) * hitSqY);

    // Thân Slime (Thường xanh sáng, To xanh rêu đậm, Vua xanh ngọc hoàng gia)
    const bodyCol = flash
      ? '#ffffff'
      : slowed
        ? '#6fd4f2'
        : slime.isKing
          ? '#268b7c'
          : slime.isBig
            ? '#2fa85e'
            : '#4ec96f';

    ctx.fillStyle = bodyCol;
    ctx.strokeStyle = INK;
    ctx.lineWidth = slime.isKing ? 3.6 : slime.isBig ? 3.0 : 2.6;
    ctx.beginPath();
    ctx.moveTo(-r, 6);
    ctx.bezierCurveTo(-r - 2, -r * 1.18, r + 2, -r * 1.18, r, 6);
    ctx.quadraticCurveTo(0, 14, -r, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Vương miện vàng cho Slime Vua · Lá non cho Slime To
    if (!flash) {
      if (slime.isKing) {
        ctx.fillStyle = '#ffd43b';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-16, -r * 0.85);
        ctx.lineTo(-19, -r * 1.28);
        ctx.lineTo(-7, -r * 1.05);
        ctx.lineTo(0, -r * 1.38);
        ctx.lineTo(7, -r * 1.05);
        ctx.lineTo(19, -r * 1.28);
        ctx.lineTo(16, -r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e05344';
        ctx.beginPath();
        ctx.arc(0, -r * 0.98, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (slime.isBig) {
        ctx.fillStyle = '#f4c553';
        ctx.beginPath();
        ctx.ellipse(-5, -r * 0.92, 6, 3.2, -0.5, 0, Math.PI * 2);
        ctx.ellipse(5, -r * 0.92, 6, 3.2, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Ánh bóng kem + má hồng
      ctx.fillStyle = 'rgba(246, 235, 212, 0.45)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.52, r * 0.3, r * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Đôi mắt luôn nhìn theo Hiệp Sĩ!
      const ang = Math.atan2(player.y - slime.y, player.x - slime.x);
      const lookX = Math.cos(ang) * (slime.isKing ? 3.2 : 2.2);
      const lookY = Math.sin(ang) * (slime.isKing ? 2.4 : 1.6);
      const eyeSpread = r * 0.3;

      if (slime.state === 'WINDUP') {
        ctx.strokeStyle = '#261810';
        ctx.lineWidth = slime.isKing ? 3.2 : 2.5;
        ctx.beginPath();
        ctx.moveTo(-eyeSpread - 5, -7); ctx.lineTo(-eyeSpread + 4, -2);
        ctx.moveTo(eyeSpread + 5, -7); ctx.lineTo(eyeSpread - 4, -2);
        ctx.stroke();
      } else {
        ctx.fillStyle = slime.isKing ? '#ffdf6b' : '#261810';
        ctx.beginPath();
        ctx.arc(-eyeSpread + lookX, -3 + lookY, slime.isKing ? 5.2 : 3.4, 0, Math.PI * 2);
        ctx.arc(eyeSpread + lookX, -3 + lookY, slime.isKing ? 5.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();
        if (slime.isKing) {
          ctx.fillStyle = '#261810';
          ctx.beginPath();
          ctx.arc(-eyeSpread + lookX, -3 + lookY, 2.3, 0, Math.PI * 2);
          ctx.arc(eyeSpread + lookX, -3 + lookY, 2.3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#fff9eb';
          ctx.beginPath();
          ctx.arc(-eyeSpread + lookX - 1.1, -4.1 + lookY, 1.25, 0, Math.PI * 2);
          ctx.arc(eyeSpread + lookX - 1.1, -4.1 + lookY, 1.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();

    // Vạch máu theo số từ cho Slime To (2) & Slime Vua (4–5)
    if (slime.maxWords > 1) {
      const pipW = slime.isKing ? 15 : 16;
      const gap = 3.5;
      const totalW = slime.maxWords * pipW + (slime.maxWords - 1) * gap;
      const bx = slime.x - totalW / 2;
      const by = slime.y + r * 0.8 + 5;
      for (let i = 0; i < slime.maxWords; i++) {
        const px = bx + i * (pipW + gap);
        ctx.fillStyle = '#261810';
        ctx.fillRect(px - 1, by - 1, pipW + 2, 7);
        ctx.fillStyle = i < slime.wordsLeft ? (slime.isKing ? '#ff7b54' : '#f4c553') : 'rgba(246, 235, 212, 0.18)';
        ctx.fillRect(px, by, pipW, 5);
      }
    }
  }

  class ArenaRenderer {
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

      // Vẽ sẵn nền tĩnh 2400×1600 ở tỷ lệ 1x đúng 1 lần duy nhất!
      this._bgCanvas = this._bakeWorldBackground();
    }

    resize(w, h) {
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.viewW = Math.max(320, w);
      this.viewH = Math.max(240, h);
      this.canvas.width = Math.floor(this.viewW * this.dpr);
      this.canvas.height = Math.floor(this.viewH * this.dpr);
      this.canvas.style.width = this.viewW + 'px';
      this.canvas.style.height = this.viewH + 'px';
    }

    _bakeWorldBackground() {
      const c = document.createElement('canvas');
      c.width = this.worldW;
      c.height = this.worldH;
      const ctx = c.getContext('2d');
      const cx = this.cx;
      const cy = this.cy;

      // 1) Nền bãi cỏ rêu trầm cổ tích dịu mắt
      const bg = ctx.createRadialGradient(cx, cy, 120, cx, cy, this.worldW * 0.65);
      bg.addColorStop(0, '#516e4b');
      bg.addColorStop(0.55, '#415b3e');
      bg.addColorStop(1, '#2f452e');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.worldW, this.worldH);

      // 2) Mảng cỏ sáng/tối hữu cơ giúp người chơi cảm nhận tốc độ di chuyển
      for (let i = 0; i < 240; i++) {
        const px = 90 + ((i * 227) % (this.worldW - 180));
        const py = 90 + ((i * 353) % (this.worldH - 180));
        const rad = 32 + (i % 5) * 20;
        const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
        g.addColorStop(0, i % 3 === 0 ? 'rgba(104, 138, 86, 0.24)' : i % 3 === 1 ? 'rgba(42, 64, 42, 0.22)' : 'rgba(118, 96, 66, 0.14)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }

      // 3) Đường mòn đá cổ chữ thập nối trung tâm ra 4 hướng định hướng không gian
      const drawStonePath = (x1, y1, x2, y2, steps) => {
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = x1 + (x2 - x1) * u + Math.sin(u * 9) * 18;
          const y = y1 + (y2 - y1) * u + Math.cos(u * 7) * 12;
          const sw = 44 + (i % 3) * 10;
          const sh = 30 + ((i + 1) % 3) * 7;
          ctx.fillStyle = 'rgba(128, 121, 102, 0.55)';
          roundRectPath(ctx, x - sw / 2, y - sh / 2, sw, sh, 8);
          ctx.fill();
          ctx.strokeStyle = 'rgba(51, 32, 19, 0.35)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = 'rgba(246, 235, 212, 0.1)';
          ctx.fillRect(x - sw / 2 + 5, y - sh / 2 + 3, sw - 10, 3);
        }
      };
      drawStonePath(260, cy, this.worldW - 260, cy, 30);
      drawStonePath(cx, 220, cx, this.worldH - 220, 22);

      // 4) Quảng trường đá tròn cổ ở trung tâm xuất phát
      ctx.save();
      ctx.fillStyle = 'rgba(122, 114, 96, 0.62)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 225, 175, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(51, 32, 19, 0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(217, 164, 65, 0.38)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 160, 124, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 5) Cụm hoa dại & bụi cỏ nhỏ làm điểm mốc rải khắp bản đồ
      for (let i = 0; i < 140; i++) {
        const fx = 140 + ((i * 193) % (this.worldW - 280));
        const fy = 140 + ((i * 271) % (this.worldH - 280));
        ctx.strokeStyle = '#30492e';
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
        : ['#2c442e', '#3c5b3b', '#527649'];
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
      ctx.save();
      ctx.translate(obs.x, obs.y);

      // Bóng đổ mềm
      ctx.fillStyle = 'rgba(22, 16, 10, 0.44)';
      ctx.beginPath();
      ctx.ellipse(6, 12, obs.r * 1.12, obs.r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;

      if (obs.kind === 'pillar') {
        // Trụ đá cổ gãy
        ctx.fillStyle = '#736d5f';
        roundRectPath(ctx, -obs.r * 0.72, -obs.r * 0.95, obs.r * 1.44, obs.r * 1.55, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#928c7b';
        ctx.beginPath();
        ctx.ellipse(0, -obs.r * 0.78, obs.r * 0.68, obs.r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#4f6d4a';
        ctx.beginPath();
        ctx.ellipse(-8, -obs.r * 0.78, obs.r * 0.34, obs.r * 0.18, -0.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Tảng đá / tàn tích rêu cổ
        ctx.fillStyle = '#6f6b5e';
        ctx.beginPath();
        ctx.ellipse(0, 0, obs.r, obs.r * 0.76, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#8d8877';
        ctx.beginPath();
        ctx.ellipse(-4, -9, obs.r * 0.76, obs.r * 0.48, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4e6f49';
        ctx.beginPath();
        ctx.ellipse(-8, -12, obs.r * 0.46, obs.r * 0.24, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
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

      // 1) Nền tĩnh 2400×1600 vẽ sẵn 1x (1 lệnh drawImage cắt đúng vùng nhìn!)
      const sx = Math.max(0, Math.floor(camX - w / 2 - 4));
      const sy = Math.max(0, Math.floor(camY - h / 2 - 4));
      const sw = Math.min(this.worldW - sx, Math.ceil(w + 8));
      const sh = Math.min(this.worldH - sy, Math.ceil(h + 8));
      if (sw > 0 && sh > 0) {
        ctx.drawImage(this._bgCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
      }

      // 2) Vòng cảnh báo đỏ dưới mặt đất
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

      // 4) Bóng mờ Dash
      for (const gh of state.afterimages) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, gh.life / gh.maxLife) * 0.45;
        drawKnight(ctx, gh, state.time, true);
        ctx.restore();
      }

      // 5) Y-Sort thực thể: Đá cản + Rương Cổ Ngữ + Hiệp Sĩ + Slime
      const drawables = [];
      for (const obs of state.obstacles) drawables.push({ kind: 'obs', y: obs.y, obj: obs });
      for (const ch of state.chests) {
        if (ch.state === 'CLOSED') drawables.push({ kind: 'chest', y: ch.y, obj: ch });
      }
      drawables.push({ kind: 'player', y: state.player.y, obj: state.player });
      for (const s of state.slimes) {
        if (s.alive) drawables.push({ kind: 'slime', y: s.y, obj: s });
      }
      drawables.sort((a, b) => a.y - b.y);

      for (const d of drawables) {
        if (d.kind === 'obs') this._drawObstacle(ctx, d.obj);
        else if (d.kind === 'chest') this._drawChest(ctx, d.obj, state.time, d.obj === state.activeChest);
        else if (d.kind === 'player') drawKnight(ctx, d.obj, state.time, false);
        else drawSlime(ctx, d.obj, state.time, state.player, d.obj === state.lockedTarget);
      }

      // 6) Đạn Cổ Ngữ (Pooled)
      for (const b of state.bolts) {
        if (!b.active) continue;
        ctx.save();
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
        ctx.restore();
      }

      // 7) Tia Sét Kết Liễu & Sét Lan
      for (const arc of state.arcs) {
        const a = Math.max(0, arc.life / arc.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = arc.color;
        ctx.shadowColor = arc.color;
        ctx.shadowBlur = 16;
        ctx.lineWidth = 4.6 * a + 1.2;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        arc.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8 * a;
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

      // 10) Chữ nổi ngắn gọn (+1 Tim, Khiên Chắn Đòn, Sét Lan...)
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

      // 11) Viền tối ấm nhẹ
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.76);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(24, 17, 11, 0.4)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // 12) Bảng từ cố định trên đầu Slime trong tầm nhìn
      this._drawWordPlates(ctx, state, offX, offY);

      // 13) Bảng tương tác Rương Cổ Ngữ (3 Viên Ngọc ngay trên rương!)
      if (state.activeChest && state.activeChest.state === 'CLOSED') {
        this._drawActiveChestUI(ctx, state, state.activeChest, offX, offY);
      }

      // 14) Mũi tên chỉ hướng cho Slime & Rương ngoài màn hình
      this._drawOffscreenIndicators(ctx, state, offX, offY);

      // 15) Thông báo cao trào Wave Director (1.5s, không làm mờ hay dừng game)
      this._drawWaveBanner(ctx, state);
    }

    // =========================================================================
    // 2 KIỂU BẢNG TỪ: ĐÃ HỌC (Nghĩa Việt to ở trên + khuyết chữ) vs CHƯA HỌC (?)
    // =========================================================================
    _drawWordPlates(ctx, state, offX, offY) {
      const plates = [];
      const padX = 14;

      for (const s of state.slimes) {
        if (!s.alive || !s.word) continue;
        const sx = s.x + offX;
        const sy = s.y + offY;
        // Chỉ vẽ bảng từ cho quái đang nằm trong khung nhìn
        if (sx < -60 || sx > this.viewW + 60 || sy < -40 || sy > this.viewH + 80) continue;

        const wObj = s.word;
        const isLocked = s === state.lockedTarget;
        const learned = wObj.learned;

        const isWeak = Boolean(learned && wObj.isWeakWord);
        const promptHead = wObj.promptTop || wObj.vi;
        ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
        const viLabel = !learned ? `?  ${promptHead}` : isWeak ? `⚔ ${promptHead}` : promptHead;
        const viW = ctx.measureText(viLabel).width;

        ctx.font = isLocked ? '800 18px "JetBrains Mono", monospace' : '700 16.5px "JetBrains Mono", monospace';
        const metrics = [];
        let wordW = 0;

        if (learned) {
          for (let i = 0; i < wObj.en.length; i++) {
            const ch = wObj.en[i];
            let shown = '_';
            let style = 'blank';
            if (i < s.typedIdx) {
              shown = ch;
              style = 'typed';
            } else if (wObj.antiStuckRevealed[i] || wObj.tabRevealed[i]) {
              shown = ch;
              style = 'hint';
            } else if (s.weakened || wObj.visible[i]) {
              shown = ch;
              style = i === s.typedIdx ? 'next' : 'vis';
            } else {
              shown = '_';
              style = i === s.typedIdx ? 'nextBlank' : 'blank';
            }
            const cw = ctx.measureText(shown).width + 2.4;
            metrics.push({ shown, style, cw, i });
            wordW += cw;
          }
        } else if (s.typedIdx > 0) {
          // Từ CHƯA HỌC: chỉ hiện những chữ người chơi đã nhớ & gõ đúng! (Không hiện gạch ẩn!)
          for (let i = 0; i < s.typedIdx; i++) {
            const ch = wObj.en[i];
            const cw = ctx.measureText(ch).width + 2.4;
            metrics.push({ shown: ch, style: 'typed', cw, i });
            wordW += cw;
          }
        }

        const hasLine2 = learned || s.typedIdx > 0;
        const boxW = Math.max(90, Math.max(viW, wordW) + padX * 2);
        const boxH = hasLine2 ? 48 : 31;
        const anchorX = sx;
        const anchorY = sy - s.radius - 14;

        plates.push({
          s,
          isLocked,
          learned,
          isWeak,
          viLabel,
          hasLine2,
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

      // Giãn nhẹ tránh chồng bảng chữ (chỉ đẩy lên/ngang, KHÔNG đẩy xuống dưới chân)
      const pad = 4;
      for (let iter = 0; iter < 3; iter++) {
        for (let i = 0; i < plates.length; i++) {
          for (let j = i + 1; j < plates.length; j++) {
            const a = plates[i], b = plates[j];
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
          pl.y = Math.max(66, Math.min(this.viewH - 24 - pl.h, pl.y));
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

        const borderCol = wrong
          ? '#e8594f'
          : !pl.learned
            ? (pl.isLocked ? '#d2a8ff' : '#8c4fd9')
            : pl.isWeak
              ? (pl.isLocked ? '#ffd43b' : '#ff7a45')
              : pl.isLocked
                ? '#f4c553'
                : '#7b5c3e';

        const fillCol = wrong
          ? 'rgba(84, 24, 20, 0.96)'
          : !pl.learned
            ? 'rgba(38, 20, 62, 0.96)'
            : pl.isWeak
              ? 'rgba(56, 26, 18, 0.96)'
              : pl.isLocked
                ? 'rgba(38, 26, 17, 0.97)'
                : 'rgba(32, 22, 15, 0.93)';

        roundRectPath(ctx, bx, by, pl.w, pl.h, 8);
        ctx.fillStyle = fillCol;
        ctx.fill();
        ctx.lineWidth = pl.isLocked || wrong || !pl.learned || pl.isWeak ? 2.5 : 1.6;
        ctx.strokeStyle = borderCol;
        if (pl.isLocked && !wrong) {
          ctx.shadowColor = pl.learned ? (pl.isWeak ? 'rgba(255, 122, 69, 0.65)' : 'rgba(244, 197, 83, 0.55)') : 'rgba(180, 120, 255, 0.6)';
          ctx.shadowBlur = 13;
        } else if (pl.isWeak && !wrong) {
          ctx.shadowColor = 'rgba(255, 122, 69, 0.45)';
          ctx.shadowBlur = 10;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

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

        // DÒNG 1 (TRÊN): Nghĩa Tiếng Việt TO, SÁNG RÕ!
        ctx.font = '800 13.5px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = !pl.learned ? '#e8d4ff' : '#fff7e6';
        ctx.fillText(pl.viLabel, bx + pl.w / 2, pl.hasLine2 ? by + 14 : by + pl.h / 2 + 1);

        // DÒNG 2 (DƯỚI): Mặt chữ khuyết (Đã học) hoặc chữ đã gõ đúng (Chưa học)
        if (pl.hasLine2) {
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
            else if (m.style === 'blank') ctx.fillStyle = '#a8967c';
            else ctx.fillStyle = '#f6ebd4';

            ctx.fillText(m.shown, curX, wordY);
            if (pl.learned && (m.style === 'next' || m.style === 'nextBlank')) {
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

      // Khung Nghĩa Tiếng Việt sáng rõ ở trên rương
      ctx.font = '800 15.5px "Be Vietnam Pro", system-ui, sans-serif';
      const title = `🗝️  ${puz.meaningVi}`;
      const titleW = Math.max(170, ctx.measureText(title).width + 32);
      roundRectPath(ctx, cx - titleW / 2, cy - 64, titleW, 34, 9);
      ctx.fillStyle = 'rgba(42, 27, 16, 0.96)';
      ctx.fill();
      ctx.strokeStyle = '#ffd43b';
      ctx.shadowColor = 'rgba(255, 212, 59, 0.45)';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.shadowBlur = 0;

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
    // MŨI TÊN CHỈ HƯỚNG SÁT MÉP MÀN HÌNH (SLIME & RƯƠNG NGOÀI KHUNG NHÌN)
    // =========================================================================
    _drawOffscreenIndicators(ctx, state, offX, offY) {
      const w = this.viewW;
      const h = this.viewH;
      const margin = 22;
      const hw = w / 2 - margin;
      const hh = h / 2 - margin;

      const drawArrow = (worldX, worldY, color, size) => {
        const sx = worldX + offX;
        const sy = worldY + offY;
        if (sx >= 14 && sx <= w - 14 && sy >= 14 && sy <= h - 14) return;

        const dx = sx - w / 2;
        const dy = sy - h / 2;
        const ang = Math.atan2(dy, dx);
        const scale = Math.min(
          Math.abs(dx) > 0.01 ? hw / Math.abs(dx) : 999,
          Math.abs(dy) > 0.01 ? hh / Math.abs(dy) : 999
        );
        const px = w / 2 + dx * scale;
        const py = h / 2 + dy * scale;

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
        const col = s.isKing ? '#ff5c4d' : s.isBig ? '#ff8b42' : '#52e07c';
        drawArrow(s.x, s.y, col, s.isKing ? 13 : 9.5);
      }

      for (const ch of state.chests) {
        if (ch.state !== 'CLOSED') continue;
        drawArrow(ch.x, ch.y, '#ffd43b', 11.5);
      }
    }

    // Dải thông báo cao trào Pha 3 gọn nhẹ dưới thanh TẦNG N (1.5s, không chặn tầm nhìn)
    _drawWaveBanner(ctx, state) {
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
      const by = 78;

      roundRectPath(ctx, bx, by, bw, bh, 17);
      ctx.fillStyle = 'rgba(92, 26, 20, 0.94)';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#ffd43b';
      ctx.shadowColor = 'rgba(255, 196, 60, 0.45)';
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#fff5dc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, this.viewW / 2, by + bh / 2 + 0.5);
      ctx.restore();
    }
  }

  global.ArenaRenderer = ArenaRenderer;
  global.drawKnight = drawKnight;
  global.drawSlime = drawSlime;
})(window);
