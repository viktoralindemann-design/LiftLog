// Network-first service worker: uses the latest files when the connection is good, and the
// cached copy when it is slow or gone, so the app still opens quickly in a gym with bad signal.
const CACHE = 'liftlog-v21';
const ASSETS = ['./', 'index.html', 'styles.css', 'themes.css', 'exercises.js', 'themes.js', 'advancements.js', 'features.js', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const PATIENCE = 2500; // ms to wait for the network before using the cache

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

    // hand the response to the page straight away and write the cache on the side
    let stored;
    const network = fetch(req).then((res) => {
        if (res.ok) {
            const copy = res.clone();
            stored = caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
    });
    e.waitUntil(network.then(() => stored).catch(() => {})); // a slow download still updates the cache

    e.respondWith((async () => {
        const cached = await caches.match(req) || (req.mode === 'navigate' ? await caches.match('index.html') : undefined);
        if (!cached) return network;
        const fallback = new Promise((resolve) => setTimeout(() => resolve(cached), PATIENCE));
        return Promise.race([network, fallback]).catch(() => cached);
    })());
});
