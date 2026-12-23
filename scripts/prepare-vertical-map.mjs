import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcPath = path.resolve(__dirname, '../design-assets/Вчасно Вертикальная.svg');
const outSvgPath = path.resolve(__dirname, '../src/assets/map-vertical.svg');
const outTicksPath = path.resolve(__dirname, '../src/lib/stationTicks.ts');

let svg = fs.readFileSync(srcPath, 'utf8');

// 1. Strip XML declaration & Illustrator guide grids (cls-158, cls-79)
svg = svg.replace(/<\?xml[^>]*\?>\s*/, '');
svg = svg.replace(/<g class="cls-158">[\s\S]*?<\/g>\s*<\/g>/, '');
svg = svg.replace(/<g class="cls-79">[\s\S]*?<\/g>\s*<\/g>/, '');

// 2. Replace Illustrator font names with Montserrat
svg = svg.replace(/Montserrat-SemiBold,\s*Montserrat/g, 'Montserrat, sans-serif');

// 3. Tight, maximally large viewBox with comfortable margin so labels never hug screen edges
svg = svg.replace(/viewBox="[^"]+"/, 'viewBox="96 552 648 884"');
svg = svg.replace('<svg ', '<svg class="vmap-svg" ');

// 4. Add vector linearGradients for the 3 transfer hub centers inside <defs>
const hubGradients = `
    <linearGradient id="vmap-hub-red-blue" x1="0%" y1="75%" x2="100%" y2="25%">
      <stop offset="18%" stop-color="#d32c33"/>
      <stop offset="82%" stop-color="#0d79af"/>
    </linearGradient>
    <linearGradient id="vmap-hub-red-green" x1="0%" y1="25%" x2="100%" y2="75%">
      <stop offset="18%" stop-color="#d32c33"/>
      <stop offset="82%" stop-color="#00914d"/>
    </linearGradient>
    <linearGradient id="vmap-hub-green-blue" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="18%" stop-color="#00914d"/>
      <stop offset="82%" stop-color="#0d79af"/>
    </linearGradient>
`;
svg = svg.replace('</defs>', `${hubGradients}  </defs>`);

// 5. Replace the 3 distorted raster+compound transfer hub groups with razor-sharp 3-circle vector hubs
const makeHubSvg = (id, stations, cx, cy, gradId) => `
  <g class="vmap-hub" data-st="${stations}" id="hub-${id}">
    <circle class="vmap-hub-outer" cx="${cx}" cy="${cy}" r="13.2"/>
    <circle class="vmap-hub-gap" cx="${cx}" cy="${cy}" r="9.6"/>
    <circle class="vmap-hub-core" cx="${cx}" cy="${cy}" r="6.7" fill="url(#${gradId})"/>
  </g>`;

svg = svg.replace(
  /<g>\s*<g>\s*<image[^>]*translate\(290\.4 819\.7\)[\s\S]*?<\/g>\s*<path class="cls-42"[\s\S]*?\/>\s*<\/g>/,
  makeHubSvg('maidan', 'maidan-konstytutsii istorychnyi-muzei', 303, 832, 'vmap-hub-red-blue')
);
svg = svg.replace(
  /<g>\s*<g>\s*<image[^>]*translate\(290\.4 947\.7\)[\s\S]*?<\/g>\s*<path class="cls-42"[\s\S]*?\/>\s*<\/g>/,
  makeHubSvg('sportyvna', 'sportyvna metrobudivnykiv', 303, 960, 'vmap-hub-red-green')
);
svg = svg.replace(
  /<g>\s*<g>\s*<image[^>]*translate\(502\.4 883\.7\)[\s\S]*?<\/g>\s*<path class="cls-42"[\s\S]*?\/>\s*<\/g>/,
  makeHubSvg('derzhprom', 'derzhprom universytet', 514.81, 896, 'vmap-hub-green-blue')
);

// 6. Tag base line paths so they turn clean flat gray when a route is active
svg = svg.replace('<path class="cls-63"', '<path class="cls-63 vmap-base-line"');
svg = svg.replace('<line class="cls-64"', '<line class="cls-64 vmap-base-line"');
svg = svg.replace('<path class="cls-60"', '<path class="cls-60 vmap-base-line"');

// 7. Tag every <text> with its station id(s)
const TEXT_MATCHERS = [
  { test: /Майдан Конституції/i, st: 'maidan-konstytutsii istorychnyi-muzei' },
  { test: /Левада/i, st: 'levada' },
  { test: /Вокзальна/i, st: 'vokzalna' },
  { test: /Холодна гора/i, st: 'kholodna-hora' },
  { test: /Спортивна/i, st: 'sportyvna metrobudivnykiv' },
  { test: /Заводська/i, st: 'zavodska' },
  { test: /Турбоатом/i, st: 'turboatom' },
  { test: /Палац Спорту/i, st: 'palats-sportu' },
  { test: /Арм[іi]йська/i, st: 'armiiska' },
  { test: /Масельського/i, st: 'maselskoho' },
  { test: /Тракторний/i, st: 'traktornyi-zavod' },
  { test: /Індустріальна/i, st: 'industrialna' },
  { test: /Центральний/i, st: 'tsentralnyi-rynok' },
  { test: /Захисників/i, st: 'zakhysnykiv-ukrainy' },
  { test: /Бекетова/i, st: 'arkhitektora-beketova' },
  { test: /Держпром/i, st: 'derzhprom universytet' },
  { test: /Наукова/i, st: 'naukova' },
  { test: /Ярослава Мудрого/i, st: 'yaroslava-mudroho' },
  { test: /Київська/i, st: 'kyivska' },
  { test: /Барабашова/i, st: 'akademika-barabashova' },
  { test: /Павлова/i, st: 'akademika-pavlova' },
  { test: /Студентська/i, st: 'studentska' },
  { test: /Салтівська/i, st: 'saltivska' },
  { test: /Ботанічний сад/i, st: 'botanichnyi-sad' },
  { test: /23 Серпня/i, st: '23-serpnia' },
  { test: /Олексіївська/i, st: 'oleksiivska' },
  { test: /Перемога/i, st: 'peremoha' },
];

let taggedTexts = 0;
svg = svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/g, (full, attrs, inner) => {
  const plain = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const match = TEXT_MATCHERS.find((m) => m.test.test(plain));
  if (!match) return full;
  taggedTexts++;
  const clsMerged = attrs.replace(/class="([^"]*)"/, 'class="$1 vmap-label"');
  return `<text${clsMerged} data-st="${match.st}">${inner}</text>`;
});

// 8. Strip the gradient underlay <rect> under each station tick, keep ONLY the solid station tick <rect>,
//    and export exact tick geometry to src/lib/stationTicks.ts for synchronized animated overlay!
const STATION_COORDS = [
  { id: 'kholodna-hora', x: 303, y: 640 },
  { id: 'vokzalna', x: 303, y: 704 },
  { id: 'tsentralnyi-rynok', x: 303, y: 768 },
  { id: 'levada', x: 303, y: 896 },
  { id: 'zavodska', x: 303, y: 1024 },
  { id: 'turboatom', x: 303, y: 1088 },
  { id: 'palats-sportu', x: 303, y: 1152 },
  { id: 'armiiska', x: 303, y: 1216 },
  { id: 'maselskoho', x: 303, y: 1280 },
  { id: 'traktornyi-zavod', x: 303, y: 1344 },
  { id: 'industrialna', x: 303, y: 1408 },
  { id: 'peremoha', x: 525, y: 576 },
  { id: 'oleksiivska', x: 525, y: 640 },
  { id: '23-serpnia', x: 525, y: 704 },
  { id: 'botanichnyi-sad', x: 525, y: 768 },
  { id: 'naukova', x: 525, y: 832 },
  { id: 'arkhitektora-beketova', x: 456, y: 936 },
  { id: 'zakhysnykiv-ukrainy', x: 400, y: 968 },
  { id: 'yaroslava-mudroho', x: 525, y: 1024 },
  { id: 'kyivska', x: 525, y: 1088 },
  { id: 'akademika-barabashova', x: 525, y: 1152 },
  { id: 'akademika-pavlova', x: 525, y: 1216 },
  { id: 'studentska', x: 525, y: 1280 },
  { id: 'saltivska', x: 525, y: 1344 },
];

const COLOR_BY_CLASS = {
  'cls-37': '#d32c33',
  'cls-52': '#0d79af',
  'cls-164': '#00914d',
};

const exportedTicks = {};
let strippedGradients = 0;

svg = svg.replace(/<g>(\s*<rect\b[\s\S]*?)<\/g>/g, (full, inner) => {
  const rects = [...inner.matchAll(/<rect\b([^>]*)\/>/g)].map((m) => m[1]);
  if (rects.length < 2) return full;

  // Keep only the solid-color station tick rect (cls-37, cls-52, cls-164)
  const solidAttr = rects.find((r) => /class="(cls-37|cls-52|cls-164)"/.test(r));
  if (!solidAttr) return full;

  const xm = solidAttr.match(/\bx="([\d.]+)"/);
  const ym = solidAttr.match(/\by="([\d.]+)"/);
  const wm = solidAttr.match(/\bwidth="([\d.]+)"/);
  const hm = solidAttr.match(/\bheight="([\d.]+)"/);
  const cm = solidAttr.match(/\bclass="(cls-37|cls-52|cls-164)"/);
  const tm = solidAttr.match(/\btransform="([^"]+)"/);
  if (!xm || !ym || !wm || !hm || !cm) return full;

  const rx = Number(xm[1]);
  const ry = Number(ym[1]);
  let best = null;
  let bestDist = Infinity;
  for (const sc of STATION_COORDS) {
    const d = Math.hypot(sc.x - rx, sc.y - ry);
    if (d < bestDist) {
      bestDist = d;
      best = sc;
    }
  }
  if (!best || bestDist >= 25) return full;

  strippedGradients++;
  exportedTicks[best.id] = {
    x: Number(xm[1]),
    y: Number(ym[1]),
    width: Number(wm[1]),
    height: Number(hm[1]),
    color: COLOR_BY_CLASS[cm[1]],
    ...(tm ? { transform: tm[1] } : {}),
  };

  return `<g class="vmap-tick" data-st="${best.id}">\n    <rect${solidAttr}/>\n  </g>`;
});

fs.writeFileSync(outSvgPath, svg, 'utf8');
fs.writeFileSync(
  outTicksPath,
  `// Auto-generated by scripts/prepare-vertical-map.mjs\nexport interface StationTickGeom {\n  x: number;\n  y: number;\n  width: number;\n  height: number;\n  color: string;\n  transform?: string;\n}\n\nexport const STATION_TICKS: Record<string, StationTickGeom> = ${JSON.stringify(
    exportedTicks,
    null,
    2
  )};\n`,
  'utf8'
);

console.log(
  `Generated map-vertical.svg (${(svg.length / 1024).toFixed(1)} KB) | strippedGradients=${strippedGradients} | taggedTexts=${taggedTexts}`
);
