import {
  CUSTOM_SYMBOLS,
  DEFAULT_SYMBOL_COLOR,
  renderSymbolSvg,
} from '../shared/symbolsDef.js';

export { CUSTOM_SYMBOLS };

const ICONS = {
  grid: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`,
  close: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
};

/**
 * Create the responsive symbols container populated with the user's exact
 * electronic component symbols rendered in default cyan+blue (#0284C7):
 * - Mobile portrait: compact horizontal strip right above the canvas
 * - Mobile landscape: hidden right-side slide drawer opened by the Symbols button
 * - Desktop / laptop: persistent panel on the right side while canvas sits on left
 */
export function createSymbolsPanel(panelEl, toggleBtnEl, backdropEl, { onSelectSymbol } = {}) {
  let drawerOpen = false;

  panelEl.setAttribute('aria-label', 'Electrical symbols');
  panelEl.dataset.open = 'false';

  panelEl.innerHTML = `
    <div class="symbols-panel-header flex items-center justify-between gap-2 px-3 py-1.5 lg:py-2.5 border-b border-slate-100 shrink-0">
      <div class="flex items-center gap-1.5 text-slate-900">
        ${ICONS.grid}
        <h2 class="text-xs font-semibold tracking-tight whitespace-nowrap">Symbols</h2>
      </div>
      <span class="text-[10px] font-medium text-slate-400 hidden lg:inline whitespace-nowrap">Tap or drag</span>
      <button
        type="button"
        id="btn-symbols-close"
        aria-label="Close symbols panel"
        class="symbols-close-btn min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
      >
        ${ICONS.close}
      </button>
    </div>

    <div class="symbols-panel-body flex-1 min-h-0 min-w-0 overflow-auto px-2 py-1.5 lg:p-2.5">
      <div id="symbols-list" class="symbols-list flex lg:grid lg:grid-cols-2 gap-1.5 lg:gap-2"></div>
    </div>
    <div id="symbols-scrollbar-track" class="symbols-scrollbar-track" aria-hidden="true" hidden>
      <div id="symbols-scrollbar-thumb" class="symbols-scrollbar-thumb"></div>
    </div>
  `;

  const bodyEl = panelEl.querySelector('.symbols-panel-body');
  const scrollTrackEl = panelEl.querySelector('#symbols-scrollbar-track');
  const scrollThumbEl = panelEl.querySelector('#symbols-scrollbar-thumb');
  const listEl = panelEl.querySelector('#symbols-list');
  for (const sym of CUSTOM_SYMBOLS) {
    const item = document.createElement('button');
    item.type = 'button';
    item.draggable = true;
    item.dataset.symbolId = sym.id;
    item.setAttribute('aria-label', `Add ${sym.label}`);
    item.title = `Tap or drag ${sym.label}`;
    item.className =
      'symbol-tile shrink-0 w-[68px] h-[60px] lg:w-auto lg:h-[82px] rounded-xl bg-white border border-slate-200 hover:border-sky-500 hover:bg-sky-50/40 active:scale-[0.97] flex flex-col items-center justify-center gap-0.5 lg:gap-1 px-1.5 py-1 cursor-grab active:cursor-grabbing transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600';

    item.innerHTML = `
      <span class="w-full flex-1 min-h-0 flex items-center justify-center px-0.5">
        ${renderSymbolSvg(sym, DEFAULT_SYMBOL_COLOR, 2.5)}
      </span>
      <span class="symbol-tile-label text-[10px] font-medium text-slate-700 leading-none truncate max-w-full whitespace-nowrap pb-0.5">${sym.label}</span>
    `;

    item.addEventListener('dragstart', (e) => {
      if (e.dataTransfer) {
        e.dataTransfer.setData('text/plain', sym.id);
        e.dataTransfer.effectAllowed = 'copy';
      }
    });

    item.addEventListener('click', () => {
      if (typeof onSelectSymbol === 'function') {
        onSelectSymbol(sym);
      }
      setDrawerOpen(false);
    });

    listEl.appendChild(item);
  }

  function syncScrollbarIndicator() {
    if (!bodyEl || !scrollTrackEl || !scrollThumbEl) return;
    const isHorizontal = bodyEl.scrollWidth > bodyEl.clientWidth + 2;
    const isVertical = bodyEl.scrollHeight > bodyEl.clientHeight + 2;
    if (!isHorizontal && !isVertical) {
      scrollTrackEl.hidden = true;
      return;
    }
    scrollTrackEl.hidden = false;
    if (isHorizontal) {
      scrollTrackEl.dataset.axis = 'x';
      const trackW = scrollTrackEl.clientWidth;
      const thumbW = 36;
      const maxScroll = Math.max(1, bodyEl.scrollWidth - bodyEl.clientWidth);
      const ratio = Math.max(0, Math.min(1, bodyEl.scrollLeft / maxScroll));
      const travel = Math.max(0, trackW - thumbW);
      scrollThumbEl.style.transform = `translate3d(${Math.round(ratio * travel)}px, 0, 0)`;
    } else {
      scrollTrackEl.dataset.axis = 'y';
      const trackH = scrollTrackEl.clientHeight;
      const thumbH = 36;
      const maxScroll = Math.max(1, bodyEl.scrollHeight - bodyEl.clientHeight);
      const ratio = Math.max(0, Math.min(1, bodyEl.scrollTop / maxScroll));
      const travel = Math.max(0, trackH - thumbH);
      scrollThumbEl.style.transform = `translate3d(0, ${Math.round(ratio * travel)}px, 0)`;
    }
  }

  bodyEl.addEventListener('scroll', syncScrollbarIndicator, { passive: true });
  window.addEventListener('resize', syncScrollbarIndicator, { passive: true });
  requestAnimationFrame(syncScrollbarIndicator);

  const closeBtn = panelEl.querySelector('#btn-symbols-close');

  function setDrawerOpen(open) {
    drawerOpen = Boolean(open);
    panelEl.dataset.open = String(drawerOpen);
    if (toggleBtnEl) {
      toggleBtnEl.setAttribute('aria-expanded', String(drawerOpen));
    }
    if (backdropEl) {
      backdropEl.dataset.open = String(drawerOpen);
    }
    if (drawerOpen) {
      requestAnimationFrame(syncScrollbarIndicator);
    }
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => setDrawerOpen(false));
  }

  if (toggleBtnEl) {
    toggleBtnEl.innerHTML = `${ICONS.grid}<span>Symbols</span>`;
    toggleBtnEl.addEventListener('click', () => setDrawerOpen(!drawerOpen));
  }

  if (backdropEl) {
    backdropEl.addEventListener('click', () => setDrawerOpen(false));
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && drawerOpen) {
      setDrawerOpen(false);
    }
  };
  document.addEventListener('keydown', onKeyDown);

  return {
    setDrawerOpen,
    syncScrollbar: syncScrollbarIndicator,
    destroy() {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', syncScrollbarIndicator);
    },
  };
}
