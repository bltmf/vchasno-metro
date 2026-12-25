import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_URL = 'https://www.metro.kharkiv.ua/';
const ENTRY_URL = 'https://www.metro.kharkiv.ua/hkrafiky-krukhu-poizdiv/';

// Canonical station definitions in exact physical order along each line
export const LINES = [
  {
    id: 'kholodnohirsko-zavodska',
    number: 1,
    name: 'Холодногірсько-заводська лінія',
    shortName: 'Холодногірсько-заводська',
    color: '#D92B2B',
    stations: [
      { id: 'kholodna-hora', name: 'Холодна гора' },
      { id: 'vokzalna', name: 'Вокзальна' },
      { id: 'tsentralnyi-rynok', name: 'Центральний ринок' },
      { id: 'maidan-konstytutsii', name: 'Майдан Конституції' },
      { id: 'levada', name: 'Левада' },
      { id: 'sportyvna', name: 'Спортивна' },
      { id: 'zavodska', name: 'Заводська' },
      { id: 'turboatom', name: 'Турбоатом' },
      { id: 'palats-sportu', name: 'Палац Спорту' },
      { id: 'armiiska', name: 'Армійська' },
      { id: 'maselskoho', name: 'Ім. О.С. Масельського' },
      { id: 'traktornyi-zavod', name: 'Тракторний завод' },
      { id: 'industrialna', name: 'Індустріальна' },
    ],
  },
  {
    id: 'saltivska',
    number: 2,
    name: 'Салтівська лінія',
    shortName: 'Салтівська',
    color: '#1F6FEB',
    stations: [
      { id: 'istorychnyi-muzei', name: 'Історичний музей' },
      { id: 'universytet', name: 'Університет' },
      { id: 'yaroslava-mudroho', name: 'Ярослава Мудрого' },
      { id: 'kyivska', name: 'Київська' },
      { id: 'akademika-barabashova', name: 'Академіка Барабашова' },
      { id: 'akademika-pavlova', name: 'Академіка Павлова' },
      { id: 'studentska', name: 'Студентська' },
      { id: 'saltivska', name: 'Салтівська' },
    ],
  },
  {
    id: 'oleksiivska',
    number: 3,
    name: 'Олексіївська лінія',
    shortName: 'Олексіївська',
    color: '#1E9E54',
    stations: [
      { id: 'peremoha', name: 'Перемога' },
      { id: 'oleksiivska', name: 'Олексіївська' },
      { id: '23-serpnia', name: '23 Серпня' },
      { id: 'botanichnyi-sad', name: 'Ботанічний сад' },
      { id: 'naukova', name: 'Наукова' },
      { id: 'derzhprom', name: 'Держпром' },
      { id: 'arkhitektora-beketova', name: 'Архітектора Бекетова' },
      { id: 'zakhysnykiv-ukrainy', name: 'Захисників України' },
      { id: 'metrobudivnykiv', name: 'Метробудівників' },
    ],
  },
];

export const TRANSFERS = [
  { from: 'universytet', to: 'derzhprom', minutes: 3 },
  { from: 'istorychnyi-muzei', to: 'maidan-konstytutsii', minutes: 2 },
  { from: 'metrobudivnykiv', to: 'sportyvna', minutes: 4 },
];

function decodeEntities(str) {
  return str
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&rsquo;|&#039;/gi, '’')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeName(raw) {
  return raw
    .toLowerCase()
    .replace(/[«»"'’`ʼ]/g, '')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Build lookup map for station names (including possible legacy/spelling aliases)
const STATION_BY_NORM = new Map();
for (const line of LINES) {
  line.stations.forEach((st, idx) => {
    st.lineId = line.id;
    st.order = idx;
    STATION_BY_NORM.set(normalizeName(st.name), st);
  });
}
// Common variations on metro.kharkiv.ua just in case
const ALIASES = {
  'героїв праці': 'saltivska',
  'південний вокзал': 'vokzalna',
  'проспект гагаріна': 'levada',
  'завод ім малишева': 'zavodska',
  'завод імені малишева': 'zavodska',
  'пушкінська': 'yaroslava-mudroho',
  'імені о с масельського': 'maselskoho',
  'ім о с масельського': 'maselskoho',
  'масельського': 'maselskoho',
  'палац спорту': 'palats-sportu',
};
for (const [alias, id] of Object.entries(ALIASES)) {
  for (const line of LINES) {
    const found = line.stations.find((s) => s.id === id);
    if (found) STATION_BY_NORM.set(alias, found);
  }
}

function resolveStation(rawName) {
  const norm = normalizeName(rawName);
  if (!norm || norm.length < 3) return null;
  if (STATION_BY_NORM.has(norm)) return STATION_BY_NORM.get(norm);
  for (const [key, st] of STATION_BY_NORM.entries()) {
    if (norm.includes(key) || key.includes(norm)) return st;
  }
  return null;
}

function resolveUrl(href) {
  if (href.startsWith('http://') || href.startsWith('https://')) return href;
  return new URL(href.replace(/^\//, ''), ROOT_URL).toString();
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'VchasnoKharkivMetroSync/1.0 (+https://t.me/vchasno_khmetro_bot)' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

function extractContentBlock(html) {
  const match = html.match(/<div class="content-text[^"]*">([\s\S]*?)<div class="clearfix">/i);
  if (!match) throw new Error('Could not find .content-text block');
  return match[1];
}

function extractLinks(blockHtml) {
  const links = [];
  const re = /<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(blockHtml)) !== null) {
    links.push({
      url: resolveUrl(m[1]),
      text: stripTags(m[2]),
    });
  }
  return links;
}

function parseTable(tableHtml, anomalies, contextLabel) {
  const departures = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch;
  while ((rowMatch = rowRe.exec(tableHtml)) !== null) {
    const cells = [];
    const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let cellMatch;
    while ((cellMatch = cellRe.exec(rowMatch[1])) !== null) {
      cells.push(stripTags(cellMatch[1]));
    }
    if (cells.length === 0) continue;

    const hourRaw = cells[0].replace(/\s+/g, '');
    const hourMatch = hourRaw.match(/^(\d{1,2}):?$/);
    if (!hourMatch) {
      if (hourRaw !== '') {
        anomalies.push(`${contextLabel}: Unexpected hour cell "${cells[0]}"`);
      }
      continue;
    }
    const hour = Number(hourMatch[1]);
    if (hour < 0 || hour > 24) {
      anomalies.push(`${contextLabel}: Out-of-range hour ${hour}`);
      continue;
    }

    for (let i = 1; i < cells.length; i++) {
      const rawCell = cells[i].replace(/\s+/g, '');
      if (!rawCell) continue;
      const minMatch = rawCell.match(/^(\d{1,2})(\*)?$/);
      if (!minMatch) {
        anomalies.push(`${contextLabel} (hour ${hour}): Unexpected minute cell "${cells[i]}"`);
        continue;
      }
      const minute = Number(minMatch[1]);
      const beforeCloseRequired = Boolean(minMatch[2]);
      if (minute < 0 || minute > 59) {
        anomalies.push(`${contextLabel} (hour ${hour}): Out-of-range minute ${minute}`);
        continue;
      }
      // Note: hours like 0:xx after 23:xx (if any) would be >= 24*60, handle midnight wrap
      const totalMinutes = (hour < 4 ? hour + 24 : hour) * 60 + minute;
      departures.push({
        t: totalMinutes,
        time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        star: beforeCloseRequired || undefined,
      });
    }
  }
  return departures;
}

function parseStationPage(html, expectedStation, dayType, url, anomalies) {
  const block = extractContentBlock(html);

  // Pair each direction header with the table that follows it
  // Let's locate all direction headers and all tables in order
  const tokenRe = /(<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>|<p[^>]*>[\s\S]*?<\/p>|<table[\s\S]*?<\/table>)/gi;
  let currentTargetStation = null;
  let currentRawHeading = null;
  const directions = {};

  let m;
  while ((m = tokenRe.exec(block)) !== null) {
    const chunk = m[1];
    if (/^<table/i.test(chunk)) {
      if (!currentTargetStation) {
        anomalies.push(`[${dayType}] ${expectedStation.name}: Found <table> without preceding direction heading (${url})`);
        continue;
      }
      const label = `[${dayType}] ${expectedStation.name} -> ${currentTargetStation.name}`;
      const deps = parseTable(chunk, anomalies, label);

      // Verify monotonic timestamps
      for (let i = 1; i < deps.length; i++) {
        if (deps[i].t <= deps[i - 1].t) {
          anomalies.push(`${label}: Non-monotonic times ${deps[i - 1].time} -> ${deps[i].time}`);
        }
      }
      directions[currentTargetStation.id] = deps;
      currentTargetStation = null;
    } else {
      const text = stripTags(chunk);
      if (/НАПРЯМК/i.test(text)) {
        currentRawHeading = text;
        const quoteMatch = text.match(/«([^»]+)»/) || text.match(/СТАНЦІЇ\s+(.+)$/i);
        const targetRaw = quoteMatch ? quoteMatch[1] : text;
        const resolved = resolveStation(targetRaw);
        if (!resolved) {
          anomalies.push(`[${dayType}] ${expectedStation.name}: Could not resolve direction target in "${text}"`);
        } else {
          currentTargetStation = resolved;
        }
      }
    }
  }

  return directions;
}

async function mapConcurrent(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const cur = idx++;
      results[cur] = await fn(items[cur], cur);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

function median(arr) {
  if (!arr.length) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

async function main() {
  console.log(`Fetching root schedule page: ${ENTRY_URL}`);
  const entryHtml = await fetchHtml(ENTRY_URL);
  const dayLinks = extractLinks(extractContentBlock(entryHtml));

  const dayPages = {};
  for (const l of dayLinks) {
    if (/будні/i.test(l.text)) dayPages.weekday = l.url;
    else if (/вихідні/i.test(l.text)) dayPages.weekend = l.url;
  }
  if (!dayPages.weekday || !dayPages.weekend) {
    throw new Error(`Failed to find weekday/weekend links: ${JSON.stringify(dayLinks)}`);
  }

  const anomalies = [];
  const schedules = { weekday: {}, weekend: {} };

  for (const [dayType, dayUrl] of Object.entries(dayPages)) {
    const dayHtml = await fetchHtml(dayUrl);
    const lineLinks = extractLinks(extractContentBlock(dayHtml));
    console.log(`[${dayType}] Found ${lineLinks.length} line links`);

    const stationTasks = [];
    for (const lineLink of lineLinks) {
      const lineHtml = await fetchHtml(lineLink.url);
      const stLinks = extractLinks(extractContentBlock(lineHtml));
      for (const stLink of stLinks) {
        const st = resolveStation(stLink.text);
        if (!st) {
          anomalies.push(`[${dayType}] Unknown station link "${stLink.text}" (${stLink.url})`);
          continue;
        }
        stationTasks.push({ st, url: stLink.url });
      }
    }

    console.log(`[${dayType}] Fetching ${stationTasks.length} station pages...`);
    await mapConcurrent(stationTasks, 5, async ({ st, url }) => {
      const html = await fetchHtml(url);
      const dirs = parseStationPage(html, st, dayType, url, anomalies);
      schedules[dayType][st.id] = dirs;
    });
  }

  // Compute segment travel times between adjacent stations along each line
  // using mid-day trains (10:00 - 16:00) where headways are steady (~10 min) and no depot insertions happen!
  const segmentMinutes = {};
  console.log('\n=== COMPUTED SEGMENT TRAVEL TIMES (ADJACENT STATIONS) ===');

  for (const line of LINES) {
    console.log(`\nLine ${line.number}: ${line.name}`);
    const sts = line.stations;
    const firstTerminal = sts[0].id;
    const lastTerminal = sts[sts.length - 1].id;

    for (let i = 0; i < sts.length - 1; i++) {
      const a = sts[i];
      const b = sts[i + 1];

      const forwardDiffs = [];
      if (b.id !== lastTerminal) {
        const depsA = (schedules.weekday[a.id]?.[lastTerminal] || []).filter((d) => d.t >= 600 && d.t <= 960);
        const depsB = schedules.weekday[b.id]?.[lastTerminal] || [];
        for (const da of depsA) {
          const match = depsB.find((db) => db.t >= da.t + 1 && db.t <= da.t + 6);
          if (match) forwardDiffs.push(match.t - da.t);
        }
      }

      const backwardDiffs = [];
      if (a.id !== firstTerminal) {
        const depsB = (schedules.weekday[b.id]?.[firstTerminal] || []).filter((d) => d.t >= 600 && d.t <= 960);
        const depsA = schedules.weekday[a.id]?.[firstTerminal] || [];
        for (const db of depsB) {
          const match = depsA.find((da) => da.t >= db.t + 1 && da.t <= db.t + 6);
          if (match) backwardDiffs.push(match.t - db.t);
        }
      }

      const medFwd = median(forwardDiffs);
      const medBwd = median(backwardDiffs);
      const chosenFwd = medFwd ?? medBwd ?? 2;
      const chosenBwd = medBwd ?? medFwd ?? 2;

      segmentMinutes[`${a.id}->${b.id}`] = chosenFwd;
      segmentMinutes[`${b.id}->${a.id}`] = chosenBwd;

      console.log(
        `  ${a.name} <-> ${b.name}: fwd=${medFwd ?? '(terminal, using bwd=' + chosenFwd + ')'} min | bwd=${medBwd ?? '(terminal, using fwd=' + chosenBwd + ')'} min`
      );
    }
  }

  // Auto-heal single-cell official website typos (e.g. 19:05 instead of 19:57) using neighbor stations
  const autoFixes = [];
  for (const [dayType, daySched] of Object.entries(schedules)) {
    for (const line of LINES) {
      const sts = line.stations;
      const targets = [
        { dirId: sts[sts.length - 1].id, step: 1 },
        { dirId: sts[0].id, step: -1 },
      ];
      for (const { dirId, step } of targets) {
        for (let idx = 0; idx < sts.length; idx++) {
          const st = sts[idx];
          const list = daySched[st.id]?.[dirId];
          if (!list) continue;
          for (let k = 1; k < list.length; k++) {
            if (list[k].t <= list[k - 1].t) {
              const prevBound = list[k - 1].t;
              const nextBound = k + 1 < list.length ? list[k + 1].t : prevBound + 30;
              // Estimate from upstream or downstream neighbor station
              let inferred = null;
              const prevSt = sts[idx - step];
              const nextSt = sts[idx + step];
              if (prevSt && daySched[prevSt.id]?.[dirId]) {
                const seg = segmentMinutes[`${prevSt.id}->${st.id}`] || 2;
                const cand = daySched[prevSt.id][dirId].find(
                  (d) => d.t + seg > prevBound && d.t + seg < nextBound
                );
                if (cand) inferred = cand.t + seg;
              }
              if (inferred === null && nextSt && daySched[nextSt.id]?.[dirId]) {
                const seg = segmentMinutes[`${st.id}->${nextSt.id}`] || 2;
                const cand = daySched[nextSt.id][dirId].find(
                  (d) => d.t - seg > prevBound && d.t - seg < nextBound
                );
                if (cand) inferred = cand.t - seg;
              }
              if (inferred !== null) {
                const h = Math.floor(inferred / 60) % 24;
                const m = inferred % 60;
                const fixedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                autoFixes.push(
                  `[${dayType}] ${st.name} -> ${dirId}: healed official typo ${list[k].time} => ${fixedTime} (between ${list[k - 1].time} and ${list[k + 1]?.time ?? 'end'})`
                );
                list[k].t = inferred;
                list[k].time = fixedTime;
              }
            }
          }
        }
      }
    }
  }
  if (autoFixes.length) {
    console.log(`\n=== AUTO-HEALED TYPOS (${autoFixes.length}) ===`);
    for (const f of autoFixes) console.log('  *', f);
  }

  // Check train counts across stations on each line to detect depot short-turns!
  console.log('\n=== TRAIN COUNTS PER STATION (WEEKDAY) ===');
  for (const line of LINES) {
    console.log(`\nLine ${line.number}: ${line.name}`);
    const firstId = line.stations[0].id;
    const lastId = line.stations[line.stations.length - 1].id;
    for (const st of line.stations) {
      const toLast = schedules.weekday[st.id]?.[lastId]?.length ?? '-';
      const toFirst = schedules.weekday[st.id]?.[firstId]?.length ?? '-';
      const starsLast = (schedules.weekday[st.id]?.[lastId] || []).filter((d) => d.star).length;
      const starsFirst = (schedules.weekday[st.id]?.[firstId] || []).filter((d) => d.star).length;
      console.log(
        `  ${st.name.padEnd(24)} | -> ${line.stations[line.stations.length - 1].name}: ${String(toLast).padStart(3)} (*${starsLast}) | -> ${line.stations[0].name}: ${String(toFirst).padStart(3)} (*${starsFirst})`
      );
    }
  }

  console.log(`\n=== ANOMALIES (${anomalies.length}) ===`);
  for (const a of anomalies) console.log('  !', a);

  // Strict completeness check: never overwrite schedule.json with partial/empty data if website markup changes
  const validationErrors = [];
  for (const dayType of ['weekday', 'weekend']) {
    const daySched = schedules[dayType];
    for (const line of LINES) {
      const firstId = line.stations[0].id;
      const lastId = line.stations[line.stations.length - 1].id;
      for (let i = 0; i < line.stations.length; i++) {
        const st = line.stations[i];
        const stDirs = daySched[st.id];
        if (!stDirs) {
          validationErrors.push(`[${dayType}] Missing station "${st.name}"`);
          continue;
        }
        const expectedDirs = [];
        if (i < line.stations.length - 1) expectedDirs.push(lastId);
        if (i > 0) expectedDirs.push(firstId);
        for (const dirId of expectedDirs) {
          const count = stDirs[dirId]?.length ?? 0;
          if (count < 30) {
            validationErrors.push(
              `[${dayType}] Station "${st.name}" -> "${dirId}" has only ${count} departures`
            );
          }
        }
      }
    }
  }
  if (validationErrors.length > 0) {
    throw new Error(
      `Schedule validation failed (${validationErrors.length} issues), aborting without writing schedule.json:\n` +
        validationErrors.slice(0, 12).join('\n')
    );
  }

  const output = {
    updatedAt: new Date().toISOString(),
    source: ENTRY_URL,
    lines: LINES,
    transfers: TRANSFERS,
    segmentMinutes,
    schedules,
  };

  const outPath = path.resolve(__dirname, '../public/data/schedule.json');
  await fs.writeFile(outPath, JSON.stringify(output, null, 2), 'utf8');
  const compactSize = Buffer.byteLength(JSON.stringify(output), 'utf8');
  console.log(`\nSaved ${outPath} (minified size: ${(compactSize / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
