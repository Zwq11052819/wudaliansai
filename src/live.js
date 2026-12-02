/* live.js — A-mode static update client
 *
 * Static hosting friendly:
 *   - polls ./manifest.json (no API, no SSE)
 *   - detects a new data version and offers a reload
 *   - preserves the current league/tab/scroll after reload
 *   - uses the versioned data.js URL emitted by build_site.py
 */
(function () {
  'use strict';

  var MANIFEST = 'manifest.json';
  var POLL_MS = 60000;
  var RELOAD_DELAY = 9000;
  var STATE_KEY = 'live:view';

  var currentVersion = null;
  var pending = null;
  var reloadTimer = null;
  var busy = false;

  /* ------------------------------------------------------------- styles */
  var css = [
    '.lv-pill{position:fixed;left:14px;bottom:14px;z-index:9998;display:flex;align-items:center;gap:7px;',
    'padding:6px 11px;border-radius:999px;background:rgba(10,17,29,.86);border:1px solid rgba(148,163,184,.22);',
    'color:#a9b7cc;font:500 12px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;backdrop-filter:blur(8px);',
    'box-shadow:0 4px 18px rgba(0,0,0,.35);cursor:default;user-select:none;transition:opacity .2s}',
    '.lv-pill[data-state="live"]{color:#b6f04a}',
    '.lv-pill[data-state="new"]{color:#fbbf24}',
    '.lv-pill[data-state="off"]{color:#f8b4b4}',
    '.lv-dot{width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px rgba(255,255,255,.05)}',
    '.lv-pill[data-state="live"] .lv-dot{animation:lv-blink 2s infinite}',
    '.lv-pill[data-state="new"] .lv-dot{animation:lv-blink 1s infinite}',
    '@keyframes lv-blink{0%,100%{opacity:1}50%{opacity:.35}}',
    '.lv-banner{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:9999;display:flex;',
    'align-items:center;gap:12px;padding:10px 12px 10px 16px;border-radius:12px;background:#122033;',
    'border:1px solid rgba(182,240,74,.35);color:#eef4ff;font:500 13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;',
    'box-shadow:0 12px 34px rgba(0,0,0,.45);max-width:min(92vw,640px)}',
    '.lv-banner b{color:#b6f04a}',
    '.lv-banner button{border:0;border-radius:8px;padding:7px 12px;font:600 12px system-ui,sans-serif;cursor:pointer;white-space:nowrap}',
    '.lv-banner .go{background:#b6f04a;color:#0d1700}',
    '.lv-banner .later{background:transparent;color:#a9b7cc}',
    '@media(max-width:620px){.lv-pill{left:10px;bottom:10px;font-size:11px}.lv-banner{top:10px;flex-wrap:wrap}}',
  ].join('');

  function injectStyle() {
    var el = document.createElement('style');
    el.textContent = css;
    document.head.appendChild(el);
  }

  /* -------------------------------------------------------------- status */
  var pill, pillText;

  function mountPill() {
    if (pill) return;
    pill = document.createElement('div');
    pill.className = 'lv-pill';
    pill.dataset.state = 'off';
    pill.title = '静态数据更新状态';
    var dot = document.createElement('span');
    dot.className = 'lv-dot';
    pillText = document.createElement('span');
    pillText.textContent = '检查更新…';
    pill.appendChild(dot);
    pill.appendChild(pillText);
    document.body.appendChild(pill);
  }

  function setPill(state, text, title) {
    mountPill();
    pill.dataset.state = state;
    pillText.textContent = text;
    if (title) pill.title = title;
  }

  /* ------------------------------------------------------------ view state */
  function activeTab() {
    var el = document.querySelector('#viewTabs .tab.active');
    return el ? el.dataset.tab : null;
  }

  function activeLeague() {
    var el = document.querySelector('#leagueTabs .league-tab.active');
    return el ? el.dataset.league : null;
  }

  function saveState() {
    try {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({
        league: activeLeague(),
        tab: activeTab(),
        at: Date.now(),
        scroll: window.scrollY,
      }));
    } catch (e) { /* ignore */ }
  }

  function restoreState() {
    var raw;
    try {
      raw = sessionStorage.getItem(STATE_KEY);
      sessionStorage.removeItem(STATE_KEY);
    } catch (e) {
      return;
    }
    if (!raw) return;
    var state;
    try { state = JSON.parse(raw); } catch (e) { return; }
    if (!state || Date.now() - (state.at || 0) > 120000) return;
    setTimeout(function () {
      if (state.league) {
        var lg = document.querySelector('#leagueTabs [data-league="' + state.league + '"]');
        if (lg && !lg.classList.contains('active')) lg.click();
      }
      if (state.tab) {
        var tab = document.querySelector('#viewTabs [data-tab="' + state.tab + '"]');
        if (tab && !tab.classList.contains('active')) tab.click();
      }
      if (state.scroll) window.scrollTo({ top: state.scroll, behavior: 'instant' });
    }, 80);
  }

  /* -------------------------------------------------------------- banner */
  function userBusy() {
    var el = document.activeElement;
    var typing = el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    return typing || !!document.querySelector('.modal, .team-drawer, [role="dialog"]');
  }

  function announce(info) {
    if (busy) return;
    busy = true;
    var box = document.createElement('div');
    box.className = 'lv-banner';
    box.setAttribute('role', 'status');
    var label = document.createElement('span');
    label.innerHTML = '数据已更新至 <b>' + (info.asOf || '最新') + '</b> · 共 ' + (info.matchCount || '?') + ' 场';
    var go = document.createElement('button');
    go.className = 'go';
    go.textContent = '立即刷新';
    var later = document.createElement('button');
    later.className = 'later';
    later.textContent = '稍后';
    box.appendChild(label);
    box.appendChild(go);
    box.appendChild(later);
    document.body.appendChild(box);

    function reload() {
      saveState();
      var u = new URL(location.href);
      u.searchParams.set('v', info.version || String(Date.now()));
      location.replace(u.toString());
    }

    go.addEventListener('click', reload);
    later.addEventListener('click', function () {
      clearTimeout(reloadTimer);
      busy = false;
      pending = null;
      box.remove();
    });

    reloadTimer = setTimeout(function () {
      if (!userBusy()) reload();
    }, RELOAD_DELAY);
  }

  /* --------------------------------------------------------- version check */
  function loadedVersion() {
    var script = document.querySelector('script[data-data-version]');
    return script ? script.getAttribute('data-data-version') : null;
  }

  function apply(info) {
    if (!info || !info.version) return;
    if (currentVersion === null) {
      currentVersion = info.version;
      setPill('live', '静态更新 · ' + (info.asOf || '—'), '数据版本 ' + info.version);
      return;
    }
    if (info.version === currentVersion) {
      setPill('live', '静态更新 · ' + (info.asOf || '—'),
        '每日 13:00 自动更新；数据版本 ' + info.version);
      return;
    }
    currentVersion = info.version;
    pending = info;
    setPill('new', '有新数据', '发现新数据，准备刷新');
    announce(info);
  }

  function check() {
    var url = MANIFEST + '?t=' + Date.now();
    return fetch(url, { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('manifest ' + response.status);
        return response.json();
      })
      .then(function (info) {
        apply(info);
        return true;
      })
      .catch(function () {
        setPill('off', '离线', '无法读取 manifest.json');
        return false;
      });
  }

  function boot() {
    injectStyle();
    mountPill();
    restoreState();
    currentVersion = loadedVersion();
    check();
    setInterval(check, POLL_MS);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) check();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
