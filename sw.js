// Keeps the app usable offline. App files are fetched fresh when there is a connection, so edits show up on the
// next launch with no version to bump; the large tracker files are served from the saved copy.
const CACHE = 'lift-cues-1';
const FIRST = ['./', 'index.html', 'bar.js', 'manifest.webmanifest', 'icons/icon-192.png',
  'mp/pose.js', 'mp/pose_web.binarypb', 'mp/pose_solution_packed_assets_loader.js', 'mp/pose_solution_packed_assets.data',
  'mp/pose_solution_simd_wasm_bin.js', 'mp/pose_solution_simd_wasm_bin.wasm', 'mp/pose_landmark_full.tflite'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FIRST.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const big = url.pathname.includes('/mp/');
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, {ignoreSearch: true});
    if (big && hit) return hit;
    try{
      const res = await fetch(req);
      if (res && res.ok) c.put(req, res.clone());
      return res;
    }catch(err){ if (hit) return hit; throw err; }
  }));
});
