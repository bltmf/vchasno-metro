import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const svg = fs.readFileSync(path.resolve(__dirname, '../design-assets/Вестибюль.svg'), 'utf8');

function measurePathD(d) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let cx = 0,
    cy = 0;
  const upd = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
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
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

const allPaths = [...svg.matchAll(/<path\b[^>]*>/g)].map((m) => (m[0].match(/\bd="([^"]+)"/) || [])[1] || '');

function collectPathsByIndices(indices) {
  const ds = indices.map((i) => allPaths[i]).filter(Boolean);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const d of ds) {
    const b = measurePathD(d);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  return {
    viewBox: `${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`,
    w: Number((maxX - minX).toFixed(2)),
    h: Number((maxY - minY).toFixed(2)),
    paths: ds,
  };
}

// Find Metalist Stadium leaf <g> (near x=558, y=760, 7 paths) and Cathedral leaf <g> (near x=351, y=675) and Spire House leaf <g> (near x=431, y=697)
function collectPathsInBox(x1, y1, x2, y2, minLen = 20) {
  const ds = [];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const d of allPaths) {
    if (d.length < minLen) continue;
    const b = measurePathD(d);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    if (cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2) {
      ds.push(d);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
  }
  return {
    viewBox: `${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`,
    w: Number((maxX - minX).toFixed(2)),
    h: Number((maxY - minY).toFixed(2)),
    paths: ds,
  };
}

const icons = {
  busTerminal: collectPathsByIndices([1587]),
  railwayStation: collectPathsByIndices([611]),
  cathedral: collectPathsInBox(342, 662, 360, 688, 30),
  spireHouse: collectPathsByIndices([104, 106]),
  mirrorStream: collectPathsByIndices([68]),
  loversArch: collectPathsByIndices([70]),
  studentsPalace: collectPathsByIndices([530]),
  khemzPalace: collectPathsByIndices([302]),
  metalistStadium: collectPathsInBox(540, 750, 578, 772, 30),
  palatsSportu: collectPathsByIndices([742]),
};

for (const [k, v] of Object.entries(icons)) {
  console.log(`${k.padEnd(18)} paths=${v.paths.length} size=${v.w}x${v.h} viewBox="${v.viewBox}"`);
}

const outPath = path.resolve(__dirname, '../src/lib/mapDecorations.ts');
fs.writeFileSync(
  outPath,
  `// Authentic vector icons & landmark silhouettes extracted from Вестибюль.svg\nexport interface DecorGraphic {\n  viewBox: string;\n  w: number;\n  h: number;\n  paths: string[];\n}\n\nexport const MAP_DECOR_ICONS: Record<string, DecorGraphic> = ${JSON.stringify(
    icons,
    null,
    2
  )};\n`,
  'utf8'
);
console.log('Wrote src/lib/mapDecorations.ts');
