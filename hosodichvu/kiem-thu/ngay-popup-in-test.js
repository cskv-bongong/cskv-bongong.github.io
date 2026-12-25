// Ô ngày luôn hiện ngày/tháng/năm, popup thoát được, xem và in ngay trong app.
// Chạy: node server.js .. ../may-chu/Code.gs 8803 & node ngay-popup-in-test.js
const { chromium } = require('playwright');
const U = 'http://localhost:8803/', S = process.env.SHOT_DIR || 'shots/';
let hong = 0;
const log = (ok, n, i) => { if (!ok) hong++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (i !== undefined ? ' :: ' + i : '')); };
// PDF một trang nhỏ nhất, tự dựng để không cần file mẫu
const pdf = (() => {
  const nd = 'BT /F1 40 Tf 60 700 Td (KET QUA MAU) Tj ET';
  const o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    '<</Length ' + nd.length + '>>\nstream\n' + nd + '\nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let s = '%PDF-1.4\n'; const vt = o.map((x, i) => { const v = s.length; s += (i + 1) + ' 0 obj\n' + x + '\nendobj\n'; return v; });
  const x = s.length;
  s += 'xref\n0 6\n0000000000 65535 f \n' + vt.map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF';
  return Buffer.from(s, 'latin1');
})();
(async () => {
  const br = await chromium.launch();
  const mo = async (view, them) => {
    const ctx = await br.newContext({ viewport: view, locale: 'en-US', ...them });
    await ctx.addInitScript(() => { window.__in = 0; window.print = () => { window.top.__in++; }; });
    await ctx.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.loi = []; p.cuaSo = 0;
    p.on('pageerror', e => p.loi.push(e.message)); p.on('popup', () => p.cuaSo++);
    await p.goto(U); await p.fill('[name=username]', 'quantri'); await p.fill('[name=password]', 'quantri123');
    await p.click('#loginBtn'); await p.waitForSelector('#appView:not([hidden])'); return p;
  };
  const chu = (p, id) => p.$eval(id, e => getComputedStyle(e.parentNode, '::after').content.replace(/"/g, ''));
  const mdong = p => p.$eval('#dlg', d => !d.open);
  const p = await mo({ width: 1280, height: 800 });
  const nay = await p.evaluate(() => new Date().toLocaleDateString('sv')), vn = nay.split('-').reverse().join('/');

  // --- Ngày ---
  await p.click('#ftog'); log(await chu(p, '#fda') === 'Chọn ngày', 'Ô lọc trống hiện "Chọn ngày"');
  await p.fill('#fda', '2026-12-27'); log(await chu(p, '#fda') === '27/12/2026', 'Ô lọc hiện ngày/tháng/năm', await chu(p, '#fda'));
  await p.focus('#fda'); await p.keyboard.press('Delete');
  log(await p.inputValue('#fda') === '' && await chu(p, '#fda') === 'Chọn ngày', 'Phím Delete bỏ ngày đang lọc');
  await p.fill('#fda', '2026-12-27'); await p.click('#fclr'); log(await chu(p, '#fda') === 'Chọn ngày', 'Nút bỏ lọc cập nhật cả chữ hiện');
  await p.click('#repBtn'); await p.click('[data-a=rpMode][data-k=range]');
  await p.fill('#rpA', '2026-12-01'); await p.fill('#rpB', '2026-12-27');
  log(await chu(p, '#rpA') === '01/12/2026' && await chu(p, '#rpB') === '27/12/2026', 'Báo cáo hiện ngày/tháng/năm trên máy tiếng Anh');
  await p.screenshot({ path: S + 'ngay-bao-cao.png' });
  await p.click('[data-a=rpApply]'); log((await p.textContent('.dh p')).includes('01/12/2026 đến 27/12/2026'), 'Báo cáo vẫn tính đúng khoảng ngày');

  // --- Popup ---
  await p.mouse.click(5, 400); log(await mdong(p), 'Bấm ra ngoài thì đóng');
  await p.click('#repBtn'); await p.keyboard.press('Escape'); log(await mdong(p), 'Phím Esc đóng');
  await p.click('#repBtn'); await p.waitForTimeout(200); await p.goBack().catch(() => {}); await p.waitForTimeout(200); log(await mdong(p), 'Nút quay lại của máy đóng');
  await (await p.isVisible('#newBtn') ? p.click('#newBtn') : p.click('#newBtn2'));
  log(await chu(p, '#f [name=received]') === vn, 'Phiếu tiếp nhận hiện đúng ngày hôm nay');
  const han = await p.$eval('#f [name=due]', e => e.value.split('-').reverse().join('/'));
  log(await chu(p, '#f [name=due]') === han, 'Hạn trả tự tính cũng hiện đúng kiểu', han);
  await p.fill('#f [name=name]', 'Nguoi Thu');
  const o = await (await p.$('#f [name=name]')).boundingBox();
  await p.mouse.move(o.x + 60, o.y + 15); await p.mouse.down(); await p.mouse.move(5, 400); await p.mouse.up();
  log(!(await mdong(p)), 'Bôi đen chữ rồi thả chuột ra ngoài: không đóng mất phiếu');
  await p.fill('#f [name=phone]', '0905123456'); await p.click('#f [type=submit]'); await p.waitForSelector('#fup', { state: 'attached' });

  // --- Xem và in ---
  const anh = await p.screenshot();
  await p.setInputFiles('#fup', [{ name: 'kq.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: 'kq.png', mimeType: 'image/png', buffer: anh }]);
  await p.click('[data-a=upload]'); await p.waitForSelector('[data-a=viewFile]');
  await p.locator('[data-a=viewFile]').nth(1).click(); await p.waitForSelector('#fvBox img'); await p.waitForSelector('[data-a=inFile]');
  await p.click('[data-a=inFile]'); await p.waitForFunction(() => window.__in === 1, null, { timeout: 5000 }).catch(() => {});
  log(await p.evaluate(() => window.__in) === 1, 'Ảnh: bấm In gọi hộp in');
  await p.click('.x[data-a=back]'); await p.waitForSelector('[data-a=viewFile]');
  await p.locator('[data-a=viewFile]').nth(0).click(); await p.waitForSelector('#fvBox canvas');
  await p.waitForFunction(() => document.querySelector('#fvMsg').textContent === '');
  log(await p.$eval('#fvBox canvas', c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 0 && v < 50)), 'PDF: chữ hiện ngay trong app');
  log(await p.isVisible('[data-a=inFile]') === await p.evaluate(() => navigator.pdfViewerEnabled), 'PDF: có nút In khi trình duyệt có trình xem PDF');
  await p.screenshot({ path: S + 'xem-pdf-may-tinh.png' });
  log(p.cuaSo === 0, 'Không mở cửa sổ mới nào');
  await p.click('.x[data-a=close]'); log(await mdong(p), 'Màn con có nút đóng hẳn');
  log(p.loi.length === 0, 'Máy tính: không lỗi JS', p.loi.join('|'));

  // --- Điện thoại ---
  const d = await mo({ width: 360, height: 740 }, { isMobile: true, hasTouch: true });
  await d.click('.case:has-text("Nguoi Thu")'); await d.locator('[data-a=viewFile]').nth(0).click(); await d.waitForSelector('#fvBox canvas');
  await d.screenshot({ path: S + 'xem-pdf-dien-thoai.png' });
  log(await d.evaluate(() => document.querySelector('#dlg').scrollWidth <= document.querySelector('#dlg').clientWidth), 'Điện thoại: popup không tràn ngang');
  log(d.loi.length === 0, 'Điện thoại: không lỗi JS', d.loi.join('|'));
  await br.close(); console.log(hong ? 'HỎNG ' + hong : 'ĐẠT HẾT'); process.exit(hong ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
