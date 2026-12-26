/* ============================================================================
   SKIN REGISTRY & HIGH-CONTRAST FALLBACK RENDERER (`src/visuals/skinRegistry.js`)
   - Quản lý sprite PNG tùy chọn theo cấp độ CEFR (`assets/<cefr>/manifest.json`).
   - Có manifest rỗng `{ "files": {} }` vẫn chạy sạch, KHÔNG phát sinh lỗi 404.
   - Khi có ảnh hợp lệ: vẽ neo đúng đáy-giữa (bottom-center).
   - Khi chưa có ảnh: dùng `fallbackDraw()` bằng hình khối Canvas độ tương phản cao,
     KHÔNG dùng `ctx.shadowBlur` để giữ cứng 60fps ở 1280×800.
   ============================================================================ */

export const SKIN_KEYS = Object.freeze([
  'player',
  'slime_green',
  'slime_orange',
  'slime_red',
  'slime_wall',
  'pillar',
  'wolf',
  'bat',
  'mage',
  'floor_tile',
]);

const INK = '#2b1b12';
const CRACK_INK = '#23140e';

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

function isValidImage(img) {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

function resolveAssetUrl(baseDir, entry) {
  if (/^(?:https?:|data:|\/)/i.test(entry)) return entry;
  return `${baseDir}/${entry.replace(/^\.\//, '')}`;
}

function loadImageSafe(src) {
  return new Promise((resolve) => {
    if (typeof Image !== 'function') {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    img.onload = () => done(isValidImage(img) ? img : null);
    img.onerror = () => done(null);
    img.src = src;
    if (img.complete) {
      done(isValidImage(img) ? img : null);
    }
  });
}

// ============================================================================
// FALLBACK: HIỆP SĨ (STEEL-BLUE KNIGHT)
// ============================================================================
function drawFallbackPlayer(ctx, entity, opts) {
  const player = entity || {};
  const time = Number(opts.time) || 0;
  const isGhost = Boolean(opts.isGhost);
  const walkTime = player.walkTime || 0;
  const bob = Math.abs(Math.sin(walkTime * 10)) * 3.5;
  const breath = 1 + Math.sin(time * 3.8) * 0.024;
  const flash = !isGhost && ((player.hitFlash || 0) > 0 || (player.flash || 0) > 0);
  const aim = player.aimAngle || 0;
  const swing = player.weaponSwing || 0;
  const flutter = Math.sin(time * 9 + walkTime * 10) * 3.0;

  ctx.save();
  ctx.translate(player.x || 0, player.y || 0);

  if (isGhost) {
    ctx.globalAlpha = 0.72;
  } else {
    // Bóng elip mềm dưới chân
    ctx.fillStyle = 'rgba(20, 14, 9, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 20, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vòng hitbox khoan dung dưới chân
    const hr = player.hitboxRadius || 13;
    const invuln = (player.invulnTimer || 0) > 0;
    ctx.save();
    ctx.strokeStyle = invuln
      ? 'rgba(56, 217, 169, 0.94)'
      : player.inMoveMode
        ? 'rgba(255, 212, 59, 0.82)'
        : 'rgba(244, 197, 83, 0.42)';
    ctx.fillStyle = invuln
      ? 'rgba(56, 217, 169, 0.2)'
      : player.inMoveMode
        ? 'rgba(255, 212, 59, 0.12)'
        : 'rgba(244, 197, 83, 0.05)';
    ctx.lineWidth = invuln ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 11, hr, hr * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (!isGhost && player.leanAngle) ctx.rotate(player.leanAngle);
  ctx.scale(1 / breath, breath);

  // Khăn choàng đỏ bay theo hướng ngược lại
  const tailX = -Math.cos(aim) * 13;
  const tailY = -Math.sin(aim) * 8;
  ctx.fillStyle = isGhost ? '#56e8bc' : flash ? '#ffffff' : '#e04a32';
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

  // Đôi ủng bước đi
  const stepL = Math.sin(walkTime * 11) * 3.4;
  ctx.fillStyle = isGhost ? '#56e8bc' : '#4a3220';
  ctx.beginPath();
  ctx.ellipse(-6, 9 + stepL * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
  ctx.ellipse(6, 9 - stepL * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (!isGhost) ctx.stroke();

  // Thân giáp xanh thép sáng tương phản cao
  ctx.fillStyle = isGhost ? '#8ef5d4' : flash ? '#ffffff' : '#4f7ca6';
  roundRectPath(ctx, -12, -16 - bob, 24, 24, 7);
  ctx.fill();
  if (!isGhost) ctx.stroke();

  if (!isGhost && !flash) {
    // Mảng sáng ngực giáp
    ctx.fillStyle = 'rgba(200, 228, 252, 0.32)';
    roundRectPath(ctx, -9, -13 - bob, 10, 11, 3);
    ctx.fill();

    // Thắt lưng + khóa vàng
    ctx.fillStyle = '#4a3220';
    ctx.fillRect(-11, 1 - bob, 22, 4.5);
    ctx.fillStyle = '#ffd43b';
    ctx.fillRect(-3.5, 0.5 - bob, 7, 5.5);
  }

  // Hai vai giáp
  ctx.fillStyle = isGhost ? '#a9fae0' : flash ? '#ffffff' : '#6c98c0';
  ctx.beginPath();
  ctx.arc(-12.5, -10 - bob, 6, 0, Math.PI * 2);
  ctx.arc(12.5, -10 - bob, 6, 0, Math.PI * 2);
  ctx.fill();
  if (!isGhost) ctx.stroke();

  // Mũ giáp
  ctx.fillStyle = isGhost ? '#c8ffed' : flash ? '#ffffff' : '#76a2ca';
  ctx.beginPath();
  ctx.arc(0, -25 - bob, 12.2, 0, Math.PI * 2);
  ctx.fill();
  if (!isGhost) ctx.stroke();

  if (!isGhost && !flash) {
    // Phản sáng đỉnh mũ
    ctx.fillStyle = 'rgba(235, 246, 255, 0.38)';
    ctx.beginPath();
    ctx.ellipse(-4.2, -30.5 - bob, 4.8, 2.2, -0.45, 0, Math.PI * 2);
    ctx.fill();

    // Khe kính mũ (visor) & đôi mắt vàng
    ctx.fillStyle = '#221710';
    roundRectPath(ctx, -8.2, -26.5 - bob, 16.4, 5.8, 3);
    ctx.fill();
    ctx.fillStyle = '#ffd43b';
    ctx.beginPath();
    ctx.arc(-3.6, -23.6 - bob, 1.9, 0, Math.PI * 2);
    ctx.arc(3.6, -23.6 - bob, 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Chỏm lông đỏ trên mũ (plume)
    ctx.fillStyle = '#e04a32';
    ctx.beginPath();
    ctx.moveTo(0, -37 - bob);
    ctx.quadraticCurveTo(-7 - flutter * 0.35, -45 - bob, -1, -39 - bob);
    ctx.quadraticCurveTo(6, -45 - bob, 5, -36 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Vũ khí trên tay Hiệp Sĩ (5 ngoại hình riêng biệt)
  const weaponId = player.weaponId || opts.weaponId || 'rune_sword';
  if (!isGhost) {
    const swingOff = swing > 0 ? Math.sin(swing * Math.PI) * 1.15 : 0;
    const wAng = aim + swingOff;

    switch (weaponId) {
      case 'frost_staff': {
        ctx.save();
        ctx.translate(Math.cos(aim) * 15, Math.sin(aim) * 10 - 6 - bob);
        ctx.rotate(wAng);
        // Cán trượng gỗ nâu đậm
        ctx.fillStyle = '#5c3a21';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        roundRectPath(ctx, -10, -2.5, 30, 5, 2.2);
        ctx.fill();
        ctx.stroke();

        // Đai giữ đầu trượng màu bạc
        ctx.fillStyle = '#b9d8e8';
        ctx.fillRect(14, -4.5, 4, 9);
        ctx.strokeRect(14, -4.5, 4, 9);

        // Đầu pha lê băng 4 cạnh
        ctx.fillStyle = '#6ce8ff';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(23, -11.5);
        ctx.lineTo(27.5, 0);
        ctx.lineTo(23, 11.5);
        ctx.lineTo(18.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Nhánh ngang tạo hình sao 4 cạnh rõ nét
        ctx.beginPath();
        ctx.moveTo(31, 0);
        ctx.lineTo(23, -3.6);
        ctx.lineTo(15, 0);
        ctx.lineTo(23, 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Lõi sáng băng giá
        ctx.fillStyle = '#e6fbff';
        ctx.beginPath();
        ctx.moveTo(23, -5.8);
        ctx.lineTo(26.2, 0);
        ctx.lineTo(23, 5.8);
        ctx.lineTo(19.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        break;
      }

      case 'gale_daggers': {
        const drawDagger = (ang, handDistX, handDistY, flipY) => {
          ctx.save();
          ctx.translate(handDistX, handDistY);
          ctx.rotate(ang);
          if (flipY) ctx.scale(1, -1);

          // Vệt gió lướt khi vung
          if (swing > 0.05) {
            ctx.strokeStyle = 'rgba(200, 255, 234, 0.72)';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(4, 2, 19, -0.85, 0.35);
            ctx.stroke();
          }

          // Lưỡi đao cong màu xanh ngọc
          ctx.fillStyle = '#56f0b8';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.moveTo(0, -2.6);
          ctx.quadraticCurveTo(10, -5.2, 20, 1.8);
          ctx.quadraticCurveTo(10, 1.8, 0, 2.8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Mép lưỡi sáng
          ctx.fillStyle = '#c8ffea';
          ctx.beginPath();
          ctx.moveTo(2, -1.2);
          ctx.quadraticCurveTo(10, -3.2, 17.5, 1.0);
          ctx.quadraticCurveTo(9.5, -0.4, 2, 0.8);
          ctx.closePath();
          ctx.fill();

          // Chuôi dao
          ctx.fillStyle = '#2d4b42';
          ctx.fillRect(-5, -2.2, 5.5, 4.4);
          ctx.strokeRect(-5, -2.2, 5.5, 4.4);
          ctx.fillStyle = '#e6fff5';
          ctx.fillRect(-1, -4.5, 2.6, 9);
          ctx.restore();
        };

        // Tay phải hướng aim, tay trái đối xứng nhẹ
        const rightSwing = swing > 0 ? Math.sin(swing * Math.PI) * 1.35 : 0;
        const leftSwing = swing > 0 ? -Math.sin(swing * Math.PI) * 1.05 : 0;
        drawDagger(
          aim + 0.14 + rightSwing,
          Math.cos(aim + 0.45) * 15.5,
          Math.sin(aim + 0.45) * 10.5 - 5 - bob,
          false
        );
        drawDagger(
          aim - 0.65 + leftSwing,
          Math.cos(aim - 1.15) * 15,
          Math.sin(aim - 1.15) * 10 - 5 - bob,
          true
        );
        break;
      }

      case 'sun_hammer': {
        ctx.save();
        ctx.translate(Math.cos(aim) * 14, Math.sin(aim) * 10 - 6 - bob);
        ctx.rotate(wAng);

        // Cán gỗ dày
        ctx.fillStyle = '#6e4323';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.1;
        roundRectPath(ctx, -6, -3.6, 26, 7.2, 2.2);
        ctx.fill();
        ctx.stroke();

        // Đầu búa chiến chữ nhật to vàng hổ phách
        ctx.fillStyle = '#ff922b';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        roundRectPath(ctx, 16, -13, 14, 26, 3);
        ctx.fill();
        ctx.stroke();

        // Mặt sáng vàng rực
        ctx.fillStyle = '#ffe066';
        roundRectPath(ctx, 18.5, -10.2, 9, 20.4, 2);
        ctx.fill();

        // Đai đồng giữa đầu búa
        ctx.fillStyle = '#b56e25';
        ctx.fillRect(15, -3.2, 16, 6.4);
        ctx.strokeRect(15, -3.2, 16, 6.4);

        // Điểm sáng mặt búa
        ctx.fillStyle = '#fff3bf';
        ctx.fillRect(19.5, -8.5, 6.5, 3.2);
        ctx.restore();
        break;
      }

      case 'arcane_bow': {
        ctx.save();
        ctx.translate(Math.cos(aim) * 15, Math.sin(aim) * 10 - 6 - bob);
        ctx.rotate(aim);

        const drawPull = swing > 0 ? Math.sin(swing * Math.PI) * 5.5 : 1.5;

        // Dây cung năng lượng sáng
        ctx.strokeStyle = '#ffe99a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(2, -16);
        ctx.lineTo(-4 - drawPull, 0);
        ctx.lineTo(2, 16);
        ctx.stroke();

        // Thân cung cong tím viền INK
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-6, 0, 17.5, -1.08, 1.08);
        ctx.stroke();

        ctx.strokeStyle = '#8c4fd9';
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.arc(-6, 0, 17.5, -1.06, 1.06);
        ctx.stroke();

        // Điểm trang trí vàng trên hai đầu và tay cầm cung
        ctx.fillStyle = '#ffd43b';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(2.2, -15.4, 2.4, 0, Math.PI * 2);
        ctx.arc(2.2, 15.4, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(9.2, -4.5, 4.2, 9);
        ctx.strokeRect(9.2, -4.5, 4.2, 9);

        // Mũi tên năng lượng đặt sẵn trên cung
        ctx.strokeStyle = '#f3d9fa';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-4 - drawPull, 0);
        ctx.lineTo(21 - drawPull * 0.4, 0);
        ctx.stroke();

        ctx.fillStyle = '#ffd43b';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(24.5 - drawPull * 0.4, 0);
        ctx.lineTo(17.5 - drawPull * 0.4, -3.5);
        ctx.lineTo(17.5 - drawPull * 0.4, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'rune_sword':
      default: {
        ctx.save();
        ctx.translate(Math.cos(aim) * 16, Math.sin(aim) * 11 - 6 - bob);
        ctx.rotate(wAng);
        ctx.fillStyle = '#edf5f8';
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

        // Sống kiếm sáng
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(2, -1.2, 18, 1.2);

        // Chuôi kiếm vàng
        ctx.fillStyle = '#e0aa3e';
        ctx.fillRect(-3, -7, 4.5, 14);
        ctx.strokeRect(-3, -7, 4.5, 14);
        ctx.restore();
        break;
      }
    }
  }

  ctx.restore();
}

// ============================================================================
// FALLBACK: SLIME (4 HẠNG RÕ NÉT, KHÔNG DÙNG shadowBlur)
// ============================================================================
const SLIME_PALETTE = {
  green: { normal: '#4ec96f', big: '#2fa85e', king: '#268b7c', rim: INK, lock: '#f4c553' },
  orange: { normal: '#f29332', big: '#d9721e', king: '#c85a17', rim: INK, lock: '#ffd43b' },
  red: { normal: '#df3f3a', big: '#bd2a25', king: '#99211d', rim: INK, lock: '#ff8787' },
  wall: { normal: '#8548d4', big: '#743ac2', king: '#622ca8', rim: '#4a2085', lock: '#d2a8ff' },
};

function drawFallbackSlime(ctx, tier, entity, opts) {
  const slime = entity || {};
  const time = Number(opts.time) || 0;
  const r = slime.radius ?? slime.r ?? opts.radius ?? 22;
  const seed = slime.seed || 0;
  const flash = (slime.hitFlash || 0) > 0 || (slime.flash || 0) > 0;
  const bounce = slime.hitBounce || 0;
  const slowed = Boolean(slime.slowed) || (slime.slowTimer || 0) > 0;
  const weakened = Boolean(slime.weakened);
  const isLocked = Boolean(opts.isLocked || slime.isLocked);
  const isKing = Boolean(slime.isKing);
  const isBig = Boolean(slime.isBig);
  const cracked = tier === 'red' && Boolean(slime.shellCracked);
  const ph = time * (isKing ? 4.2 : 5.6) + seed;
  const palette = SLIME_PALETTE[tier] || SLIME_PALETTE.green;

  ctx.save();
  ctx.translate(slime.x || 0, slime.y || 0);

  // Bóng elip dưới thân
  ctx.fillStyle = 'rgba(20, 14, 9, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.56, r * 1.05, r * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Vòng băng làm chậm
  if (slowed) {
    ctx.save();
    ctx.strokeStyle = 'rgba(116, 224, 255, 0.94)';
    ctx.fillStyle = 'rgba(116, 224, 255, 0.22)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.5, r + 8, (r + 8) * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Vòng nét đứt khóa mục tiêu
  if (isLocked) {
    const pulse = 1 + Math.sin(time * 9) * 0.07;
    const lockCol = cracked ? '#ffd43b' : palette.lock;
    ctx.save();
    ctx.strokeStyle = lockCol;
    ctx.lineWidth = 2.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(0, r * 0.48, (r + 12) * pulse, (r + 12) * 0.62 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Vòng suy yếu
  if (weakened) {
    ctx.save();
    ctx.strokeStyle = `rgba(255, 108, 92, ${0.52 + Math.sin(time * 14) * 0.38})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, -4, r + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Squash & Stretch theo nhịp nhảy và va chạm
  const idleSq = 1 + Math.sin(ph) * 0.1;
  const windupSq = slime.state === 'WINDUP' ? 1.18 : 1.0;
  const hitSqX = 1 + bounce * 0.24;
  const hitSqY = 1 - bounce * 0.2;
  ctx.scale((1 / idleSq) * windupSq * hitSqX, (idleSq / windupSq) * hitSqY);

  const bodyCol = flash
    ? '#ffffff'
    : isKing
      ? palette.king
      : isBig
        ? palette.big
        : palette.normal;
  const rimCol = flash ? INK : palette.rim;

  // Vây tốc độ khí động học cho Slime Cam
  if (tier === 'orange' && !flash) {
    ctx.fillStyle = isBig || isKing ? '#c46016' : '#d9721e';
    ctx.strokeStyle = INK;
    ctx.lineWidth = isKing ? 2.8 : 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.78, -r * 0.18);
    ctx.quadraticCurveTo(-r * 1.48, -r * 0.42, -r * 1.38, -r * 0.74);
    ctx.quadraticCurveTo(-r * 1.05, -r * 0.54, -r * 0.62, -r * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(r * 0.78, -r * 0.18);
    ctx.quadraticCurveTo(r * 1.48, -r * 0.42, r * 1.38, -r * 0.74);
    ctx.quadraticCurveTo(r * 1.05, -r * 0.54, r * 0.62, -r * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Thân Slime chính
  ctx.fillStyle = bodyCol;
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = isKing ? 3.6 : tier === 'wall' ? 3.4 : isBig ? 3.0 : 2.6;
  ctx.beginPath();
  ctx.moveTo(-r, 6);
  ctx.bezierCurveTo(-r - 2, -r * 1.18, r + 2, -r * 1.18, r, 6);
  ctx.quadraticCurveTo(0, 14, -r, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Viền sáng tím nhạt bên trong cho Slime Tím
  if (tier === 'wall' && !flash) {
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 206, 255, 0.64)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-r + 3.2, 4);
    ctx.bezierCurveTo(-r + 1.2, -r * 1.09, r - 1.2, -r * 1.09, r - 3.2, 4);
    ctx.stroke();
    ctx.restore();
  }

  // Phủ băng mỏng khi bị làm chậm
  if (slowed && !flash) {
    ctx.save();
    ctx.fillStyle = 'rgba(148, 232, 255, 0.24)';
    ctx.beginPath();
    ctx.moveTo(-r, 6);
    ctx.bezierCurveTo(-r - 2, -r * 1.18, r + 2, -r * 1.18, r, 6);
    ctx.quadraticCurveTo(0, 14, -r, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(196, 246, 255, 0.88)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  if (!flash) {
    // Mũ tinh thể/giáp sắc cạnh trên đỉnh Slime Đỏ
    if (tier === 'red') {
      ctx.save();
      ctx.fillStyle = '#5a6672';
      ctx.strokeStyle = CRACK_INK;
      ctx.lineWidth = isKing ? 3.2 : 2.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.96, -r * 0.28);
      ctx.lineTo(-r * 0.72, -r * 0.86);
      ctx.lineTo(-r * 0.28, -r * 1.08);
      ctx.lineTo(r * 0.28, -r * 1.08);
      ctx.lineTo(r * 0.72, -r * 0.86);
      ctx.lineTo(r * 0.96, -r * 0.28);
      if (cracked) {
        ctx.lineTo(r * 0.26, -r * 0.34);
        ctx.lineTo(r * 0.1, -r * 0.62);
        ctx.lineTo(-r * 0.08, -r * 0.4);
      }
      ctx.quadraticCurveTo(0, -r * 0.48, -r * 0.96, -r * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mặt cắt pha lê sáng bên trái và tối bên phải
      ctx.fillStyle = 'rgba(224, 236, 248, 0.34)';
      ctx.beginPath();
      ctx.moveTo(-r * 0.66, -r * 0.82);
      ctx.lineTo(-r * 0.26, -r * 1.03);
      ctx.lineTo(-r * 0.04, -r * 0.44);
      ctx.lineTo(-r * 0.78, -r * 0.36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(26, 30, 36, 0.28)';
      ctx.beginPath();
      ctx.moveTo(r * 0.26, -r * 1.03);
      ctx.lineTo(r * 0.66, -r * 0.82);
      ctx.lineTo(r * 0.8, -r * 0.35);
      ctx.lineTo(r * 0.12, -r * 0.44);
      ctx.closePath();
      ctx.fill();

      // Đinh tán kim loại
      ctx.fillStyle = '#23140e';
      ctx.beginPath();
      ctx.arc(-r * 0.66, -r * 0.42, 2.2, 0, Math.PI * 2);
      ctx.arc(r * 0.66, -r * 0.42, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // KHI VỠ VỎ: vẽ vết nứt trắng răng cưa viền mực đen chạy dọc vỏ & thân
      if (cracked) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const drawCrackPaths = () => {
          // Đường nứt chính cắt xuyên mũ giáp xuống thân slime
          ctx.beginPath();
          ctx.moveTo(r * 0.16, -r * 1.05);
          ctx.lineTo(-r * 0.06, -r * 0.76);
          ctx.lineTo(r * 0.16, -r * 0.5);
          ctx.lineTo(-r * 0.12, -r * 0.14);
          ctx.lineTo(r * 0.1, r * 0.18);
          ctx.lineTo(-r * 0.04, r * 0.34);
          ctx.stroke();

          // Hai nhánh nứt ngang trên vỏ & thân
          ctx.beginPath();
          ctx.moveTo(-r * 0.06, -r * 0.76);
          ctx.lineTo(-r * 0.42, -r * 0.6);
          ctx.lineTo(-r * 0.56, -r * 0.48);

          ctx.moveTo(r * 0.16, -r * 0.5);
          ctx.lineTo(r * 0.48, -r * 0.42);
          ctx.lineTo(r * 0.6, -r * 0.24);

          ctx.moveTo(-r * 0.12, -r * 0.14);
          ctx.lineTo(-r * 0.4, -r * 0.02);
          ctx.stroke();
        };

        // Viền mực tối sắc nét (KHÔNG dùng shadowBlur)
        ctx.strokeStyle = CRACK_INK;
        ctx.lineWidth = isKing ? 6.2 : 5.2;
        drawCrackPaths();

        // Lõi trắng sáng tương phản cao
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isKing ? 3.2 : 2.6;
        drawCrackPaths();

        // Đốm trắng sắc cạnh tại tâm vỡ
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.14, -r * 0.5, isKing ? 3.2 : 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Vương miện Slime Vua hoặc lá non/chỏm đánh dấu Slime To
    if (isKing) {
      const crownBaseY = tier === 'red' ? -r * 1.04 : -r * 0.85;
      ctx.fillStyle = '#ffd43b';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, crownBaseY);
      ctx.lineTo(-19, crownBaseY - r * 0.42);
      ctx.lineTo(-7, crownBaseY - r * 0.2);
      ctx.lineTo(0, crownBaseY - r * 0.52);
      ctx.lineTo(7, crownBaseY - r * 0.2);
      ctx.lineTo(19, crownBaseY - r * 0.42);
      ctx.lineTo(16, crownBaseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e05344';
      ctx.beginPath();
      ctx.arc(0, crownBaseY - r * 0.13, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (isBig) {
      if (tier === 'green') {
        ctx.fillStyle = '#f4c553';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(-5.5, -r * 0.92, 6.2, 3.3, -0.5, 0, Math.PI * 2);
        ctx.ellipse(5.5, -r * 0.92, 6.2, 3.3, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (tier !== 'wall') {
        const pipY = tier === 'red' ? -r * 1.06 : -r * 0.9;
        ctx.fillStyle = '#ffd43b';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(0, pipY - 6);
        ctx.lineTo(5.5, pipY);
        ctx.lineTo(0, pipY + 6);
        ctx.lineTo(-5.5, pipY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Ấn "?" sáng nổi trên Slime Tím
    if (tier === 'wall') {
      const floatY = -r * 1.15 + Math.sin(time * 4.2 + seed) * 2.5;
      ctx.save();
      ctx.font = '800 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#2a124a';
      ctx.strokeText('?', 0, floatY);
      ctx.fillStyle = '#f5e8ff';
      ctx.fillText('?', 0, floatY);
      ctx.restore();
    }

    // Ánh bóng trên thân (trừ Slime Đỏ đã có mặt cắt pha lê)
    if (tier !== 'red') {
      ctx.fillStyle = tier === 'wall' ? 'rgba(245, 232, 255, 0.4)' : 'rgba(255, 249, 232, 0.48)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.52, r * 0.3, r * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hướng nhìn mắt theo mục tiêu nếu có
    const target = opts.player || opts.target || null;
    let lookX = 0;
    let lookY = 0;
    if (target && typeof target.x === 'number' && typeof target.y === 'number') {
      const ang = Math.atan2(target.y - (slime.y || 0), target.x - (slime.x || 0));
      lookX = Math.cos(ang) * (isKing ? 3.2 : 2.2);
      lookY = Math.sin(ang) * (isKing ? 2.4 : 1.6);
    }
    const eyeSpread = r * 0.3;

    if (slime.state === 'WINDUP') {
      ctx.strokeStyle = '#261810';
      ctx.lineWidth = isKing ? 3.2 : 2.5;
      ctx.beginPath();
      ctx.moveTo(-eyeSpread - 5, -7);
      ctx.lineTo(-eyeSpread + 4, -2);
      ctx.moveTo(eyeSpread + 5, -7);
      ctx.lineTo(eyeSpread - 4, -2);
      ctx.stroke();
    } else if (tier === 'red') {
      const eyeY = -1 + lookY * 0.6;
      ctx.fillStyle = cracked ? '#ffe46b' : '#23140e';
      ctx.beginPath();
      ctx.moveTo(-eyeSpread - 4.8 + lookX, eyeY - 3.6);
      ctx.lineTo(-eyeSpread + 4.4 + lookX, eyeY - 0.8);
      ctx.lineTo(-eyeSpread + 2.6 + lookX, eyeY + 3.2);
      ctx.lineTo(-eyeSpread - 4.2 + lookX, eyeY + 1.8);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(eyeSpread + 4.8 + lookX, eyeY - 3.6);
      ctx.lineTo(eyeSpread - 4.4 + lookX, eyeY - 0.8);
      ctx.lineTo(eyeSpread - 2.6 + lookX, eyeY + 3.2);
      ctx.lineTo(eyeSpread + 4.2 + lookX, eyeY + 1.8);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = CRACK_INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-eyeSpread - 6 + lookX, eyeY - 5.4);
      ctx.lineTo(-eyeSpread + 4.5 + lookX, eyeY - 2);
      ctx.moveTo(eyeSpread + 6 + lookX, eyeY - 5.4);
      ctx.lineTo(eyeSpread - 4.5 + lookX, eyeY - 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = isKing ? '#ffdf6b' : tier === 'wall' ? '#241038' : '#261810';
      ctx.beginPath();
      ctx.arc(-eyeSpread + lookX, -3 + lookY, isKing ? 5.2 : 3.4, 0, Math.PI * 2);
      ctx.arc(eyeSpread + lookX, -3 + lookY, isKing ? 5.2 : 3.4, 0, Math.PI * 2);
      ctx.fill();

      if (isKing) {
        ctx.fillStyle = '#261810';
        ctx.beginPath();
        ctx.arc(-eyeSpread + lookX, -3 + lookY, 2.3, 0, Math.PI * 2);
        ctx.arc(eyeSpread + lookX, -3 + lookY, 2.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = tier === 'wall' ? '#f5e8ff' : '#fff9eb';
        ctx.beginPath();
        ctx.arc(-eyeSpread + lookX - 1.1, -4.1 + lookY, 1.25, 0, Math.PI * 2);
        ctx.arc(eyeSpread + lookX - 1.1, -4.1 + lookY, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();

  // Vạch máu theo số từ cho Slime To / Slime Vua
  if ((slime.maxWords || 0) > 1) {
    const pipW = isKing ? 15 : 16;
    const gap = 3.5;
    const totalW = slime.maxWords * pipW + (slime.maxWords - 1) * gap;
    const bx = (slime.x || 0) - totalW / 2;
    const by = (slime.y || 0) + r * 0.8 + 5;
    const left = slime.wordsLeft ?? slime.maxWords;
    for (let i = 0; i < slime.maxWords; i++) {
      const px = bx + i * (pipW + gap);
      ctx.fillStyle = '#261810';
      ctx.fillRect(px - 1, by - 1, pipW + 2, 7);
      ctx.fillStyle = i < left ? (isKing ? '#ff7b54' : '#f4c553') : 'rgba(246, 235, 212, 0.2)';
      ctx.fillRect(px, by, pipW, 5);
    }
  }
}

// ============================================================================
// FALLBACK: TRỤ ĐÁ CỔ & VẬT THỂ MÔI TRƯỜNG (MEDIEVAL STORYBOOK, NO shadowBlur)
// ============================================================================
function drawFallbackPillar(ctx, entity, opts) {
  const obs = entity || {};
  const safeOpts = opts || {};
  const r = safeOpts.radius ?? obs.r ?? obs.radius ?? 26;
  const kind = safeOpts.kind || obs.kind || 'pillar';
  const time = Number(safeOpts.time) || 0;

  ctx.save();
  ctx.translate(obs.x || 0, obs.y || 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kind) {
    // ── NHÓM CÂY ────────────────────────────────────────────────────────────
    case 'oak_large':
    case 'grand_oak':
    case 'tree': {
      const isGrand = kind === 'grand_oak';
      const isLarge = kind === 'oak_large' || isGrand;
      const canopyScale = isGrand ? 1.24 : isLarge ? 1.1 : 0.96;

      // Bóng elip mềm dưới chân
      ctx.fillStyle = 'rgba(20, 14, 9, 0.36)';
      ctx.beginPath();
      ctx.ellipse(4, r * 0.42, r * 1.18 * canopyScale, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thân gỗ nâu chắc chắn
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillStyle = '#6f482b';
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.62);
      ctx.lineTo(r * 0.28, -r * 0.62);
      ctx.quadraticCurveTo(r * 0.3, r * 0.1, r * 0.44, r * 0.38);
      ctx.quadraticCurveTo(0, r * 0.48, -r * 0.44, r * 0.38);
      ctx.quadraticCurveTo(-r * 0.3, r * 0.1, -r * 0.28, -r * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mảng sáng & nếp vỏ thân cây
      ctx.fillStyle = '#8e603d';
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, -r * 0.56);
      ctx.lineTo(-r * 0.02, -r * 0.56);
      ctx.lineTo(-r * 0.06, r * 0.36);
      ctx.lineTo(-r * 0.28, r * 0.32);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(43, 27, 18, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r * 0.08, -r * 0.34);
      ctx.lineTo(r * 0.12, r * 0.08);
      ctx.stroke();

      // Tán lá nhiều lớp xanh rêu / vàng nắng
      const cy = -r * (isLarge ? 0.92 : 0.8);
      const s = r * canopyScale;

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      // Lớp nền đậm
      ctx.fillStyle = '#3d6c3a';
      ctx.beginPath();
      ctx.arc(-s * 0.48, cy + s * 0.12, s * 0.46, 0, Math.PI * 2);
      ctx.arc(s * 0.48, cy + s * 0.12, s * 0.46, 0, Math.PI * 2);
      ctx.arc(0, cy + s * 0.22, s * 0.52, 0, Math.PI * 2);
      ctx.arc(0, cy - s * 0.22, s * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Lớp lá chính sáng
      ctx.fillStyle = '#5a944a';
      ctx.beginPath();
      ctx.arc(-s * 0.36, cy - s * 0.06, s * 0.42, 0, Math.PI * 2);
      ctx.arc(s * 0.32, cy - s * 0.02, s * 0.38, 0, Math.PI * 2);
      ctx.arc(0, cy - s * 0.24, s * 0.46, 0, Math.PI * 2);
      ctx.fill();

      // Lớp tán đỉnh xanh rêu vàng nắng
      ctx.fillStyle = isGrand ? '#a6c453' : '#86b858';
      ctx.beginPath();
      ctx.arc(-s * 0.24, cy - s * 0.3, s * 0.3, 0, Math.PI * 2);
      ctx.arc(s * 0.14, cy - s * 0.36, s * 0.24, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isGrand ? '#e0cb5c' : '#b7d466';
      ctx.beginPath();
      ctx.ellipse(-s * 0.24, cy - s * 0.42, s * 0.19, s * 0.11, -0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'birch_tall': {
      // Bóng elip mềm
      ctx.fillStyle = 'rgba(20, 14, 9, 0.32)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.42, r * 0.92, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thân bạch dương trắng ngà thon cao
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.fillStyle = '#ede7d9';
      roundRectPath(ctx, -r * 0.18, -r * 1.18, r * 0.36, r * 1.56, 5);
      ctx.fill();
      ctx.stroke();

      // Mảng bóng bên phải thân
      ctx.fillStyle = '#cfc6b2';
      ctx.fillRect(r * 0.02, -r * 1.1, r * 0.14, r * 1.44);

      // Vạch vỏ đen đặc trưng của cây bạch dương
      ctx.fillStyle = '#4a3e35';
      ctx.fillRect(-r * 0.14, -r * 0.85, r * 0.16, 3);
      ctx.fillRect(-r * 0.04, -r * 0.52, r * 0.18, 2.8);
      ctx.fillRect(-r * 0.15, -r * 0.18, r * 0.15, 3);
      ctx.fillRect(-r * 0.06, r * 0.12, r * 0.16, 2.6);

      // Tán lá vàng nắng / xanh non
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.3;
      ctx.fillStyle = '#73a349';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 1.05, r * 0.42, 0, Math.PI * 2);
      ctx.arc(r * 0.34, -r * 1.0, r * 0.38, 0, Math.PI * 2);
      ctx.arc(0, -r * 1.32, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#b4cf57';
      ctx.beginPath();
      ctx.arc(-r * 0.18, -r * 1.28, r * 0.32, 0, Math.PI * 2);
      ctx.arc(r * 0.2, -r * 1.14, r * 0.24, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e4dc6c';
      ctx.beginPath();
      ctx.ellipse(-r * 0.2, -r * 1.42, r * 0.18, r * 0.1, -0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'pine': {
      // Bóng mềm
      ctx.fillStyle = 'rgba(20, 14, 9, 0.36)';
      ctx.beginPath();
      ctx.ellipse(4, r * 0.4, r * 0.96, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thân gỗ
      ctx.fillStyle = '#684326';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.3;
      roundRectPath(ctx, -r * 0.2, -r * 0.16, r * 0.4, r * 0.54, 4);
      ctx.fill();
      ctx.stroke();

      // 3 tầng lá thông xếp chồng
      const tiers = [
        { y: -r * 0.02, w: r * 0.96, h: r * 0.72, col: '#2f5d3e' },
        { y: -r * 0.48, w: r * 0.78, h: r * 0.68, col: '#40784d' },
        { y: -r * 0.94, w: r * 0.56, h: r * 0.64, col: '#5c9a5e' },
      ];
      for (const t of tiers) {
        ctx.fillStyle = t.col;
        ctx.beginPath();
        ctx.moveTo(0, t.y - t.h);
        ctx.lineTo(t.w, t.y);
        ctx.quadraticCurveTo(0, t.y + r * 0.16, -t.w, t.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(182, 224, 150, 0.22)';
        ctx.beginPath();
        ctx.moveTo(0, t.y - t.h + 2);
        ctx.lineTo(-t.w * 0.12, t.y - 2);
        ctx.lineTo(-t.w * 0.76, t.y - 4);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    // ── NHÓM CÔNG TRÌNH ─────────────────────────────────────────────────────
    case 'windmill': {
      // Bóng mềm
      ctx.fillStyle = 'rgba(20, 14, 9, 0.4)';
      ctx.beginPath();
      ctx.ellipse(6, r * 0.46, r * 1.16, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tháp gỗ-đá hình thang
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillStyle = '#c4b49a';
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.92);
      ctx.lineTo(r * 0.5, -r * 0.92);
      ctx.lineTo(r * 0.74, r * 0.36);
      ctx.quadraticCurveTo(0, r * 0.5, -r * 0.74, r * 0.36);
      ctx.closePath();
      ctx.fill();

      // Mảng tối bên phải tháp
      ctx.fillStyle = '#998970';
      ctx.beginPath();
      ctx.moveTo(r * 0.12, -r * 0.92);
      ctx.lineTo(r * 0.5, -r * 0.92);
      ctx.lineTo(r * 0.74, r * 0.36);
      ctx.quadraticCurveTo(r * 0.36, r * 0.46, r * 0.14, r * 0.42);
      ctx.closePath();
      ctx.fill();

      // Đai gỗ ngang
      ctx.strokeStyle = '#6e472a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.57, -r * 0.42);
      ctx.lineTo(r * 0.57, -r * 0.42);
      ctx.moveTo(-r * 0.65, -r * 0.02);
      ctx.lineTo(r * 0.65, -r * 0.02);
      ctx.stroke();

      // Viền ngoài tháp
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.92);
      ctx.lineTo(r * 0.5, -r * 0.92);
      ctx.lineTo(r * 0.74, r * 0.36);
      ctx.quadraticCurveTo(0, r * 0.5, -r * 0.74, r * 0.36);
      ctx.closePath();
      ctx.stroke();

      // Cửa gỗ vòm & cửa sổ nhỏ sáng
      ctx.fillStyle = '#6b4226';
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, r * 0.38);
      ctx.lineTo(-r * 0.2, r * 0.08);
      ctx.arc(0, r * 0.08, r * 0.2, Math.PI, 0);
      ctx.lineTo(r * 0.2, r * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd43b';
      ctx.fillRect(-r * 0.11, -r * 0.32, r * 0.22, r * 0.2);
      ctx.strokeRect(-r * 0.11, -r * 0.32, r * 0.22, r * 0.2);

      // Mái nón đỏ nâu
      ctx.fillStyle = '#a84634';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.56);
      ctx.lineTo(r * 0.66, -r * 0.88);
      ctx.quadraticCurveTo(0, -r * 0.74, -r * 0.66, -r * 0.88);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#cc5d46';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.5);
      ctx.lineTo(-r * 0.06, -r * 0.84);
      ctx.lineTo(-r * 0.52, -r * 0.89);
      ctx.closePath();
      ctx.fill();

      // 4 cánh quạt gỗ chữ X quay nhẹ
      ctx.save();
      ctx.translate(0, -r * 0.84);
      ctx.rotate(Math.PI / 4 + time * 0.55);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        // Cánh vải kem
        ctx.fillStyle = '#ede1c4';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.fillRect(r * 0.18, -r * 0.02, r * 0.86, r * 0.24);
        ctx.strokeRect(r * 0.18, -r * 0.02, r * 0.86, r * 0.24);
        // Nan gỗ
        ctx.strokeStyle = '#5c3a21';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(r * 0.46, -r * 0.02);
        ctx.lineTo(r * 0.46, r * 0.22);
        ctx.moveTo(r * 0.74, -r * 0.02);
        ctx.lineTo(r * 0.74, r * 0.22);
        ctx.stroke();
        // Thanh trục gỗ
        ctx.fillStyle = '#6e472a';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.fillRect(0, -r * 0.06, r * 1.08, r * 0.11);
        ctx.strokeRect(0, -r * 0.06, r * 1.08, r * 0.11);
      }
      ctx.fillStyle = '#54351e';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'waterwheel': {
      // Vũng nước xanh nhạt dưới bánh xe
      ctx.fillStyle = 'rgba(20, 14, 9, 0.32)';
      ctx.beginPath();
      ctx.ellipse(2, r * 0.44, r * 1.18, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(98, 186, 224, 0.52)';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.42, r * 1.06, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Giá đỡ chữ A bằng gỗ phía sau
      ctx.strokeStyle = INK;
      ctx.fillStyle = '#6b4428';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, r * 0.38);
      ctx.lineTo(-r * 0.08, -r * 0.26);
      ctx.lineTo(r * 0.08, -r * 0.26);
      ctx.lineTo(r * 0.72, r * 0.38);
      ctx.lineTo(r * 0.54, r * 0.38);
      ctx.lineTo(0, -r * 0.14);
      ctx.lineTo(-r * 0.54, r * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bánh xe guồng gỗ nâu xoay chậm
      const wy = -r * 0.18;
      const wr = r * 0.78;
      ctx.save();
      ctx.translate(0, wy);
      ctx.rotate(time * 0.85);
      // Nan & gầu gỗ
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        ctx.fillStyle = '#754827';
        ctx.fillRect(-3.2, -wr, 6.4, wr * 2);
        ctx.strokeRect(-3.2, -wr, 6.4, wr * 2);
        // Gầu nước ngoài vành
        ctx.fillStyle = '#9c6538';
        ctx.fillRect(wr - 4, -5, 11, 10);
        ctx.strokeRect(wr - 4, -5, 11, 10);
        ctx.restore();
      }
      // Vành ngoài guồng gỗ
      ctx.strokeStyle = INK;
      ctx.lineWidth = 10.5;
      ctx.beginPath();
      ctx.arc(0, 0, wr * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#8f5d36';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.arc(0, 0, wr * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      // Trục giữa
      ctx.fillStyle = '#4c4643';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Bọt nước xanh nhạt-trắng dưới chân guồng
      const splashShift = Math.sin(time * 6) * 2.2;
      ctx.fillStyle = '#b8eeff';
      ctx.beginPath();
      ctx.arc(-r * 0.48, r * 0.38 + splashShift * 0.4, r * 0.16, 0, Math.PI * 2);
      ctx.arc(-r * 0.16, r * 0.44 - splashShift * 0.3, r * 0.18, 0, Math.PI * 2);
      ctx.arc(r * 0.22, r * 0.42 + splashShift * 0.4, r * 0.15, 0, Math.PI * 2);
      ctx.arc(r * 0.52, r * 0.36 - splashShift * 0.3, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2fcff';
      ctx.beginPath();
      ctx.arc(-r * 0.24, r * 0.38, r * 0.08, 0, Math.PI * 2);
      ctx.arc(r * 0.14, r * 0.36, r * 0.07, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'barn': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.4)';
      ctx.beginPath();
      ctx.ellipse(5, r * 0.46, r * 1.24, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tường kho thóc gỗ đỏ ấm
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = '#9e4234';
      roundRectPath(ctx, -r * 0.96, -r * 0.56, r * 1.92, r * 0.98, 4);
      ctx.fill();
      ctx.fillStyle = '#7a2f24';
      ctx.fillRect(r * 0.32, -r * 0.54, r * 0.62, r * 0.94);
      roundRectPath(ctx, -r * 0.96, -r * 0.56, r * 1.92, r * 0.98, 4);
      ctx.stroke();

      // Cửa đôi có thanh giằng chữ X sáng
      ctx.fillStyle = '#633d22';
      ctx.fillRect(-r * 0.38, -r * 0.18, r * 0.76, r * 0.58);
      ctx.strokeStyle = '#dfd0b4';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-r * 0.38, -r * 0.18, r * 0.76, r * 0.58);
      ctx.beginPath();
      ctx.moveTo(-r * 0.36, -r * 0.16);
      ctx.lineTo(r * 0.36, r * 0.38);
      ctx.moveTo(r * 0.36, -r * 0.16);
      ctx.lineTo(-r * 0.36, r * 0.38);
      ctx.stroke();

      // Mái nghiêng đôi kiểu nhà kho cổ tích
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = '#5f483b';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.24);
      ctx.lineTo(r * 0.74, -r * 0.98);
      ctx.lineTo(r * 1.12, -r * 0.48);
      ctx.lineTo(-r * 1.12, -r * 0.48);
      ctx.lineTo(-r * 0.74, -r * 0.98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#7d604e';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.18);
      ctx.lineTo(-r * 0.68, -r * 0.94);
      ctx.lineTo(-r * 1.0, -r * 0.52);
      ctx.lineTo(-r * 0.1, -r * 0.52);
      ctx.closePath();
      ctx.fill();

      // Cửa sổ gác xép
      ctx.fillStyle = '#ffd43b';
      ctx.fillRect(-r * 0.14, -r * 0.88, r * 0.28, r * 0.22);
      ctx.strokeRect(-r * 0.14, -r * 0.88, r * 0.28, r * 0.22);
      break;
    }

    case 'tent': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.36)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.42, r * 1.14, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cọc cờ nhỏ trên đỉnh
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.02);
      ctx.lineTo(0, -r * 1.38);
      ctx.stroke();
      ctx.fillStyle = '#d9533f';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.38);
      ctx.lineTo(r * 0.36, -r * 1.24);
      ctx.lineTo(0, -r * 1.14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mái lều nón ấm áp kẻ sọc kem - cam đất
      ctx.fillStyle = '#ede0c2';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.06);
      ctx.lineTo(r * 0.98, r * 0.28);
      ctx.quadraticCurveTo(0, r * 0.5, -r * 0.98, r * 0.28);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#cf5b3f';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.06);
      ctx.lineTo(-r * 0.34, r * 0.34);
      ctx.lineTo(-r * 0.78, r * 0.31);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.06);
      ctx.lineTo(r * 0.78, r * 0.31);
      ctx.lineTo(r * 0.34, r * 0.34);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.06);
      ctx.lineTo(r * 0.98, r * 0.28);
      ctx.quadraticCurveTo(0, r * 0.5, -r * 0.98, r * 0.28);
      ctx.closePath();
      ctx.stroke();

      // Cửa lều mở
      ctx.fillStyle = '#362319';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.28);
      ctx.lineTo(r * 0.28, r * 0.36);
      ctx.lineTo(-r * 0.28, r * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'wagon': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.38)';
      ctx.beginPath();
      ctx.ellipse(4, r * 0.44, r * 1.18, r * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();

      // Mui vải vòm màu kem sáng
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.3;
      ctx.fillStyle = '#ece1c8';
      ctx.beginPath();
      ctx.moveTo(-r * 0.88, -r * 0.14);
      ctx.quadraticCurveTo(-r * 0.86, -r * 1.02, 0, -r * 1.04);
      ctx.quadraticCurveTo(r * 0.86, -r * 1.02, r * 0.88, -r * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gân khung mui xe
      ctx.strokeStyle = 'rgba(138, 112, 82, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, -r * 0.96);
      ctx.lineTo(-r * 0.34, -r * 0.14);
      ctx.moveTo(r * 0.34, -r * 0.96);
      ctx.lineTo(r * 0.34, -r * 0.14);
      ctx.stroke();

      // Thùng xe gỗ nâu ấm
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillStyle = '#8a5a34';
      roundRectPath(ctx, -r * 0.94, -r * 0.22, r * 1.88, r * 0.46, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#a87246';
      ctx.fillRect(-r * 0.88, -r * 0.16, r * 1.76, r * 0.12);

      // Hai bánh xe nan gỗ
      for (const side of [-1, 1]) {
        const wx = side * r * 0.56;
        const wy = r * 0.24;
        const wr = r * 0.28;
        ctx.fillStyle = '#633c1f';
        ctx.beginPath();
        ctx.arc(wx, wy, wr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#c49d6c';
        ctx.beginPath();
        ctx.arc(wx, wy, wr * 0.58, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#402615';
        ctx.beginPath();
        ctx.arc(wx, wy, wr * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    // ── NHÓM ĐÁ / CỰ THẠCH ──────────────────────────────────────────────────
    case 'megalith': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.42)';
      ctx.beginPath();
      ctx.ellipse(5, r * 0.42, r * 0.98, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Khối cự thạch đứng góc cạnh
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.fillStyle = '#7c8490';
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, r * 0.34);
      ctx.lineTo(-r * 0.56, -r * 0.68);
      ctx.lineTo(-r * 0.18, -r * 1.24);
      ctx.lineTo(r * 0.26, -r * 1.12);
      ctx.lineTo(r * 0.54, -r * 0.56);
      ctx.lineTo(r * 0.46, r * 0.34);
      ctx.quadraticCurveTo(0, r * 0.46, -r * 0.48, r * 0.34);
      ctx.closePath();
      ctx.fill();

      // Mặt sáng trái & mặt tối phải
      ctx.fillStyle = '#9ca5b2';
      ctx.beginPath();
      ctx.moveTo(-r * 0.46, r * 0.28);
      ctx.lineTo(-r * 0.52, -r * 0.64);
      ctx.lineTo(-r * 0.18, -r * 1.18);
      ctx.lineTo(-r * 0.04, r * 0.34);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#5f6772';
      ctx.beginPath();
      ctx.moveTo(r * 0.16, -r * 1.06);
      ctx.lineTo(r * 0.48, -r * 0.54);
      ctx.lineTo(r * 0.42, r * 0.3);
      ctx.lineTo(r * 0.12, r * 0.34);
      ctx.closePath();
      ctx.fill();

      // Viền ngoài cự thạch
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, r * 0.34);
      ctx.lineTo(-r * 0.56, -r * 0.68);
      ctx.lineTo(-r * 0.18, -r * 1.24);
      ctx.lineTo(r * 0.26, -r * 1.12);
      ctx.lineTo(r * 0.54, -r * 0.56);
      ctx.lineTo(r * 0.46, r * 0.34);
      ctx.quadraticCurveTo(0, r * 0.46, -r * 0.48, r * 0.34);
      ctx.closePath();
      ctx.stroke();

      // Vân cổ ngữ xanh lam dịu #74c0fc (lớp hào quang alpha, KHÔNG dùng shadowBlur)
      const runePulse = 0.72 + Math.sin(time * 2.8) * 0.2;
      const drawRune = () => {
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.86);
        ctx.lineTo(0, r * 0.06);
        ctx.moveTo(-r * 0.22, -r * 0.58);
        ctx.lineTo(0, -r * 0.74);
        ctx.lineTo(r * 0.22, -r * 0.58);
        ctx.moveTo(-r * 0.2, -r * 0.22);
        ctx.lineTo(r * 0.2, -r * 0.38);
        ctx.moveTo(0, -r * 0.16);
        ctx.lineTo(r * 0.18, r * 0.02);
        ctx.stroke();
      };
      ctx.strokeStyle = `rgba(116, 192, 252, ${0.32 * runePulse})`;
      ctx.lineWidth = 6.2;
      drawRune();
      ctx.strokeStyle = '#74c0fc';
      ctx.lineWidth = 2.4;
      drawRune();

      // Chỏm rêu xanh nhỏ ở chân đá
      ctx.fillStyle = '#5e9954';
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, r * 0.28, r * 0.24, r * 0.12, -0.15, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'brazier': {
      // Quầng sáng lửa ấm trên mặt đất (không dùng shadowBlur)
      const flicker = Math.sin(time * 12) * 0.08 + Math.cos(time * 19) * 0.05;
      ctx.fillStyle = `rgba(255, 168, 76, ${0.18 + flicker * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.24, r * 1.18, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bóng mềm dưới chân chậu
      ctx.fillStyle = 'rgba(20, 14, 9, 0.38)';
      ctx.beginPath();
      ctx.ellipse(2, r * 0.38, r * 0.68, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      // Chân đế sắt/đá
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.3;
      ctx.fillStyle = '#58534e';
      roundRectPath(ctx, -r * 0.42, r * 0.04, r * 0.84, r * 0.34, 6);
      ctx.fill();
      ctx.stroke();

      // Thân chậu đá/sắt
      ctx.fillStyle = '#6c6660';
      ctx.beginPath();
      ctx.moveTo(-r * 0.64, -r * 0.38);
      ctx.lineTo(r * 0.64, -r * 0.38);
      ctx.lineTo(r * 0.42, r * 0.1);
      ctx.lineTo(-r * 0.42, r * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Đai đồng ấm quanh miệng chậu
      ctx.fillStyle = '#9c6e3d';
      roundRectPath(ctx, -r * 0.68, -r * 0.46, r * 1.36, r * 0.16, 4);
      ctx.fill();
      ctx.stroke();

      // Lòng chậu than hồng
      ctx.fillStyle = '#3a2216';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.42, r * 0.56, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ngọn lửa vàng cam nhiều lớp
      const tipSway = Math.sin(time * 13) * r * 0.08;
      const tipLift = (1 + flicker) * r;
      ctx.fillStyle = '#e8590c';
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.42);
      ctx.quadraticCurveTo(-r * 0.5, -r * 0.84, tipSway, -r * 0.42 - tipLift * 0.82);
      ctx.quadraticCurveTo(r * 0.5, -r * 0.84, r * 0.42, -r * 0.42);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ff922b';
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.42);
      ctx.quadraticCurveTo(-r * 0.3, -r * 0.74, -tipSway * 0.6, -r * 0.42 - tipLift * 0.62);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.74, r * 0.28, -r * 0.42);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.moveTo(-r * 0.16, -r * 0.42);
      ctx.quadraticCurveTo(-r * 0.14, -r * 0.64, tipSway * 0.4, -r * 0.42 - tipLift * 0.38);
      ctx.quadraticCurveTo(r * 0.14, -r * 0.64, r * 0.16, -r * 0.42);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'ancient_statue': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.42)';
      ctx.beginPath();
      ctx.ellipse(5, r * 0.44, r * 0.98, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bệ đá bậc thang
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillStyle = '#999280';
      roundRectPath(ctx, -r * 0.72, r * 0.04, r * 1.44, r * 0.38, 6);
      ctx.fill();
      ctx.stroke();

      // Thân tượng áo choàng đá
      ctx.fillStyle = '#aca596';
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.68);
      ctx.lineTo(r * 0.42, -r * 0.68);
      ctx.lineTo(r * 0.54, r * 0.08);
      ctx.lineTo(-r * 0.54, r * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7b7464';
      ctx.beginPath();
      ctx.moveTo(r * 0.12, -r * 0.68);
      ctx.lineTo(r * 0.42, -r * 0.68);
      ctx.lineTo(r * 0.54, r * 0.08);
      ctx.lineTo(r * 0.18, r * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.68);
      ctx.lineTo(r * 0.42, -r * 0.68);
      ctx.lineTo(r * 0.54, r * 0.08);
      ctx.lineTo(-r * 0.54, r * 0.08);
      ctx.closePath();
      ctx.stroke();

      // Đầu mũ trùm cổ xưa
      ctx.fillStyle = '#bdb6a6';
      ctx.beginPath();
      ctx.arc(0, -r * 0.9, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mảng rêu bám trên vai
      ctx.fillStyle = '#5e9954';
      ctx.beginPath();
      ctx.ellipse(-r * 0.3, -r * 0.64, r * 0.24, r * 0.12, -0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'rock_cluster':
    case 'mossy_rock_m':
    case 'stone':
    case 'ruin': {
      const isSingle = kind === 'stone';
      const isMossy = kind === 'mossy_rock_m' || kind === 'ruin';

      ctx.fillStyle = 'rgba(20, 14, 9, 0.38)';
      ctx.beginPath();
      ctx.ellipse(4, r * 0.34, r * (isSingle ? 0.96 : 1.18), r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;

      if (kind === 'ruin') {
        // Hai khối đá cổ đổ nghiêng có rêu
        ctx.fillStyle = '#999280';
        roundRectPath(ctx, -r * 0.86, -r * 0.52, r * 0.72, r * 0.84, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b9b2a1';
        ctx.fillRect(-r * 0.78, -r * 0.44, r * 0.24, r * 0.68);

        ctx.fillStyle = '#8b8473';
        roundRectPath(ctx, -r * 0.12, -r * 0.18, r * 0.92, r * 0.52, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b9b2a1';
        ctx.fillRect(0, -r * 0.12, r * 0.66, r * 0.14);

        ctx.fillStyle = '#5f964e';
        ctx.beginPath();
        ctx.ellipse(-r * 0.54, -r * 0.48, r * 0.32, r * 0.14, -0.1, 0, Math.PI * 2);
        ctx.ellipse(r * 0.36, -r * 0.16, r * 0.3, r * 0.13, 0.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Cụm đá xám ấm
        if (!isSingle) {
          ctx.fillStyle = '#7e776a';
          ctx.beginPath();
          ctx.moveTo(r * 0.1, r * 0.28);
          ctx.lineTo(r * 0.24, -r * 0.26);
          ctx.lineTo(r * 0.72, -r * 0.22);
          ctx.lineTo(r * 0.92, r * 0.24);
          ctx.quadraticCurveTo(r * 0.5, r * 0.38, r * 0.1, r * 0.28);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Tảng đá chính
        ctx.fillStyle = '#989184';
        ctx.beginPath();
        ctx.moveTo(-r * 0.78, r * 0.28);
        ctx.lineTo(-r * 0.66, -r * 0.36);
        ctx.lineTo(-r * 0.16, -r * 0.66);
        ctx.lineTo(r * 0.42, -r * 0.44);
        ctx.lineTo(r * 0.56, r * 0.22);
        ctx.quadraticCurveTo(-r * 0.1, r * 0.42, -r * 0.78, r * 0.28);
        ctx.closePath();
        ctx.fill();

        // Mặt sáng trái
        ctx.fillStyle = '#b9b2a4';
        ctx.beginPath();
        ctx.moveTo(-r * 0.64, -r * 0.32);
        ctx.lineTo(-r * 0.16, -r * 0.6);
        ctx.lineTo(r * 0.14, -r * 0.28);
        ctx.lineTo(-r * 0.54, -r * 0.04);
        ctx.closePath();
        ctx.fill();

        // Viền ngoài tảng đá chính
        ctx.beginPath();
        ctx.moveTo(-r * 0.78, r * 0.28);
        ctx.lineTo(-r * 0.66, -r * 0.36);
        ctx.lineTo(-r * 0.16, -r * 0.66);
        ctx.lineTo(r * 0.42, -r * 0.44);
        ctx.lineTo(r * 0.56, r * 0.22);
        ctx.quadraticCurveTo(-r * 0.1, r * 0.42, -r * 0.78, r * 0.28);
        ctx.closePath();
        ctx.stroke();

        // Đá con phía trước bên trái (cho cụm đá)
        if (!isSingle) {
          ctx.fillStyle = '#a8a193';
          ctx.beginPath();
          ctx.ellipse(-r * 0.56, r * 0.26, r * 0.34, r * 0.22, -0.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Mảng rêu xanh tươi
        ctx.fillStyle = '#5f964e';
        ctx.beginPath();
        ctx.ellipse(-r * 0.18, -r * 0.44, r * (isMossy ? 0.44 : 0.32), r * (isMossy ? 0.2 : 0.15), -0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#85b867';
        ctx.beginPath();
        ctx.ellipse(-r * 0.26, -r * 0.49, r * (isMossy ? 0.24 : 0.16), r * 0.09, -0.22, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    // ── NHÓM NÔNG TRẠI ──────────────────────────────────────────────────────
    case 'hay_bale': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.34)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.34, r * 0.92, r * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thân cuộn rơm vàng đồng
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.3;
      ctx.fillStyle = '#dfb247';
      roundRectPath(ctx, -r * 0.72, -r * 0.48, r * 1.44, r * 0.82, r * 0.32);
      ctx.fill();
      ctx.fillStyle = '#f0cf6d';
      roundRectPath(ctx, -r * 0.66, -r * 0.42, r * 1.28, r * 0.3, r * 0.18);
      ctx.fill();
      ctx.fillStyle = '#b8892b';
      roundRectPath(ctx, -r * 0.66, r * 0.08, r * 1.32, r * 0.22, r * 0.12);
      ctx.fill();
      roundRectPath(ctx, -r * 0.72, -r * 0.48, r * 1.44, r * 0.82, r * 0.32);
      ctx.stroke();

      // Hai vòng dây thừng nâu buộc quanh cuộn
      ctx.strokeStyle = '#6e472a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.46);
      ctx.lineTo(-r * 0.28, r * 0.32);
      ctx.moveTo(r * 0.16, -r * 0.46);
      ctx.lineTo(r * 0.16, r * 0.32);
      ctx.stroke();

      // Mặt cắt tròn bên phải với vòng xoắn rơm
      ctx.fillStyle = '#c99b34';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(r * 0.56, -r * 0.07, r * 0.28, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#87601c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(r * 0.56, -r * 0.07, r * 0.16, r * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'barrels': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.36)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.36, r * 0.96, r * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawBarrel = (bx, by, br, bh) => {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.fillStyle = '#9c6438';
        ctx.beginPath();
        ctx.moveTo(bx - br * 0.85, by - bh * 0.5);
        ctx.quadraticCurveTo(bx - br * 1.12, by, bx - br * 0.85, by + bh * 0.5);
        ctx.quadraticCurveTo(bx, by + bh * 0.68, bx + br * 0.85, by + bh * 0.5);
        ctx.quadraticCurveTo(bx + br * 1.12, by, bx + br * 0.85, by - bh * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Đai sắt tối màu
        ctx.strokeStyle = '#464240';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(bx - br * 0.92, by - bh * 0.16);
        ctx.quadraticCurveTo(bx, by - bh * 0.02, bx + br * 0.92, by - bh * 0.16);
        ctx.moveTo(bx - br * 0.9, by + bh * 0.22);
        ctx.quadraticCurveTo(bx, by + bh * 0.36, bx + br * 0.9, by + bh * 0.22);
        ctx.stroke();

        // Nắp gỗ sáng
        ctx.fillStyle = '#c99c6d';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(bx, by - bh * 0.5, br * 0.85, br * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };

      drawBarrel(-r * 0.34, -r * 0.14, r * 0.36, r * 0.72);
      drawBarrel(r * 0.34, -r * 0.06, r * 0.36, r * 0.72);
      break;
    }

    case 'woodpile':
    case 'lumber_stack': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.34)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.34, r * 0.98, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawLog = (lx, ly, lw, lr) => {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.1;
        ctx.fillStyle = '#7e4e2a';
        roundRectPath(ctx, lx - lw * 0.5, ly - lr, lw, lr * 2, lr * 0.7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#9c673c';
        ctx.fillRect(lx - lw * 0.42, ly - lr * 0.72, lw * 0.65, lr * 0.42);

        // Mặt cắt gỗ sáng tròn
        ctx.fillStyle = '#d9b382';
        ctx.beginPath();
        ctx.ellipse(lx + lw * 0.38, ly, lr * 0.78, lr * 0.96, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#a87c4b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(lx + lw * 0.38, ly, lr * 0.38, lr * 0.46, 0, 0, Math.PI * 2);
        ctx.stroke();
      };

      drawLog(-r * 0.12, r * 0.14, r * 1.18, r * 0.22);
      drawLog(r * 0.14, r * 0.18, r * 1.12, r * 0.21);
      drawLog(0, -r * 0.18, r * 1.12, r * 0.22);
      break;
    }

    case 'fence_h': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.3)';
      ctx.beginPath();
      ctx.ellipse(2, r * 0.26, r * 1.02, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      // Hai thanh ngang
      ctx.fillStyle = '#9c6d42';
      roundRectPath(ctx, -r * 0.96, -r * 0.44, r * 1.92, r * 0.2, 3);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, -r * 0.96, -r * 0.08, r * 1.92, r * 0.2, 3);
      ctx.fill();
      ctx.stroke();

      // Hai cọc dọc
      for (const side of [-1, 1]) {
        const px = side * r * 0.6;
        ctx.fillStyle = '#b58454';
        roundRectPath(ctx, px - r * 0.14, -r * 0.64, r * 0.28, r * 0.92, 4);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'signpost': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.3)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.32, r * 0.56, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();

      // Trụ gỗ đứng
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.fillStyle = '#7c512f';
      roundRectPath(ctx, -r * 0.14, -r * 0.98, r * 0.28, r * 1.28, 3);
      ctx.fill();
      ctx.stroke();

      // Hai bảng chỉ hướng mũi tên
      ctx.fillStyle = '#b58652';
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.84);
      ctx.lineTo(r * 0.54, -r * 0.84);
      ctx.lineTo(r * 0.78, -r * 0.68);
      ctx.lineTo(r * 0.54, -r * 0.52);
      ctx.lineTo(-r * 0.52, -r * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#9c6f3e';
      ctx.beginPath();
      ctx.moveTo(r * 0.44, -r * 0.42);
      ctx.lineTo(-r * 0.46, -r * 0.42);
      ctx.lineTo(-r * 0.68, -r * 0.27);
      ctx.lineTo(-r * 0.46, -r * 0.12);
      ctx.lineTo(r * 0.44, -r * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Nét giả chữ nhỏ gọn
      ctx.strokeStyle = 'rgba(43, 27, 18, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, -r * 0.68);
      ctx.lineTo(r * 0.38, -r * 0.68);
      ctx.moveTo(-r * 0.3, -r * 0.27);
      ctx.lineTo(r * 0.28, -r * 0.27);
      ctx.stroke();
      break;
    }

    case 'scarecrow': {
      ctx.fillStyle = 'rgba(20, 14, 9, 0.32)';
      ctx.beginPath();
      ctx.ellipse(2, r * 0.36, r * 0.62, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      // Cọc gỗ chữ thập
      ctx.fillStyle = '#734b2c';
      roundRectPath(ctx, -r * 0.1, -r * 0.9, r * 0.2, r * 1.24, 3);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, -r * 0.72, -r * 0.52, r * 1.44, r * 0.16, 3);
      ctx.fill();
      ctx.stroke();

      // Chùm rơm vàng ở hai tay
      ctx.fillStyle = '#e3b84c';
      ctx.beginPath();
      ctx.ellipse(-r * 0.74, -r * 0.44, r * 0.18, r * 0.1, -0.2, 0, Math.PI * 2);
      ctx.ellipse(r * 0.74, -r * 0.44, r * 0.18, r * 0.1, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Áo vải vá màu xanh xám ấm
      ctx.fillStyle = '#5c7da0';
      ctx.beginPath();
      ctx.moveTo(-r * 0.44, -r * 0.56);
      ctx.lineTo(r * 0.44, -r * 0.56);
      ctx.lineTo(r * 0.34, r * 0.04);
      ctx.lineTo(-r * 0.34, r * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Đầu bao bố & mắt khâu
      ctx.fillStyle = '#cfa872';
      ctx.beginPath();
      ctx.arc(0, -r * 0.78, r * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-r * 0.09, -r * 0.8, 1.8, 0, Math.PI * 2);
      ctx.arc(r * 0.09, -r * 0.8, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Mũ rơm chóp nhọn
      ctx.fillStyle = '#7a4c2d';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.98, r * 0.46, r * 0.12, -0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.24, -r * 1.0);
      ctx.lineTo(r * 0.06, -r * 1.38);
      ctx.lineTo(r * 0.26, -r * 1.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    // ── MẶC ĐỊNH: CỘT ĐÁ CỔ ────────────────────────────────────────────────
    case 'pillar':
    default: {
      // Bóng đổ mềm
      ctx.fillStyle = 'rgba(20, 14, 9, 0.42)';
      ctx.beginPath();
      ctx.ellipse(6, 12, r * 1.12, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thân trụ đá sáng
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.fillStyle = '#999280';
      roundRectPath(ctx, -r * 0.72, -r * 0.95, r * 1.44, r * 1.55, 10);
      ctx.fill();

      // Mảng sáng bên trái & bóng tối bên phải tạo khối 2.5D rõ
      ctx.fillStyle = '#b9b2a1';
      roundRectPath(ctx, -r * 0.64, -r * 0.85, r * 0.56, r * 1.38, 6);
      ctx.fill();
      ctx.fillStyle = '#7b7464';
      roundRectPath(ctx, r * 0.22, -r * 0.85, r * 0.42, r * 1.38, 6);
      ctx.fill();

      // Viền ngoài thân trụ
      roundRectPath(ctx, -r * 0.72, -r * 0.95, r * 1.44, r * 1.55, 10);
      ctx.stroke();

      // Rãnh khắc đá cổ tinh tế
      ctx.strokeStyle = 'rgba(54, 42, 30, 0.45)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.1);
      ctx.lineTo(r * 0.08, -r * 0.02);
      ctx.moveTo(r * 0.12, r * 0.24);
      ctx.lineTo(r * 0.52, r * 0.18);
      ctx.stroke();

      // Mặt cắt đỉnh trụ
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.fillStyle = '#c8c1b0';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.78, r * 0.68, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Chỏm rêu xanh dịu trên mép trái đỉnh trụ
      ctx.fillStyle = '#5e9954';
      ctx.beginPath();
      ctx.ellipse(-r * 0.26, -r * 0.78, r * 0.34, r * 0.18, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#84bf6b';
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.83, r * 0.18, r * 0.09, -0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

// ============================================================================
// STATUS HELPERS (SHARED, HIGH-CONTRAST, NO BLUR)
// ============================================================================
function drawSlowIceRing(ctx, r, yOff = r * 0.5) {
  ctx.save();
  ctx.strokeStyle = 'rgba(116, 224, 255, 0.94)';
  ctx.fillStyle = 'rgba(116, 224, 255, 0.22)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, yOff, r + 8, (r + 8) * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawLockedTargetRing(ctx, r, time, color, yOff = r * 0.48) {
  const pulse = 1 + Math.sin(time * 9) * 0.07;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.8;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.ellipse(0, yOff, (r + 12) * pulse, (r + 12) * 0.62 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawStunStars(ctx, centerY, radiusX, time) {
  ctx.save();
  const count = 3;
  for (let i = 0; i < count; i++) {
    const ang = time * 4.4 + (i * Math.PI * 2) / count;
    const sx = Math.cos(ang) * radiusX;
    const sy = centerY + Math.sin(ang) * 4.5;
    const starR = 4.6;
    ctx.fillStyle = '#ffd43b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy - starR);
    ctx.lineTo(sx + starR * 0.36, sy - starR * 0.36);
    ctx.lineTo(sx + starR, sy);
    ctx.lineTo(sx + starR * 0.36, sy + starR * 0.36);
    ctx.lineTo(sx, sy + starR);
    ctx.lineTo(sx - starR * 0.36, sy + starR * 0.36);
    ctx.lineTo(sx - starR, sy);
    ctx.lineTo(sx - starR * 0.36, sy - starR * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// FALLBACK: SÓI ĐẢO CHỮ (ANGULAR SILVER-SLATE WOLF)
// ============================================================================
function drawFallbackWolf(ctx, entity, opts) {
  const wolf = entity || {};
  const time = Number(opts.time) || 0;
  const r = wolf.radius ?? wolf.r ?? opts.radius ?? 24;
  const seed = wolf.seed || 0;
  const flash = (wolf.hitFlash || 0) > 0 || (wolf.flash || 0) > 0;
  const slowed = Boolean(wolf.slowed) || (wolf.slowTimer || 0) > 0;
  const stunned = wolf.state === 'stunned' || (wolf.stunTimer || 0) > 0;
  const telegraph = wolf.state === 'telegraph';
  const isLocked = Boolean(opts.isLocked || wolf.isLocked);
  const target = opts.player || opts.target || null;
  let facing = 1;
  if (target && typeof target.x === 'number') {
    facing = target.x < (wolf.x || 0) ? -1 : 1;
  } else if (typeof wolf.vx === 'number' && Math.abs(wolf.vx) > 0.5) {
    facing = wolf.vx < 0 ? -1 : 1;
  }

  const strideBob = telegraph ? 0 : Math.abs(Math.sin(time * 7.2 + seed)) * 2.2;
  const tailWag = Math.sin(time * (telegraph ? 15 : 7) + seed) * (telegraph ? 5.5 : 3.5);
  const bodyCol = flash ? '#ffffff' : '#7a8796';
  const hiCol = flash ? '#ffffff' : '#a3b1bf';
  const furLight = flash ? '#ffffff' : '#d2dce6';
  const legDark = flash ? '#ffffff' : '#586473';

  ctx.save();
  ctx.translate(wolf.x || 0, wolf.y || 0);

  // Bóng elip dưới chân
  ctx.fillStyle = 'rgba(20, 14, 9, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.54, r * 1.18, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  if (slowed) drawSlowIceRing(ctx, r, r * 0.48);
  if (isLocked) drawLockedTargetRing(ctx, r, time, telegraph ? '#ff6b6b' : '#ffd43b', r * 0.48);

  // Vòng cảnh báo sắc nét khi gồng lao (telegraph)
  if (telegraph && !flash) {
    const pulse = 1 + Math.sin(time * 18) * 0.08;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 64, 64, 0.92)';
    ctx.fillStyle = 'rgba(255, 64, 64, 0.14)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.46, (r + 10) * pulse, (r + 6) * 0.56 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Tư thế thân sói (rạp xuống khi telegraph, lắc nhẹ khi stunned)
  ctx.save();
  if (telegraph) {
    ctx.translate(0, 5.5);
    ctx.scale(facing * 1.12, 0.82);
  } else {
    ctx.translate(0, -strideBob);
    ctx.scale(facing, 1);
    if (stunned) ctx.rotate(Math.sin(time * 9) * 0.09);
  }

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;

  // Đuôi xù góc cạnh
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.moveTo(-r * 0.68, -r * 0.18);
  ctx.lineTo(-r * 1.32, -r * 0.48 + tailWag);
  ctx.lineTo(-r * 1.18, -r * 0.16 + tailWag * 0.7);
  ctx.lineTo(-r * 1.4, r * 0.02 + tailWag * 0.45);
  ctx.lineTo(-r * 0.68, r * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    ctx.fillStyle = furLight;
    ctx.beginPath();
    ctx.moveTo(-r * 1.1, -r * 0.37 + tailWag * 0.85);
    ctx.lineTo(-r * 1.32, -r * 0.48 + tailWag);
    ctx.lineTo(-r * 1.18, -r * 0.16 + tailWag * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  // Chân sau (tối hơn)
  ctx.fillStyle = legDark;
  ctx.beginPath();
  ctx.moveTo(-r * 0.56, r * 0.08);
  ctx.lineTo(-r * 0.68, r * 0.5);
  ctx.lineTo(-r * 0.38, r * 0.5);
  ctx.lineTo(-r * 0.28, r * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Chân trước (phía sau)
  ctx.beginPath();
  ctx.moveTo(r * 0.18, r * 0.1);
  ctx.lineTo(r * 0.22, r * 0.5);
  ctx.lineTo(r * 0.46, r * 0.5);
  ctx.lineTo(r * 0.44, r * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Thân sói góc cạnh
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.moveTo(-r * 0.74, -r * 0.16);
  ctx.lineTo(-r * 0.14, -r * 0.42);
  ctx.lineTo(r * 0.52, -r * 0.36);
  ctx.lineTo(r * 0.68, r * 0.04);
  ctx.lineTo(r * 0.18, r * 0.22);
  ctx.lineTo(-r * 0.58, r * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    // Mảng sáng lưng & bờm vai bạc
    ctx.fillStyle = hiCol;
    ctx.beginPath();
    ctx.moveTo(-r * 0.66, -r * 0.15);
    ctx.lineTo(-r * 0.14, -r * 0.38);
    ctx.lineTo(r * 0.48, -r * 0.32);
    ctx.lineTo(r * 0.22, -r * 0.02);
    ctx.lineTo(-r * 0.48, -r * 0.02);
    ctx.closePath();
    ctx.fill();

    // Bờm ngực sáng
    ctx.fillStyle = furLight;
    ctx.beginPath();
    ctx.moveTo(r * 0.28, -r * 0.06);
    ctx.lineTo(r * 0.64, -r * 0.04);
    ctx.lineTo(r * 0.54, r * 0.2);
    ctx.lineTo(r * 0.28, r * 0.16);
    ctx.closePath();
    ctx.fill();
  }

  // Chân trước (mặt gần)
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.moveTo(r * 0.04, r * 0.08);
  ctx.lineTo(r * 0.02, r * 0.52);
  ctx.lineTo(r * 0.3, r * 0.52);
  ctx.lineTo(r * 0.32, r * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hai tai nhọn
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.moveTo(r * 0.16, -r * 0.72);
  ctx.lineTo(r * 0.04, -r * 1.18);
  ctx.lineTo(r * 0.42, -r * 0.88);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(r * 0.46, -r * 0.76);
  ctx.lineTo(r * 0.56, -r * 1.24);
  ctx.lineTo(r * 0.74, -r * 0.78);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    ctx.fillStyle = telegraph ? '#ff8787' : '#4a5562';
    ctx.beginPath();
    ctx.moveTo(r * 0.53, -r * 0.82);
    ctx.lineTo(r * 0.57, -r * 1.09);
    ctx.lineTo(r * 0.68, -r * 0.82);
    ctx.closePath();
    ctx.fill();
  }

  // Đầu & mõm góc cạnh
  ctx.fillStyle = hiCol;
  ctx.beginPath();
  ctx.moveTo(r * 0.08, -r * 0.68);
  ctx.lineTo(r * 0.44, -r * 0.86);
  ctx.lineTo(r * 0.84, -r * 0.7);
  ctx.lineTo(r * 1.18, -r * 0.46);
  ctx.lineTo(r * 1.06, -r * 0.24);
  ctx.lineTo(r * 0.66, -r * 0.16);
  ctx.lineTo(r * 0.16, -r * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    // Mảng má sáng bên dưới mõm
    ctx.fillStyle = furLight;
    ctx.beginPath();
    ctx.moveTo(r * 0.36, -r * 0.36);
    ctx.lineTo(r * 1.12, -r * 0.4);
    ctx.lineTo(r * 1.04, -r * 0.26);
    ctx.lineTo(r * 0.64, -r * 0.2);
    ctx.lineTo(r * 0.22, -r * 0.34);
    ctx.closePath();
    ctx.fill();

    // Mũi (phát tia đỏ rực khi telegraph)
    if (telegraph) {
      const flare = 5.4 + Math.sin(time * 28) * 1.6;
      ctx.fillStyle = 'rgba(255, 70, 70, 0.36)';
      ctx.beginPath();
      ctx.arc(r * 1.15, -r * 0.43, flare + 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff2b2b';
      ctx.beginPath();
      ctx.arc(r * 1.15, -r * 0.43, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe3e3';
      ctx.beginPath();
      ctx.arc(r * 1.14, -r * 0.45, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#22262b';
      ctx.beginPath();
      ctx.arc(r * 1.14, -r * 0.43, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mắt sói: vàng hổ phách bình thường, đỏ rực giận dữ khi telegraph
    if (telegraph) {
      ctx.fillStyle = '#ff2e2e';
      ctx.beginPath();
      ctx.moveTo(r * 0.56, -r * 0.64);
      ctx.lineTo(r * 0.84, -r * 0.54);
      ctx.lineTo(r * 0.66, -r * 0.46);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff5f5';
      ctx.beginPath();
      ctx.arc(r * 0.68, -r * 0.55, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b1b12';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(r * 0.5, -r * 0.72);
      ctx.lineTo(r * 0.88, -r * 0.56);
      ctx.stroke();
    } else if (stunned) {
      ctx.strokeStyle = '#23140e';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(r * 0.58, -r * 0.62);
      ctx.lineTo(r * 0.74, -r * 0.48);
      ctx.moveTo(r * 0.74, -r * 0.62);
      ctx.lineTo(r * 0.58, -r * 0.48);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#23140e';
      ctx.beginPath();
      ctx.ellipse(r * 0.68, -r * 0.55, 4.4, 3.6, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.ellipse(r * 0.69, -r * 0.55, 3.1, 2.5, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#23140e';
      ctx.fillRect(r * 0.68, -r * 0.62, 1.3, 3.4);
    }

    // Phủ băng mỏng khi bị làm chậm
    if (slowed) {
      ctx.fillStyle = 'rgba(148, 232, 255, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.16, r * 0.9, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  if (stunned) {
    drawStunStars(ctx, -r * 1.28 - strideBob, r * 0.52, time);
  }

  ctx.restore();
}

// ============================================================================
// FALLBACK: DƠI SÓNG ÂM (INDIGO-TEAL WINGED BAT)
// ============================================================================
function drawFallbackBat(ctx, entity, opts) {
  const bat = entity || {};
  const time = Number(opts.time) || 0;
  const r = bat.radius ?? bat.r ?? opts.radius ?? 21;
  const seed = bat.seed || 0;
  const flash = (bat.hitFlash || 0) > 0 || (bat.flash || 0) > 0;
  const slowed = Boolean(bat.slowed) || (bat.slowTimer || 0) > 0;
  const stunned = bat.state === 'stunned' || (bat.stunTimer || 0) > 0;
  const sonicActive = (bat.speakPulseTimer || 0) > 0;
  const isLocked = Boolean(opts.isLocked || bat.isLocked);
  const wingPhase = typeof bat.wingPhase === 'number' ? bat.wingPhase : time * 13 + seed;
  const flap = Math.sin(wingPhase);
  const hoverY = -10 + Math.sin(time * 4.5 + seed) * 3.5;

  const bodyCol = flash ? '#ffffff' : '#49569c';
  const chestCol = flash ? '#ffffff' : '#6c7bc4';
  const wingDark = flash ? '#ffffff' : '#2f789c';
  const wingLight = flash ? '#ffffff' : '#5ad1e8';

  ctx.save();
  ctx.translate(bat.x || 0, bat.y || 0);

  // Bóng elip mềm bên dưới mặt đất
  const shScale = 0.86 - Math.sin(time * 4.5 + seed) * 0.08;
  ctx.fillStyle = 'rgba(20, 14, 9, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.62, r * 0.92 * shScale, r * 0.38 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();

  if (slowed) drawSlowIceRing(ctx, r, r * 0.56);
  if (isLocked) drawLockedTargetRing(ctx, r, time, '#5ad1e8', r * 0.56);

  // Vòng sóng âm phát ra quanh tai khi đang phát âm (speakPulseTimer > 0)
  if (sonicActive) {
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const wave = ((time * 3.8 + i * 0.5) % 1);
      const wr = r * (0.95 + wave * 1.15);
      ctx.strokeStyle = `rgba(90, 209, 232, ${(1 - wave) * 0.92})`;
      ctx.lineWidth = 2.6 - wave * 1.2;
      ctx.beginPath();
      ctx.arc(0, hoverY - r * 0.52, wr, -Math.PI * 0.9, -Math.PI * 0.1);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(0, hoverY);
  if (stunned) ctx.rotate(Math.sin(time * 9) * 0.1);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.3;

  // Hai cánh vỗ mềm theo wingPhase
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const tipY = -r * 0.95 + flap * r * 0.9;
    const midY = -r * 0.55 + flap * r * 0.48;
    const lowY = r * 0.25 + flap * r * 0.36;

    ctx.fillStyle = wingDark;
    ctx.beginPath();
    ctx.moveTo(r * 0.38, -r * 0.12);
    ctx.lineTo(r * 1.08, midY);
    ctx.lineTo(r * 1.85, tipY);
    ctx.quadraticCurveTo(r * 1.48, lowY * 0.5, r * 1.42, lowY);
    ctx.quadraticCurveTo(r * 1.02, lowY * 0.48, r * 0.9, lowY * 0.95);
    ctx.quadraticCurveTo(r * 0.62, lowY * 0.52, r * 0.42, r * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Màng sáng cyan bên trong cánh
      ctx.fillStyle = wingLight;
      ctx.beginPath();
      ctx.moveTo(r * 0.52, -r * 0.08);
      ctx.lineTo(r * 1.06, midY + 3);
      ctx.lineTo(r * 1.62, tipY + 6);
      ctx.lineTo(r * 1.18, midY * 0.35 + lowY * 0.42);
      ctx.closePath();
      ctx.fill();

      // Xương cánh thanh mảnh
      ctx.strokeStyle = '#1f2b54';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r * 1.08, midY);
      ctx.lineTo(r * 1.42, lowY);
      ctx.moveTo(r * 0.85, midY * 0.58);
      ctx.lineTo(r * 0.9, lowY * 0.95);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.3;
    }
    ctx.restore();
  }

  // Hai tai nhọn + phát sáng sóng âm cyan khi speakPulseTimer > 0
  for (const side of [-1, 1]) {
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.moveTo(side * r * 0.16, -r * 0.56);
    ctx.lineTo(side * r * 0.58, -r * 1.24);
    ctx.lineTo(side * r * 0.66, -r * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      if (sonicActive) {
        ctx.fillStyle = 'rgba(90, 209, 232, 0.45)';
        ctx.beginPath();
        ctx.arc(side * r * 0.46, -r * 0.82, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = sonicActive ? '#8ef9ff' : '#5ad1e8';
      ctx.beginPath();
      ctx.moveTo(side * r * 0.28, -r * 0.6);
      ctx.lineTo(side * r * 0.54, -r * 1.06);
      ctx.lineTo(side * r * 0.56, -r * 0.56);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Thân dơi tròn bầu
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.1, r * 0.66, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    // Mảng sáng ngực
    ctx.fillStyle = chestCol;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.12, r * 0.4, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Đôi mắt xanh cyan rực sáng
    if (stunned) {
      ctx.strokeStyle = '#7ef9ff';
      ctx.lineWidth = 2.2;
      for (const side of [-1, 1]) {
        const ex = side * r * 0.26;
        ctx.beginPath();
        ctx.moveTo(ex - 4, -r * 0.26);
        ctx.lineTo(ex + 4, -r * 0.1);
        ctx.moveTo(ex + 4, -r * 0.26);
        ctx.lineTo(ex - 4, -r * 0.1);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#181e3b';
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.18, 4.6, 0, Math.PI * 2);
      ctx.arc(r * 0.25, -r * 0.18, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7ef9ff';
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.18, 3.2, 0, Math.PI * 2);
      ctx.arc(r * 0.25, -r * 0.18, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-r * 0.29, -r * 0.23, 1.25, 0, Math.PI * 2);
      ctx.arc(r * 0.21, -r * 0.23, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hai răng nanh trắng nhỏ xinh
    ctx.fillStyle = '#f8f9fa';
    ctx.beginPath();
    ctx.moveTo(-4.5, r * 0.04);
    ctx.lineTo(-2.5, r * 0.2);
    ctx.lineTo(-0.5, r * 0.04);
    ctx.moveTo(0.5, r * 0.04);
    ctx.lineTo(2.5, r * 0.2);
    ctx.lineTo(4.5, r * 0.04);
    ctx.closePath();
    ctx.fill();

    // Phủ băng mỏng khi bị làm chậm
    if (slowed) {
      ctx.fillStyle = 'rgba(148, 232, 255, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.1, r * 0.66, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  if (stunned) {
    drawStunStars(ctx, hoverY - r * 1.28, r * 0.56, time);
  }

  ctx.restore();
}

// ============================================================================
// FALLBACK: PHÁP SƯ ĐIỀN CÂU (SAPPHIRE-VIOLET ROBED MAGE)
// ============================================================================
function drawFallbackMage(ctx, entity, opts) {
  const mage = entity || {};
  const time = Number(opts.time) || 0;
  const r = mage.radius ?? mage.r ?? opts.radius ?? 24;
  const seed = mage.seed || 0;
  const flash = (mage.hitFlash || 0) > 0 || (mage.flash || 0) > 0;
  const slowed = Boolean(mage.slowed) || (mage.slowTimer || 0) > 0;
  const stunned = mage.state === 'stunned' || (mage.stunTimer || 0) > 0;
  const castTimer = mage.castAnimTimer || 0;
  const isCasting = castTimer > 0;
  const isLocked = Boolean(opts.isLocked || mage.isLocked);
  const bob = Math.sin(time * 3.4 + seed) * 2.0;

  const robeCol = flash ? '#ffffff' : '#3f5ca8';
  const robeLight = flash ? '#ffffff' : '#5876c6';
  const robeDark = flash ? '#ffffff' : '#2c4280';
  const hatCol = flash ? '#ffffff' : '#5f43a8';
  const hatLight = flash ? '#ffffff' : '#7b5ec7';
  const goldCol = flash ? '#ffffff' : '#d9a441';

  ctx.save();
  ctx.translate(mage.x || 0, mage.y || 0);

  // Vòng cổ ngữ bên dưới chân (xoay nhẹ, sáng hơn khi đang niệm phép)
  ctx.save();
  ctx.fillStyle = 'rgba(20, 14, 9, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.54, r * 1.12, r * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isCasting ? 'rgba(90, 209, 232, 0.92)' : 'rgba(217, 164, 65, 0.72)';
  ctx.lineWidth = isCasting ? 2.8 : 2.0;
  ctx.setLineDash([7, 5]);
  ctx.lineDashOffset = -time * (isCasting ? 36 : 12);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.5, r * 1.18, r * 0.56, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  if (slowed) drawSlowIceRing(ctx, r, r * 0.5);
  if (isLocked) drawLockedTargetRing(ctx, r, time, isCasting ? '#5ad1e8' : '#ffd43b', r * 0.5);

  ctx.save();
  ctx.translate(0, bob);
  if (stunned) ctx.rotate(Math.sin(time * 9) * 0.08);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;

  // Áo choàng xanh sapphire dáng chuông
  ctx.fillStyle = robeCol;
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, -r * 0.62);
  ctx.lineTo(r * 0.42, -r * 0.62);
  ctx.lineTo(r * 0.78, r * 0.44);
  ctx.quadraticCurveTo(0, r * 0.64, -r * 0.78, r * 0.44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    // Mảng sáng bên trái & bóng tối bên phải áo choàng
    ctx.fillStyle = robeLight;
    ctx.beginPath();
    ctx.moveTo(-r * 0.36, -r * 0.56);
    ctx.lineTo(-r * 0.04, -r * 0.56);
    ctx.lineTo(-r * 0.16, r * 0.46);
    ctx.lineTo(-r * 0.68, r * 0.38);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = robeDark;
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.56);
    ctx.lineTo(r * 0.38, -r * 0.56);
    ctx.lineTo(r * 0.68, r * 0.38);
    ctx.lineTo(r * 0.24, r * 0.44);
    ctx.closePath();
    ctx.fill();

    // Dải vàng giữa áo & viền vàng gấu áo
    ctx.fillStyle = goldCol;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -r * 0.56);
    ctx.lineTo(r * 0.12, -r * 0.56);
    ctx.lineTo(r * 0.16, r * 0.49);
    ctx.lineTo(-r * 0.16, r * 0.49);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = goldCol;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.72, r * 0.38);
    ctx.quadraticCurveTo(0, r * 0.56, r * 0.72, r * 0.38);
    ctx.stroke();

    // Viền ngoài giữ độ sắc nét
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.62);
    ctx.lineTo(r * 0.42, -r * 0.62);
    ctx.lineTo(r * 0.78, r * 0.44);
    ctx.quadraticCurveTo(0, r * 0.64, -r * 0.78, r * 0.44);
    ctx.closePath();
    ctx.stroke();

    // Trâm cổ áo hình thoi vàng
    ctx.fillStyle = '#ffe066';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.6);
    ctx.lineTo(5, -r * 0.48);
    ctx.lineTo(0, -r * 0.36);
    ctx.lineTo(-5, -r * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Hai tay áo giơ nhẹ khi niệm phép
  const armLift = isCasting ? -r * 0.24 : 0;
  ctx.fillStyle = robeCol;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.ellipse(-r * 0.56, -r * 0.26 + armLift * 0.6, r * 0.22, r * 0.14, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Khuôn mặt ẩn trong bóng mũ + đôi mắt sáng cyan-gold
  ctx.fillStyle = flash ? '#ffffff' : '#1d2038';
  ctx.beginPath();
  ctx.arc(0, -r * 0.82, r * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    if (stunned) {
      ctx.strokeStyle = '#ffd43b';
      ctx.lineWidth = 2.1;
      for (const side of [-1, 1]) {
        const ex = side * r * 0.16;
        ctx.beginPath();
        ctx.moveTo(ex - 3.5, -r * 0.86);
        ctx.lineTo(ex + 3.5, -r * 0.72);
        ctx.moveTo(ex + 3.5, -r * 0.86);
        ctx.lineTo(ex - 3.5, -r * 0.72);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = isCasting ? '#8ef9ff' : '#ffe066';
      ctx.beginPath();
      ctx.arc(-r * 0.16, -r * 0.8, 3.0, 0, Math.PI * 2);
      ctx.arc(r * 0.16, -r * 0.8, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-r * 0.18, -r * 0.83, 1.1, 0, Math.PI * 2);
      ctx.arc(r * 0.14, -r * 0.83, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Mũ pháp sư nhọn màu tím arcane + đai vàng
  ctx.fillStyle = hatCol;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  // Vành mũ rộng
  ctx.beginPath();
  ctx.ellipse(0, -r * 1.02, r * 0.88, r * 0.24, -0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Chóp mũ cong nhọn
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 1.02);
  ctx.quadraticCurveTo(-r * 0.28, -r * 1.88, r * 0.3, -r * 2.04);
  ctx.quadraticCurveTo(r * 0.24, -r * 1.56, r * 0.5, -r * 1.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    ctx.fillStyle = hatLight;
    ctx.beginPath();
    ctx.moveTo(-r * 0.36, -r * 1.06);
    ctx.quadraticCurveTo(-r * 0.18, -r * 1.72, r * 0.24, -r * 1.94);
    ctx.lineTo(-r * 0.04, -r * 1.06);
    ctx.closePath();
    ctx.fill();

    // Đai mũ vàng
    ctx.fillStyle = goldCol;
    ctx.beginPath();
    ctx.ellipse(0, -r * 1.06, r * 0.48, r * 0.11, -0.03, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.fillRect(-4, -r * 1.15, 8, 7);
  }

  // Quyền trượng gỗ & quả cầu pha lê cyan-vàng bên phải
  const staffX = r * 0.86;
  const staffLift = isCasting ? -r * 0.28 : 0;
  ctx.save();
  ctx.translate(staffX, staffLift);
  ctx.rotate(isCasting ? -0.1 : 0.06);

  // Thân trượng gỗ
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.2;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.52);
  ctx.lineTo(0, -r * 1.18);
  ctx.stroke();

  ctx.strokeStyle = flash ? '#ffffff' : '#7b502a';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.5);
  ctx.lineTo(0, -r * 1.16);
  ctx.stroke();

  // Đai vàng đỡ pha lê
  ctx.fillStyle = goldCol;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-6, -r * 1.14);
  ctx.lineTo(6, -r * 1.14);
  ctx.lineTo(4, -r * 1.0);
  ctx.lineTo(-4, -r * 1.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Quả cầu pha lê cyan-vàng đập nhịp mạnh khi castAnimTimer > 0
  const orbY = -r * 1.3;
  const pulse = isCasting ? 1.15 + Math.sin(time * 24) * 0.28 : 1 + Math.sin(time * 4) * 0.07;
  const orbR = 7.4 * pulse;

  if (!flash) {
    ctx.fillStyle = isCasting ? 'rgba(90, 209, 232, 0.38)' : 'rgba(90, 209, 232, 0.22)';
    ctx.beginPath();
    ctx.arc(0, orbY, orbR + (isCasting ? 8 : 4), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isCasting ? 'rgba(255, 224, 102, 0.45)' : 'rgba(255, 224, 102, 0.28)';
    ctx.beginPath();
    ctx.arc(0, orbY, orbR + 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = flash ? '#ffffff' : isCasting ? '#8ef9ff' : '#5ad1e8';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.arc(0, orbY, orbR * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-orbR * 0.28, orbY - orbR * 0.28, orbR * 0.26, 0, Math.PI * 2);
    ctx.fill();

    if (isCasting) {
      for (let i = 0; i < 3; i++) {
        const ang = time * 10 + (i * Math.PI * 2) / 3;
        const px = Math.cos(ang) * (orbR + 9);
        const py = orbY + Math.sin(ang) * (orbR + 9);
        ctx.fillStyle = i % 2 === 0 ? '#ffe066' : '#8ef9ff';
        ctx.beginPath();
        ctx.moveTo(px, py - 3.6);
        ctx.lineTo(px + 2.8, py);
        ctx.lineTo(px, py + 3.6);
        ctx.lineTo(px - 2.8, py);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.restore();

  if (slowed && !flash) {
    ctx.fillStyle = 'rgba(148, 232, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.12, r * 0.72, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  if (stunned) {
    drawStunStars(ctx, -r * 2.15 + bob, r * 0.52, time);
  }

  ctx.restore();
}

export function fallbackDraw(ctx, key, entity, opts = {}) {
  if (!ctx) return;
  const safeOpts = opts || {};
  switch (key) {
    case 'player':
      drawFallbackPlayer(ctx, entity, safeOpts);
      break;
    case 'slime_green':
      drawFallbackSlime(ctx, 'green', entity, safeOpts);
      break;
    case 'slime_orange':
      drawFallbackSlime(ctx, 'orange', entity, safeOpts);
      break;
    case 'slime_red':
      drawFallbackSlime(ctx, 'red', entity, safeOpts);
      break;
    case 'slime_wall':
      drawFallbackSlime(ctx, 'wall', entity, safeOpts);
      break;
    case 'pillar':
      drawFallbackPillar(ctx, entity, safeOpts);
      break;
    case 'wolf':
      drawFallbackWolf(ctx, entity, safeOpts);
      break;
    case 'bat':
      drawFallbackBat(ctx, entity, safeOpts);
      break;
    case 'mage':
      drawFallbackMage(ctx, entity, safeOpts);
      break;
    default:
      break;
  }
}

// ============================================================================
// SKIN REGISTRY CLASS & SINGLETON
// ============================================================================
export class SkinRegistry {
  constructor() {
    this._images = new Map();
    for (let i = 0; i < SKIN_KEYS.length; i++) {
      this._images.set(SKIN_KEYS[i], null);
    }
    this._loadedCefr = null;
  }

  async loadManifest(cefr = 'a1', basePath = './assets') {
    const cleanCefr = String(cefr || 'a1').trim().toLowerCase() || 'a1';
    const cleanBase = String(basePath || './assets').replace(/\/+$/, '');
    const manifestDir = `${cleanBase}/${cleanCefr}`;
    const manifestUrl = `${manifestDir}/manifest.json`;

    if (typeof fetch !== 'function') {
      this._loadedCefr = cleanCefr;
      return;
    }

    let manifest = null;
    try {
      const res = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!res || !res.ok) return;
      manifest = await res.json();
    } catch {
      return;
    }

    const files = manifest && typeof manifest.files === 'object' && manifest.files !== null
      ? manifest.files
      : null;
    if (!files) {
      this._loadedCefr = cleanCefr;
      return;
    }

    const tasks = [];
    for (const [key, entry] of Object.entries(files)) {
      if (typeof entry !== 'string' || entry.trim().length === 0) continue;
      const src = resolveAssetUrl(manifestDir, entry.trim());
      tasks.push(
        loadImageSafe(src).then((img) => {
          if (img) {
            this._images.set(key, img);
          }
        })
      );
    }

    await Promise.all(tasks);
    this._loadedCefr = cleanCefr;
  }

  getImage(key) {
    const img = this._images.get(key);
    return isValidImage(img) ? img : null;
  }

  getFloorTile() {
    return this.getImage('floor_tile');
  }

  draw(ctx, key, entity, opts = {}) {
    if (!ctx) return;
    const safeOpts = opts || {};
    const img = this.getImage(key);
    if (img) {
      const x = entity && typeof entity.x === 'number' ? entity.x : 0;
      const y = entity && typeof entity.y === 'number' ? entity.y : 0;
      const drawW = typeof safeOpts.width === 'number' ? safeOpts.width : img.naturalWidth;
      const drawH = typeof safeOpts.height === 'number' ? safeOpts.height : img.naturalHeight;
      const drawX = x - drawW / 2;
      const drawY = y - drawH;
      if (safeOpts.isGhost) {
        ctx.save();
        ctx.globalAlpha = 0.65;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        ctx.restore();
      } else {
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      }
      return;
    }
    fallbackDraw(ctx, key, entity, safeOpts);
  }
}

export const skinRegistry = new SkinRegistry();

if (typeof window !== 'undefined') {
  window.ArenaSkinRegistry = { SkinRegistry, skinRegistry, fallbackDraw };
}

export default skinRegistry;
