// Build v4/astra3d.min.js from v4/src (three.js 0.187.0 bundled and tree-shaken; Astronomy Engine stays a separate vendored script).
// Usage: NODE_PATH=/path/to/node_modules node tools/build_v4.mjs   (needs three@0.187.0 and esbuild@0.28.2)
import { createRequire } from 'module'; import path from 'path';
const nodePaths = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
const require = createRequire(path.join(nodePaths[0] || process.cwd(), 'x.js'));
const esbuild = require('esbuild');
await esbuild.build({
  entryPoints: ['v4/src/main.js'], bundle: true, minify: true, format: 'esm', target: ['es2020'], outfile: 'v4/astra3d.min.js', nodePaths,
  legalComments: 'eof', banner: { js: '/* Hive Astra v4 3D scene · Codex Hive Labs LLC · includes three.js r187 (MIT, (c) 2010-2026 three.js authors) · source: v4/src */' },
  logLevel: 'info', metafile: false,
});
