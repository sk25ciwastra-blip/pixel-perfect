/**
 * BTRD25 premium constraint feedback.
 * Keep browser constraint validation enabled: invalid forms still cannot submit.
 * Only cancel the default invalid-event UI and present our own accessible message.
 */
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Constraint = Pick<ValidityState, 'valueMissing' | 'typeMismatch' | 'patternMismatch' |
  'tooShort' | 'tooLong' | 'rangeUnderflow' | 'rangeOverflow' | 'stepMismatch' |
  'badInput' | 'customError'>;
type Details = {
  type: string; minLength?: number | undefined; maxLength?: number | undefined;
  min?: string | undefined; max?: string | undefined;
};

export function premiumValidationMessage(validity: Constraint, details: Details): string {
  if (validity.badInput) return 'Masukkan nilai yang valid.';
  if (validity.valueMissing) {
    if (details.type === 'select-one' || details.type === 'select-multiple') return 'Silakan pilih salah satu pilihan.';
    if (details.type === 'checkbox' || details.type === 'radio') return 'Pilihan ini wajib dikonfirmasi.';
    if (details.type === 'date') return 'Silakan pilih tanggal.';
    if (details.type === 'time') return 'Silakan pilih waktu.';
    if (details.type === 'datetime-local') return 'Silakan pilih tanggal dan waktu.';
    return 'Kolom ini wajib diisi.';
  }
  if (validity.typeMismatch) {
    if (details.type === 'email') return 'Masukkan alamat email yang valid.';
    if (details.type === 'url') return 'Masukkan alamat situs yang valid.';
    return 'Format isian belum sesuai.';
  }
  if (validity.tooShort) return 'Masukkan minimal ' + details.minLength + ' karakter.';
  if (validity.tooLong) return 'Maksimal ' + details.maxLength + ' karakter.';
  if (validity.rangeUnderflow) return details.type === 'number' && details.min
    ? 'Nilai minimal ' + details.min + '.' : 'Nilai belum mencapai batas minimum.';
  if (validity.rangeOverflow) return details.type === 'number' && details.max
    ? 'Nilai maksimal ' + details.max + '.' : 'Nilai melebihi batas maksimum.';
  if (validity.stepMismatch) return 'Masukkan nilai sesuai kelipatan yang diizinkan.';
  if (validity.patternMismatch) return 'Format isian belum sesuai.';
  return 'Periksa kembali isian ini.';
}

export function installPremiumFormValidation(doc: Document = document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  const view = win as Window & typeof globalThis;
  let pending: Field | null = null;
  let timer: number | undefined;
  let active: Field | null = null;
  let anchor: HTMLElement | null = null;
  let bubble: HTMLDivElement | null = null;
  let oldInvalid: string | null = null;
  let errorId = '';
  let observer: MutationObserver | null = null;
  let disposed = false;
  let counter = 0;

  function isField(target: EventTarget | null): target is Field {
    return target instanceof view.HTMLInputElement || target instanceof view.HTMLSelectElement ||
      target instanceof view.HTMLTextAreaElement;
  }
  function message(field: Field) {
    const input = field instanceof view.HTMLInputElement ? field : null;
    const text = input ?? (field instanceof view.HTMLTextAreaElement ? field : null);
    return premiumValidationMessage(field.validity, {
      type: field.type, minLength: text?.minLength, maxLength: text?.maxLength,
      min: input?.min, max: input?.max,
    });
  }
  function clear() {
    observer?.disconnect();
    observer = null;
    if (anchor) {
      const ids = (anchor.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(id => id && id !== errorId);
      if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '));
      else anchor.removeAttribute('aria-describedby');
      if (anchor.getAttribute('aria-invalid') === 'true') {
        if (oldInvalid === null) anchor.removeAttribute('aria-invalid');
        else anchor.setAttribute('aria-invalid', oldInvalid);
      }
      anchor.removeAttribute('data-b25-invalid');
    }
    bubble?.remove();
    bubble = null;
    active = null;
    anchor = null;
    errorId = '';
  }
  function cancelPending() {
    if (timer !== undefined) win!.clearTimeout(timer);
    timer = undefined;
    pending = null;
  }
  function position() {
    if (!active || !anchor || !bubble) return;
    if (!active.isConnected || !active.willValidate || active.validity.valid ||
      !anchor?.getClientRects().length) { clear(); return; }
    const rect = anchor.getBoundingClientRect();
    const viewport = win!.visualViewport;
    const x = viewport?.offsetLeft ?? 0, y = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? win!.innerWidth, height = viewport?.height ?? win!.innerHeight;
    const right = x + width, bottom = y + height, pad = 8;
    if (rect.bottom <= y || rect.top >= bottom || rect.right <= x || rect.left >= right) {
      bubble.style.visibility = 'hidden';
      return;
    }
    bubble.style.width = Math.max(0, Math.min(Math.max(rect.width, 210), width - 2 * pad, 360)) + 'px';
    const box = bubble.getBoundingClientRect();
    const left = Math.max(x + pad, Math.min(rect.left, right - box.width - pad));
    const below = rect.bottom + 6;
    const above = rect.top - box.height - 6;
    const top = below + box.height <= bottom - pad ? below :
      above >= y + pad ? above : Math.max(y + pad, bottom - box.height - pad);
    bubble.style.left = left + 'px';
    bubble.style.top = top + 'px';
    bubble.style.visibility = 'visible';
  }
  function show(field: Field) {
    if (disposed || !field.isConnected || !field.willValidate || field.validity.valid || !doc.body) return;
    clear();
    active = field;
    const proxyId = field.getAttribute('data-b25-select-proxy') ?? field.getAttribute('data-b25-date-proxy');
    const target = proxyId ? doc.getElementById(proxyId) : field;
    if (!target) { active = null; return; }
    anchor = target;
    oldInvalid = target.getAttribute('aria-invalid');
    do { errorId = 'b25-validation-' + (++counter); } while (doc.getElementById(errorId));
    const panel = doc.createElement('div');
    panel.id = errorId;
    panel.className = 'b25-validation-feedback';
    panel.setAttribute('role', 'alert');
    panel.setAttribute('aria-atomic', 'true');
    panel.textContent = message(field);
    bubble = panel;
    doc.body.appendChild(panel);
    const described = (target.getAttribute('aria-describedby') ?? '').trim();
    target.setAttribute('aria-describedby', [described, errorId].filter(Boolean).join(' '));
    target.setAttribute('aria-invalid', 'true');
    target.setAttribute('data-b25-invalid', 'true');
    observer = new view.MutationObserver(() => {
      if (!active?.isConnected || !active.willValidate || active.validity.valid ||
        !anchor?.getClientRects().length) clear();
      else position();
    });
    observer.observe(doc.body, { childList: true, subtree: true });
    // Default browser focus behavior was canceled with its tooltip.
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    position();
  }
  function invalid(event: Event) {
    const field = event.target;
    if (!isField(field) || !field.form || !field.willValidate || !doc.body) return;
    event.preventDefault();
    // One submit can dispatch invalid for many fields. Focus only the first.
    if (pending) return;
    pending = field;
    timer = win!.setTimeout(() => {
      const first = pending;
      pending = null;
      timer = undefined;
      if (first) show(first);
    }, 0);
  }
  function update(event: Event) {
    if (event.target !== active) return;
    // Read after controlled React input handlers have updated the field.
    win!.queueMicrotask(() => {
      if (!active || event.target !== active || disposed) return;
      if (!active.isConnected || !active.willValidate || active.validity.valid) clear();
      else if (bubble) {
        const next = message(active);
        if (bubble.textContent !== next) bubble.textContent = next;
        position();
      }
    });
  }
  function focusChanged(event: Event) {
    if (active && event.target !== active && event.target !== anchor) clear();
  }
  function formFinished(event: Event) {
    if (pending?.form === event.target) cancelPending();
    if (active?.form === event.target) clear();
  }
  function dismissOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') { cancelPending(); clear(); }
  }

  doc.addEventListener('invalid', invalid, true);
  doc.addEventListener('input', update);
  doc.addEventListener('change', update);
  doc.addEventListener('focusin', focusChanged);
  doc.addEventListener('submit', formFinished, true);
  doc.addEventListener('reset', formFinished, true);
  doc.addEventListener('keydown', dismissOnEscape, true);
  doc.addEventListener('scroll', position, true);
  win.addEventListener('resize', position);
  win.visualViewport?.addEventListener('resize', position);
  win.visualViewport?.addEventListener('scroll', position);

  return () => {
    disposed = true;
    cancelPending();
    clear();
    doc.removeEventListener('invalid', invalid, true);
    doc.removeEventListener('input', update);
    doc.removeEventListener('change', update);
    doc.removeEventListener('focusin', focusChanged);
    doc.removeEventListener('submit', formFinished, true);
    doc.removeEventListener('reset', formFinished, true);
    doc.removeEventListener('keydown', dismissOnEscape, true);
    doc.removeEventListener('scroll', position, true);
    win.removeEventListener('resize', position);
    win.visualViewport?.removeEventListener('resize', position);
    win.visualViewport?.removeEventListener('scroll', position);
  };
}
