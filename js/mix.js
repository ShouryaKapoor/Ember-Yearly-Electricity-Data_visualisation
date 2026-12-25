// View B – generation mix of the selected country, 2000–2024, in TWh.
// Diverging stacked area: clean sources stack UP from zero, fossil sources stack DOWN.
// Both totals then share a fixed baseline, so "clean growing" and "fossil shrinking"
// can each be read on their own (in a normal stack the clean layers ride on the fossil ones).
import {
  YEAR_MIN, YEAR_MAX, REGION_COLORS, CLEAN_SOURCES, FOSSIL_SOURCES,
  cleanTWh, fossilTWh, pointAt,
} from './data.js';
import { showTooltip, moveTooltip, hideTooltip } from './tooltip.js';

export function createMix(chartEl, summaryEl, model, { onYear }) {
  chartEl.innerHTML = '';
  const { width, height } = chartEl.getBoundingClientRect();
  const margin = { top: 14, right: 14, bottom: 24, left: 52 };
  const w = width - margin.left - margin.right;
  const h = height - margin.top - margin.bottom;

  const x = d3.scaleLinear([YEAR_MIN, YEAR_MAX], [0, w]);
  const y = d3.scaleLinear().range([h, 0]);

  const svg = d3.select(chartEl).append('svg').attr('width', width).attr('height', height);
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

  const gridG = g.append('g').attr('class', 'grid');
  const layersG = g.append('g');
  const linesG = g.append('g');
  const xAxisG = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${h})`);
  const yAxisG = g.append('g').attr('class', 'axis');
  g.append('text').attr('class', 'axis-label')
    .attr('transform', 'rotate(-90)').attr('x', -h / 2).attr('y', -40).attr('text-anchor', 'middle')
    .text('Generation (TWh)');
  const cleanTag = g.append('text').attr('class', 'group-tag').attr('x', 6).text('▲ CLEAN');
  const fossilTag = g.append('text').attr('class', 'group-tag').attr('x', 6).text('▼ FOSSIL');

  const marker = g.append('g').attr('class', 'year-marker');
  marker.append('line').attr('y1', 0).attr('y2', h);
  const markerText = marker.append('text').attr('y', -3).attr('text-anchor', 'middle');

  const hoverLine = g.append('line').attr('class', 'hover-line').attr('y1', 0).attr('y2', h)
    .style('opacity', 0);

  xAxisG.call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('d')));

  let country = null;

  function setCountry(c) {
    country = c;
    const rows = c.rows;
    const cleanStack = d3.stack().keys(CLEAN_SOURCES.map(s => s.key))(rows);
    const fossilStack = d3.stack().keys(FOSSIL_SOURCES.map(s => s.key))(rows);

    // Each side gets at least 10% of the height so a tiny side stays readable.
    const maxClean = d3.max(rows, cleanTWh) || 0;
    const maxFossil = d3.max(rows, fossilTWh) || 0;
    const top = Math.max(maxClean, maxFossil * 0.1, 0.01);
    const bottom = Math.max(maxFossil, maxClean * 0.1, 0.01);
    y.domain([-bottom, top]).nice(8);

    const fmt = Math.abs(y.domain()[1] - y.domain()[0]) < 5 ? d3.format('.1f') : d3.format(',.0f');
    yAxisG.call(d3.axisLeft(y).ticks(8).tickFormat(v => fmt(Math.abs(v))));
    gridG.call(d3.axisLeft(y).ticks(8).tickSize(-w).tickFormat(''));

    const up = d3.area().x(d => x(d.data.year)).y0(d => y(d[0])).y1(d => y(d[1]));
    const down = d3.area().x(d => x(d.data.year)).y0(d => y(-d[0])).y1(d => y(-d[1]));
    const colorOf = new Map([...CLEAN_SOURCES, ...FOSSIL_SOURCES].map(s => [s.key, s.color]));

    layersG.selectAll('path.layer')
      .data([...cleanStack.map(s => ({ s, gen: up })), ...fossilStack.map(s => ({ s, gen: down }))],
        d => d.s.key)
      .join('path')
      .attr('class', 'layer')
      .attr('fill', d => colorOf.get(d.s.key))
      .attr('d', d => d.gen(d.s));

    // Envelope lines: total clean (top edge), total fossil (bottom edge), zero baseline.
    const line = f => d3.line().x(r => x(r.year)).y(r => y(f(r)))(rows);
    linesG.selectAll('path.envelope')
      .data([line(cleanTWh), line(r => -fossilTWh(r))])
      .join('path').attr('class', 'envelope').attr('d', d => d);
    linesG.selectAll('line.zero').data([0]).join('line').attr('class', 'zero')
      .attr('x1', 0).attr('x2', w).attr('y1', y(0)).attr('y2', y(0));

    cleanTag.attr('y', 14);
    fossilTag.attr('y', h - 6);
  }

  function update(state) {
    const c = model.byName.get(state.selected);
    if (c && c !== country) setCountry(c);
    marker.attr('transform', `translate(${x(state.year)},0)`);
    markerText.text(state.year);
    renderSummary(summaryEl, country, state.year);
  }

  // Hover = per-source breakdown for that year; click or drag = move the shared year.
  const overlay = g.append('rect').attr('class', 'overlay').attr('width', w).attr('height', h);
  const yearAt = event => Math.round(x.invert(d3.pointer(event, overlay.node())[0]));
  overlay
    .on('pointermove', event => {
      const yr = Math.max(YEAR_MIN, Math.min(YEAR_MAX, yearAt(event)));
      hoverLine.attr('x1', x(yr)).attr('x2', x(yr)).style('opacity', 1);
      const row = country && country.byYear.get(yr);
      if (row) showTooltip(event, breakdownHtml(country, row));
      else hideTooltip();
      moveTooltip(event);
      if (event.buttons === 1) onYear(yr);
    })
    .on('pointerdown', event => onYear(Math.max(YEAR_MIN, Math.min(YEAR_MAX, yearAt(event)))))
    .on('pointerleave', () => { hoverLine.style('opacity', 0); hideTooltip(); });

  return { update };
}

function breakdownHtml(c, row) {
  const f = v => (v < 10 ? d3.format(',.2f')(v) : d3.format(',.1f')(v));
  const rowsFor = list => list.slice().reverse()
    .filter(s => row[s.key] > 0.004)
    .map(s => `<tr><td><span class="swatch" style="background:${s.color}"></span>${s.label}</td>
               <td>${f(row[s.key])}</td></tr>`).join('');
  return `
    <div class="tt-title">${c.name} · ${row.year}</div>
    <table>
      <tr class="tt-group"><td>Clean</td><td>${f(cleanTWh(row))} TWh</td></tr>
      ${rowsFor(CLEAN_SOURCES)}
      <tr class="tt-group"><td>Fossil</td><td>${f(fossilTWh(row))} TWh</td></tr>
      ${rowsFor(FOSSIL_SOURCES)}
    </table>
    <div class="tt-hint">Click to jump to ${row.year}</div>`;
}

// Text summary of the change from the country's first year to the slider year.
function renderSummary(el, c, year) {
  if (!c) { el.innerHTML = ''; return; }
  const base = c.rows[0];
  const now = pointAt(c, year);
  const f1 = d3.format('.1f');
  const signed = d3.format('+,.1f');
  const twh = v => `${signed(v)} TWh`;

  const notes = [];
  if (c.small) notes.push('Small system (peak &lt; 1 TWh) – faded in the scatter.');
  if (now && now.stale) notes.push(`No data after ${c.last}; showing ${c.last}.`);

  let stats;
  if (!now) {
    stats = `<div class="empty">No data before ${c.first}.</div>`;
  } else {
    const yrs = now.year - base.year;
    const dShare = now.clean - base.clean;
    const dInt = base.intensity ? (now.intensity / base.intensity - 1) * 100 : 0;
    const dClean = cleanTWh(now) - cleanTWh(base);
    const dFossil = fossilTWh(now) - fossilTWh(base);
    stats = `
      <div class="stat">
        <div class="stat-label">Clean share</div>
        <div class="stat-value">${f1(base.clean)}% → ${f1(now.clean)}%</div>
        <div class="stat-delta">${signed(dShare)} pts${yrs ? ` · ${signed(dShare / yrs)} pts/yr` : ''}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Carbon intensity</div>
        <div class="stat-value">${d3.format(',.0f')(base.intensity)} → ${d3.format(',.0f')(now.intensity)}</div>
        <div class="stat-delta">${d3.format('+.0f')(dInt)}% · gCO₂e/kWh</div>
      </div>
      <div class="stat">
        <div class="stat-label">Clean generation</div>
        <div class="stat-value">${twh(dClean)}</div>
        <div class="stat-delta">${dClean >= 0 ? 'clean power added' : 'clean power lost'}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Fossil generation</div>
        <div class="stat-value">${twh(dFossil)}</div>
        <div class="stat-delta">${dFossil <= 0 ? 'fossil power cut' : 'fossil power added'}</div>
      </div>`;
  }

  el.innerHTML = `
    <div class="summary-head">
      <h2>${c.name}</h2>
      <span class="region-chip"><span class="swatch" style="background:${REGION_COLORS.get(c.region)}"></span>${c.region}</span>
      <span class="period">${now ? `${base.year} → ${now.year}` : `data from ${c.first}`}</span>
    </div>
    <div class="stats">${stats}</div>
    ${notes.length ? `<div class="notes">${notes.join(' ')}</div>` : ''}`;
}
