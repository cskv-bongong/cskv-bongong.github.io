// Lưu ngầm: bấm là thấy ngay, nhưng chưa có xác nhận của máy chủ thì không báo đã lưu, hỏng thì không mất chữ.
// Chạy: node server.js .. ../may-chu/Code.gs 8804 & node luu-ngam-ui-test.js
const { chromium } = require('playwright');
const U = `http://localhost:${process.env.CONG || 8804}/`, SHOT = process.env.SHOT_DIR || 'shots/';
let so = 0, hong = 0;
const log = (ok, ten, i) => { so++; if (!ok) hong++; console.log((ok ? 'PASS ' : 'FAIL ') + ten + (i !== undefined && i !== '' ? ' :: ' + i : '')); };
(async () => {
  const br = await chromium.launch();
  // cheDo(viec) trả về: 'mang' (không tới máy chủ), 'mat' (máy chủ đã lưu nhưng mất câu trả lời), 'loi:...' (máy chủ từ chối), 'het' (hết phiên), hoặc số ms trễ
  const mo = async (u, pw) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    await ctx.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.goi = []; p.cheDo = () => 0;
    await ctx.route('**/api', async r => {
      const d = JSON.parse(r.request().postData()), c = p.cheDo(d); p.goi.push(d);
      const tra = o => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(o) });
      if (typeof c === 'number') { if (c) await new Promise(k => setTimeout(k, c)); return r.continue().catch(() => {}); }
      await new Promise(k => setTimeout(k, p.tre || 500));
      if (c === 'mang') return r.abort();
      if (c === 'mat') { await r.fetch(); return r.abort(); }
      if (c === 'het') return tra({ ok: false, auth: true, error: 'Phiên đăng nhập hết hạn, hãy đăng nhập lại' });
      return tra({ ok: false, error: c.slice(4) });
    });
    await p.goto(U); await vao(p, u, pw); return p;
  };
  const vao = async (p, u, pw) => { await p.fill('[name=username]', u); await p.fill('[name=password]', pw); await p.click('#loginBtn'); await p.waitForSelector('#appView:not([hidden])'); await p.waitForTimeout(400); };
  const toast = p => p.evaluate(() => { const t = document.querySelector('#toast'); return t.classList.contains('on') ? t.textContent : ''; });
  const cho = (p, re) => p.waitForFunction(x => new RegExp(x).test(document.querySelector('#toast').textContent), re);
  const bam = (p, s) => p.evaluate(x => document.querySelector(x).click(), s); // bấm thẳng, không chờ hết hiệu ứng
  const ten = (p, t) => p.$$eval('.case', (l, x) => l.filter(e => e.innerText.includes(x)).length, t);
  const dong = async p => { await bam(p, '#dlg [data-a=close]'); await p.waitForTimeout(450); };
  const dien = async (p, t) => { await bam(p, '#newBtn:not([hidden]),#newBtn2'); await p.waitForSelector('#f'); await p.fill('#f [name=name]', t); await p.fill('#f [name=phone]', '0905123456'); };
  const nghi = p => p.waitForTimeout(550); // qua khoảng chống bấm đúp
  const dem = (p, a) => p.goi.filter(d => d.action === a).length;
  const mayChu = async (tk, body) => (await (await fetch(U + 'api', { method: 'POST', body: JSON.stringify(Object.assign({ token: tk }, body)) })).json());
  const tk = (await mayChu('', { action: 'login', username: 'quantri', password: 'quantri123' })).token;
  const coTrenMay = async t => (await mayChu(tk, { action: 'list' })).cases.filter(c => c.name === t).length;

  const b = await mo('quantri', 'quantri123'); await b.click('.chip[data-f=all]');

  // 1. Tiếp nhận mới
  b.cheDo = d => d.action === 'create' ? 1500 : 0;
  await dien(b, 'Giả Một');
  await b.evaluate(() => { const n = document.querySelector('#f [type=submit]'); n.click(); n.click(); });
  await b.waitForTimeout(200);
  log(/Đang lưu/.test(await b.innerText('#phieu')) && /Đang cấp mã/.test(await b.innerText('.dh')), 'Tiếp nhận mới: bấm là thấy phiếu "Đang lưu…", mã ghi "Đang cấp mã…"');
  log(!/HS-\d/.test(await b.innerText('#dlg')) && !/^Đã/.test(await toast(b)), 'Chưa có xác nhận: không báo đã lưu, không hiện mã tạm như mã thật', await toast(b));
  log(!(await b.$('#dlg [data-a=act],#dlg [data-a=edit],#dlg [data-a=del]')), 'Hồ sơ chưa có mã thật thì chưa có nút thao tác');
  await b.screenshot({ path: SHOT + 'luu-1-dang-luu.png' });
  const canh = await b.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  log(canh, 'Đóng app khi đang lưu thì có cảnh báo');
  await cho(b, '^Đã tiếp nhận');
  log(/HS-\d{8}-\d{3}/.test(await b.innerText('.dh')) && !/Đang lưu/.test(await b.innerText('#phieu')), 'Máy chủ xác nhận: hiện mã thật, hết chữ Đang lưu');
  log(await coTrenMay('Giả Một') === 1 && dem(b, 'create') === 1, 'Bấm hai lần chỉ tạo một hồ sơ');
  log(!(await b.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })), 'Lưu xong thì không còn cảnh báo khi đóng');
  await dong(b);

  // 2. Mất mạng giữa chừng: máy chủ ĐÃ lưu
  b.cheDo = d => d.action === 'create' ? 'mat' : 0;
  await dien(b, 'Giả Hai'); await bam(b, '#f [type=submit]'); await cho(b, '^Đã tiếp nhận');
  log(await coTrenMay('Giả Hai') === 1 && dem(b, 'create') === 2, 'Mất câu trả lời nhưng máy chủ đã lưu: tự nhận ra, không gửi lại');
  await dong(b);

  // 3. Mất mạng hẳn: giữ chữ, gửi lại thì kiểm trước
  b.cheDo = d => ['create', 'list'].includes(d.action) ? 'mang' : 0;
  await dien(b, 'Giả Ba'); await b.fill('#f [name=note]', 'ghi chú giả'); await bam(b, '#f [type=submit]'); await b.waitForSelector('#f');
  log(await b.inputValue('#f [name=name]') === 'Giả Ba' && await b.inputValue('#f [name=note]') === 'ghi chú giả' && /chưa chắc/.test(await b.innerText('#fErr')), 'Mất mạng: form mở lại đủ chữ, báo rõ chưa chắc đã lưu');
  log(await ten(b, 'Giả Ba') === 0, 'Hồ sơ lưu hỏng không còn nằm trong danh sách');
  await b.evaluate(() => document.querySelector('#fErr').scrollIntoView({ block: 'center' })); await b.waitForTimeout(300); await b.screenshot({ path: SHOT + 'luu-2-hong.png' });
  // lần gửi đầu thật ra đã tới máy chủ muộn
  const g = b.goi.filter(d => d.action === 'create').pop(); await mayChu(tk, g); const n3 = dem(b, 'create');
  b.cheDo = () => 0; await bam(b, '#f [type=submit]'); await cho(b, '^Đã tiếp nhận');
  log(await coTrenMay('Giả Ba') === 1 && dem(b, 'create') === n3, 'Bấm lưu lại: tải danh sách kiểm trước, thấy đã có thì không tạo hồ sơ thứ hai');
  await dong(b);

  // 4. Sửa: máy chủ từ chối, lỗi về đúng ô
  const moThe = async t => { await b.evaluate(x => [...document.querySelectorAll('.case')].find(e => e.innerText.includes(x)).click(), t); await b.waitForSelector('#phieu'); };
  b.cheDo = d => d.action === 'update' ? 'loi:Số điện thoại không hợp lệ (máy chủ)' : 0;
  await moThe('Giả Một'); await b.click('#dlg [data-a=edit]'); await b.fill('#f [name=name]', 'Giả Một Sửa'); await bam(b, '#f [type=submit]'); await b.waitForTimeout(150);
  log(/Đang lưu/.test(await b.innerText('#phieu')) && /Giả Một Sửa/.test(await b.innerText('.dh')) && !/^Đã/.test(await toast(b)), 'Sửa: thấy ngay chữ mới kèm Đang lưu…, chưa báo Đã lưu');
  await b.waitForSelector('#f .ferr');
  log(/máy chủ/.test(await b.textContent('label:has([name=phone]) .ferr')) && await b.inputValue('#f [name=name]') === 'Giả Một Sửa', 'Sửa hỏng: lỗi hiện đúng ô số điện thoại, chữ đã nhập còn nguyên');
  b.cheDo = d => d.action === 'update' ? 700 : 0; await bam(b, '#f [type=submit]'); await cho(b, '^Đã lưu$');
  log(await coTrenMay('Giả Một Sửa') === 1, 'Sửa lại rồi lưu được'); await dong(b);

  // 5. Hai thao tác gần nhau, cái trước hỏng, cái sau được
  b.cheDo = d => d.action === 'act' && d.act === 'ghichu' ? 'loi:Lỗi giả' : d.action === 'act' ? 600 : 0;
  b.tre = 1800; // đủ lâu để bấm cái sau trước khi cái trước báo hỏng
  await moThe('Giả Một Sửa'); await b.fill('#note', 'nội dung giả'); await bam(b, '#dlg [data-k=ghichu]'); await dong(b);
  await moThe('Giả Hai'); await nghi(b); await bam(b, '#dlg [data-k=nhan]'); await cho(b, 'Chưa lưu được');
  log(/Đang xử lý/.test(await b.innerText('#phieu .pill:not(#dangLuu)')), 'Cái trước hỏng: kết quả của cái sau vẫn còn');
  b.tre = 0; await cho(b, '^Đã chuyển'); await dong(b); await moThe('Giả Một Sửa');
  log(await b.inputValue('#note') === 'nội dung giả' && !/nội dung giả/.test(await b.innerText('.log')), 'Cái hỏng được rút lại, nội dung đã gõ còn trong ô');
  await dong(b);

  // 6. Chữ đang gõ không mất khi máy chủ trả lời; bấm hai bước liền tới máy chủ đúng thứ tự
  b.cheDo = d => d.action === 'act' ? 1500 : 0;
  await moThe('Giả Ba'); await nghi(b); await bam(b, '#dlg [data-k=nhan]'); await b.fill('#note', 'đang gõ dở'); await cho(b, '^Đã chuyển');
  log(await b.inputValue('#note') === 'đang gõ dở', 'Máy chủ trả lời không xoá chữ đang gõ trong phiếu');
  await b.fill('#note', ''); await bam(b, '#dlg [data-k=xong]'); await nghi(b); await bam(b, '#dlg [data-k=tra]');
  // 7. Tự cập nhật khi đang lưu không đè mất thay đổi
  await dong(b); await bam(b, '#refreshBtn'); await b.waitForTimeout(300);
  const the = () => b.evaluate(() => [...document.querySelectorAll('.case')].find(e => e.innerText.includes('Giả Ba')).innerText);
  log(/Đã trả/.test(await the()) && /Đang lưu/.test(await the()), 'Tải lại danh sách khi đang lưu: thay đổi vẫn còn, thẻ ghi Đang lưu…');
  await cho(b, '^Đã cập nhật'); const c3 = (await mayChu(tk, { action: 'list' })).cases.find(c => c.name === 'Giả Ba');
  log(c3.status === 'DA_TRA' && !/Đang lưu/.test(await the()), 'Hai bước liền nhau đều vào máy chủ đúng thứ tự', c3.status);

  // 8. Mở màn khác trong lúc lưu: câu trả lời không giật màn hình, hỏng thì chờ đóng hộp mới mở lại form
  b.cheDo = d => d.action === 'create' ? 'loi:Máy chủ bận (giả)' : 0;
  await dien(b, 'Giả Bốn'); await bam(b, '#f [type=submit]'); await dong(b); await bam(b, '#setBtn'); await cho(b, 'Chưa lưu được hồ sơ của Giả Bốn');
  log(/Cài đặt/.test(await b.innerText('.dh')), 'Đang ở màn Cài đặt thì không bị giật sang màn khác');
  await b.screenshot({ path: SHOT + 'luu-3-hong-man-khac.png' });
  await bam(b, '#dlg [data-a=close]'); await b.waitForSelector('#f');
  log(await b.inputValue('#f [name=name]') === 'Giả Bốn' && /bận/.test(await b.innerText('#fErr')), 'Đóng Cài đặt thì form lưu hỏng tự mở lại đủ chữ');
  await b.waitForTimeout(400); log(await b.evaluate(() => document.querySelector('#dlg').open), 'Form mở lại không bị tự đóng');

  // 9. Hết phiên khi đang lưu
  b.cheDo = d => d.action === 'create' ? 'het' : 0; await bam(b, '#f [type=submit]'); await b.waitForSelector('#loginView:not([hidden])');
  log(/hết hạn/.test(await b.innerText('#loginErr')) && !(await b.evaluate(() => document.querySelector('#dlg').open)), 'Hết phiên: về màn đăng nhập như cũ');
  b.cheDo = () => 0; await vao(b, 'quantri', 'quantri123'); await b.waitForSelector('#f');
  log(await b.inputValue('#f [name=name]') === 'Giả Bốn', 'Đăng nhập lại cùng tài khoản: form còn đủ chữ'); await dong(b);

  // 10. Đăng xuất khi đang lưu, tài khoản A vào sau không nhận dữ liệu của B
  await b.click('.chip[data-f=all]'); b.cheDo = d => d.action === 'act' ? 1500 : 0;
  await moThe('Giả Một Sửa'); await b.fill('#note', 'x'); await nghi(b); await bam(b, '#dlg [data-k=ghichu]'); await dong(b); await bam(b, '#outBtn');
  log(await b.isVisible('#dlg2 [data-yes]'), 'Đăng xuất khi đang lưu thì hỏi lại'); await b.click('#dlg2 [data-yes]');
  await vao(b, 'tiepnhan', 'tiepnhan123'); await b.waitForTimeout(1700);
  const luuMay = await b.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('qlhs2-cache-')).map(k => k + localStorage.getItem(k)).join());
  log(/qlhs2-cache-tiepnhan/.test(luuMay) && !/"cost"/.test(luuMay) && !/quantri"/.test(luuMay.slice(0, 40)), 'Tài khoản A không nhận tiền chi từ câu trả lời của phiên B');
  await dien(b, 'Giả Năm'); b.cheDo = d => d.action === 'create' ? 700 : 0; await bam(b, '#f [type=submit]'); await b.waitForTimeout(150);
  log(!/Tiền chi/.test(await b.innerText('#dlg')), 'A không thấy Tiền chi trên phiếu đang lưu'); await cho(b, '^Đã tiếp nhận');
  log(!b.errs.length, 'Không có lỗi JS', b.errs.join(' | '));
  console.log(`\n${so - hong}/${so} mục đạt`); await br.close(); if (hong) process.exit(1);
})().catch(e => { console.error('CRASH', e.message); process.exit(1); });
