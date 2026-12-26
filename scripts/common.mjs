const TEAMS = ['Butler', 'Creighton', 'DePaul', 'Georgetown', 'Marquette', 'Providence', 'Seton Hall', "St. John's", 'UConn', 'Villanova', 'Xavier'];
const CONFS = ['Big East', 'ACC', 'Big 12', 'Big Ten', 'SEC'];
const EXPECT = [11, 18, 16, 18, 16];
const RANKS = ['KPI', 'KenPom', 'BPI', 'SOR', 'WAB', 'Torvik'];
const SECTIONS = ['Overview', 'Team Résumés', 'Conference Comparison', 'Schedule & Results', 'NET Trends', 'Team Statistics'];
const $ = id => document.getElementById(id),
  esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
const text = v => String(v ?? '').trim(),
  num = v => v === null || v === undefined || text(v) === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null,
  rank = v => {
    let n = num(v);
    return n !== null && n > 0 && Number.isInteger(n) ? n : null;
  },
  fmt = (v, d = 0) => v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(d),
  pct = v => v == null ? '—' : (100 * v).toFixed(1) + '%',
  signed = v => v == null ? '—' : (v > 0 ? '+' : '') + fmt(v),
  avg = a => {
    a = a.filter(v => v != null && Number.isFinite(v));
    return a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  },
  sum = a => a.reduce((s, v) => s + (v ?? 0), 0),
  date = v => {
    if (!text(v)) return '';
    let n = num(v);
    let d = n !== null ? new Date(Date.UTC(1899, 11, 30) + n * 86400000) : new Date(v);
    return Number.isNaN(+d) ? '' : d.toISOString().slice(0, 10);
  },
  dateLabel = v => v ? new Date(v + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }) : 'Not supplied';
const clean = v => text(v).replace(/\s*\((AQ|NIT|AUTO|AT-LARGE)\)\s*$/ig, '').trim();
const alias = {
  'connecticut': 'uconn',
  'st johns ny': 'st johns',
  'saint johns': 'st johns',
  'saint johns ny': 'st johns',
  'fairleigh dickinson': 'fdu',
  'maryland eastern shore': 'umes',
  'south fla': 'south florida',
  'west ga': 'west georgia',
  'niu': 'northern illinois',
  'north ala': 'north alabama',
  'long island': 'liu',
  'loyola maryland': 'loyola md',
  'loyola (md)': 'loyola md',
  'saint peters': 'st peters',
  'saint marys': 'st marys',
  'mount saint marys': 'mount st marys',
  'umkc': 'kansas city',
  'nc state': 'north carolina state',
  'nc st': 'north carolina state',
  'fiu': 'florida international',
  'umass lowell': 'massachusetts lowell'
};
function key(v) {
  let k = clean(v).toLowerCase().replace(/[.’']/g, '').replace(/\s+/g, ' ').replace(/\(ny\)/g, 'ny').trim();
  return alias[k] || k;
}
const conf = v => CONFS.find(c => c.toLowerCase() === text(v).toLowerCase()) || text(v),
  be = v => conf(v) === 'Big East',
  display = v => be(v) ? 'BIG EAST' : v;
function record(v) {
  let m = text(v).match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  return m ? [+m[1], +m[2]] : null;
}
const recstr = r => r ? r.join('–') : '—',
  recsum = a => a.length && a.every(Boolean) ? [sum(a.map(r => r[0])), sum(a.map(r => r[1]))] : null,
  wp = r => r && r[0] + r[1] > 0 ? r[0] / (r[0] + r[1]) : null,
  games = r => r ? r[0] + r[1] : null;
function quadrant(n, s) {
  if (!rank(n)) return null;
  let bounds = {
    home: [30, 75, 160],
    neutral: [50, 100, 200],
    away: [75, 135, 240]
  }[text(s).toLowerCase()];
  if (!bounds) return null;
  return 1 + bounds.filter(b => n > b).length;
}

const WEEK_MS = 7 * 86400000;
function archiveRows(tracker, previous) {
  const seasonStart = season => text(season).match(/\d{4}/)?.[0];
  const year = seasonStart(tracker.season);
  const firstDate = year === '2026' ? '2026-12-07' : year ? year + '-11-01' : '';
  const prior = previous && year && seasonStart(previous.season) === year ? previous.history : [];
  const archive = new Map();
  const isWeeklyDate = day => day && day >= firstDate && (!tracker.trackerDate || day <= tracker.trackerDate) && new Date(day).getUTCDay() === 1;
  for (const row of [...prior, ...tracker.history]) {
    if (!isWeeklyDate(row.date)) continue;
    const values = {
      ...archive.get(row.date)?.values
    };
    for (const [id, net] of Object.entries(row.values)) {
      if (rank(net)) values[id] = net;
    }
    archive.set(row.date, {
      date: row.date,
      values
    });
  }
  // Only a Monday NCAA export can supply or revise the week's snapshot.
  const teams = tracker.ncaa.filter(t => be(t.conf));
  if (isWeeklyDate(tracker.trackerDate) && teams.length === TEAMS.length) {
    const values = Object.fromEntries(teams.map(t => [key(t.name), t.net]));
    if (TEAMS.every(name => values[key(name)])) archive.set(tracker.trackerDate, {
      date: tracker.trackerDate,
      values
    });
  }
  return [...archive.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export {TEAMS,CONFS,EXPECT,RANKS,key,conf,be,text,num,rank,date,record,recsum,wp,quadrant,archiveRows};
