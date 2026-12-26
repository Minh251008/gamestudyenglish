/* ============================================================================
   BỘ SINH BẢN ĐỒ PHÂN NHÁNH (arena-60s/src/data/mapGenerator.js)
   - Sinh bản đồ 5 tầng xác định (deterministic) bằng Mulberry32 PRNG.
   - Đảm bảo 100% các bất biến (invariants):
     1. Tầng 1: đúng 1 nút combat (`t1_c1`, col 1).
     2. Tầng 2–3: 2–3 nút, cột tăng dần trong [0, 1, 2].
     3. Tầng 4: 2–3 nút, có ít nhất 1 `shop` và không được toàn bộ là `elite`.
     4. Tầng 5: đúng 1 nút boss (`t5_c1`, col 1); mọi nút tầng 4 nối vào `t5_c1`.
     5. Không có cạnh `elite → elite`, không có cạnh `shop → shop`, không giao cắt.
     6. Liên thông đầy đủ: tầng 1–4 không cụt, tầng 2–5 đều có đường vào.
   ============================================================================ */

const RANDOM_TYPES = ['combat', 'elite', 'event', 'shop'];
const ALL_TYPES = ['combat', 'elite', 'event', 'shop', 'boss'];
const TYPE_WEIGHTS = [
  ['combat', 0.40],
  ['event', 0.25],
  ['elite', 0.20],
  ['shop', 0.15],
];
const TWO_COL_OPTIONS = [
  [0, 2],
  [0, 1],
  [1, 2],
];
const FORBIDDEN_SAME_TYPES = new Set(['elite', 'shop']);
const MAX_TYPE_REROLLS = 40;

/**
 * Deterministic Mulberry32 PRNG returning floats in [0, 1).
 * @param {number} seed
 * @returns {() => number}
 */
function createMulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null) {
    return Date.now() >>> 0;
  }
  const n = Number(seed);
  if (!Number.isFinite(n)) {
    return Date.now() >>> 0;
  }
  return n >>> 0;
}

function pickRandomInt(rng, maxExclusive) {
  return Math.floor(rng() * maxExclusive);
}

function pickColumns(rng, count) {
  if (count === 3) return [0, 1, 2];
  return TWO_COL_OPTIONS[pickRandomInt(rng, TWO_COL_OPTIONS.length)].slice();
}

function pickRandomType(rng) {
  const r = rng();
  let acc = 0;
  for (let i = 0; i < TYPE_WEIGHTS.length; i++) {
    acc += TYPE_WEIGHTS[i][1];
    if (r < acc) return TYPE_WEIGHTS[i][0];
  }
  return 'combat';
}

function makeNode(tier, col, type) {
  return {
    id: `t${tier}_c${col}`,
    tier,
    col,
    type,
    nextIds: [],
    visited: false,
  };
}

function isForbiddenEdge(fromNode, toNode) {
  return (
    fromNode.type === toNode.type &&
    FORBIDDEN_SAME_TYPES.has(fromNode.type)
  );
}

/**
 * Enumerates all planar (non-crossing), full-cover bipartite edge sets
 * between sorted tiers `prevTier` (length m) and `nextTier` (length n),
 * respecting anti-frustration rules (no elite->elite, no shop->shop).
 *
 * A non-crossing full-cover bipartite edge set corresponds bijectively to a
 * monotone lattice path from (0, 0) to (m - 1, n - 1) using steps
 * (+1, 0), (0, +1), (+1, +1) through allowed pairs (i, j).
 *
 * @param {Array} prevTier
 * @param {Array} nextTier
 * @returns {Array<Array<[number, number]>>}
 */
function findValidPlanarEdgeSets(prevTier, nextTier) {
  const m = prevTier.length;
  const n = nextTier.length;
  if (m === 0 || n === 0) return [];

  const allowed = (i, j) => !isForbiddenEdge(prevTier[i], nextTier[j]);
  if (!allowed(0, 0) || !allowed(m - 1, n - 1)) return [];

  const results = [];
  const path = [[0, 0]];

  function dfs(i, j) {
    if (i === m - 1 && j === n - 1) {
      results.push(path.slice());
      return;
    }
    if (i + 1 < m && allowed(i + 1, j)) {
      path.push([i + 1, j]);
      dfs(i + 1, j);
      path.pop();
    }
    if (j + 1 < n && allowed(i, j + 1)) {
      path.push([i, j + 1]);
      dfs(i, j + 1);
      path.pop();
    }
    if (i + 1 < m && j + 1 < n && allowed(i + 1, j + 1)) {
      path.push([i + 1, j + 1]);
      dfs(i + 1, j + 1);
      path.pop();
    }
  }

  dfs(0, 0);
  return results;
}

function chooseEdgeSet(rng, edgeSets, prevLen, nextLen) {
  const minBranchEdges = Math.max(prevLen, nextLen) + 1;
  const richSets = edgeSets.filter((set) => set.length >= minBranchEdges);
  const pool = richSets.length > 0 && rng() < 0.78 ? richSets : edgeSets;
  return pool[pickRandomInt(rng, pool.length)];
}

function applyEdgeSet(prevTier, nextTier, edgeSet) {
  for (let i = 0; i < prevTier.length; i++) {
    prevTier[i].nextIds = [];
  }
  for (let k = 0; k < edgeSet.length; k++) {
    const [uIdx, vIdx] = edgeSet[k];
    const targetId = nextTier[vIdx].id;
    const nextIds = prevTier[uIdx].nextIds;
    if (!nextIds.includes(targetId)) {
      nextIds.push(targetId);
    }
  }
}

function buildFallbackTypesForTier(prevTier, cols, isTier4) {
  const n = cols.length;
  const types = new Array(n).fill('combat');
  if (!isTier4) {
    return types;
  }

  const firstPrevIsShop = prevTier[0].type === 'shop';
  const lastPrevIsShop = prevTier[prevTier.length - 1].type === 'shop';

  if (!firstPrevIsShop) {
    types[0] = 'shop';
  } else if (!lastPrevIsShop) {
    types[n - 1] = 'shop';
  } else if (n === 3) {
    // Both endpoints of prevTier are shop; middle shop is valid whenever
    // prevTier contains at least one non-shop node.
    types[1] = 'shop';
  }
  return types;
}

function buildConnectedMiddleTier(rng, tierNum, prevTier, options) {
  const isTier4 = Boolean(options && options.isTier4);
  const mustHaveMiddleShopRoom =
    isTier4 &&
    prevTier[0].type === 'shop' &&
    prevTier[prevTier.length - 1].type === 'shop';

  const nodeCount = mustHaveMiddleShopRoom ? 3 : 2 + pickRandomInt(rng, 2);
  const cols = pickColumns(rng, nodeCount);

  for (let attempt = 0; attempt < MAX_TYPE_REROLLS; attempt++) {
    const types = cols.map(() => pickRandomType(rng));

    if (isTier4) {
      if (!types.includes('shop')) {
        const shopIdx = mustHaveMiddleShopRoom ? 1 : pickRandomInt(rng, nodeCount);
        types[shopIdx] = 'shop';
      }
      if (types.every((t) => t === 'elite')) {
        types[0] = 'shop';
      }
    } else if (tierNum === 3) {
      // Keep Tier 3 compatible with Tier 4's mandatory shop requirement.
      if (types.every((t) => t === 'shop')) {
        types[pickRandomInt(rng, nodeCount)] = 'combat';
      }
    }

    const candidateTier = cols.map((col, idx) => makeNode(tierNum, col, types[idx]));
    const edgeSets = findValidPlanarEdgeSets(prevTier, candidateTier);
    if (edgeSets.length > 0) {
      const chosen = chooseEdgeSet(rng, edgeSets, prevTier.length, candidateTier.length);
      applyEdgeSet(prevTier, candidateTier, chosen);
      return candidateTier;
    }
  }

  // Deterministic fallback guaranteed to yield a valid non-crossing edge set.
  const fallbackTypes = buildFallbackTypesForTier(prevTier, cols, isTier4);
  const fallbackTier = cols.map((col, idx) => makeNode(tierNum, col, fallbackTypes[idx]));
  const fallbackEdges = findValidPlanarEdgeSets(prevTier, fallbackTier);
  if (fallbackEdges.length === 0) {
    throw new Error(`Unable to build valid non-crossing edges for tier ${tierNum}`);
  }
  const chosen = chooseEdgeSet(rng, fallbackEdges, prevTier.length, fallbackTier.length);
  applyEdgeSet(prevTier, fallbackTier, chosen);
  return fallbackTier;
}

/**
 * Generates a deterministic 5-tier branching run map.
 * @param {number} [seed=Date.now()]
 * @returns {{ seed: number, tiers: Array<Array<object>>, nodes: Array<object> }}
 */
export function generateRunMap(seed = Date.now()) {
  const normalizedSeed = normalizeSeed(seed);
  const rng = createMulberry32(normalizedSeed);

  const tier1 = [makeNode(1, 1, 'combat')];

  const tier2Count = 2 + pickRandomInt(rng, 2);
  const tier2Cols = pickColumns(rng, tier2Count);
  const tier2 = tier2Cols.map((col) => makeNode(2, col, pickRandomType(rng)));
  tier1[0].nextIds = tier2.map((node) => node.id);

  const tier3 = buildConnectedMiddleTier(rng, 3, tier2, { isTier4: false });
  const tier4 = buildConnectedMiddleTier(rng, 4, tier3, { isTier4: true });

  const tier5 = [makeNode(5, 1, 'boss')];
  for (let i = 0; i < tier4.length; i++) {
    tier4[i].nextIds = [tier5[0].id];
  }

  const tiers = [tier1, tier2, tier3, tier4, tier5];
  const nodes = tiers.flat();

  return {
    seed: normalizedSeed,
    tiers,
    nodes,
  };
}

/**
 * Validates all structural, anti-frustration, planarity, and connectivity
 * invariants of a generated run map graph.
 * @param {object} graph
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateRunMap(graph) {
  const errors = [];

  if (!graph || typeof graph !== 'object') {
    return { valid: false, errors: ['Graph must be a non-null object'] };
  }

  if (!Array.isArray(graph.tiers) || graph.tiers.length !== 5) {
    errors.push('Graph must contain exactly 5 tiers');
    return { valid: false, errors };
  }

  if (!Array.isArray(graph.nodes)) {
    errors.push('Graph must contain a flat nodes array');
    return { valid: false, errors };
  }

  const nodeById = new Map();
  const flatIds = [];

  for (let tIdx = 0; tIdx < 5; tIdx++) {
    const tier = graph.tiers[tIdx];
    const expectedTier = tIdx + 1;
    if (!Array.isArray(tier) || tier.length === 0) {
      errors.push(`Tier ${expectedTier} must be a non-empty array`);
      continue;
    }

    let prevCol = -1;
    for (let i = 0; i < tier.length; i++) {
      const node = tier[i];
      if (!node || typeof node !== 'object') {
        errors.push(`Tier ${expectedTier} index ${i} is not an object`);
        continue;
      }

      if (typeof node.id !== 'string' || node.id.length === 0) {
        errors.push(`Tier ${expectedTier} index ${i} has invalid id`);
      } else if (nodeById.has(node.id)) {
        errors.push(`Duplicate node id: ${node.id}`);
      } else {
        nodeById.set(node.id, node);
      }

      if (node.tier !== expectedTier) {
        errors.push(`Node ${node.id} has tier ${node.tier}, expected ${expectedTier}`);
      }

      if (!Number.isInteger(node.col) || node.col < 0 || node.col > 2) {
        errors.push(`Node ${node.id} has invalid col ${node.col}`);
      } else if (node.col <= prevCol) {
        errors.push(`Tier ${expectedTier} columns are not strictly sorted ascending`);
      }
      prevCol = node.col;

      if (!ALL_TYPES.includes(node.type)) {
        errors.push(`Node ${node.id} has invalid type "${node.type}"`);
      }

      if (!Array.isArray(node.nextIds)) {
        errors.push(`Node ${node.id} nextIds must be an array`);
      } else if (new Set(node.nextIds).size !== node.nextIds.length) {
        errors.push(`Node ${node.id} has duplicate entries in nextIds`);
      }

      if (typeof node.visited !== 'boolean') {
        errors.push(`Node ${node.id} visited must be a boolean`);
      }

      flatIds.push(node.id);
    }
  }

  if (graph.nodes.length !== flatIds.length) {
    errors.push(`graph.nodes length (${graph.nodes.length}) does not match flattened tiers (${flatIds.length})`);
  } else {
    for (let i = 0; i < flatIds.length; i++) {
      if (!graph.nodes[i] || graph.nodes[i].id !== flatIds[i]) {
        errors.push(`graph.nodes mismatch at index ${i}`);
        break;
      }
    }
  }

  const [tier1, tier2, tier3, tier4, tier5] = graph.tiers;

  // Tier 1 invariant
  if (tier1.length !== 1) {
    errors.push(`Tier 1 must have exactly 1 node, got ${tier1.length}`);
  } else {
    const start = tier1[0];
    if (start.id !== 't1_c1' || start.tier !== 1 || start.col !== 1 || start.type !== 'combat') {
      errors.push('Tier 1 node must be { id: "t1_c1", tier: 1, col: 1, type: "combat" }');
    }
  }

  // Tier 2 & Tier 3 invariants
  for (const [label, tier] of [['Tier 2', tier2], ['Tier 3', tier3]]) {
    if (tier.length < 2 || tier.length > 3) {
      errors.push(`${label} must have 2-3 nodes, got ${tier.length}`);
    }
    for (const node of tier) {
      if (!RANDOM_TYPES.includes(node.type)) {
        errors.push(`${label} node ${node.id} has invalid type "${node.type}"`);
      }
    }
  }

  // Tier 4 invariants
  if (tier4.length < 2 || tier4.length > 3) {
    errors.push(`Tier 4 must have 2-3 nodes, got ${tier4.length}`);
  }
  for (const node of tier4) {
    if (!RANDOM_TYPES.includes(node.type)) {
      errors.push(`Tier 4 node ${node.id} has invalid type "${node.type}"`);
    }
  }
  if (!tier4.some((node) => node.type === 'shop')) {
    errors.push('Tier 4 must contain at least 1 "shop" node');
  }
  if (tier4.length > 0 && tier4.every((node) => node.type === 'elite')) {
    errors.push('Tier 4 must not be all "elite" nodes');
  }

  // Tier 5 invariant
  if (tier5.length !== 1) {
    errors.push(`Tier 5 must have exactly 1 node, got ${tier5.length}`);
  } else {
    const boss = tier5[0];
    if (boss.id !== 't5_c1' || boss.tier !== 5 || boss.col !== 1 || boss.type !== 'boss') {
      errors.push('Tier 5 node must be { id: "t5_c1", tier: 5, col: 1, type: "boss" }');
    }
    if (Array.isArray(boss.nextIds) && boss.nextIds.length !== 0) {
      errors.push('Tier 5 boss node must have empty nextIds');
    }
  }

  // Every Tier 4 node must connect to t5_c1
  for (const node of tier4) {
    if (!Array.isArray(node.nextIds) || !node.nextIds.includes('t5_c1')) {
      errors.push(`Tier 4 node ${node.id} must connect to "t5_c1"`);
    }
  }

  // Edges, anti-frustration, non-crossing, and full connectivity
  const incomingCount = new Map();
  for (const node of nodeById.values()) {
    incomingCount.set(node.id, 0);
  }

  for (let tIdx = 0; tIdx < 4; tIdx++) {
    const currentTier = graph.tiers[tIdx];
    const nextTier = graph.tiers[tIdx + 1];
    const nextTierById = new Map(nextTier.map((n) => [n.id, n]));
    const edges = [];

    for (const u of currentTier) {
      if (!Array.isArray(u.nextIds) || u.nextIds.length === 0) {
        errors.push(`Dead-end node ${u.id} has no outgoing edges`);
        continue;
      }
      for (const targetId of u.nextIds) {
        const v = nextTierById.get(targetId);
        if (!v) {
          errors.push(`Edge ${u.id} -> ${targetId} does not point to a node in tier ${tIdx + 2}`);
          continue;
        }
        incomingCount.set(v.id, (incomingCount.get(v.id) || 0) + 1);
        edges.push([u, v]);

        if (u.type === 'elite' && v.type === 'elite') {
          errors.push(`Forbidden elite -> elite edge: ${u.id} -> ${v.id}`);
        }
        if (u.type === 'shop' && v.type === 'shop') {
          errors.push(`Forbidden shop -> shop edge: ${u.id} -> ${v.id}`);
        }
      }
    }

    // Strict non-crossing check between adjacent tiers
    for (let a = 0; a < edges.length; a++) {
      const [u1, v1] = edges[a];
      for (let b = a + 1; b < edges.length; b++) {
        const [u2, v2] = edges[b];
        if (
          (u1.col < u2.col && v1.col > v2.col) ||
          (u2.col < u1.col && v2.col > v1.col)
        ) {
          errors.push(`Crossing edges: (${u1.id} -> ${v1.id}) crosses (${u2.id} -> ${v2.id})`);
        }
      }
    }
  }

  // Incoming connectivity check for Tier 2..5
  for (let tIdx = 1; tIdx < 5; tIdx++) {
    for (const node of graph.tiers[tIdx]) {
      if ((incomingCount.get(node.id) || 0) < 1) {
        errors.push(`Unreachable node ${node.id} has no incoming edges`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

if (typeof window !== 'undefined') {
  window.ArenaMapGenerator = { generateRunMap, validateRunMap };
}
