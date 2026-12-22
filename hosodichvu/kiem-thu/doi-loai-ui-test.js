// Kiểm thử giao diện: sửa hồ sơ được đổi loại hồ sơ trong cùng nhóm
// Chạy: node server.js <thư mục app> <Code.gs> 8802  rồi  node doi-loai-ui-test.js
const { chromium } = require('playwright');
const U = process.argv[2] || 'http://localhost:8802/';
const SHOT = process.argv[3] || process.env.SHOT_DIR || 'shots/';
const out = [];
const log = (ok, n, i) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (i !== undefined && i !== '' ? ' :: ' + i : ''));
(async () => {
  const br = await chromium.launch();
  const mk = async () => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    const p = await ctx.newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.errs.push('DIALOG ' + d.message()); d.dismiss(); });
    await p.goto(U); return p;
  };
  const login = async (p, u, pw) => { await p.fill('[name=username]', u); await p.fill('[name=password]', pw); await p.click('#loginBtn'); await p.waitForSelector('#appView:not([hidden])'); await p.waitForTimeout(400); };
  const shot = (p, n) => p.screenshot({ path: SHOT + n + '.png' });

  // B tiếp nhận một hồ sơ mới để thử
  const b = await mk();
  await login(b, 'quantri', 'quantri123');
  if (await b.isVisible('#newBtn')) await b.click('#newBtn'); else await b.click('#newBtn2');
  await b.waitForSelector('#f');
  await b.selectOption('#f [name=group]', 'Cư trú');
  await b.selectOption('#f [name=type]', 'Đăng ký thường trú');
  await b.fill('#f [name=name]', 'Nguyễn Văn Thử');
  await b.fill('#f [name=phone]', '0905123456');
  await b.click('#f [type=submit]');
  await b.waitForSelector('[data-a=edit]');
  await b.waitForTimeout(300);
  const dueCu = await b.evaluate(() => (document.body.innerText.match(/Hạn trả[^\n]*\n?([0-9/]+)/) || [])[1] || '');

  // Mở Sửa hồ sơ
  await b.click('[data-a=edit]');
  await b.waitForSelector('#f');
  const feeCu = (await b.textContent('#feeBox')).replace(/\s+/g, ' ');
  const tyDis = await b.isDisabled('#f [name=type]');
  const grDis = await b.isDisabled('#f [name=group]');
  log(!tyDis, 'B sửa hồ sơ: ô Thủ tục mở cho đổi');
  log(grDis, 'Nhóm thủ tục vẫn khóa (chỉ đổi trong cùng nhóm)');
  const dsType = await b.$$eval('#f [name=type] option', o => o.map(x => x.textContent));
  log(dsType.length > 1 && dsType.every(x => x !== 'Cấp thẻ căn cước'), 'Danh sách chỉ có thủ tục cùng nhóm Cư trú', dsType.join(' | '));
  await shot(b, 'dl-1-sua-ho-so');

  // Đổi sang thủ tục khác cùng nhóm: hạn trả và tiền hiện lại ngay
  await b.selectOption('#f [name=type]', 'Đăng ký tạm trú');
  await b.waitForTimeout(200);
  const dueForm = await b.inputValue('#f [name=due]');
  const feeTxt = (await b.textContent('#feeBox')).replace(/\s+/g, ' ');
  // Bảng giá mặc định: Đăng ký thường trú 50k/15k → Đăng ký tạm trú 0k/0k
  log(/50\.000đ/.test(feeCu) && /15\.000đ/.test(feeCu) && !/50\.000đ/.test(feeTxt) && !/15\.000đ/.test(feeTxt),
    'Tiền nhận / tiền chi hiện lại theo thủ tục mới', feeCu + '  →  ' + feeTxt);
  await shot(b, 'dl-2-chon-thu-tuc-moi');
  await b.click('#f [type=submit]');
  await b.waitForSelector('[data-a=edit]');
  await b.waitForTimeout(400);
  const txt = await b.innerText('body');
  log(/Đăng ký tạm trú/.test(txt), 'Hồ sơ đã mang thủ tục mới');
  log(/Loại hồ sơ: Đăng ký thường trú → Đăng ký tạm trú/.test(txt), 'Nhật ký ghi loại hồ sơ cũ → mới');
  const dueMoi = (txt.match(/Hạn trả[^\n]*\n?([0-9/]+)/) || [])[1] || '';
  log(!!dueMoi && dueMoi !== dueCu && dueMoi === dueForm.split('-').reverse().join('/'), 'Hạn trả tính lại theo thủ tục mới', dueCu + ' → ' + dueMoi);
  await shot(b, 'dl-3-chi-tiet-sau-khi-doi');

  // A không đổi được loại hồ sơ
  const a = await mk();
  await login(a, 'tiepnhan', 'tiepnhan123');
  await a.click('[data-f=all]');
  await a.waitForTimeout(400);
  await a.locator('text=Nguyễn Văn Thử').first().click();
  await a.waitForTimeout(300);
  if (await a.isVisible('[data-a=edit]')) {
    await a.click('[data-a=edit]');
    await a.waitForSelector('#f');
    log(await a.isDisabled('#f [name=type]'), 'A sửa hồ sơ: ô Thủ tục vẫn khóa');
    await shot(a, 'dl-4-A-sua-ho-so');
  } else log(true, 'A không có nút sửa ở trạng thái này');

  log(!b.errs.length, 'Không có lỗi JavaScript (B)', b.errs.join(' | '));
  log(!a.errs.length, 'Không có lỗi JavaScript (A)', a.errs.join(' | '));
  await br.close();
  console.log(out.join('\n'));
  console.log('\nTổng: ' + out.length + ', lỗi: ' + out.filter(x => x.startsWith('FAIL')).length);
  process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})();
