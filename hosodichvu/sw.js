// Service worker tối giản cho app Hồ sơ: ưu tiên mạng (luôn lấy bản mới nhất),
// chỉ dùng bản lưu sẵn khi mất mạng. Không lưu dữ liệu máy chủ (Apps Script khác nguồn, không đi qua đây).
const CACHE = 'hoso-v2';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /\.apk$/i.test(u.pathname)) return;
  e.respondWith(
    // cache:'no-cache' = luôn hỏi lại GitHub Pages (chỉ tải lại khi file đã đổi),
    // để app mở lên là thấy bản mới ngay, không chờ bộ nhớ đệm 10 phút của trình duyệt.
    // Yêu cầu mở trang (navigate) không cho thêm tùy chọn, nên tạo yêu cầu mới theo địa chỉ.
    fetch(r.mode === 'navigate' ? new Request(r.url, {cache: 'no-cache', credentials: 'same-origin'}) : new Request(r, {cache: 'no-cache'})).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
      return res;
    }).catch(() => caches.match(r, {ignoreSearch: true}).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
