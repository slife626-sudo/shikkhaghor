/* শিক্ষাঘর — সার্ভিস ওয়ার্কার।
   ইচ্ছা করে খুব ছোট: কোনো পাতা বা তথ্য জমিয়ে রাখে না (তাই পুরোনো তথ্য দেখানোর ভয় নেই)।
   শুধু ইন্টারনেট না থাকলে পাতা খোলার সময় "অফলাইন" পাতাটি দেখায়। */
const CACHE = 'sg-offline-v1';
const OFFLINE = '/offline.html';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: 'reload' }))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('sg-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return; // বাকি সব ব্রাউজার আগের মতো সামলায়
  e.respondWith(fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || Response.error())));
});
