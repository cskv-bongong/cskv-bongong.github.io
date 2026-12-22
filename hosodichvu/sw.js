// Service worker cho app Hồ sơ: ưu tiên bản đã lưu trong máy (mở app là thấy ngay),
// đồng thời tải bản mới ở nền. Có bản mới thì báo cho trang để người dùng bấm tải lại.
// Không lưu dữ liệu máy chủ (Apps Script khác nguồn, không đi qua đây).
const CACHE = 'hoso-v2';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const dau = r => r.headers.get('ETag') || r.headers.get('Last-Modified') || '';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'dungNgay') self.skipWaiting(); });

async function baoBanMoi() {
  const cs = await self.clients.matchAll({type: 'window'});
  cs.forEach(c => c.postMessage({banMoi: true}));
}

self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /\.apk$/i.test(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    // Cất và tìm theo cùng một khóa (bỏ phần ?... sau địa chỉ), nếu không thì mở kèm ?v= sẽ kẹt mãi bản cũ
    const kho = u.origin + u.pathname;
    const cu = await c.match(kho);
    // Luôn hỏi mạng ở nền để lần mở sau có bản mới nhất
    const mang = fetch(r).then(async res => {
      if (res && res.ok) {
        const moi = dau(res);
        var catXong = true;
        await c.put(kho, res.clone()).catch(() => { catXong = false; });
        // Chỉ báo khi đã cất được bản mới, để bấm Tải lại là ra đúng bản mới
        if (catXong && cu && moi && dau(cu) && moi !== dau(cu)) baoBanMoi();
      }
      return res;
    }).catch(() => null);
    // có sẵn trong máy: trả ngay, không chờ mạng
    if (cu) { try { e.waitUntil(mang); } catch (x) {} return cu; }
    const res = await mang;
    if (res) return res;
    return (r.mode === 'navigate' ? await c.match('index.html') : null) || Response.error();
  })());
});
