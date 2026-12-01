/* Small shared helpers (no dependencies). */
(function (global) {
  'use strict';

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

  const fmt = (value, digits) => {
    const n = Number(value);
    if (!isFinite(n)) return '—';
    return n.toFixed(digits == null ? 1 : digits);
  };

  const pct = (value, digits) => fmt(Number(value) * 100, digits == null ? 1 : digits) + '%';

  const signed = (value, digits) => {
    const n = Number(value);
    if (!isFinite(n)) return '—';
    const d = digits == null ? 0 : digits;
    return (n > 0 ? '+' : '') + n.toFixed(d);
  };

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  const debounce = (fn, wait) => {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait || 120);
    };
  };

  const dateShort = (iso) => {
    if (!iso) return '';
    const parts = String(iso).split('-');
    return parts.length === 3 ? `${parts[1]}-${parts[2]}` : iso;
  };

  const dateLong = (iso) => {
    if (!iso) return '';
    const [y, m, d] = String(iso).split('-');
    return `${y}年${Number(m)}月${Number(d)}日`;
  };

  global.U = { esc, fmt, pct, signed, clamp, debounce, dateShort, dateLong };
})(window);
