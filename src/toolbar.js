import { PEN_PRESETS, MAIN_COLORS, EXTRA_COLORS } from '../shared/boardLogic.js';

const ICONS = {
  pen: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>`,
  chevron: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
  eraser: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>`,
  undo: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
  redo: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/></svg>`,
  clear: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m14.5 12.5-5 5"/><path d="m9.5 12.5 5 5"/></svg>`,
  check: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
};

/**
 * Create the mobile-first single-row top toolbar with:
 * Pens (1 button -> popover), Colors (1 button -> popover), Eraser, Undo, Redo.
 */
export function createToolbar(container, callbacks) {
  let state = {
    tool: 'pen',
    penId: 'pen',
    color: '#111827',
    canUndo: false,
    canRedo: false,
    canClear: false,
    onlineCount: 0,
    openPopover: null, // 'pens' | 'colors' | null
  };

  container.innerHTML = `
    <header class="relative z-30 shrink-0 w-full bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div class="w-full max-w-[1260px] mx-auto px-2.5 sm:px-5 h-[60px] flex items-center justify-between gap-2">
        <div class="hidden md:flex items-center shrink-0">
          <span class="text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap">LikeCanvas</span>
        </div>

        <nav aria-label="Drawing tools" class="flex items-center justify-center flex-1 md:flex-none gap-1.5 sm:gap-2">
          <!-- Pens button + popover -->
          <div class="relative" data-popover-root="pens">
            <button
              type="button"
              id="btn-pens"
              aria-label="Pen styles"
              aria-haspopup="true"
              aria-expanded="false"
              class="min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
            >
              ${ICONS.pen}
              <span class="hidden sm:inline">Pens</span>
              <span class="opacity-65">${ICONS.chevron}</span>
            </button>
            <div
              id="popover-pens"
              role="menu"
              aria-label="Choose a pen"
              hidden
              class="popover-panel absolute left-0 top-[calc(100%+8px)] w-56 bg-white border border-slate-200 rounded-2xl shadow-lg shadow-slate-900/10 p-2 z-50"
            ></div>
          </div>

          <!-- Colors button + popover -->
          <div class="relative" data-popover-root="colors">
            <button
              type="button"
              id="btn-colors"
              aria-label="Ink colors"
              aria-haspopup="true"
              aria-expanded="false"
              class="min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
            >
              <span id="color-swatch-preview" class="w-5 h-5 rounded-full border border-slate-300/80 shadow-inner shrink-0"></span>
              <span class="hidden sm:inline">Color</span>
              <span class="opacity-65">${ICONS.chevron}</span>
            </button>
            <div
              id="popover-colors"
              role="menu"
              aria-label="Choose a color"
              hidden
              class="popover-panel absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 top-[calc(100%+8px)] w-56 bg-white border border-slate-200 rounded-2xl shadow-lg shadow-slate-900/10 p-3 z-50"
            ></div>
          </div>

          <!-- Eraser button -->
          <button
            type="button"
            id="btn-eraser"
            aria-label="Eraser"
            aria-pressed="false"
            class="min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
          >
            ${ICONS.eraser}
            <span class="hidden sm:inline">Eraser</span>
          </button>

          <span class="w-px h-6 bg-slate-200 mx-0.5 sm:mx-1 shrink-0" aria-hidden="true"></span>

          <!-- Undo button -->
          <button
            type="button"
            id="btn-undo"
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            disabled
            class="min-h-[44px] min-w-[44px] px-2 sm:px-3 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
          >
            ${ICONS.undo}
            <span class="hidden lg:inline">Undo</span>
          </button>

          <!-- Redo button -->
          <button
            type="button"
            id="btn-redo"
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            disabled
            class="min-h-[44px] min-w-[44px] px-2 sm:px-3 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
          >
            ${ICONS.redo}
            <span class="hidden lg:inline">Redo</span>
          </button>

          <!-- Clear page button (undoable) -->
          <button
            type="button"
            id="btn-clear"
            aria-label="Clear page"
            title="Clear entire page (Undo restores)"
            disabled
            class="min-h-[44px] min-w-[44px] px-2 sm:px-3 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-1"
          >
            ${ICONS.clear}
            <span class="hidden lg:inline">Clear page</span>
          </button>
        </nav>

        <div class="hidden md:flex items-center shrink-0 min-w-[76px] justify-end">
          <span id="online-count" class="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap"></span>
        </div>
      </div>
    </header>
  `;

  const btnPens = container.querySelector('#btn-pens');
  const popoverPens = container.querySelector('#popover-pens');
  const btnColors = container.querySelector('#btn-colors');
  const colorPreview = container.querySelector('#color-swatch-preview');
  const popoverColors = container.querySelector('#popover-colors');
  const btnEraser = container.querySelector('#btn-eraser');
  const btnUndo = container.querySelector('#btn-undo');
  const btnRedo = container.querySelector('#btn-redo');
  const btnClear = container.querySelector('#btn-clear');
  const onlineCountEl = container.querySelector('#online-count');

  function renderPopovers() {
    // Pen styles popover
    popoverPens.innerHTML = PEN_PRESETS.map((preset) => {
      const active = state.tool === 'pen' && state.penId === preset.id;
      const lineOpacity = typeof preset.opacity === 'number' ? preset.opacity : 1;
      const previewColor = state.color || '#111827';
      return `
        <button
          type="button"
          role="menuitemradio"
          aria-checked="${active}"
          data-pen-id="${preset.id}"
          class="w-full min-h-[46px] px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
            active ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
          }"
        >
          <div class="flex flex-col min-w-0">
            <span class="text-sm font-medium leading-tight">${preset.label}</span>
            <span class="text-xs text-slate-500 leading-tight mt-0.5">${preset.description}</span>
          </div>
          <span class="shrink-0 w-10 h-5 flex items-center justify-center" aria-hidden="true">
            <span
              class="block w-8 rounded-full"
              style="height: ${preset.previewWidth}px; background-color: ${previewColor}; opacity: ${lineOpacity};"
            ></span>
          </span>
        </button>
      `;
    }).join('');

    popoverPens.querySelectorAll('[data-pen-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const penId = btn.getAttribute('data-pen-id');
        state.penId = penId;
        state.tool = 'pen';
        state.openPopover = null;
        callbacks.onSelectPen(penId);
        render();
      });
    });

    // Colors popover (Black, Red, Blue prominently featured as main colors)
    const mainHtml = MAIN_COLORS.map((c) => {
      const active = state.color.toUpperCase() === c.hex.toUpperCase();
      return `
        <button
          type="button"
          role="menuitemradio"
          aria-checked="${active}"
          aria-label="${c.label}"
          data-color-hex="${c.hex}"
          class="flex-1 min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
            active ? 'border-slate-900 bg-slate-50' : 'border-transparent hover:bg-slate-50'
          }"
        >
          <span
            class="w-7 h-7 rounded-full flex items-center justify-center text-white shadow-sm"
            style="background-color: ${c.hex};"
          >
            ${active ? ICONS.check : ''}
          </span>
          <span class="text-xs font-medium text-slate-700">${c.label}</span>
        </button>
      `;
    }).join('');

    const extraHtml = EXTRA_COLORS.map((c) => {
      const active = state.color.toUpperCase() === c.hex.toUpperCase();
      return `
        <button
          type="button"
          role="menuitemradio"
          aria-checked="${active}"
          aria-label="${c.label}"
          data-color-hex="${c.hex}"
          class="min-h-[40px] px-2.5 rounded-xl flex items-center justify-center gap-2 border text-xs font-medium text-slate-700 transition-colors cursor-pointer flex-1 ${
            active ? 'border-slate-900 bg-slate-50' : 'border-slate-200/80 hover:bg-slate-50'
          }"
        >
          <span class="w-4 h-4 rounded-full shrink-0" style="background-color: ${c.hex};"></span>
          <span>${c.label}</span>
        </button>
      `;
    }).join('');

    popoverColors.innerHTML = `
      <div class="text-xs font-medium text-slate-500 mb-2 px-0.5">Main colors</div>
      <div class="flex items-stretch gap-1.5">${mainHtml}</div>
      <div class="h-px bg-slate-100 my-2.5"></div>
      <div class="flex items-center gap-1.5">${extraHtml}</div>
    `;

    popoverColors.querySelectorAll('[data-color-hex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.getAttribute('data-color-hex');
        state.color = hex;
        state.tool = 'pen';
        state.openPopover = null;
        callbacks.onSelectColor(hex);
        render();
      });
    });
  }

  function render() {
    const isPen = state.tool === 'pen';
    const isEraser = state.tool === 'eraser';

    btnPens.className = `min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
      isPen
        ? 'bg-slate-900 text-white hover:bg-slate-800'
        : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
    }`;

    btnEraser.className = `min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
      isEraser
        ? 'bg-slate-900 text-white hover:bg-slate-800'
        : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
    }`;
    btnEraser.setAttribute('aria-pressed', String(isEraser));

    colorPreview.style.backgroundColor = state.color;

    btnPens.setAttribute('aria-expanded', String(state.openPopover === 'pens'));
    btnColors.setAttribute('aria-expanded', String(state.openPopover === 'colors'));

    popoverPens.hidden = state.openPopover !== 'pens';
    popoverColors.hidden = state.openPopover !== 'colors';

    btnUndo.disabled = !state.canUndo;
    btnRedo.disabled = !state.canRedo;
    btnClear.disabled = !state.canClear;

    onlineCountEl.textContent = state.onlineCount > 0 ? `${state.onlineCount} online` : '';

    if (state.openPopover) {
      renderPopovers();
    }
  }

  btnPens.addEventListener('click', (e) => {
    e.stopPropagation();
    state.openPopover = state.openPopover === 'pens' ? null : 'pens';
    render();
  });

  btnColors.addEventListener('click', (e) => {
    e.stopPropagation();
    state.openPopover = state.openPopover === 'colors' ? null : 'colors';
    render();
  });

  btnEraser.addEventListener('click', () => {
    state.openPopover = null;
    state.tool = state.tool === 'eraser' ? 'pen' : 'eraser';
    callbacks.onSelectTool(state.tool);
    render();
  });

  btnUndo.addEventListener('click', () => {
    state.openPopover = null;
    callbacks.onUndo();
    render();
  });

  btnRedo.addEventListener('click', () => {
    state.openPopover = null;
    callbacks.onRedo();
    render();
  });

  btnClear.addEventListener('click', () => {
    state.openPopover = null;
    if (typeof callbacks.onClear === 'function') callbacks.onClear();
    render();
  });

  // Close popovers on outside click or Escape key
  const handleOutsideClick = (e) => {
    if (!state.openPopover) return;
    if (!container.contains(e.target)) {
      state.openPopover = null;
      render();
    }
  };
  const handleKeyDown = (e) => {
    if (e.key === 'Escape' && state.openPopover) {
      state.openPopover = null;
      render();
    }
  };
  document.addEventListener('pointerdown', handleOutsideClick);
  document.addEventListener('keydown', handleKeyDown);

  render();

  return {
    update(patch) {
      Object.assign(state, patch);
      render();
    },
    closePopovers() {
      if (state.openPopover) {
        state.openPopover = null;
        render();
      }
    },
    destroy() {
      document.removeEventListener('pointerdown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    },
  };
}
