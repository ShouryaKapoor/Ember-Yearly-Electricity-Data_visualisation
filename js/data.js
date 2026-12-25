// Shared constants, data loading and small helpers used by both views.

export const YEAR_MIN = 2000;
export const YEAR_MAX = 2024;
export const DATA_URL = 'data_cleaned/electricity_clean.csv';

// View A colour = Ember region. Okabe-Ito (colour-blind safe); none of these are used in View B.
export const REGION_COLORS = new Map([
  ['Africa', '#E69F00'],
  ['Asia', '#D55E00'],
  ['Europe', '#0072B2'],
  ['Latin America and Caribbean', '#009E73'],
  ['Middle East', '#CC79A7'],
  ['North America', '#56B4E9'],
  ['Oceania', '#4D4D4D'],
]);

// View B colour = source. Cool = clean, warm/earthy = fossil.
// Listed in stacking order, from the zero line outwards.
export const CLEAN_SOURCES = [
  { key: 'nuclear', label: 'Nuclear', color: '#7B6FB0' },
  { key: 'hydro', label: 'Hydro', color: '#2B5C8A' },
  { key: 'bioenergy', label: 'Bioenergy', color: '#5E9C76' },
  { key: 'other_renewables', label: 'Other renewables', color: '#9CCFC0' },
  { key: 'wind', label: 'Wind', color: '#5AA6D6' },
  { key: 'solar', label: 'Solar', color: '#BCD86C' },
];
export const FOSSIL_SOURCES = [
  { key: 'gas', label: 'Gas', color: '#D08C5B' },
  { key: 'other_fossil', label: 'Other fossil', color: '#E3C4A3' },
  { key: 'coal', label: 'Coal', color: '#5C4033' },
];
export const SOURCES = [...CLEAN_SOURCES, ...FOSSIL_SOURCES];

const sum = (row, list) => list.reduce((acc, s) => acc + row[s.key], 0);
export const cleanTWh = row => sum(row, CLEAN_SOURCES);
export const fossilTWh = row => sum(row, FOSSIL_SOURCES);

function parseRow(r) {
  const num = k => (r[k] === '' ? null : +r[k]);
  const row = {
    country: r.country,
    year: +r.year,
    region: r.region,
    small: r.small_system === 'True',
    total: +r.total_twh,
    intensity: num('intensity'),
    clean: num('clean_share'),
  };
  for (const s of SOURCES) row[s.key] = +r[s.key];
  return row;
}

// One entry per country: { name, region, small, first, last, rows[], byYear Map }
function buildModel(rows) {
  // 2 rows (Martinique 2000-01) have zero generation -> no clean share; skip them.
  rows = rows.filter(r => r.clean !== null && r.intensity !== null);

  const countries = Array.from(d3.group(rows, d => d.country), ([name, rs]) => {
    rs.sort((a, b) => a.year - b.year);
    return {
      name,
      region: rs[0].region,
      small: rs[0].small,
      first: rs[0].year,
      last: rs[rs.length - 1].year,
      rows: rs,
      byYear: new Map(rs.map(r => [r.year, r])),
    };
  }).sort((a, b) => d3.ascending(a.name, b.name));

  return {
    countries,
    byName: new Map(countries.map(c => [c.name, c])),
    regions: [...REGION_COLORS.keys()],
    maxTotal: d3.max(rows, d => d.total),
    maxIntensity: d3.max(rows, d => d.intensity),
  };
}

export async function loadData() {
  const rows = await d3.csv(DATA_URL, parseRow);
  return buildModel(rows);
}

// A country's data point for `year`.
//  - before its first year -> null (not drawn)
//  - after its last year   -> its last point, flagged stale (faded, not removed)
export function pointAt(c, year) {
  if (year < c.first) return null;
  const stale = year > c.last;
  return { ...c.byYear.get(stale ? c.last : year), stale, small: c.small };
}
