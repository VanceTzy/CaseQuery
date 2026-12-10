/* CaseQuery — shared UI helpers: modal dialogs, confirmation dialogs, toasts, busy buttons.
   Plain global functions so every screen (learner, teacher, auth) uses the same behaviour. */

const uiEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ---------- toasts ---------- */
function toast(message, kind) {
  let wrap = document.getElementById('toastWrap');
  if (!wrap) {
    wrap = document.createElement('div'); wrap.id = 'toastWrap'; wrap.setAttribute('aria-live', 'polite');
    document.body.appendChild(wrap);
  }
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || 'info');
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, kind === 'bad' ? 6000 : 3500);
}

/* ---------- modal ---------- */
let _modalState = null;
function openModal(opts) {
  closeModal(true);
  const bg = document.createElement('div');
  bg.className = 'modal-bg'; bg.id = 'cqModal';
  bg.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="cqModalTitle">
      <div class="modal-head"><h3 id="cqModalTitle">${uiEsc(opts.title || '')}</h3><button class="modal-x" aria-label="Close" data-close>&times;</button></div>
      <div class="modal-body">${opts.body || ''}</div>
      <div class="modal-actions"></div></div>`;
  document.body.appendChild(bg);
  document.body.classList.add('modal-open');
  const actions = bg.querySelector('.modal-actions');
  (opts.actions || []).forEach(a => {
    const b = document.createElement('button');
    b.className = 'btn2 ' + (a.cls || 'ghost'); b.textContent = a.label;
    b.addEventListener('click', async () => {
      if (a.keepOpen) { await a.onClick(b, bg); return; }
      const r = a.onClick ? await a.onClick(b, bg) : undefined;
      if (r !== false) closeModal();
    });
    actions.appendChild(b);
  });
  bg.addEventListener('mousedown', e => { if (e.target === bg && !opts.persistent) closeModal(); });
  bg.querySelector('[data-close]').addEventListener('click', () => closeModal());
  _modalState = { opts, prev: document.activeElement, bg };
  const first = bg.querySelector('[autofocus], input, textarea, select') || actions.querySelector('.solid, .danger') || actions.lastElementChild;
  if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
  if (opts.onOpen) opts.onOpen(bg);
  return bg;
}
function closeModal(silent) {
  const s = _modalState; if (!s) return;
  _modalState = null;
  s.bg.remove(); document.body.classList.remove('modal-open');
  if (!silent) { if (s.prev && s.prev.focus) try { s.prev.focus({ preventScroll: true }); } catch (e) {} if (s.opts.onClose) s.opts.onClose(); }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && _modalState && !_modalState.opts.persistent) closeModal(); });

/* ---------- confirmation dialog: resolves true / false ---------- */
function confirmDialog({ title, message, confirmText, cancelText, danger }) {
  return new Promise(resolve => {
    let decided = false;
    const done = v => { if (!decided) { decided = true; resolve(v); } };
    openModal({
      title: title || 'Please confirm',
      body: `<p class="modal-msg">${message || ''}</p>`,
      actions: [
        { label: cancelText || 'Cancel', cls: 'ghost', onClick: () => done(false) },
        { label: confirmText || 'Confirm', cls: danger ? 'danger' : 'solid', onClick: () => done(true) }
      ],
      onClose: () => done(false)
    });
  });
}

/* ---------- busy buttons ---------- */
async function withBusy(btn, label, fn) {
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.classList.add('busy'); if (label) btn.textContent = label; }
  try { return await fn(); }
  finally { if (btn) { btn.disabled = false; btn.classList.remove('busy'); btn.textContent = old; } }
}
const spinnerHTML = (text) => `<div class="loading"><i class="spin"></i><span>${uiEsc(text || 'Loading…')}</span></div>`;
