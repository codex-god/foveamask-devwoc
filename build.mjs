// Builds app.bundle.js and app.bundle.css from src/main.jsx.
//
//   npm install
//   npm run build
//
// 1. esbuild bundles src/main.jsx (React, the components under src/parts/, the CSS they import) into one
//    minified IIFE, app.bundle.js, and writes the imported CSS next to it.
// 2. The Tailwind CSS v4 compiler scans index.html and src/ for class names (build/tailwind.css).
// 3. app.bundle.css is the Tailwind output followed by the CSS esbuild collected.
// Both bundles are written only when both steps succeed, so a failed build leaves the last good bundle in place.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const tmp = join(root, '.build');
const require = createRequire(import.meta.url);
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });

await build({
  entryPoints: [join(root, 'src/main.jsx')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  jsx: 'automatic',
  loader: { '.js': 'jsx' },
  define: { 'process.env.NODE_ENV': '"production"' },
  tsconfigRaw: {},
  logLevel: 'warning',
  outfile: join(tmp, 'app.bundle.js'),
});

const cliPkg = require.resolve('@tailwindcss/cli/package.json');
const cli = join(dirname(cliPkg), JSON.parse(readFileSync(cliPkg, 'utf8')).bin.tailwindcss);
const twOut = join(tmp, 'tailwind.out.css');
const r = spawnSync(process.execPath, [cli, '-i', join(root, 'build/tailwind.css'), '-o', twOut, '--minify'],
  { cwd: root, stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);

const own = existsSync(join(tmp, 'app.bundle.css')) ? readFileSync(join(tmp, 'app.bundle.css'), 'utf8') : '';
writeFileSync(join(root, 'app.bundle.js'), readFileSync(join(tmp, 'app.bundle.js')));
writeFileSync(join(root, 'app.bundle.css'), readFileSync(twOut, 'utf8') + (own.trim() ? '\n' + own : ''));
rmSync(tmp, { recursive: true, force: true });
console.log('built app.bundle.js and app.bundle.css');
