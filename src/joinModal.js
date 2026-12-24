import { normalizeName, MAX_NAME_LENGTH } from '../shared/boardLogic.js';

/**
 * Clean light-mode join modal that only asks for the user's name.
 */
export function createJoinModal(parent, onJoin) {
  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'join-title');
  overlay.className =
    'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/20 backdrop-blur-[3px]';

  overlay.innerHTML = `
    <div class="w-full max-w-[380px] bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 p-6 sm:p-7">
      <h1 id="join-title" class="text-2xl font-bold tracking-tight text-slate-900">
        LikeCanvas
      </h1>
      <p class="mt-1.5 text-sm text-slate-600">
        Enter your name to join the shared board and draw together live.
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
            class="w-full h-12 px-3.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 text-[15px] focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 transition-shadow"
            required
          />
          <p id="join-error" class="mt-1.5 text-xs font-medium text-red-600 min-h-[16px]" role="alert" hidden></p>
        </div>

        <button
          type="submit"
          id="btn-join"
          class="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-[15px] font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          Join board
        </button>
      </form>
      <p class="mt-5 text-center text-[11px] font-medium text-slate-400 tracking-wide">
        Product of Relay Programming Company
      </p>
    </div>
  `;

  parent.appendChild(overlay);

  const form = overlay.querySelector('#join-form');
  const input = overlay.querySelector('#user-name-input');
  const errorEl = overlay.querySelector('#join-error');

  // Autofocus name input for fast entry
  requestAnimationFrame(() => input.focus());

  input.addEventListener('input', () => {
    if (!errorEl.hidden) {
      errorEl.hidden = true;
      errorEl.textContent = '';
      input.classList.remove('border-red-500');
      input.classList.add('border-slate-300');
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const check = normalizeName(input.value);
    if (!check.ok) {
      errorEl.textContent = check.error;
      errorEl.hidden = false;
      input.classList.remove('border-slate-300');
      input.classList.add('border-red-500');
      input.focus();
      return;
    }
    onJoin(check.name);
  });

  return {
    showError(message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    },
    close() {
      overlay.remove();
    },
  };
}
