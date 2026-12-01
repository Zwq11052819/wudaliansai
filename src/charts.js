/* Hand-rolled SVG charts (no chart library, works fully offline). */
(function (global) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const U = global.U;
  const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];

  function el(tag, attrs, text) {
    const node = document.createElementNS(NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v != null) node.setAttribute(k, String(v));
      }
    }
    if (text != null) node.textContent = text;
    return node;
  }

  function htmlEl(tag, cls, html) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function makeSvg(width, height, label) {
    const svg = el('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': label,
      preserveAspectRatio: 'xMidYMid meet',
    });
    return svg;
  }

  function tipFor(container) {
    const tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.hidden = true;
    container.appendChild(tip);
    return tip;
  }

  function placeTip(tip, container, evt) {
    const rect = container.getBoundingClientRect();
    tip.hidden = false;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let left = evt.clientX - rect.left + 14;
    let top = evt.clientY - rect.top - th - 12;
    if (left + tw > rect.width - 8) left = evt.clientX - rect.left - tw - 14;
    if (top < 6) top = evt.clientY - rect.top + 16;
    tip.style.left = Math.max(6, left) + 'px';
    tip.style.top = Math.max(6, top) + 'px';
  }

  function niceDomain(min, max, pad) {
    if (min === max) {
      min -= 0.5;
      max += 0.5;
    }
    const span = max - min;
    return [min - span * (pad == null ? 0.1 : pad), max + span * (pad == null ? 0.1 : pad)];
  }

  function labelPlacement(x, y, text, placed, plot) {
    const width = text.length * 7 + 4;
    const height = 13;
    const candidates = [
      { dx: 9, dy: -5, anchor: 'start' },
      { dx: 9, dy: 12, anchor: 'start' },
      { dx: -9, dy: -5, anchor: 'end' },
      { dx: -9, dy: 12, anchor: 'end' },
      { dx: 0, dy: -14, anchor: 'middle' },
      { dx: 0, dy: 20, anchor: 'middle' },
    ];
    for (const c of candidates) {
      let left = x + c.dx;
      if (c.anchor === 'middle') left -= width / 2;
      else if (c.anchor === 'end') left -= width;
      const box = { left, right: left + width, top: y + c.dy - height + 3, bottom: y + c.dy + 3 };
      if (box.left < plot.left || box.right > plot.right || box.top < plot.top || box.bottom > plot.bottom) continue;
      if (placed.some((b) => !(box.right < b.left || box.left > b.right || box.bottom < b.top || box.top > b.bottom))) continue;
      placed.push(box);
      return { dx: c.dx, dy: c.dy, anchor: c.anchor };
    }
    return null;
  }

  function renderScatter(container, analysis, onSelect, mode) {
    if (!container) return;
    container.innerHTML = '';
    const tip = tipFor(container);
    const useXg = mode === 'xg' && analysis.summary.hasXg;
    const W = 840;
    const H = 500;
    const plot = { left: 58, right: W - 28, top: 34, bottom: H - 58 };
    const teams = analysis.teams;
    const xs = teams.map((t) => (useXg ? t.xgpg : t.gfpg));
    const ys = teams.map((t) => (useXg ? t.xgapg : t.gapg));
    const [x0, x1] = niceDomain(Math.min(...xs), Math.max(...xs), 0.16);
    const [y0, y1] = niceDomain(Math.min(...ys), Math.max(...ys), 0.16);
    const sx = (v) => plot.left + ((v - x0) / (x1 - x0)) * (plot.right - plot.left);
    const sy = (v) => plot.top + ((v - y0) / (y1 - y0)) * (plot.bottom - plot.top);

    const svg = makeSvg(W, H, useXg
      ? `${analysis.league.name}xG 象限：场均 xG 与场均 xGA`
      : `${analysis.league.name}攻防象限：场均进球与场均失球`);
    svg.classList.add('chart-svg');

    const xAvg = useXg ? analysis.summary.avgXgPerTeam : analysis.summary.avgGoals / 2;
    const yAvg = xAvg;

    // Quadrant fills.
    svg.appendChild(el('rect', {
      x: sx(xAvg), y: plot.top, width: plot.right - sx(xAvg), height: sy(yAvg) - plot.top,
      fill: 'var(--accent)', opacity: '0.055',
    }));
    svg.appendChild(el('rect', {
      x: plot.left, y: sy(yAvg), width: plot.right - plot.left, height: plot.bottom - sy(yAvg),
      fill: 'var(--danger)', opacity: '0.035',
    }));

    // Grid + ticks.
    const xTicks = 5;
    const yTicks = 5;
    for (let i = 0; i <= xTicks; i++) {
      const v = x0 + ((x1 - x0) * i) / xTicks;
      const x = sx(v);
      svg.appendChild(el('line', { x1: x, y1: plot.top, x2: x, y2: plot.bottom, stroke: 'var(--border)', 'stroke-width': 1 }));
      svg.appendChild(el('text', { x, y: plot.bottom + 20, 'text-anchor': 'middle', class: 'axis-tick' }, U.fmt(v, 1)));
    }
    for (let i = 0; i <= yTicks; i++) {
      const v = y0 + ((y1 - y0) * i) / yTicks;
      const y = sy(v);
      svg.appendChild(el('line', { x1: plot.left, y1: y, x2: plot.right, y2: y, stroke: 'var(--border)', 'stroke-width': 1 }));
      svg.appendChild(el('text', { x: plot.left - 12, y: y + 4, 'text-anchor': 'end', class: 'axis-tick' }, U.fmt(v, 1)));
    }

    // Average lines.
    svg.appendChild(el('line', { x1: sx(xAvg), y1: plot.top, x2: sx(xAvg), y2: plot.bottom, stroke: 'var(--text-3)', 'stroke-width': 1, 'stroke-dasharray': '4 5', opacity: 0.6 }));
    svg.appendChild(el('line', { x1: plot.left, y1: sy(yAvg), x2: plot.right, y2: sy(yAvg), stroke: 'var(--text-3)', 'stroke-width': 1, 'stroke-dasharray': '4 5', opacity: 0.6 }));

    // Quadrant labels.
    const quads = [
      { x: plot.right - 12, y: plot.top + 22, anchor: 'end', text: '攻守兼备', color: 'var(--accent)' },
      { x: plot.left + 12, y: plot.top + 22, anchor: 'start', text: '守强攻弱', color: 'var(--text-3)' },
      { x: plot.right - 12, y: plot.bottom - 12, anchor: 'end', text: '攻强守弱', color: 'var(--text-3)' },
      { x: plot.left + 12, y: plot.bottom - 12, anchor: 'start', text: '双双低迷', color: 'var(--danger)' },
    ];
    for (const q of quads) {
      svg.appendChild(el('text', { x: q.x, y: q.y, 'text-anchor': q.anchor, fill: q.color, 'font-size': 12, 'font-weight': 600, opacity: 0.8, class: 'quad-label' }, q.text));
    }

    // Axis titles.
    svg.appendChild(el('text', { x: (plot.left + plot.right) / 2, y: H - 12, 'text-anchor': 'middle', class: 'axis-title' }, useXg ? '场均 xG →' : '场均进球 →'));
    const yTitle = el('text', { x: 16, y: (plot.top + plot.bottom) / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 16 ${(plot.top + plot.bottom) / 2})` }, useXg ? '场均 xGA（越靠上防守越强）' : '场均失球（越靠上防守越强）');
    svg.appendChild(yTitle);

    const maxPts = Math.max(...teams.map((t) => t.pts));
    const placed = [];
    const ordered = teams.slice().sort((a, b) => b.rank - a.rank);
    const tierColor = { ucl: 'var(--accent)', euro: 'var(--cyan)', rel: 'var(--danger)', mid: 'var(--text-3)' };

    for (const t of ordered) {
      const cx = sx(useXg ? t.xgpg : t.gfpg);
      const cy = sy(useXg ? t.xgapg : t.gapg);
      const r = 5 + (t.pts / maxPts) * 4.5;
      const circle = el('circle', {
        cx, cy, r,
        fill: tierColor[t.tier] || 'var(--text-3)',
        stroke: 'var(--surface)',
        'stroke-width': 2,
        opacity: t.tier === 'mid' ? 0.72 : 0.95,
        tabindex: 0,
        role: 'button',
        'aria-label': `${t.name}，排名第 ${t.rank}，场均进球 ${U.fmt(t.gfpg, 2)}，场均失球 ${U.fmt(t.gapg, 2)}，场均 xG ${U.fmt(t.xgpg, 2)}`,
        class: 'scatter-dot',
      });
      circle.addEventListener('mouseenter', (evt) => {
        tip.innerHTML = `<strong>${U.esc(t.name)}</strong><span class="tip-sub">${U.esc(t.code)} · 第 ${t.rank} 名 · ${t.pts} 分</span>
          <span class="tip-row"><em>${useXg ? '场均 xG' : '场均进球'}</em><b>${U.fmt(useXg ? t.xgpg : t.gfpg, 2)}</b></span>
          <span class="tip-row"><em>${useXg ? '场均 xGA' : '场均失球'}</em><b>${U.fmt(useXg ? t.xgapg : t.gapg, 2)}</b></span>
          <span class="tip-row"><em>xG 差值</em><b>${U.signed(t.xgd, 1)}</b></span>
          <span class="tip-row"><em>场均积分</em><b>${U.fmt(t.ppg, 2)}</b></span>`;
        placeTip(tip, container, evt);
        circle.setAttribute('r', String(r + 2));
      });
      circle.addEventListener('mousemove', (evt) => placeTip(tip, container, evt));
      circle.addEventListener('mouseleave', () => {
        tip.hidden = true;
        circle.setAttribute('r', String(r));
      });
      circle.addEventListener('click', () => onSelect && onSelect(t.i));
      circle.addEventListener('keydown', (evt) => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault();
          onSelect && onSelect(t.i);
        }
      });
      svg.appendChild(circle);

      if (t.rank <= 6 || t.rank > teams.length - 3) {
        const label = labelPlacement(cx, cy, t.code, placed, plot);
        if (label) {
          svg.appendChild(el('text', {
            x: cx + label.dx,
            y: cy + label.dy,
            'text-anchor': label.anchor,
            fill: 'var(--text-2)',
            'font-size': 11,
            'font-weight': 600,
            'pointer-events': 'none',
            class: 'scatter-label',
          }, t.code));
        }
      }
    }

    container.appendChild(svg);
  }

  function renderBars(container, analysis, mode, onSelect) {
    if (!container) return;
    const isAttack = mode !== 'defense';
    const list = analysis.teams.slice().sort((a, b) => isAttack ? b.gfpg - a.gfpg : a.gapg - b.gapg).slice(0, 10);
    const max = Math.max(...analysis.teams.map((t) => isAttack ? t.gfpg : t.gapg));
    const avg = isAttack ? analysis.summary.avgGoals / 2 : analysis.summary.avgGoals / 2;
    const rows = list.map((t, i) => {
      const value = isAttack ? t.gfpg : t.gapg;
      const width = max ? (value / max) * 100 : 0;
      return `<button class="bar-row" type="button" data-team="${t.i}" aria-label="${U.esc(t.name)} ${isAttack ? '场均进球' : '场均失球'} ${U.fmt(value, 2)}">
        <span class="bar-rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="bar-name"><span class="bar-code">${U.esc(t.code)}</span>${U.esc(t.name)}</span>
        <span class="bar-track"><span class="bar-fill ${isAttack ? 'attack' : 'defense'}" style="width:${width.toFixed(1)}%"></span><i class="bar-avg" style="left:${((avg / max) * 100).toFixed(1)}%" title="联赛平均 ${U.fmt(avg, 2)}"></i></span>
        <span class="bar-value">${U.fmt(value, 2)}</span>
      </button>`;
    }).join('');
    container.innerHTML = `<div class="bar-list">${rows}</div>
      <div class="bar-foot"><span class="dash-key"></span>虚线 = 联赛平均 ${U.fmt(avg, 2)}；${isAttack ? '进攻火力' : '失球越少越好'}</div>`;
    container.querySelectorAll('.bar-row').forEach((row) => {
      row.addEventListener('click', () => onSelect && onSelect(Number(row.dataset.team)));
    });
  }

  function renderRadar(container, analysis, teams) {
    if (!container) return;
    container.innerHTML = '';
    const W = 520;
    const H = 440;
    const cx = W / 2;
    const cy = H / 2 + 4;
    const radius = 150;
    const axes = analysis.radarAxes;
    const step = (Math.PI * 2) / axes.length;
    const start = -Math.PI / 2;
    const point = (i, value) => {
      const angle = start + i * step;
      const r = (value / 100) * radius;
      return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
    };
    const svg = makeSvg(W, H, '球队能力雷达图：联赛内百分位');
    svg.classList.add('chart-svg');

    // Rings.
    [25, 50, 75, 100].forEach((level) => {
      const pts = axes.map((_, i) => point(i, level).join(',')).join(' ');
      svg.appendChild(el('polygon', {
        points: pts,
        fill: level === 100 ? 'var(--surface-2)' : 'none',
        'fill-opacity': level === 100 ? 0.35 : 0,
        stroke: 'var(--border)',
        'stroke-width': level === 100 ? 1.2 : 1,
        'stroke-dasharray': level === 100 ? '' : '3 5',
      }));
      if (level !== 100) {
        const [lx, ly] = point(0, level);
        svg.appendChild(el('text', { x: lx + 5, y: ly + 3, class: 'axis-tick', 'font-size': 9 }, String(level)));
      }
    });

    // Spokes + labels.
    axes.forEach((axis, i) => {
      const [x, y] = point(i, 100);
      svg.appendChild(el('line', { x1: cx, y1: cy, x2: x, y2: y, stroke: 'var(--border)', 'stroke-width': 1 }));
      const [lx, ly] = point(i, 122);
      const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
      svg.appendChild(el('text', {
        x: lx, y: ly + 4, 'text-anchor': anchor,
        fill: 'var(--text-2)', 'font-size': 12, 'font-weight': 600,
      }, axis.label));
    });

    teams.forEach((t, ti) => {
      const color = SERIES[ti % SERIES.length];
      const pts = axes.map((axis, i) => point(i, t.radar[axis.key] || 0));
      const polygon = el('polygon', {
        points: pts.map((p) => p.join(',')).join(' '),
        fill: color,
        'fill-opacity': teams.length > 2 ? 0.055 : 0.12,
        stroke: color,
        'stroke-width': 2,
        'stroke-linejoin': 'round',
      });
      polygon.appendChild(el('title', {}, `${t.name} · ${t.rank} 名`));
      svg.appendChild(polygon);
      axes.forEach((axis, i) => {
        const [x, y] = pts[i];
        const dot = el('circle', { cx: x, cy: y, r: 3.4, fill: color, stroke: 'var(--surface)', 'stroke-width': 1.2 });
        dot.appendChild(el('title', {}, `${axis.label}：${U.fmt(t.radarRaw[axis.key], axis.digits)}${axis.unit}（百分位 ${Math.round(t.radar[axis.key])}）`));
        svg.appendChild(dot);
      });
    });

    container.appendChild(svg);
  }

  function renderSparkline(container, team, color) {
    if (!container) return;
    container.innerHTML = '';
    const values = team.trend.slice();
    if (values.length < 2) {
      container.innerHTML = '<p class="muted">比赛样本不足</p>';
      return;
    }
    const W = 460;
    const H = 150;
    const pad = { left: 34, right: 18, top: 16, bottom: 26 };
    const maxV = Math.max(...values, 1);
    const sx = (i) => pad.left + (i / (values.length - 1)) * (W - pad.left - pad.right);
    const sy = (v) => pad.top + (1 - v / maxV) * (H - pad.top - pad.bottom);
    const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
    const area = `${line} L${sx(values.length - 1).toFixed(1)},${H - pad.bottom} L${sx(0).toFixed(1)},${H - pad.bottom} Z`;
    const svg = makeSvg(W, H, `${team.name}赛季积分走势`);
    svg.classList.add('chart-svg');
    const gid = `spark-grad-${team.i}`;
    const defs = el('defs');
    const grad = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.appendChild(el('stop', { offset: '0%', 'stop-color': color || 'var(--accent)', 'stop-opacity': 0.35 }));
    grad.appendChild(el('stop', { offset: '100%', 'stop-color': color || 'var(--accent)', 'stop-opacity': 0 }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    for (let i = 0; i <= 2; i++) {
      const v = (maxV * i) / 2;
      const y = sy(v);
      svg.appendChild(el('line', { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: 'var(--border)', 'stroke-width': 1 }));
      svg.appendChild(el('text', { x: pad.left - 8, y: y + 4, 'text-anchor': 'end', class: 'axis-tick' }, String(Math.round(v))));
    }
    svg.appendChild(el('path', { d: area, fill: `url(#${gid})`, stroke: 'none' }));
    svg.appendChild(el('path', { d: line, fill: 'none', stroke: color || 'var(--accent)', 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const lastX = sx(values.length - 1);
    const lastY = sy(values[values.length - 1]);
    svg.appendChild(el('circle', { cx: lastX, cy: lastY, r: 4, fill: color || 'var(--accent)', stroke: 'var(--surface)', 'stroke-width': 2 }));
    svg.appendChild(el('text', { x: lastX, y: lastY - 10, 'text-anchor': 'end', fill: 'var(--text)', 'font-size': 11, 'font-weight': 700 }, String(values[values.length - 1])));
    svg.appendChild(el('text', { x: pad.left, y: H - 8, class: 'axis-tick' }, '第 1 场'));
    svg.appendChild(el('text', { x: W - pad.right, y: H - 8, 'text-anchor': 'end', class: 'axis-tick' }, `第 ${values.length} 场`));
    container.appendChild(svg);
  }

  function renderLeagueBars(container, items, opts) {
    if (!container) return;
    const options = opts || {};
    const max = Math.max(...items.map((x) => x.value), 1);
    const fmt = options.fmt || ((v) => U.fmt(v, 2));
    const rows = items.map((item) => {
      const width = (item.value / max) * 100;
      return `<button type="button" class="bar-row league-bar" data-league="${U.esc(item.id || '')}">
        <span class="bar-name"><span class="league-swatch" style="background:${item.color}"></span>${U.esc(item.label)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${width.toFixed(1)}%;background:${item.color}"></span></span>
        <span class="bar-value">${fmt(item.value)}</span>
      </button>`;
    }).join('');
    container.innerHTML = `<div class="bar-list">${rows}</div>`;
    if (options.onSelect) {
      container.querySelectorAll('.bar-row').forEach((row) => {
        row.addEventListener('click', () => options.onSelect(row.dataset.league));
      });
    }
  }

  global.Charts = { renderScatter, renderBars, renderRadar, renderSparkline, renderLeagueBars };
})(window);
