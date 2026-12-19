// =============================================================
// サービスワーカー：電波がないときでもアプリを開けるようにする仕組み
// -------------------------------------------------------------
// ・電波があるときは、いつも最新のファイルを読み込みます（直した内容がすぐ反映される）
// ・電波がないときは、前に読み込んだファイルを使います
// ファイルを増やしたら、下の FILES にも足してください。
// =============================================================
const CACHE = 'shitaaji-20261219-2106';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/app.js',
  './js/data/recipes.js',
  './js/data/ingredients.js',
  './js/lib/awake.js',
  './js/lib/ai.js',
  './js/lib/backup.js',
  './js/lib/calc.js',
  './js/lib/check.js',
  './js/lib/dates.js',
  './js/lib/format.js',
  './js/lib/master.js',
  './js/lib/plan.js',
  './js/lib/planner.js',
  './js/lib/ratings.js',
  './js/lib/recipes.js',
  './js/lib/sides.js',
  './js/lib/kcal.js',
  './js/data/kcal.js',
  './js/lib/stock.js',
  './js/lib/store.js',
  './js/lib/teishoku.js',
  './js/lib/timer.js',
  './js/lib/ui.js',
  './js/screens/aiAdd.js',
  './js/screens/cook.js',
  './js/screens/edit.js',
  './js/screens/line.js',
  './js/screens/omakase.js',
  './js/screens/prep.js',
  './js/screens/rating.js',
  './js/screens/recipes.js',
  './js/screens/sell.js',
  './js/screens/settings.js',
  './js/screens/shopping.js',
  './js/screens/today.js',
  './js/screens/sidereco.js',
  './js/screens/weekday.js',
  './js/screens/weekend.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// まずネットから最新を取りにいき、取れたら保存。取れなければ保存してあるものを使う
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});
