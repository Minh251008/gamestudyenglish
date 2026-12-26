/* ============================================================================
   BỘ NẠP BỐ CỤC PHÒNG & GÓI PHÒNG (arena-60s/src/data/layoutLoader.js)
   - Module lá (0 import).
   - Đọc schema chuẩn hóa `xRatio / yRatio` theo `art-studio/CONTRACT.md`.
   - Hỗ trợ đầy đủ: `walkablePolygon`, `paths`, `zones`, `playerSpawn`, `bossSpawn`
     cũng như gói 7 phòng (`a1_meadow_pack.json`).
   - Luôn fallback an toàn về `DEFAULT_LAYOUT` (4 cột đá, giữ thoáng 0.42–0.58)
     nếu chưa có file, lỗi HTTP hoặc dữ liệu sai định dạng — không bao giờ ném lỗi.
   ============================================================================ */

export const DEFAULT_LAYOUT = {
  id: 'a1_default',
  name: 'Sân Cổ Ngữ',
  subtitle: '',
  nodeType: 'combat',
  roomType: 'arena_open',
  lightingPreset: 'brightNoon',
  walkableShape: 'rect',
  obstacles: [
    { xRatio: 0.28, yRatio: 0.30, r: 44, kind: 'pillar' },
    { xRatio: 0.72, yRatio: 0.30, r: 44, kind: 'pillar' },
    { xRatio: 0.28, yRatio: 0.70, r: 44, kind: 'pillar' },
    { xRatio: 0.72, yRatio: 0.70, r: 44, kind: 'pillar' },
  ],
  zones: [],
  paths: [],
  walkablePolygon: [],
  spawnAnchors: [
    { xRatio: 0.08, yRatio: 0.22 },
    { xRatio: 0.08, yRatio: 0.78 },
    { xRatio: 0.92, yRatio: 0.22 },
    { xRatio: 0.92, yRatio: 0.78 },
    { xRatio: 0.25, yRatio: 0.12 },
    { xRatio: 0.75, yRatio: 0.12 },
    { xRatio: 0.25, yRatio: 0.88 },
    { xRatio: 0.75, yRatio: 0.88 },
  ],
  chestSpot: { xRatio: 0.78, yRatio: 0.24 },
  playerSpawn: { xRatio: 0.50, yRatio: 0.50 },
};

function clampRatio(value, fallback, allowOverflow = false) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (allowOverflow) return Math.max(-0.2, Math.min(1.2, n));
  return Math.max(0, Math.min(1, n));
}

function isValidRawLayout(raw) {
  return Boolean(raw && typeof raw === 'object' && Array.isArray(raw.obstacles));
}

function polygonCentroid(poly) {
  if (!Array.isArray(poly) || poly.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < poly.length; i++) {
    sx += poly[i].x;
    sy += poly[i].y;
  }
  return { x: sx / poly.length, y: sy / poly.length };
}

function nearestPointOnSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-8) return { x: ax, y: ay, distSq: (px - ax) ** 2 + (py - ay) ** 2 };
  let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return { x: cx, y: cy, distSq: (px - cx) ** 2 + (py - cy) ** 2 };
}

export function isPointInPolygon(x, y, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = ((yi > y) !== (yj > y)) &&
      (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function clampPointToPolygon(x, y, poly, inset = 0) {
  if (!Array.isArray(poly) || poly.length < 3) {
    return { x, y, clamped: false };
  }
  const safeInset = Math.max(0, Number(inset) || 0);
  if (isPointInPolygon(x, y, poly)) {
    return { x, y, clamped: false };
  }

  let best = null;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const hit = nearestPointOnSegment(x, y, poly[j].x, poly[j].y, poly[i].x, poly[i].y);
    if (!best || hit.distSq < best.distSq) {
      best = hit;
    }
  }
  if (!best) return { x, y, clamped: false };

  let rx = best.x;
  let ry = best.y;
  if (safeInset > 0) {
    const center = polygonCentroid(poly);
    const dx = center.x - rx;
    const dy = center.y - ry;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) {
      const push = Math.min(safeInset, len * 0.5);
      rx += (dx / len) * push;
      ry += (dy / len) * push;
    }
  }
  return { x: rx, y: ry, clamped: true };
}

function resolvePointsArray(rawPoints, w, h, allowOverflow = false) {
  if (!Array.isArray(rawPoints)) return [];
  return rawPoints
    .filter((pt) => pt && typeof pt === 'object' && pt.xRatio != null && pt.yRatio != null)
    .map((pt) => {
      const xRatio = clampRatio(pt.xRatio, 0.5, allowOverflow);
      const yRatio = clampRatio(pt.yRatio, 0.5, allowOverflow);
      return {
        x: Math.round(xRatio * w),
        y: Math.round(yRatio * h),
        xRatio,
        yRatio,
      };
    });
}

export function resolveLayout(raw, worldW = 2400, worldH = 1600) {
  const w = Number.isFinite(Number(worldW)) && Number(worldW) > 0 ? Number(worldW) : 2400;
  const h = Number.isFinite(Number(worldH)) && Number(worldH) > 0 ? Number(worldH) : 1600;
  const src = isValidRawLayout(raw) ? raw : DEFAULT_LAYOUT;
  const rawRefW = Number(src.width) > 0 ? Number(src.width) : w;
  const rawRefH = Number(src.height) > 0 ? Number(src.height) : h;
  const scaleX = w / rawRefW;
  const scaleY = h / rawRefH;
  const scaleAvg = (scaleX + scaleY) * 0.5;

  const obstacles = src.obstacles
    .filter((obs) => obs && typeof obs === 'object')
    .map((obs) => {
      const xRatio = clampRatio(obs.xRatio, 0.28);
      const yRatio = clampRatio(obs.yRatio, 0.30);
      const r = Number.isFinite(Number(obs.r)) && Number(obs.r) > 0 ? Number(obs.r) : 44;
      const kind = typeof obs.kind === 'string' && obs.kind ? obs.kind : 'pillar';
      return {
        id: typeof obs.id === 'string' ? obs.id : '',
        x: Math.round(xRatio * w),
        y: Math.round(yRatio * h),
        r,
        kind,
        xRatio,
        yRatio,
      };
    });

  const anchorSource = Array.isArray(src.spawnAnchors) && src.spawnAnchors.length > 0
    ? src.spawnAnchors
    : DEFAULT_LAYOUT.spawnAnchors;

  const spawnAnchors = anchorSource
    .filter((pt) => pt && typeof pt === 'object')
    .map((pt) => {
      const xRatio = clampRatio(pt.xRatio, 0.08);
      const yRatio = clampRatio(pt.yRatio, 0.22);
      return {
        x: Math.round(xRatio * w),
        y: Math.round(yRatio * h),
        xRatio,
        yRatio,
      };
    });

  const walkablePolygon = resolvePointsArray(src.walkablePolygon, w, h, false);

  const paths = Array.isArray(src.paths)
    ? src.paths
        .filter((p) => p && typeof p === 'object' && Array.isArray(p.points) && p.points.length >= 2)
        .map((p) => ({
          id: typeof p.id === 'string' ? p.id : '',
          width: Math.max(18, Math.round((Number(p.width) || 96) * scaleAvg)),
          points: resolvePointsArray(p.points, w, h, true),
        }))
    : [];

  const zones = Array.isArray(src.zones)
    ? src.zones
        .filter((z) => z && typeof z === 'object')
        .map((z) => {
          const pts = resolvePointsArray(z.points, w, h, true);
          const hasCenter = z.xRatio != null && z.yRatio != null;
          const xRatio = hasCenter ? clampRatio(z.xRatio, 0.5, true) : null;
          const yRatio = hasCenter ? clampRatio(z.yRatio, 0.5, true) : null;
          return {
            id: typeof z.id === 'string' ? z.id : '',
            kind: typeof z.kind === 'string' && z.kind ? z.kind : 'zone',
            x: hasCenter ? Math.round(xRatio * w) : null,
            y: hasCenter ? Math.round(yRatio * h) : null,
            xRatio,
            yRatio,
            width: Number.isFinite(Number(z.width)) ? Math.round(Number(z.width) * scaleX) : null,
            height: Number.isFinite(Number(z.height)) ? Math.round(Number(z.height) * scaleY) : null,
            r: Number.isFinite(Number(z.r)) ? Math.round(Number(z.r) * scaleAvg) : null,
            angle: Number.isFinite(Number(z.angle)) ? Number(z.angle) : 0,
            points: pts,
          };
        })
    : [];

  const rawChest = src.chestSpot && typeof src.chestSpot === 'object'
    ? src.chestSpot
    : DEFAULT_LAYOUT.chestSpot;
  const chestXRatio = clampRatio(rawChest.xRatio, DEFAULT_LAYOUT.chestSpot.xRatio);
  const chestYRatio = clampRatio(rawChest.yRatio, DEFAULT_LAYOUT.chestSpot.yRatio);

  const rawPlayerSpawn = src.playerSpawn && typeof src.playerSpawn === 'object'
    ? src.playerSpawn
    : DEFAULT_LAYOUT.playerSpawn;
  const psXRatio = clampRatio(rawPlayerSpawn.xRatio, 0.50);
  const psYRatio = clampRatio(rawPlayerSpawn.yRatio, 0.50);

  let bossSpawn = null;
  if (src.bossSpawn && typeof src.bossSpawn === 'object' && src.bossSpawn.xRatio != null && src.bossSpawn.yRatio != null) {
    const bsXRatio = clampRatio(src.bossSpawn.xRatio, 0.50);
    const bsYRatio = clampRatio(src.bossSpawn.yRatio, 0.36);
    bossSpawn = {
      x: Math.round(bsXRatio * w),
      y: Math.round(bsYRatio * h),
      xRatio: bsXRatio,
      yRatio: bsYRatio,
    };
  }

  return {
    id: typeof src.id === 'string' && src.id ? src.id : DEFAULT_LAYOUT.id,
    name: typeof src.name === 'string' && src.name ? src.name : DEFAULT_LAYOUT.name,
    subtitle: typeof src.subtitle === 'string' ? src.subtitle : '',
    nodeType: typeof src.nodeType === 'string' && src.nodeType ? src.nodeType : 'combat',
    roomType: typeof src.roomType === 'string' && src.roomType ? src.roomType : DEFAULT_LAYOUT.roomType,
    lightingPreset: typeof src.lightingPreset === 'string' && src.lightingPreset ? src.lightingPreset : 'brightNoon',
    walkableShape: typeof src.walkableShape === 'string' && src.walkableShape
      ? src.walkableShape
      : DEFAULT_LAYOUT.walkableShape,
    worldW: w,
    worldH: h,
    obstacles,
    walkablePolygon,
    paths,
    zones,
    spawnAnchors,
    chestSpot: {
      x: Math.round(chestXRatio * w),
      y: Math.round(chestYRatio * h),
      xRatio: chestXRatio,
      yRatio: chestYRatio,
    },
    playerSpawn: {
      x: Math.round(psXRatio * w),
      y: Math.round(psYRatio * h),
      xRatio: psXRatio,
      yRatio: psYRatio,
    },
    bossSpawn,
  };
}

export function resolveRoomPack(rawPack, worldW = 2400, worldH = 1600) {
  if (!rawPack || typeof rawPack !== 'object') {
    return null;
  }
  const rawRooms = Array.isArray(rawPack.rooms)
    ? rawPack.rooms
    : Array.isArray(rawPack.layouts)
      ? rawPack.layouts
      : null;
  if (!rawRooms) {
    return null;
  }
  const rooms = rawRooms
    .filter((r) => isValidRawLayout(r))
    .map((r) => resolveLayout(r, worldW, worldH));
  if (rooms.length === 0) return null;

  const byType = { combat: [], elite: [], shop: [], event: [], boss: [] };
  for (const room of rooms) {
    const key = byType[room.nodeType] ? room.nodeType : 'combat';
    byType[key].push(room);
  }

  return {
    region: typeof rawPack.region === 'string' ? rawPack.region : 'a1-meadow',
    title: typeof rawPack.title === 'string' ? rawPack.title : 'Thảo Nguyên Xanh',
    roomCount: rooms.length,
    rooms,
    byType,
  };
}

export function pickRoomForNodeType(pack, nodeType = 'combat', index = 0) {
  if (pack && pack.byType) {
    const key = pack.byType[nodeType] && pack.byType[nodeType].length > 0 ? nodeType : 'combat';
    const list = pack.byType[key];
    if (Array.isArray(list) && list.length > 0) {
      const idx = Math.abs(Math.floor(Number(index) || 0)) % list.length;
      return list[idx];
    }
    if (Array.isArray(pack.rooms) && pack.rooms.length > 0) {
      return pack.rooms[0];
    }
  }
  return resolveLayout(DEFAULT_LAYOUT);
}

export async function loadLayout(path, worldW = 2400, worldH = 1600) {
  try {
    if (!path || typeof path !== 'string' || typeof fetch !== 'function') {
      return resolveLayout(DEFAULT_LAYOUT, worldW, worldH);
    }
    const response = await fetch(path);
    if (!response || !response.ok) {
      return resolveLayout(DEFAULT_LAYOUT, worldW, worldH);
    }
    const raw = await response.json();
    if (!isValidRawLayout(raw)) {
      return resolveLayout(DEFAULT_LAYOUT, worldW, worldH);
    }
    return resolveLayout(raw, worldW, worldH);
  } catch (_err) {
    return resolveLayout(DEFAULT_LAYOUT, worldW, worldH);
  }
}

export async function loadRoomPack(packPath, worldW = 2400, worldH = 1600) {
  try {
    if (!packPath || typeof packPath !== 'string' || typeof fetch !== 'function') {
      return null;
    }
    const response = await fetch(packPath);
    if (!response || !response.ok) return null;
    const raw = await response.json();
    return resolveRoomPack(raw, worldW, worldH);
  } catch (_err) {
    return null;
  }
}

if (typeof window !== 'undefined') {
  window.ArenaLayoutLoader = {
    DEFAULT_LAYOUT,
    isPointInPolygon,
    clampPointToPolygon,
    resolveLayout,
    resolveRoomPack,
    pickRoomForNodeType,
    loadLayout,
    loadRoomPack,
  };
}
