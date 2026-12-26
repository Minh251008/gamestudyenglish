/* ============================================================================
   BẢN ĐỒ RẼ NHÁNH 5 NẤC (`src/visuals/mapOverlay.js`)
   - Hiển thị đồ thị 5 nấc từ dưới lên (Tầng 1 ở y=86%, Tầng 5 Boss ở y=14%).
   - Vẽ đường nối SVG sắc nét giữa các nút và làm nổi nhánh kế tiếp chọn được.
   - Hỗ trợ cả bấm chuột lẫn phím số 1 / 2 / 3 (dùng event.code chống lỗi Unikey).
   - Không hiển thị từ kỹ thuật trên giao diện người chơi.
   ============================================================================ */

import { getNextSelectableNodes } from '../core/runState.js';
import { getRelic } from '../data/relics.js';

const NODE_META = Object.freeze({
  combat: Object.freeze({ icon: '⚔️', label: 'Chiến đấu' }),
  elite: Object.freeze({ icon: '💀', label: 'Tinh Anh' }),
  event: Object.freeze({ icon: '❓', label: 'Sự kiện' }),
  shop: Object.freeze({ icon: '🛒', label: 'Thương nhân' }),
  boss: Object.freeze({ icon: '👑', label: 'Boss' }),
});

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getAllMapNodes(mapGraph) {
  if (!mapGraph) return [];
  if (Array.isArray(mapGraph.nodes)) return mapGraph.nodes;
  if (Array.isArray(mapGraph.tiers)) return mapGraph.tiers.flat();
  if (Array.isArray(mapGraph)) return mapGraph;
  return [];
}

function getNodePosPct(node) {
  const tier = Math.max(1, Math.min(5, Number(node && node.tier) || 1));
  const col = Math.max(0, Math.min(2, Number(node && node.col) || 1));
  return {
    x: 22 + col * 28,
    y: 86 - (tier - 1) * 18,
  };
}

function renderRelicStrip(runState) {
  const ids = runState && Array.isArray(runState.activeRelics) ? runState.activeRelics : [];
  if (ids.length === 0) return '';
  const chips = ids
    .map((id) => getRelic(id))
    .filter(Boolean)
    .map(
      (relic) =>
        `<span class="relic-chip" title="${esc(relic.descVi)}">${relic.icon} ${esc(relic.nameVi)}</span>`
    )
    .join('');
  return chips ? `<div class="relic-strip">${chips}</div>` : '';
}

export class MapOverlay {
  constructor(hostEl) {
    this.hostEl = hostEl || null;
    this._onKeyDown = null;
    this._chosen = false;
  }

  show(runState, onSelectNode) {
    if (!this.hostEl) return;
    this.hide();
    this._chosen = false;

    const safeState = runState || {};
    const fm = safeState.floorMeta || {};
    const cefr = fm.cefr || 'A1';
    const floorInCefr = fm.floorInCefr || fm.globalFloor || 1;
    const totalFloorsInCefr = fm.totalFloorsInCefr || 9;
    const gold = Math.max(0, Math.floor(Number(safeState.gold) || 0));
    const shards = Math.max(0, Math.floor(Number(safeState.shards) || 0));

    const nodes = getAllMapNodes(safeState.mapGraph);
    const nodeById = new Map();
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n && n.id) nodeById.set(n.id, n);
    }

    const selectableNodes = getNextSelectableNodes(safeState)
      .slice()
      .sort((a, b) => (a.col || 0) - (b.col || 0));
    const selectableIndexById = new Map();
    for (let i = 0; i < selectableNodes.length; i++) {
      selectableIndexById.set(selectableNodes[i].id, i);
    }

    const currentNodeId = safeState.currentNodeId || null;

    // Đường nối SVG sắc nét giữa các nút
    const lines = [];
    for (let i = 0; i < nodes.length; i++) {
      const from = nodes[i];
      if (!from || !Array.isArray(from.nextIds)) continue;
      const p1 = getNodePosPct(from);

      for (let j = 0; j < from.nextIds.length; j++) {
        const to = nodeById.get(from.nextIds[j]);
        if (!to) continue;
        const p2 = getNodePosPct(to);

        const isFromCurrent = Boolean(currentNodeId && from.id === currentNodeId && selectableIndexById.has(to.id));
        const isVisitedEdge = Boolean(from.visited && to.visited);

        let stroke = '#8c6b48';
        let strokeWidth = '1.8';
        let opacity = '0.45';
        let dash = ' stroke-dasharray="5 4"';

        if (isFromCurrent) {
          stroke = '#ffd43b';
          strokeWidth = '3.2';
          opacity = '0.96';
          dash = '';
        } else if (isVisitedEdge) {
          stroke = '#38d9a9';
          strokeWidth = '2.4';
          opacity = '0.5';
          dash = '';
        }

        lines.push(
          `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-opacity="${opacity}" stroke-linecap="round"${dash} vector-effect="non-scaling-stroke" />`
        );
      }
    }

    // Các nút trên bản đồ 5 nấc
    const nodesHtml = nodes
      .map((node) => {
        if (!node) return '';
        const meta = NODE_META[node.type] || NODE_META.combat;
        const pos = getNodePosPct(node);
        const isCurrent = Boolean(currentNodeId && node.id === currentNodeId);
        const isSelectable = selectableIndexById.has(node.id);
        const isVisited = Boolean(node.visited) && !isCurrent;
        const keyIdx = isSelectable ? selectableIndexById.get(node.id) : -1;

        const cls = [
          'map-node',
          `type-${esc(node.type || 'combat')}`,
          isVisited ? 'visited' : '',
          isCurrent ? 'current' : '',
          isSelectable ? 'selectable' : '',
        ]
          .filter(Boolean)
          .join(' ');

        const keyBadge = isSelectable && keyIdx >= 0 && keyIdx < 3
          ? `<span class="mn-key">[${keyIdx + 1}]</span>`
          : '';

        return `
          <button
            type="button"
            class="${cls}"
            style="left:${pos.x}%; top:${pos.y}%;"
            data-node-id="${esc(node.id)}"
            ${isSelectable ? '' : 'disabled'}
          >
            <span class="mn-ico">${meta.icon}</span>
            <span>${esc(meta.label)}</span>
            ${keyBadge}
          </button>
        `;
      })
      .join('');

    this.hostEl.innerHTML = `
      <div class="pill run-card">
        <div class="run-head">
          <h2 class="run-title">${esc(cefr)} · Tầng ${esc(floorInCefr)}/${esc(totalFloorsInCefr)} — Chọn nhánh</h2>
          <div class="run-currencies">
            <span class="curr-chip">🪙 ${gold}</span>
            <span class="curr-chip shard">💎 ${shards}</span>
          </div>
        </div>
        <div class="map-stage-wrap">
          <svg class="map-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            ${lines.join('')}
          </svg>
          ${nodesHtml}
        </div>
        ${renderRelicStrip(safeState)}
      </div>
    `;

    this.hostEl.classList.remove('hidden');

    const pickNode = (nodeId) => {
      if (this._chosen || !nodeId) return;
      if (!selectableIndexById.has(nodeId)) return;
      this._chosen = true;
      this._detachKeyboard();
      if (typeof onSelectNode === 'function') {
        onSelectNode(nodeId);
      }
    };

    this.hostEl.querySelectorAll('.map-node.selectable').forEach((btn) => {
      btn.addEventListener('click', () => {
        pickNode(btn.dataset.nodeId);
      });
    });

    this._onKeyDown = (e) => {
      if (this._chosen || !this.hostEl || this.hostEl.classList.contains('hidden')) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const code = e.code || '';
      let idx = -1;
      if (code === 'Digit1') idx = 0;
      else if (code === 'Digit2') idx = 1;
      else if (code === 'Digit3') idx = 2;
      if (idx < 0 || idx >= selectableNodes.length) return;
      e.preventDefault();
      e.stopPropagation();
      pickNode(selectableNodes[idx].id);
    };
    window.addEventListener('keydown', this._onKeyDown);
  }

  _detachKeyboard() {
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown);
      this._onKeyDown = null;
    }
  }

  hide() {
    this._detachKeyboard();
    this._chosen = false;
    if (this.hostEl) {
      this.hostEl.classList.add('hidden');
      this.hostEl.innerHTML = '';
    }
  }
}

if (typeof window !== 'undefined') {
  window.ArenaMapOverlay = MapOverlay;
}

export default MapOverlay;
