// node render-sfx.mjs <outdir> : writes every recipe to WAV + manifest.json with peak / rms / length / sha (determinism receipt)
import { createRequire } from 'module'; import fs from 'fs'; import crypto from 'crypto'; import path from 'path';
const require = createRequire(import.meta.url); const Sfx = require('./sfx.js');
const out = process.argv[2] || 'sfx-out'; fs.mkdirSync(out, { recursive: true }); const man = {};
for (const n of Sfx.names) {
  const a = Sfx.render(n); let pk = 0, ss = 0, nan = 0; for (const v of a) { if (!Number.isFinite(v)) nan++; pk = Math.max(pk, Math.abs(v)); ss += v * v; }
  const w = Sfx.wav(a); fs.writeFileSync(path.join(out, n + '.wav'), w);
  man[n] = { sec: +(a.length / Sfx.SR).toFixed(3), peak: +pk.toFixed(3), rms_db: +(10 * Math.log10(ss / a.length + 1e-12)).toFixed(1), nan, sha: crypto.createHash('sha256').update(w).digest('hex').slice(0, 12) };
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(man, null, 1));
console.log(Object.keys(man).length, 'sounds', Object.entries(man).map(([k, v]) => k + ':' + v.peak + '/' + v.rms_db + 'dB/' + v.sec + 's/nan' + v.nan).join(' '));
