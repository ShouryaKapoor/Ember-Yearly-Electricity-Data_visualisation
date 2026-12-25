// View A – animated scatter: x = clean share, y = carbon intensity, area = generation, colour = region.
import { REGION_COLORS, pointAt } from './data.js';
import { showTooltip, moveTooltip, hideTooltip } from './tooltip.js';

const MIN_R = 2;            // px – keeps the tiniest systems visible and hoverable
const SELECTED_MIN_R = 5;   // px – the selected country is never drawn smaller than this
const HIDDEN_BELOW = 0.1;   // dots drawn fainter than this ignore the mouse

// Opacity levels used by dotOpacity()
const OPACITY = {
  normal: 0.8,   // slightly see-through so overlapping dots stay visible
  small: 0.35,   // small systems (peak < 1 TWh): de-emphasised, not dropped
  stale: 0.45,   // no data this year (series ended, e.g. 2023): showing its last year
  ghost: 0.06,   // region switched off in the legend: faint context only
};

/**
 * How strongly to draw one country's dot. This is where de-emphasis and filtering happen.
 *
 * @param {object} d      point for the current year:
 *                        d.country, d.region, d.small (peak < 1 TWh), d.stale (no data this year,
 *                        showing its last year), plus d.clean, d.intensity, d.total
 * @param {object} state  state.selected (country name), state.regions (Set of visible regions),
 *                        state.hideSmall (checkbox)
 * @returns {number}      opacity 0–1. 0 hides the dot (it also stops receiving clicks/hover).
 */
export function dotOpacity(d, state) {
  // Rules are checked in order, so earlier rules win.
  // 1. The selected country always stays fully visible (its trail and mix are on screen).
  if (d.country === state.selected) return 1;
  // 2. Region switched off: a faint ghost keeps the global pattern as context.
  if (!state.regions.has(d.region)) return OPACITY.ghost;
  // 3. "Hide small systems" ticked: remove them completely.
  if (d.small && state.hideSmall) return 0;
  // 4. Otherwise small systems are faded, normal countries are near-solid…
  let opacity = d.small ? OPACITY.small : OPACITY.normal;
  // 5. …and a country with no data this year is faded too (never brighter than it was).
  if (d.stale) opacity = Math.min(opacity, OPACITY.stale);
  return opacity;
}

export function createScatter(el, model, { onSelect, onToggleRegion, onAllRegions }) {
  el.innerHTML = '';
  const { width, height } = el.getBoundingClientRect();
  const margin = { top: 12, right: 16, bottom: 44, left: 60 };
  const w = width - margin.left - margin.right;
  const h = height - margin.top - margin.bottom;

  const x = d3.scaleLinear([0, 100], [0, w]).clamp(true); // a few importers report 100.3%
  const y = d3.scaleLinear([0, model.maxIntensity], [h, 0]).nice();
  const rScale = d3.scaleSqrt([0, model.maxTotal], [0, Math.min(w, h) * 0.06]);
  const radius = total => Math.max(MIN_R, rScale(total));

  const svg = d3.select(el).append('svg').attr('width', width).attr('height', height);
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

  // Year watermark sits in the empty bottom-left corner (low clean share + low intensity can't happen).
  const watermark = g.append('text').attr('class', 'year-watermark')
    .attr('x', 10).attr('y', h - 12).style('font-size', `${Math.round(h * 0.17)}px`);

  // Grid + axes
  g.append('g').attr('class', 'grid').call(d3.axisLeft(y).tickSize(-w).tickFormat(''));
  g.append('g').attr('class', 'grid').attr('transform', `translate(0,${h})`)
    .call(d3.axisBottom(x).tickSize(-h).tickFormat(''));
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${h})`)
    .call(d3.axisBottom(x).ticks(10).tickFormat(d => `${d}%`));
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y));

  g.append('text').attr('class', 'axis-label').attr('x', w / 2).attr('y', h + 36)
    .attr('text-anchor', 'middle')
    .text('Clean share of generation (renewables + nuclear) → cleaner');
  g.append('text').attr('class', 'axis-label')
    .attr('transform', 'rotate(-90)').attr('x', -h / 2).attr('y', -44).attr('text-anchor', 'middle')
    .text('Carbon intensity (gCO₂e per kWh) → dirtier');

  const trailG = g.append('g').attr('class', 'trail');
  const dotsG = g.append('g').attr('class', 'dots');
  const labelG = g.append('g').attr('class', 'labels');

  let regionButtons;        // set by buildLegend()
  let lastSelected = null;
  buildLegend();

  function update(state, duration = 0) {
    watermark.text(state.year);
    const t = svg.transition('year').duration(duration).ease(d3.easeLinear);
    // Dot radius; the selected country gets a minimum size so small ones (e.g. Ireland) stand out.
    const dotR = d => (d.country === state.selected
      ? Math.max(SELECTED_MIN_R, radius(d.total))
      : radius(d.total));

    const pts = model.countries
      .map(c => pointAt(c, state.year))
      .filter(Boolean)
      .sort((a, b) => b.total - a.total); // big dots first so small ones stay on top

    const dots = dotsG.selectAll('circle')
      .data(pts, d => d.country)
      .join(
        enter => enter.append('circle')
          .attr('cx', d => x(d.clean)).attr('cy', d => y(d.intensity)).attr('r', 0)
          .attr('fill', d => REGION_COLORS.get(d.region))
          .on('mouseenter', (e, d) => showTooltip(e, tooltipHtml(d)))
          .on('mousemove', moveTooltip)
          .on('mouseleave', hideTooltip)
          .on('click', (e, d) => onSelect(d.country)),
        upd => upd,
        exit => exit.transition(t).attr('r', 0).remove(),
      )
      .order()
      .classed('selected', d => d.country === state.selected)
      .classed('stale', d => d.stale)
      .style('pointer-events', d => (dotOpacity(d, state) < HIDDEN_BELOW ? 'none' : null));

    dots.transition(t)
      .attr('cx', d => x(d.clean))
      .attr('cy', d => y(d.intensity))
      .attr('r', dotR)
      .attr('opacity', d => dotOpacity(d, state));

    dots.filter(d => d.country === state.selected).raise();

    drawTrail(state, t);
    drawLabel(pts.find(d => d.country === state.selected), t, dotR);
    syncLegend(state);
    lastSelected = state.selected;
  }

  // Path of the selected country through all its years. The faint dashed line shows the
  // whole journey; the solid line grows (via stroke-dashoffset) in step with the moving dot.
  function drawTrail(state, t) {
    const c = model.byName.get(state.selected);
    if (!c) { trailG.selectAll('*').remove(); return; }

    const pts = c.rows.map(r => [x(r.clean), y(r.intensity)]);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const total = cum[cum.length - 1] || 1;
    const shownIdx = Math.min(state.year, c.last) - c.first;
    const shown = shownIdx < 0 ? 0 : cum[shownIdx];
    const path = d3.line()(pts);

    trailG.selectAll('path.trail-full').data([path]).join('path')
      .attr('class', 'trail-full').attr('d', d => d);

    const progress = trailG.selectAll('path.trail-progress').data([path]).join('path')
      .attr('class', 'trail-progress').attr('d', d => d)
      .attr('stroke-dasharray', `${total} ${total}`);
    if (state.selected !== lastSelected) progress.interrupt().attr('stroke-dashoffset', total - shown);
    else progress.transition(t).attr('stroke-dashoffset', total - shown);

    trailG.selectAll('circle.trail-year').data(c.rows, r => `${c.name}-${r.year}`).join('circle')
      .attr('class', 'trail-year')
      .classed('past', r => r.year < state.year)
      .attr('cx', r => x(r.clean)).attr('cy', r => y(r.intensity)).attr('r', 2.2);

    const start = c.rows[0];
    trailG.selectAll('text.trail-start').data([start]).join('text')
      .attr('class', 'trail-start')
      .attr('x', r => x(r.clean) + 5).attr('y', r => y(r.intensity) - 5)
      .text(r => r.year);
  }

  function drawLabel(d, t, dotR) {
    const data = d ? [d] : [];
    const label = labelG.selectAll('text').data(data, d => d.country).join(
      enter => enter.append('text').attr('class', 'country-label')
        .attr('x', d => x(d.clean) + dotR(d) + 4).attr('y', d => y(d.intensity) + 4),
    ).text(d => d.country);
    label.transition(t)
      .attr('x', d => x(d.clean) + dotR(d) + 4)
      .attr('y', d => y(d.intensity) + 4);
  }

  // Legend lives in the empty top-right corner (high clean share + high intensity can't happen).
  function buildLegend() {
    const box = d3.select(el).append('div').attr('class', 'scatter-legend')
      .style('top', `${margin.top + 8}px`).style('right', `${margin.right + 8}px`);

    const head = box.append('div').attr('class', 'legend-title');
    head.append('span').text('Region · click to filter');
    head.append('button').attr('class', 'link-btn').text('show all').on('click', onAllRegions);

    regionButtons = box.append('div').attr('class', 'region-list')
      .selectAll('button').data(model.regions).join('button')
      .attr('class', 'region-btn')
      .on('click', (e, r) => onToggleRegion(r));
    regionButtons.append('span').attr('class', 'swatch').style('background', r => REGION_COLORS.get(r));
    regionButtons.append('span').text(r => r);

    // Size legend: nested circles using the same scale as the dots.
    box.append('div').attr('class', 'legend-title').text('Total generation (TWh)');
    const vals = [10000, 1000, 100];
    const rMax = radius(vals[0]);
    const sw = 170, sh = rMax * 2 + 6;
    const s = box.append('svg').attr('width', sw).attr('height', sh)
      .append('g').attr('transform', `translate(${rMax + 2},${sh - 2})`);
    s.selectAll('circle').data(vals).join('circle').attr('class', 'size-circle')
      .attr('cy', v => -radius(v)).attr('r', v => radius(v));
    s.selectAll('line').data(vals).join('line').attr('class', 'size-tick')
      .attr('x1', 0).attr('x2', rMax + 14)
      .attr('y1', v => -2 * radius(v)).attr('y2', v => -2 * radius(v));
    s.selectAll('text').data(vals).join('text').attr('class', 'size-text')
      .attr('x', rMax + 17).attr('y', v => -2 * radius(v) + 4)
      .text(v => d3.format(',')(v));

    box.append('div').attr('class', 'legend-note')
      .html('Faded: small systems (&lt;1 TWh)<br>Dashed + faded: no newer data (last year shown)');
  }

  function syncLegend(state) {
    regionButtons.classed('off', r => !state.regions.has(r));
  }

  return { update };
}

function tooltipHtml(d) {
  const f1 = d3.format(',.1f');
  const twh = d.total < 10 ? d3.format(',.2f')(d.total) : f1(d.total);
  return `
    <div class="tt-title">${d.country}</div>
    <div class="tt-sub">${d.region} · ${d.year}${d.stale ? ' (latest data)' : ''}</div>
    <table>
      <tr><td>Clean share</td><td>${f1(d.clean)}%</td></tr>
      <tr><td>Carbon intensity</td><td>${d3.format(',.0f')(d.intensity)} g/kWh</td></tr>
      <tr><td>Total generation</td><td>${twh} TWh</td></tr>
    </table>
    <div class="tt-hint">Click to select</div>`;
}
