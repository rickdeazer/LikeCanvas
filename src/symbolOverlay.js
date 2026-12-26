import { CANVAS_WIDTH, CANVAS_HEIGHT, MIN_SYMBOL_SIZE, MAX_SYMBOL_SIZE } from '../shared/boardLogic.js';
import { SYMBOL_COLOR_CHOICES, DEFAULT_SYMBOL_COLOR } from '../shared/symbolsDef.js';

const HANDLES = [
  { id: 'nw', xPct: 0, yPct: 0, cursor: 'nwse-resize' },
  { id: 'n', xPct: 50, yPct: 0, cursor: 'ns-resize' },
  { id: 'ne', xPct: 100, yPct: 0, cursor: 'nesw-resize' },
  { id: 'e', xPct: 100, yPct: 50, cursor: 'ew-resize' },
  { id: 'se', xPct: 100, yPct: 100, cursor: 'nwse-resize' },
  { id: 's', xPct: 50, yPct: 100, cursor: 'ns-resize' },
  { id: 'sw', xPct: 0, yPct: 100, cursor: 'nesw-resize' },
  { id: 'w', xPct: 0, yPct: 50, cursor: 'ew-resize' },
];

/**
 * Publisher-style selection overlay for a placed electrical symbol.
 * Provides 8 small square resize handles, body drag-to-move, color picker, and delete.
 */
export function createSymbolOverlay(frameEl, { clientToLogical, getSymbol, onLiveUpdate, onCommitUpdate, onDelete }) {
  const overlay = document.createElement('div');
  overlay.id = 'symbol-selection-overlay';
  overlay.hidden = true;
  overlay.className = 'absolute inset-0 pointer-events-none z-10';

  overlay.innerHTML = `
    <div
      id="symbol-box"
      class="absolute border-[1.5px] border-dashed border-sky-600 pointer-events-auto cursor-move touch-none select-none"
      style="box-sizing: border-box;"
    >
      <!-- Floating color + delete bar right above (or below) the selected symbol -->
      <div
        id="symbol-action-bar"
        class="pointer-events-auto absolute left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-1 rounded-xl bg-white border border-slate-200 shadow-lg shadow-slate-900/12 whitespace-nowrap z-20"
        style="bottom: calc(100% + 14px);"
      >
        <div id="symbol-color-swatches" class="flex items-center gap-1"></div>
        <span class="w-px h-4 bg-slate-200 mx-0.5" aria-hidden="true"></span>
        <button
          type="button"
          id="btn-symbol-delete"
          aria-label="Delete symbol"
          title="Delete symbol"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
          </svg>
        </button>
      </div>
    </div>
  `;

  frameEl.appendChild(overlay);

  const box = overlay.querySelector('#symbol-box');
  const actionBar = overlay.querySelector('#symbol-action-bar');
  const swatchesEl = overlay.querySelector('#symbol-color-swatches');
  const deleteBtn = overlay.querySelector('#btn-symbol-delete');

  // Create the 8 Publisher-style small square resize handles (compact visual, generous touch hit area)
  for (const h of HANDLES) {
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.dataset.handle = h.id;
    handle.setAttribute('aria-label', `Resize ${h.id}`);
    handle.className =
      'absolute w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 bg-white border-[2px] border-sky-600 rounded-[2px] shadow-sm touch-none p-0 after:content-[\'\'] after:absolute after:-inset-2';
    handle.style.left = `${h.xPct}%`;
    handle.style.top = `${h.yPct}%`;
    handle.style.transform = 'translate(-50%, -50%)';
    handle.style.cursor = h.cursor;
    box.appendChild(handle);
  }

  let selectedId = null;
  let dragState = null;

  function renderSwatches(activeHex) {
    const upper = (activeHex || DEFAULT_SYMBOL_COLOR).toUpperCase();
    swatchesEl.innerHTML = SYMBOL_COLOR_CHOICES.map((c) => {
      const active = upper === c.hex.toUpperCase();
      return `
        <button
          type="button"
          data-sym-color="${c.hex}"
          aria-label="Symbol color ${c.label}"
          title="${c.label}"
          class="w-6 h-6 rounded-full flex items-center justify-center border-2 transition-transform cursor-pointer ${
            active ? 'border-slate-900 scale-110' : 'border-white hover:scale-105'
          }"
          style="background-color: ${c.hex}; box-shadow: inset 0 0 0 1px rgba(15,23,42,0.12);"
        ></button>
      `;
    }).join('');

    swatchesEl.querySelectorAll('[data-sym-color]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const hex = btn.getAttribute('data-sym-color');
        const sym = getSymbol(selectedId);
        if (!sym || !hex) return;
        const before = { ...sym };
        onCommitUpdate(sym.id, { color: hex }, before);
      });
    });
  }

  function sync() {
    if (!selectedId) {
      overlay.hidden = true;
      return;
    }
    const sym = getSymbol(selectedId);
    if (!sym) {
      selectedId = null;
      overlay.hidden = true;
      return;
    }
    overlay.hidden = false;

    // Position strictly in percentage of logical canvas (matches zoom & mobile automatically!)
    const leftPct = ((sym.x - sym.width / 2) / CANVAS_WIDTH) * 100;
    const topPct = ((sym.y - sym.height / 2) / CANVAS_HEIGHT) * 100;
    const widthPct = (sym.width / CANVAS_WIDTH) * 100;
    const heightPct = (sym.height / CANVAS_HEIGHT) * 100;

    box.style.left = `${leftPct}%`;
    box.style.top = `${topPct}%`;
    box.style.width = `${widthPct}%`;
    box.style.height = `${heightPct}%`;

    // Flip action bar below symbol if too close to top edge
    if (topPct < 10) {
      actionBar.style.bottom = 'auto';
      actionBar.style.top = 'calc(100% + 14px)';
    } else {
      actionBar.style.top = 'auto';
      actionBar.style.bottom = 'calc(100% + 14px)';
    }

    // Clamp action bar horizontally so it never clips off left or right screen edges on mobile
    if (leftPct < 22) {
      actionBar.style.left = '0';
      actionBar.style.right = 'auto';
      actionBar.style.transform = 'none';
    } else if (leftPct + widthPct > 78) {
      actionBar.style.left = 'auto';
      actionBar.style.right = '0';
      actionBar.style.transform = 'none';
    } else {
      actionBar.style.left = '50%';
      actionBar.style.right = 'auto';
      actionBar.style.transform = 'translateX(-50%)';
    }

    renderSwatches(sym.color);
  }

  function select(id) {
    selectedId = id || null;
    sync();
  }

  deleteBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!selectedId) return;
    const id = selectedId;
    selectedId = null;
    overlay.hidden = true;
    onDelete(id);
  });

  actionBar.addEventListener('pointerdown', (e) => e.stopPropagation());

  function beginDrag(e, mode, handleId = null) {
    const sym = getSymbol(selectedId);
    if (!sym) return;
    const pt = clientToLogical(e.clientX, e.clientY);
    if (!pt) return;

    e.preventDefault();
    e.stopPropagation();

    dragState = {
      pointerId: e.pointerId,
      mode,
      handleId,
      startPt: pt,
      before: { ...sym },
      changed: false,
    };

    try {
      box.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }
  }

  box.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    const handleBtn = e.target.closest('[data-handle]');
    if (handleBtn) {
      beginDrag(e, 'resize', handleBtn.getAttribute('data-handle'));
    } else if (e.target === box) {
      beginDrag(e, 'move');
    }
  });

  box.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    e.preventDefault();
    const pt = clientToLogical(e.clientX, e.clientY);
    if (!pt) return;

    const dx = pt.x - dragState.startPt.x;
    const dy = pt.y - dragState.startPt.y;
    const b = dragState.before;
    dragState.changed = true;

    if (dragState.mode === 'move') {
      const nextX = Math.max(b.width / 2, Math.min(CANVAS_WIDTH - b.width / 2, b.x + dx));
      const nextY = Math.max(b.height / 2, Math.min(CANVAS_HEIGHT - b.height / 2, b.y + dy));
      onLiveUpdate(b.id, { x: nextX, y: nextY });
    } else {
      let left = b.x - b.width / 2;
      let right = b.x + b.width / 2;
      let top = b.y - b.height / 2;
      let bottom = b.y + b.height / 2;
      const h = dragState.handleId;

      if (h.includes('e')) right += dx;
      if (h.includes('w')) left += dx;
      if (h.includes('s')) bottom += dy;
      if (h.includes('n')) top += dy;

      let w = Math.max(MIN_SYMBOL_SIZE, Math.min(MAX_SYMBOL_SIZE, right - left));
      let ht = Math.max(MIN_SYMBOL_SIZE, Math.min(MAX_SYMBOL_SIZE, bottom - top));

      if (h.includes('w')) left = right - w;
      if (h.includes('n')) top = bottom - ht;

      const cx = Math.max(w / 2, Math.min(CANVAS_WIDTH - w / 2, left + w / 2));
      const cy = Math.max(ht / 2, Math.min(CANVAS_HEIGHT - ht / 2, top + ht / 2));
      onLiveUpdate(b.id, { x: cx, y: cy, width: w, height: ht });
    }
    sync();
  });

  function endDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    try {
      box.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const sym = getSymbol(dragState.before.id);
    if (dragState.changed && sym) {
      onCommitUpdate(
        sym.id,
        { x: sym.x, y: sym.y, width: sym.width, height: sym.height },
        dragState.before
      );
    }
    dragState = null;
  }

  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);

  return {
    select,
    getSelectedId: () => selectedId,
    sync,
    isDragging: () => Boolean(dragState),
  };
}
