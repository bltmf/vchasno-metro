import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const tmpDir = path.join(root, '.gh-pages-tmp');

if (!fs.existsSync(distDir)) {
  throw new Error('dist/ not found — run npm run build first');
}

fs.rmSync(tmpDir, { recursive: true, force: true });
fs.cpSync(distDir, tmpDir, { recursive: true });
fs.writeFileSync(path.join(tmpDir, '.nojekyll'), '');

const run = (cmd) => execSync(cmd, { cwd: tmpDir, stdio: 'inherit' });
run('git init -b gh-pages');
run('git config user.name "bltmf"');
run('git config user.email "bltmf@users.noreply.github.com"');
run('git add -A');
run('git commit -m "deploy: gh-pages build"');
const remoteUrl = process.env.GH_PAGES_REMOTE || 'https://github.com/bltmf/vchasno-metro.git';
run(`git remote add origin ${remoteUrl}`);
run('git push -f origin gh-pages');

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('Deployed to https://bltmf.github.io/vchasno-metro/');
