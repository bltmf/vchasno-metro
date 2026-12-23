import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const svg = fs.readFileSync(path.resolve(__dirname, '../design-assets/Вестибюль.svg'), 'utf8');

const STATIONS = [
  ['kholodna-hora', 329],
  ['vokzalna', 357],
  ['tsentralnyi-rynok', 385],
  ['maidan-konstytutsii', 413],
  ['levada', 440],
  ['sportyvna', 468],
  ['zavodska', 496],
  ['turboatom', 524],
  ['palats-sportu', 551],
  ['armiiska', 579],
  ['maselskoho', 607],
  ['traktornyi-zavod', 635],
  ['industrialna', 662],
  ['saltivska', 729],
  ['studentska', 757],
  ['akademika-pavlova', 785],
  ['akademika-barabashova', 813],
  ['kyivska', 840],
  ['yaroslava-mudroho', 868],
  ['universytet', 896],
  ['istorychnyi-muzei', 924],
  ['peremoha', 991],
  ['oleksiivska', 1019],
  ['23-serpnia', 1046],
  ['botanichnyi-sad', 1074],
  ['naukova', 1102],
  ['derzhprom', 1130],
  ['arkhitektora-beketova', 1157],
  ['zakhysnykiv-ukrainy', 1185],
  ['metrobudivnykiv', 1213],
];

function bbox(tag, attrs) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    cx = 0,
    cy = 0;
  const upd = (x, y) => {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  };
  if (tag === 'path') {
    const d = attrs.match(/\bd="([^"]+)"/)?.[1] || '';
    for (const cmd of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
      const c = cmd[1];
      const nums = (cmd[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
      if (c === 'M' || c === 'L') {
        for (let i = 0; i < nums.length; i += 2) {
          cx = nums[i];
          cy = nums[i + 1];
          upd(cx, cy);
        }
      } else if (c === 'm' || c === 'l') {
        for (let i = 0; i < nums.length; i += 2) {
          cx += nums[i];
          cy += nums[i + 1];
          upd(cx, cy);
        }
      } else if (c === 'H') {
        for (const n of nums) {
          cx = n;
          upd(cx, cy);
        }
      } else if (c === 'h') {
        for (const n of nums) {
          cx += n;
          upd(cx, cy);
        }
      } else if (c === 'V') {
        for (const n of nums) {
          cy = n;
          upd(cx, cy);
        }
      } else if (c === 'v') {
        for (const n of nums) {
          cy += n;
          upd(cx, cy);
        }
      } else if (c === 'C') {
        for (let i = 0; i < nums.length; i += 6) {
          upd(nums[i], nums[i + 1]);
          upd(nums[i + 2], nums[i + 3]);
          cx = nums[i + 4];
          cy = nums[i + 5];
          upd(cx, cy);
        }
      } else if (c === 'c') {
        for (let i = 0; i < nums.length; i += 6) {
          upd(cx + nums[i], cy + nums[i + 1]);
          upd(cx + nums[i + 2], cy + nums[i + 3]);
          cx += nums[i + 4];
          cy += nums[i + 5];
          upd(cx, cy);
        }
      } else if (c === 'S' || c === 'Q') {
        for (let i = 0; i < nums.length; i += 4) {
          upd(nums[i], nums[i + 1]);
          cx = nums[i + 2];
          cy = nums[i + 3];
          upd(cx, cy);
        }
      } else if (c === 's' || c === 'q') {
        for (let i = 0; i < nums.length; i += 4) {
          upd(cx + nums[i], cy + nums[i + 1]);
          cx += nums[i + 2];
          cy += nums[i + 3];
          upd(cx, cy);
        }
      }
    }
  } else if (tag === 'circle') {
    const x = parseFloat(attrs.match(/\bcx="([^"]+)"/)?.[1] || 'NaN');
    const y = parseFloat(attrs.match(/\bcy="([^"]+)"/)?.[1] || 'NaN');
    const r = parseFloat(attrs.match(/\br="([^"]+)"/)?.[1] || '0');
    upd(x - r, y - r);
    upd(x + r, y + r);
  } else if (tag === 'ellipse') {
    const x = parseFloat(attrs.match(/\bcx="([^"]+)"/)?.[1] || 'NaN');
    const y = parseFloat(attrs.match(/\bcy="([^"]+)"/)?.[1] || 'NaN');
    const rx = parseFloat(attrs.match(/\brx="([^"]+)"/)?.[1] || '0');
    const ry = parseFloat(attrs.match(/\bry="([^"]+)"/)?.[1] || '0');
    upd(x - rx, y - ry);
    upd(x + rx, y + ry);
  } else if (tag === 'rect') {
    const x = parseFloat(attrs.match(/\bx="([^"]+)"/)?.[1] || '0');
    const y = parseFloat(attrs.match(/\by="([^"]+)"/)?.[1] || '0');
    const w = parseFloat(attrs.match(/\bwidth="([^"]+)"/)?.[1] || '0');
    const h = parseFloat(attrs.match(/\bheight="([^"]+)"/)?.[1] || '0');
    upd(x, y);
    upd(x + w, y + h);
  } else if (tag === 'line') {
    upd(
      parseFloat(attrs.match(/\bx1="([^"]+)"/)?.[1] || 'NaN'),
      parseFloat(attrs.match(/\by1="([^"]+)"/)?.[1] || 'NaN')
    );
    upd(
      parseFloat(attrs.match(/\bx2="([^"]+)"/)?.[1] || 'NaN'),
      parseFloat(attrs.match(/\by2="([^"]+)"/)?.[1] || 'NaN')
    );
  } else if (tag === 'polygon' || tag === 'polyline') {
    const pts = (attrs.match(/\bpoints="([^"]+)"/)?.[1] || '').trim().split(/[\s,]+/).map(Number);
    for (let i = 0; i < pts.length; i += 2) upd(pts[i], pts[i + 1]);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    w: maxX - minX,
    h: maxY - minY,
  };
}

const byStation = Object.fromEntries(STATIONS.map(([id]) => [id, []]));
const tagRe = /<(path|rect|circle|ellipse|polygon|polyline|line)\b([^>]*?)\/?>/g;
let m;
while ((m = tagRe.exec(svg)) !== null) {
  const tag = m[1];
  const attrs = m[2];
  const b = bbox(tag, attrs);
  if (!Number.isFinite(b.cx)) continue;
  if (b.cx < 1030 || b.cx > 1076 || b.w > 36 || b.h > 36) continue;

  let best = null;
  let bestD = 13;
  for (const [id, sy] of STATIONS) {
    const d = Math.abs(b.cy - (sy - 4));
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  if (!best) continue;

  // Strip class & id so fill: currentColor and fill-rule: evenodd work uniformly
  const cleanAttrs = attrs
    .replace(/\s*\bclass="[^"]*"/g, '')
    .replace(/\s*\bid="[^"]*"/g, '')
    .trim();
  byStation[best].push({ markup: `<${tag} ${cleanAttrs}/>`, b });
}

const result = {};
for (const [id] of STATIONS) {
  const list = byStation[id];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const item of list) {
    minX = Math.min(minX, item.b.minX);
    minY = Math.min(minY, item.b.minY);
    maxX = Math.max(maxX, item.b.maxX);
    maxY = Math.max(maxY, item.b.maxY);
  }
  const pad = Math.max(maxX - minX, maxY - minY) * 0.05;
  const vx = (minX - pad).toFixed(2);
  const vy = (minY - pad).toFixed(2);
  const vw = (maxX - minX + pad * 2).toFixed(2);
  const vh = (maxY - minY + pad * 2).toFixed(2);
  result[id] = {
    viewBox: `${vx} ${vy} ${vw} ${vh}`,
    innerHtml: list.map((x) => x.markup).join(''),
  };
  console.log(`${id.padEnd(24)} shapes=${String(list.length).padStart(2)} viewBox="${result[id].viewBox}"`);
}

const outPath = path.resolve(__dirname, '../src/lib/stationPictograms.ts');
fs.writeFileSync(
  outPath,
  `// Authentic custom station pictograms extracted from Вестибюль.svg (v7.3)\nexport interface StationPictogram {\n  viewBox: string;\n  innerHtml: string;\n}\n\nexport const STATION_PICTOGRAMS: Record<string, StationPictogram> = ${JSON.stringify(
    result,
    null,
    2
  )};\n`,
  'utf8'
);
console.log('Wrote src/lib/stationPictograms.ts');
