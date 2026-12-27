import { normalizeName, normalizeRoomCode, MAX_NAME_LENGTH } from '../shared/boardLogic.js';

function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  } catch {
    // Ignore clipboard fallback failure
  }
}

/**
 * First-screen join modal supporting:
 * - Main app URL (no room code): enter name, type a 5-digit code to join, or Create link & collaborate
 * - Shared link (?room=12345): enter name with the room code grayed out / locked behind it
 * - After clicking Create link & collaborate: shows the unique copyable link + 5-digit code before entering
 */
export function createJoinModal(parent, { initialName = '', initialRoomCode = null, onJoin } = {}) {
  let lockedRoomCode = initialRoomCode || null;
  let pendingCreatedRoom = null;
  let pendingName = initialName || '';

  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'join-title');
  overlay.className =
    'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-[3px]';

  function buildShareUrl(code) {
    return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
  }

  function renderJoinView() {
    const isLocked = Boolean(lockedRoomCode);
    overlay.innerHTML = `
      <div class="w-full max-w-[400px] bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 p-6 sm:p-7">
        <h1 id="join-title" class="text-2xl font-bold tracking-tight text-slate-900">
          LikeCanvas
        </h1>
        <p class="mt-1.5 text-sm text-slate-600">
          ${isLocked
            ? 'Enter your name to join this live collaboration room.'
            : 'Enter your name, join with a 5-digit code, or create a new room link.'}
        </p>

        <form id="join-form" class="mt-5 space-y-4" novalidate>
          <div>
            <label for="user-name-input" class="block text-sm font-medium text-slate-800 mb-1.5">
              Your name
            </label>
            <input
              id="user-name-input"
              name="name"
              type="text"
              maxlength="${MAX_NAME_LENGTH}"
              autocomplete="nickname"
              placeholder="e.g. Maya"
              class="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 text-[15px] focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 transition-shadow"
              required
            />
          </div>

          <div>
            <div class="flex items-center justify-between mb-1.5">
              <label for="room-code-input" class="block text-sm font-medium text-slate-800">
                Room code
              </label>
              ${isLocked ? `<span class="text-[11px] font-medium text-slate-400">From invite link</span>` : `<span class="text-[11px] font-medium text-slate-400">5 digits</span>`}
            </div>
            <input
              id="room-code-input"
              name="roomCode"
              type="text"
              inputmode="numeric"
              maxlength="5"
              autocomplete="off"
              placeholder="e.g. 48291"
              ${isLocked ? 'readonly disabled' : ''}
              class="w-full h-11 px-3.5 rounded-xl border text-[16px] font-semibold tracking-[0.22em] tabular-nums transition-shadow ${
                isLocked
                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed select-none'
                  : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900'
              }"
            />
          </div>

          <p id="join-error" class="text-xs font-medium text-red-600 min-h-[16px]" role="alert" hidden></p>

          <button
            type="submit"
            id="btn-join"
            class="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-[15px] font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
          >
            ${isLocked ? 'Join room' : 'Join with code'}
          </button>

          ${isLocked
            ? `<button
                type="button"
                id="btn-switch-own"
                class="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 underline underline-offset-2 cursor-pointer pt-0.5"
              >
                Or enter another code / create my own link
              </button>`
            : `<div class="flex items-center gap-3 py-0.5" aria-hidden="true">
                <span class="h-px flex-1 bg-slate-200"></span>
                <span class="text-xs font-medium text-slate-400">or</span>
                <span class="h-px flex-1 bg-slate-200"></span>
              </div>
              <button
                type="button"
                id="btn-create-room"
                data-testid="btn-create-room"
                class="w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white text-[15px] font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
              >
                Create link &amp; collaborate
              </button>`
          }
        </form>

        <p class="mt-5 text-center text-[11px] font-medium text-slate-400 tracking-wide">
          Product of Relay Programming Company
        </p>
      </div>
    `;

    const form = overlay.querySelector('#join-form');
    const nameInput = overlay.querySelector('#user-name-input');
    const codeInput = overlay.querySelector('#room-code-input');
    const errorEl = overlay.querySelector('#join-error');
    const createBtn = overlay.querySelector('#btn-create-room');
    const switchBtn = overlay.querySelector('#btn-switch-own');

    nameInput.value = pendingName;
    if (isLocked) {
      codeInput.value = lockedRoomCode;
    }

    function showErr(msg, targetInput = null) {
      errorEl.textContent = msg;
      errorEl.hidden = false;
      if (targetInput) {
        targetInput.classList.remove('border-slate-300');
        targetInput.classList.add('border-red-500');
        targetInput.focus();
      }
    }

    function clearErr() {
      if (!errorEl.hidden) {
        errorEl.hidden = true;
        errorEl.textContent = '';
      }
      nameInput.classList.remove('border-red-500');
      nameInput.classList.add('border-slate-300');
      if (!isLocked) {
        codeInput.classList.remove('border-red-500');
        codeInput.classList.add('border-slate-300');
      }
    }

    requestAnimationFrame(() => {
      if (!nameInput.value.trim()) {
        nameInput.focus();
      } else if (!isLocked) {
        codeInput.focus();
      } else {
        overlay.querySelector('#btn-join').focus();
      }
    });

    nameInput.addEventListener('input', () => {
      pendingName = nameInput.value;
      clearErr();
    });

    if (!isLocked) {
      codeInput.addEventListener('input', () => {
        const digits = codeInput.value.replace(/\D/g, '').slice(0, 5);
        if (codeInput.value !== digits) codeInput.value = digits;
        clearErr();
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameCheck = normalizeName(nameInput.value);
      if (!nameCheck.ok) {
        showErr(nameCheck.error, nameInput);
        return;
      }
      const codeCheck = normalizeRoomCode(isLocked ? lockedRoomCode : codeInput.value);
      if (!codeCheck.ok) {
        showErr(codeCheck.error, isLocked ? null : codeInput);
        return;
      }
      if (typeof onJoin === 'function') {
        onJoin(nameCheck.name, codeCheck.code);
      }
    });

    if (switchBtn) {
      switchBtn.addEventListener('click', () => {
        pendingName = nameInput.value;
        lockedRoomCode = null;
        renderJoinView();
      });
    }

    if (createBtn) {
      createBtn.addEventListener('click', async () => {
        const nameCheck = normalizeName(nameInput.value);
        if (!nameCheck.ok) {
          showErr(nameCheck.error, nameInput);
          return;
        }
        pendingName = nameCheck.name;
        createBtn.disabled = true;
        createBtn.textContent = 'Creating room…';
        try {
          const resp = await fetch('/api/rooms', { method: 'POST' });
          const data = await resp.json();
          if (!resp.ok || !data || !data.ok || !data.code) {
            throw new Error('Could not create room.');
          }
          pendingCreatedRoom = data.code;
          renderShareView();
        } catch {
          createBtn.disabled = false;
          createBtn.textContent = 'Create link & collaborate';
          showErr('Could not create a room right now. Please try again.');
        }
      });
    }
  }

  function renderShareView() {
    const code = pendingCreatedRoom;
    const shareUrl = buildShareUrl(code);
    const spacedCode = code.split('').join(' ');

    overlay.innerHTML = `
      <div class="w-full max-w-[410px] bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 p-6 sm:p-7">
        <h1 id="join-title" class="text-xl font-bold tracking-tight text-slate-900">
          Your room is ready
        </h1>
        <p class="mt-1 text-sm text-slate-600">
          Share the link or the 5-digit code below so others can join you live.
        </p>

        <div class="mt-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
          <div>
            <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">5-digit code</p>
            <p id="created-room-code" data-testid="created-room-code" class="mt-0.5 text-2xl font-bold tracking-[0.2em] text-slate-900 tabular-nums">${spacedCode}</p>
          </div>
          <button
            type="button"
            id="btn-copy-code"
            class="px-3 h-9 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer transition-colors"
          >
            Copy code
          </button>
        </div>

        <div class="mt-3">
          <label for="created-room-link" class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
            Shareable link
          </label>
          <div class="flex items-center gap-2">
            <input
              id="created-room-link"
              data-testid="created-room-link"
              type="text"
              readonly
              value="${shareUrl}"
              class="flex-1 min-w-0 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 select-all"
            />
            <button
              type="button"
              id="btn-copy-link"
              data-testid="btn-copy-link"
              class="px-3.5 h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              Copy link
            </button>
          </div>
        </div>

        <button
          type="button"
          id="btn-open-created-room"
          data-testid="btn-open-created-room"
          class="mt-5 w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white text-[15px] font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
        >
          Open board
        </button>

        <button
          type="button"
          id="btn-back-to-join"
          class="mt-2.5 w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          Back
        </button>

        <p class="mt-4 text-center text-[11px] font-medium text-slate-400 tracking-wide">
          Product of Relay Programming Company
        </p>
      </div>
    `;

    const copyCodeBtn = overlay.querySelector('#btn-copy-code');
    const copyLinkBtn = overlay.querySelector('#btn-copy-link');
    const openBtn = overlay.querySelector('#btn-open-created-room');
    const backBtn = overlay.querySelector('#btn-back-to-join');

    copyCodeBtn.addEventListener('click', () => {
      copyText(code).then(() => {
        copyCodeBtn.textContent = 'Copied!';
        setTimeout(() => { copyCodeBtn.textContent = 'Copy code'; }, 1500);
      });
    });

    copyLinkBtn.addEventListener('click', () => {
      copyText(shareUrl).then(() => {
        copyLinkBtn.textContent = 'Copied!';
        setTimeout(() => { copyLinkBtn.textContent = 'Copy link'; }, 1500);
      });
    });

    openBtn.addEventListener('click', () => {
      if (typeof onJoin === 'function') {
        onJoin(pendingName, code);
      }
    });

    backBtn.addEventListener('click', () => {
      pendingCreatedRoom = null;
      renderJoinView();
    });

    requestAnimationFrame(() => openBtn.focus());
  }

  parent.appendChild(overlay);
  renderJoinView();

  return {
    showError(message) {
      const errorEl = overlay.querySelector('#join-error');
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
    },
    close() {
      overlay.remove();
    },
  };
}
