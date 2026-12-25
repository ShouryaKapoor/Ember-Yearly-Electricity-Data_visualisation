// Loads the data, owns the shared state and keeps both views linked.
// Views never change state themselves: they call the handlers below, which update
// `state` and then redraw both views.
import { loadData, YEAR_MIN, YEAR_MAX, CLEAN_SOURCES, FOSSIL_SOURCES } from './data.js';
import { createScatter } from './scatter.js';
import { createMix } from './mix.js';

const PLAY_STEP_MS = 700;   // time per year while playing
const SCRUB_MS = 200;       // transition while dragging the slider

const state = {
  year: YEAR_MAX,
  selected: 'Ireland',
  regions: new Set(),       // visible regions (all, once data is loaded)
  hideSmall: false,
};

let model, scatter, mix, timer = null;

const $ = sel => document.querySelector(sel);
const slider = $('#year-slider');
const yearLabel = $('#year-label');
const playBtn = $('#play-btn');
const search = $('#country-search');
const smallToggle = $('#small-toggle');

// ---------- state changes ----------
function render(duration = 0) {
  slider.value = state.year;
  yearLabel.textContent = state.year;
  scatter.update(state, duration);
  mix.update(state);
}

function setYear(year, duration = 0) {
  state.year = Math.max(YEAR_MIN, Math.min(YEAR_MAX, year));
  render(duration);
}

function select(name) {
  if (!model.byName.has(name)) return false;
  state.selected = name;
  search.value = '';
  render(300);
  return true;
}

const handlers = {
  onSelect: select,
  onYear: year => { stop(); setYear(year, SCRUB_MS); },
  onToggleRegion: region => {
    if (state.regions.has(region)) state.regions.delete(region);
    else state.regions.add(region);
    render(300);
  },
  onAllRegions: () => { state.regions = new Set(model.regions); render(300); },
};

// ---------- animation ----------
function play() {
  if (state.year >= YEAR_MAX) setYear(YEAR_MIN, 0);
  playBtn.textContent = '❚❚ Pause';
  playBtn.classList.add('playing');
  // setInterval rather than d3.interval: d3.interval "catches up" missed ticks, so after
  // returning from a background tab the animation would race through several years.
  timer = setInterval(() => {
    if (state.year >= YEAR_MAX) { stop(); return; }
    setYear(state.year + 1, PLAY_STEP_MS);
  }, PLAY_STEP_MS);
}

function stop() {
  clearInterval(timer);
  timer = null;
  playBtn.textContent = '▶ Play';
  playBtn.classList.remove('playing');
}

// ---------- controls ----------
function wireControls() {
  slider.min = YEAR_MIN;
  slider.max = YEAR_MAX;
  slider.addEventListener('input', () => { stop(); setYear(+slider.value, SCRUB_MS); });
  playBtn.addEventListener('click', () => (timer ? stop() : play()));

  smallToggle.addEventListener('change', () => { state.hideSmall = smallToggle.checked; render(300); });

  // Country search: datalist suggestions; select on exact (case-insensitive) match.
  d3.select('#country-list').selectAll('option').data(model.countries).join('option')
    .attr('value', c => c.name);
  const byLower = new Map(model.countries.map(c => [c.name.toLowerCase(), c.name]));
  const trySelect = () => {
    const name = byLower.get(search.value.trim().toLowerCase());
    search.classList.toggle('invalid', !!search.value && !name);
    if (name) select(name);
  };
  search.addEventListener('change', trySelect);
  search.addEventListener('input', e => {
    search.classList.remove('invalid');
    // Picking from the datalist selects immediately; ordinary typing waits for Enter
    // (otherwise typing "Niger" would select Niger before you reach "Nigeria").
    if (e.inputType === 'insertReplacementText' || !e.inputType) trySelect();
  });

  // Keyboard: space = play/pause, arrows = step a year (when not typing in the search box)
  window.addEventListener('keydown', e => {
    if (e.target === search) return;
    if (e.code === 'Space') { e.preventDefault(); timer ? stop() : play(); }
    if (e.target === slider) return; // the slider handles its own arrows
    if (e.code === 'ArrowRight') { stop(); setYear(state.year + 1, SCRUB_MS); }
    if (e.code === 'ArrowLeft') { stop(); setYear(state.year - 1, SCRUB_MS); }
  });
}

function buildSourceLegend() {
  const group = (sel, list) => d3.select(sel).selectAll('span.item')
    .data(list.slice().reverse()).join('span').attr('class', 'item')
    .html(s => `<span class="swatch" style="background:${s.color}"></span>${s.label}`);
  group('#legend-clean', CLEAN_SOURCES);
  group('#legend-fossil', FOSSIL_SOURCES);
}

// Views size themselves from their containers, so rebuild them on resize.
function buildViews() {
  scatter = createScatter($('#scatter'), model, handlers);
  mix = createMix($('#mix-chart'), $('#mix-summary'), model, handlers);
  render(0);
}

async function init() {
  try {
    model = await loadData();
  } catch (err) {
    console.error(err);
    $('#scatter').innerHTML = `<p class="error">Could not load the data.
      If you opened index.html directly, serve the folder instead
      (e.g. <code>python -m http.server</code>) and open <code>http://localhost:8000</code>.</p>`;
    return;
  }
  state.regions = new Set(model.regions);
  wireControls();
  buildSourceLegend();
  buildViews();

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(buildViews, 150);
  });
}

init();
