// Rebuilds moves3d/ (the 3D exercise moves, kept in this repo) from the project they come from. Only needed to take a
// newer version or change the tags below: the app and the deploy use moves3d/ as it is.
//
//   node scripts/import-moves.mjs moves3d       MOVES_SRC=<checkout> skips the download
//
// Source: TalktoFit 3D Exercises (MIT; gym machines from gym3d, MIT), pinned to one commit. Both licence texts are
// copied beside the files and must stay there. The files are packed (src/lib/move-pack.ts reads them)
// and every one is unpacked again and compared with its original before this script succeeds.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

import { unpack } from '../src/lib/move-pack.ts';

const REPO = 'https://github.com/cihataykas/talktofit-3d-exercises';
const COMMIT = '61230a8e997d0199d31db7978fc77ba22f13c1dd';
const BODY = 'female';
const FORMAT = 2; // part of the version: raise it when the files change but the commit doesn't

const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/import-moves.mjs <out folder>');

let src = process.env.MOVES_SRC;
let temp;
if (!src) {
  src = temp = mkdtempSync(join(tmpdir(), 'moves-'));
  const git = (...args) => execFileSync('git', ['-C', src, ...args], { stdio: 'inherit' });
  git('init', '-q');
  git('fetch', '-q', '--depth', '1', REPO, COMMIT);
  git('checkout', '-q', 'FETCH_HEAD');
}
const head = execFileSync('git', ['-C', src, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (head !== COMMIT) throw new Error(`expected ${COMMIT}, got ${head}`);

/** Their muscle names → ours (src/lib/programs.ts). Small helpers (forearms, adductors, neck) have no group here. */
const GROUP = {
  Quads: 'quads', Glutes: 'glutes', Abductors: 'glutes', Hamstrings: 'hamstrings', Calves: 'calves', Tibialis: 'calves',
  Chest: 'chest', Lats: 'back', 'Upper Back': 'back', 'Lower Back': 'back', Traps: 'back',
  'Front Delts': 'shoulders', 'Side Delts': 'shoulders', 'Rear Delts': 'shoulders',
  Biceps: 'biceps', Triceps: 'triceps', Core: 'core', Obliques: 'core', 'Hip Flexors': 'core',
};
/** What a move needs, from the objects in its clip and its name. The first match of each row counts. */
const KIT = [
  ['dumbbell', /dumbbell/], ['kettlebell', /kettlebell|swing-bell/], ['barbell', /\bbar(-\w+)?\b(?=.*#)|\bez\b|trapbar|cambered|olympic|barbell|meadows-row|inverted-row/],
  ['cable', /cable|pallof/], ['band', /\bband(ed)?\b/], ['bench', /gym-(\w+-)*bench|preacher|\bbench\b|step-up|step-down|\bbox\b|bulgarian|incline-push-up|elevated-push-up|decline-push-up|deficit-reverse|single-leg-hip-thrust/],
  ['cardio_machine', /treadmill|gym-rower|rowing|\bbike|cycling|stair|elliptical|ski-erg|steady-state-ride|arc-trainer|versaclimber/],
  ['machine', /smith|gym-(iso|leg|hack|pendulum|seated|lying|shoulder|biceps|triceps|ab-crunch|lat)|machine|lever|hammer-strength|belt-squat|hack-squat|back-extension|hyperextension|roman-chair|captains-chair/],
  ['pullup_bar', /pull-up|chin-up|hanging|\bhang\b|toes-to-bar|muscle-up/],
  ['other', /suspension|stability-ball|slider|medball|medicine|plate-front|pinch-plate|backpack|wrist-roller|sled|rope(?!-)|battle|foam|dip|ring|towel|landmine|ab-wheel|broomstick|wall-ball/],
];
const TIMED = /plank|hold|isometric|stretch|carry|carries|monster-walk|toe-walks|jump-rope|(dead|towel)-hang|wall-sit|balance$|balance-reach|boxing/;

const dirs = ['clips', 'rigs', 'equipment', 'skins'];
for (const d of dirs) mkdirSync(join(out, d), { recursive: true });
const files = new Set();
let bytes = 0;
const worst = { f16: 0, f8: 0 };

const rigs = new Map();
function rigJoints(name) {
  if (!rigs.has(name)) rigs.set(name, JSON.parse(readFileSync(join(src, 'data/rigs', `${name}.json`), 'utf8')).joints.length);
  return rigs.get(name);
}

const paths = (h) => new Set(Object.values(h.paths));
function clipEncoding(h, joints) {
  const moving = (h.parts ?? []).filter((p) => p.length === 4).length;
  const path = paths(h);
  const stem = (key, end) => key.endsWith(end) && path.has(key.slice(0, -end.length));
  return (key) => {
    if (key === 'faces') return ['u16', 1];
    if (path.has(key)) return ['f16', 12 * joints];
    if (stem(key, 'Bar')) return ['f16', 3];
    if (stem(key, 'Parts')) return ['f16', 6 * moving];
    if (stem(key, 'Rigid')) return ['f16', 7 * h.rigid.length];
    if (/[LR]$/.test(key)) return ['u16', 1]; // the skin around a joint; every other section is timing or an offset
    return ['raw'];
  };
}
const equipmentEncoding = (key) => ({ positions: ['f16', 3], normals: ['f8', 3], indices: ['u16', 3] })[key] ?? ['raw'];
const rigEncoding = (key) => ({ weld: ['u16', 1], uv: ['u16', 2], indices: ['u16', 3], bind: ['f16', 4] })[key] ?? ['raw'];

/** Differences down each column, zigzag so small ones stay small, then the low bytes before the high ones. */
function steps(values, columns, wide) {
  const rows = values.length / columns;
  const out = Buffer.alloc(values.length * (wide ? 2 : 1));
  const shift = wide ? 16 : 24;
  for (let c = 0, i = 0; c < columns; c++) {
    let last = 0;
    for (let r = 0; r < rows; r++, i++) {
      const v = values[r * columns + c];
      const d = ((v - last) << shift) >> shift;
      last = v;
      const z = (d << 1) ^ (d >> 31);
      out[i] = z & 255;
      if (wide) out[i + values.length] = (z >> 8) & 255;
    }
  }
  return out;
}

function write(name, header, payload, encodingOf) {
  const { rigHash: _, ...rest } = header;
  const pack = {};
  const body = [];
  for (const [key, [offset, size]] of Object.entries(header.layout)) {
    const raw = new Uint8Array(payload.subarray(offset, offset + size)).buffer;
    let encoding = encodingOf(key);
    const count = encoding[0] === 'u16' ? size / 2 : size / 4;
    if (encoding[0] !== 'raw' && (!Number.isInteger(count / encoding[1]) || !count)) encoding = ['raw'];
    pack[key] = encoding;
    const [kind, columns] = encoding;
    if (kind === 'raw') body.push(Buffer.from(raw));
    else if (kind === 'u16') body.push(steps(new Uint16Array(raw), columns, true));
    else if (kind === 'f8') body.push(steps(Array.from(new Float32Array(raw), (v) => Math.round(v * 127)), columns, false));
    else {
      const x = new Float32Array(raw);
      const scale = new Float32Array(2 * columns);
      for (let c = 0; c < columns; c++) {
        let [low, high] = [Infinity, -Infinity];
        for (let i = c; i < x.length; i += columns) [low, high] = [Math.min(low, x[i]), Math.max(high, x[i])];
        scale[c] = low;
        scale[columns + c] = (high - low) / 65535;
      }
      const at = (v, i) => {
        const step = scale[columns + (i % columns)];
        return step ? Math.min(65535, Math.max(0, Math.round((v - scale[i % columns]) / step))) : 0;
      };
      body.push(Buffer.from(scale.buffer), steps(Array.from(x, at), columns, true));
    }
  }
  const json = Buffer.from(JSON.stringify({ ...rest, pack }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(json.length);
  const file = gzipSync(Buffer.concat([length, json, ...body]), { level: 9 });
  check(name, header, payload, pack, file);
  writeFileSync(join(out, `${name}.pack`), file);
  bytes += file.length;
}

/** Reads the pack the way the app does and compares it with the original. */
function check(name, header, payload, pack, file) {
  const raw = gunzipSync(file);
  const got = unpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  for (const [key, [offset, size]] of Object.entries(header.layout)) {
    const a = new Uint8Array(payload.subarray(offset, offset + size));
    const b = new Uint8Array(got.bytes, offset, size);
    const kind = pack[key][0];
    if (kind === 'raw' || kind === 'u16') {
      if (Buffer.compare(a, b)) throw new Error(`${name}: ${key} changed`);
      continue;
    }
    const [x, y] = [new Float32Array(a.buffer), new Float32Array(got.bytes, offset, size / 4)];
    for (let i = 0; i < x.length; i++) worst[kind] = Math.max(worst[kind], Math.abs(x[i] - y[i]));
    if (!(worst.f16 < 0.00005) || !(worst.f8 < 0.005)) throw new Error(`${name}: ${key} is off by too much`);
  }
}

const moves = JSON.parse(readFileSync(join(src, 'data/catalog.json'), 'utf8')).map((e) => {
  const clip = readFileSync(join(src, 'data/clips', `${e.id}-${BODY}.bin`));
  const h = JSON.parse(clip.subarray(8, clip.readUInt32LE(4)).toString('utf8'));
  const kit = [...new Set([h.prop, h.stationary, ...(h.pieces ?? []).map((p) => p[0]), ...(h.rigid ?? [])].filter(Boolean))];
  files.add(`rigs/${h.rig}`);
  for (const k of kit) files.add(`equipment/${k}`);
  const start = clip.readUInt32LE(4);
  const joints = rigJoints(h.rig);
  write(`clips/${e.id}-${BODY}`, h, clip.subarray(start), clipEncoding(h, joints));

  const seen = `${e.id} ${kit.filter((k) => !k.startsWith('set-')).join(' ')} #`;
  const cardio = e.set === 'r_cardio';
  let equipment = KIT.filter(([, re]) => re.test(seen)).map(([k]) => k);
  // A cable machine's handle and a Smith machine's bar are part of the machine.
  if (equipment.includes('cable')) equipment = equipment.filter((k) => k !== 'machine' && k !== 'barbell');
  if (/smith/.test(seen)) equipment = equipment.filter((k) => k !== 'barbell');
  const strong = e.muscles.filter((m) => m.share >= 0.5).map((m) => GROUP[m.name]).filter(Boolean);
  return {
    id: e.id,
    name: e.name,
    muscles: e.muscles,
    mistakes: e.mistakes,
    groups: [...new Set([...(cardio ? ['cardio'] : []), ...strong])],
    equipment: equipment.length ? equipment : ['none'],
    measure: cardio || TIMED.test(e.id) ? 'time' : 'reps',
    rig: h.rig,
    kit,
  };
});

for (const f of files) {
  const header = JSON.parse(readFileSync(join(src, 'data', `${f}.json`), 'utf8'));
  write(f, header, readFileSync(join(src, 'data', `${f}.bin`)), f.startsWith('rigs/') ? rigEncoding : equipmentEncoding);
}
copyFileSync(join(src, 'data/skins', `${BODY}.jpg`), join(out, 'skins', `${BODY}.jpg`));
bytes += statSync(join(out, 'skins', `${BODY}.jpg`)).size;
writeFileSync(join(out, 'catalog.json'), JSON.stringify({ version: `${COMMIT.slice(0, 8)}-${FORMAT}`, moves }));
copyFileSync(join(src, 'LICENSE'), join(out, 'LICENSE.txt'));
copyFileSync(join(src, 'data/equipment/gym3d-LICENSE.txt'), join(out, 'gym3d-LICENSE.txt'));
if (temp) rmSync(temp, { recursive: true, force: true });
const count = dirs.reduce((n, d) => n + readdirSync(join(out, d)).length, 0);
console.log(`${moves.length} moves, ${count} files, ${(bytes / 1e6).toFixed(1)} MB → ${out}; largest error`, worst);
