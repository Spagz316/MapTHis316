// Builds www/, the copy of the map that goes inside the Android app.
// - copies the website's own files from the repo root, unchanged apart from the two points below
// - Leaflet, Geoman and MarkerCluster come from node_modules instead of unpkg.com, so the app opens with no signal
// - adds <script src="android-app.js"> ahead of the map's own scripts
// The website (index.html on main) is never changed by this.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'www'));
const SKIP = new Set(['package.json', 'package-lock.json', 'capacitor.config.json', 'sw.js']);
const WEB_EXT = /\.(html|js|json|css|png|jpe?g|svg|ico|webmanifest|kml|geojson|txt)$/i;
// unpkg address -> [npm package, folder inside www/vendor]
const VENDOR = {
  'leaflet@1.9.4': ['leaflet', 'leaflet-1.9.4'],
  '@geoman-io/leaflet-geoman-free@2.20.9': ['@geoman-io/leaflet-geoman-free', 'leaflet-geoman-2.20.9'],
  'leaflet.markercluster@1.5.3': ['leaflet.markercluster', 'markercluster-1.5.3']
};

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
}
export function rewrite(text) {
  let t = text;
  for (const [spec, [, dir]] of Object.entries(VENDOR)) t = t.split(`https://unpkg.com/${spec}/`).join(`vendor/${dir}/`);
  return t;
}
export function inject(html) {
  const tag = '<script src="android-app.js"></script>\n';
  if (html.includes('src="android-app.js"')) return html;
  const i = html.search(/<script[\s>]/i);
  if (i < 0) throw new Error('index.html has no <script> tag to put the app add-on before');
  return html.slice(0, i) + tag + html.slice(i);
}

export function build(out = OUT) {
  if (path.relative(ROOT, out).startsWith('..') || out === ROOT) throw new Error('www must be inside the repo, not the repo itself');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const copied = [];
  for (const name of fs.readdirSync(ROOT)) {
    const src = path.join(ROOT, name);
    if (!fs.statSync(src).isFile() || SKIP.has(name) || !WEB_EXT.test(name)) continue;
    let data = fs.readFileSync(src);
    if (/\.(html|js)$/i.test(name)) {
      let t = rewrite(data.toString('utf8'));
      if (name === 'index.html') t = inject(t);
      data = Buffer.from(t, 'utf8');
    }
    fs.writeFileSync(path.join(out, name), data);
    copied.push(name);
  }
  if (!copied.includes('index.html')) throw new Error('no index.html in the repo root');
  // every folder the map loads from comes along (mile markers, truck places, stores, time zones, speed cameras, pictures,
  // fonts, and any new one), so a new layer's data can't be left out of the app. Before Dec 19 only mm/ came along, so
  // the truck photo, the Fredoka font and the truck places were missing. Only build and server folders stay out.
  const NOT_MAP = new Set(['app', 'android', 'node_modules', 'relay', 'tools', 'www', 'vendor']);
  for (const e of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name.startsWith('www') || NOT_MAP.has(e.name) || path.resolve(ROOT, e.name) === path.resolve(out)) continue;
    copyDir(path.join(ROOT, e.name), path.join(out, e.name));
  }
  fs.copyFileSync(path.join(ROOT, 'app', 'android-app.js'), path.join(out, 'android-app.js'));
  for (const [pkg, dir] of Object.values(VENDOR)) {
    const dist = path.join(ROOT, 'node_modules', pkg, 'dist');
    if (!fs.existsSync(dist)) throw new Error(`missing ${pkg}: run npm ci first`);
    copyDir(dist, path.join(out, 'vendor', dir, 'dist'));
  }
  const left = copied.filter(n => /\.(html|js)$/i.test(n)).filter(n => /https:\/\/unpkg\.com\//.test(fs.readFileSync(path.join(out, n), 'utf8')));
  if (left.length) throw new Error('still loading from unpkg.com: ' + left.join(', '));
  return copied;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = build();
  console.log(`www/ ready: ${files.length} map files + android-app.js + vendor/`);
}
