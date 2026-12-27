import { CANVAS_WIDTH, CANVAS_HEIGHT, MIN_SYMBOL_SIZE, MAX_SYMBOL_SIZE } from '../shared/boardLogic.js';
import {
  SYMBOL_COLOR_CHOICES,
  DEFAULT_SYMBOL_COLOR,
  SYMBOL_MAP,
  clampMarkerOffset,
  getSymbolMarkerGeometry,
  normalizeSymbolRotation,
} from '../shared/symbolsDef.js';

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
    ></div>
    <!-- Floating color + rotate + delete bar: wraps and clamps strictly inside the viewport -->
    <div
      id="symbol-action-bar"
      data-testid="symbol-action-bar"
      hidden
      class="pointer-events-auto fixed z-50 flex flex-wrap items-center justify-center gap-1 px-2 py-1.5 rounded-2xl bg-white/98 backdrop-blur-md border border-slate-200 shadow-lg shadow-slate-900/12 max-w-[calc(100vw-16px)]"
    >
      <div id="symbol-color-swatches" class="flex flex-wrap items-center justify-center gap-1"></div>
      <span class="w-px h-4 bg-slate-200 mx-0.5 hidden sm:block" aria-hidden="true"></span>
      <div class="flex items-center gap-1">
        <button
          type="button"
          id="btn-symbol-rotate"
          data-testid="btn-symbol-rotate"
          aria-label="Rotate symbol 90 degrees"
          title="Rotate 90°"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 hover:text-sky-700 hover:bg-sky-50 transition-colors cursor-pointer"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
            <path d="M21 3v5h-5"/>
          </svg>
        </button>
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
  const rotateBtn = overlay.querySelector('#btn-symbol-rotate');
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

  // Minimal sleek slider knob for Connected dot / Jump over bump (shown only when selected symbol supports it)
  const markerHandle = document.createElement('button');
  markerHandle.type = 'button';
  markerHandle.dataset.markerHandle = 'true';
  markerHandle.hidden = true;
  markerHandle.setAttribute('aria-label', 'Slide marker position');
  markerHandle.title = 'Drag left or right to slide position';
  markerHandle.className =
    'absolute w-3.5 h-3.5 rounded-full bg-white border-[2px] border-sky-600 shadow-[0_1px_5px_rgba(2,132,199,0.35),0_0_0_2px_rgba(255,255,255,0.9)] touch-none p-0 z-10 cursor-ew-resize after:content-[\'\'] after:absolute after:-inset-2.5';
  markerHandle.style.transform = 'translate(-50%, -50%)';
  box.appendChild(markerHandle);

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

  function positionActionBar() {
    if (!selectedId || overlay.hidden) {
      actionBar.hidden = true;
      return;
    }
    actionBar.hidden = false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;
    const gap = 12;
    const boxRect = box.getBoundingClientRect();

    // Wrap neatly into a compact 2-line pill near viewport edges on mobile so options stay close and never clip
    const nearEdge = boxRect.left < 56 || vw - boxRect.right < 56;
    const maxW =
      vw < 640 && nearEdge
        ? Math.min(vw - pad * 2, 192)
        : Math.max(132, vw - pad * 2);
    actionBar.style.maxWidth = `${Math.round(maxW)}px`;

    const barW = actionBar.offsetWidth || Math.min(260, vw - pad * 2);
    const barH = actionBar.offsetHeight || 42;

    const centeredX = boxRect.left + boxRect.width / 2 - barW / 2;
    const leftPx = Math.max(pad, Math.min(vw - barW - pad, centeredX));

    let topPx = boxRect.top - barH - gap;
    if (topPx < pad) {
      topPx = boxRect.bottom + gap;
    }
    topPx = Math.max(pad, Math.min(vh - barH - pad, topPx));

    actionBar.style.left = `${Math.round(leftPx)}px`;
    actionBar.style.top = `${Math.round(topPx)}px`;
    actionBar.style.right = 'auto';
    actionBar.style.bottom = 'auto';
    actionBar.style.transform = 'none';
  }

  function sync() {
    if (!selectedId) {
      overlay.hidden = true;
      actionBar.hidden = true;
      return;
    }
    const sym = getSymbol(selectedId);
    if (!sym) {
      selectedId = null;
      overlay.hidden = true;
      actionBar.hidden = true;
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

    const def = SYMBOL_MAP.get(sym.symbolId);
    const geo = def ? getSymbolMarkerGeometry(def, sym.markerOffset) : null;
    if (geo && def) {
      const rot = normalizeSymbolRotation(sym.rotation);
      const u = geo.handleX / def.vw - 0.5;
      const v = geo.handleY / def.vh - 0.5;
      let rx = u;
      let ry = v;
      if (rot === 90) {
        rx = -v;
        ry = u;
      } else if (rot === 180) {
        rx = -u;
        ry = -v;
      } else if (rot === 270) {
        rx = v;
        ry = -u;
      }
      markerHandle.hidden = false;
      markerHandle.setAttribute('aria-label', `Slide ${def.markerLabel || 'marker'} position`);
      markerHandle.title =
        rot === 90 || rot === 270
          ? `Drag up or down to slide ${def.markerLabel || 'marker'}`
          : `Drag left or right to slide ${def.markerLabel || 'marker'}`;
      markerHandle.style.left = `${(0.5 + rx) * 100}%`;
      markerHandle.style.top = `${(0.5 + ry) * 100}%`;
      markerHandle.style.cursor = rot === 90 || rot === 270 ? 'ns-resize' : 'ew-resize';
    } else {
      markerHandle.hidden = true;
    }

    renderSwatches(sym.color);
    positionActionBar();
  }

  function select(id) {
    selectedId = id || null;
    sync();
  }

  rotateBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  rotateBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const sym = getSymbol(selectedId);
    if (!sym) return;
    const before = { ...sym };
    const nextRotation = (normalizeSymbolRotation(sym.rotation) + 90) % 360;
    const nextW = sym.height;
    const nextH = sym.width;
    const nextX = Math.max(nextW / 2, Math.min(CANVAS_WIDTH - nextW / 2, sym.x));
    const nextY = Math.max(nextH / 2, Math.min(CANVAS_HEIGHT - nextH / 2, sym.y));
    onCommitUpdate(
      sym.id,
      { x: nextX, y: nextY, width: nextW, height: nextH, rotation: nextRotation },
      before
    );
  });

  deleteBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!selectedId) return;
    const id = selectedId;
    selectedId = null;
    overlay.hidden = true;
    actionBar.hidden = true;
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
    const markerBtn = e.target.closest('[data-marker-handle]');
    if (markerBtn) {
      beginDrag(e, 'marker');
      return;
    }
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

    if (dragState.mode === 'marker') {
      const def = SYMBOL_MAP.get(b.symbolId);
      if (!def || !def.hasMovableMarker) return;
      const rot = normalizeSymbolRotation(b.rotation);
      let rawOffset = 0.5;
      if (rot === 90) {
        const wireStartY = b.y - b.height / 2 + (4 / def.vw) * b.height;
        const wireSpanY = Math.max(1, ((def.vw - 8) / def.vw) * b.height);
        rawOffset = (pt.y - wireStartY) / wireSpanY;
      } else if (rot === 180) {
        const wireRightX = b.x + b.width / 2 - (4 / def.vw) * b.width;
        const wireSpanX = Math.max(1, ((def.vw - 8) / def.vw) * b.width);
        rawOffset = (wireRightX - pt.x) / wireSpanX;
      } else if (rot === 270) {
        const wireBottomY = b.y + b.height / 2 - (4 / def.vw) * b.height;
        const wireSpanY = Math.max(1, ((def.vw - 8) / def.vw) * b.height);
        rawOffset = (wireBottomY - pt.y) / wireSpanY;
      } else {
        const wireStartX = b.x - b.width / 2 + (4 / def.vw) * b.width;
        const wireSpanX = Math.max(1, ((def.vw - 8) / def.vw) * b.width);
        rawOffset = (pt.x - wireStartX) / wireSpanX;
      }
      const nextOffset = clampMarkerOffset(def, rawOffset);
      onLiveUpdate(b.id, { markerOffset: nextOffset });
    } else if (dragState.mode === 'move') {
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
      if (dragState.mode === 'marker') {
        onCommitUpdate(sym.id, { markerOffset: sym.markerOffset }, dragState.before);
      } else {
        onCommitUpdate(
          sym.id,
          { x: sym.x, y: sym.y, width: sym.width, height: sym.height },
          dragState.before
        );
      }
    }
    dragState = null;
  }

  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);

  document.addEventListener('pointerdown', (e) => {
    if (!selectedId || dragState) return;
    if (overlay.contains(e.target) || actionBar.contains(e.target)) return;
    select(null);
  });

  return {
    select,
    getSelectedId: () => selectedId,
    sync,
    isDragging: () => Boolean(dragState),
  };
}
