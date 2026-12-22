// Kiểm thử giao diện luồng hồ sơ thiếu: B nhận → bàn giao → A tiếp nhận → báo cáo doanh thu
const { chromium } = require('playwright');
const U = 'http://localhost:8801/';
const out = [];
const log = (ok, n, i) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (i !== undefined && i !== '' ? ' :: ' + i : ''));
const finish = (br) => { if (br) br.close().catch(() => {}); console.log(out.join('\n')); console.log('\nTổng: ' + out.length + ', lỗi: ' + out.filter(x => x.startsWith('FAIL')).length); };
(async () => {
  const br = await chromium.launch();
  process.on('uncaughtException', e => { log(false, 'DỪNG GIỮA ĐƯỜNG', e.message.split('\n')[0]); finish(br); process.exit(1); });
  process.on('unhandledRejection', e => { log(false, 'DỪNG GIỮA ĐƯỜNG', String(e && e.message || e).split('\n')[0]); finish(br); process.exit(1); });
  const mk = async (opt) => {
    const ctx = await br.newContext(Object.assign({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, opt || {}));
    await ctx.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    const p = await ctx.newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.errs.push('DIALOG ' + d.message()); d.dismiss(); });
    await p.goto(U); return p;
  };
  const login = async (p, u, pw) => { await p.fill('[name=username]', u); await p.fill('[name=password]', pw); await p.click('#loginBtn'); await p.waitForSelector('#appView:not([hidden])'); await p.waitForTimeout(500); };
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOT_DIR || 'shots/') + n + '.png', fullPage: false });

  // ===== B: nhận hồ sơ thiếu =====
  const b = await mk();
  await login(b, 'quantri', 'quantri123');
  log(await b.isVisible('#preBtn'), 'B thấy menu Hồ sơ thiếu');
  await b.click('#preBtn'); await b.waitForTimeout(400);
  log(/Hồ sơ thiếu/.test(await b.textContent('.dh h2')), 'Mở được màn hình Hồ sơ thiếu');
  log((await overflow(b)) <= 0, 'Màn hồ sơ thiếu không tràn ngang', await overflow(b));
  await shot(b, 'p1-B-screen-empty');
  await b.click('[data-a=preNew]'); await b.waitForSelector('#pf');
  await b.selectOption('#pf [name=group]', 'Cư trú');
  await b.selectOption('#pf [name=type]', 'Đăng ký thường trú');
  await b.fill('#pf [name=name]', 'Nguyễn Thị Lan');
  await b.fill('#pf [name=phone]', '0905 222 111');
  await b.fill('#pf [name=got]', '1000');
  await b.fill('#pf [name=spend]', '500');
  await b.waitForTimeout(200);
  const feeTxt = await b.textContent('#pfeeBox');
  log(/450\.000đ/.test(feeTxt), 'Form hiện doanh thu B dự kiến 450.000đ', feeTxt.replace(/\s+/g, ' '));
  log((await overflow(b)) <= 0, 'Form hồ sơ thiếu không tràn ngang', await overflow(b));
  await shot(b, 'p2-B-form');
  await b.click('#pf [type=submit]'); await b.waitForTimeout(900);
  log(/Nguyễn Thị Lan/.test(await b.textContent('.dh h2')), 'Lưu xong mở chi tiết hồ sơ thiếu', await b.textContent('.dh h2'));
  log(/Đang bổ sung/.test(await b.textContent('.db')), 'Trạng thái Đang bổ sung');
  await shot(b, 'p3-B-detail');
  // sửa tiền
  await b.click('[data-a=preEdit]'); await b.waitForSelector('#pf');
  await b.fill('#pf [name=spend]', '600');
  await b.click('#pf [type=submit]'); await b.waitForTimeout(900);
  log(/Thực chi: 500 → 600/.test(await b.textContent('.log')), 'Lịch sử ghi thay đổi tiền chi');
  // bàn giao
  await b.click('[data-a=preAct][data-k=chuyen]'); await b.waitForTimeout(1000);
  log(/Chờ A tiếp nhận/.test(await b.textContent('.db')), 'Đã bàn giao, chờ A tiếp nhận');
  await shot(b, 'p4-B-handover');

  // ===== A: tiếp nhận =====
  const a = await mk();
  await login(a, 'tiepnhan', 'tiepnhan123');
  log(!(await a.isVisible('#preBtn')), 'A không thấy menu Hồ sơ thiếu');
  const top = await a.textContent('#preTop');
  log(/Hồ sơ chờ tiếp nhận/.test(top) && /Nguyễn Thị Lan/.test(top), 'A thấy hồ sơ chờ tiếp nhận', top.replace(/\s+/g, ' ').slice(0, 120));
  log(!/1000|500|600|450|thiếu|bổ sung/i.test(top), 'A không thấy tiền và chữ "hồ sơ thiếu"', top.replace(/\s+/g, ' '));
  log((await overflow(a)) <= 0, 'Khối chờ tiếp nhận không tràn ngang', await overflow(a));
  await shot(a, 'p5-A-top');
  await a.click('#preTop [data-take]'); await a.waitForSelector('#f');
  log((await a.inputValue('#f [name=name]')) === 'Nguyễn Thị Lan', 'Form điền trước họ tên');
  log((await a.inputValue('#f [name=phone]')) === '0905222111', 'Form điền trước SĐT');
  log((await a.inputValue('#f [name=type]')) === 'Đăng ký thường trú', 'Form điền trước loại hồ sơ');
  log(await a.isDisabled('#f [name=type]'), 'A không đổi được loại hồ sơ');
  log(/50\.000đ/.test(await a.textContent('#feeBox')), 'Hiện phí 50.000đ', await a.textContent('#feeBox'));
  log(!/1\.000\.000|600\.000/.test(await a.textContent('.db')), 'Form không hé ra tiền của B');
  await shot(a, 'p6-A-form');
  await a.click('#f [type=submit]'); await a.waitForTimeout(1200);
  const dbA = await a.textContent('.db');
  log(/HS-\d{8}-\d{3}/.test(await a.textContent('.dh p')), 'Hồ sơ đã có mã', await a.textContent('.dh p'));
  log(/Đã tiếp nhận/.test(dbA), 'Trạng thái Đã tiếp nhận');
  log(!/bổ sung/i.test(dbA.replace(/Yêu cầu bổ sung|cần bổ sung/gi, '')), 'Chi tiết hồ sơ không nói đến hồ sơ thiếu');
  await shot(a, 'p7-A-case');
  await a.keyboard.press('Escape'); await a.waitForTimeout(600);
  log(!/Hồ sơ chờ tiếp nhận/.test(await a.textContent('#preTop')), 'Khối chờ tiếp nhận đã hết');

  // ===== B: báo cáo doanh thu =====
  await b.keyboard.press('Escape'); await b.waitForTimeout(400);
  log(!(await b.isVisible('#dlg')), 'Đóng được hộp thoại hồ sơ thiếu');
  await b.click('#refreshBtn'); await b.waitForTimeout(1200);
  await b.click('#repBtn'); await b.waitForTimeout(800);
  const rep = await b.textContent('.db');
  log(/Doanh thu theo bộ phận/.test(rep), 'Báo cáo có phần doanh thu theo bộ phận');
  log(/35\.000đ/.test(rep), 'Doanh thu A = 35.000đ (50 - 15)', (rep.match(/Doanh thu A[^]{0,60}/) || [''])[0].replace(/\s+/g, ' '));
  log(/350\.000đ/.test(rep), 'Doanh thu B = 350.000đ (1000 - 600 - 50)');
  log(/1\.000\.000đ/.test(rep), 'Báo cáo hiện tiền nhận của dân 1.000.000đ');
  log((await overflow(b)) <= 0, 'Báo cáo không tràn ngang', await overflow(b));
  await shot(b, 'p8-B-report');

  // ===== Giám sát =====
  const c = await mk();
  await login(c, 'nhuvantoan', 'giamsat123');
  log(await c.isVisible('#preBtn'), 'Giám sát thấy menu Hồ sơ thiếu');
  await c.click('#preBtn'); await c.waitForTimeout(500);
  log(!(await c.isVisible('[data-a=preNew]')), 'Giám sát không có nút nhận hồ sơ thiếu');
  await c.click('[data-pf=all]'); await c.waitForTimeout(400);
  log(/Nguyễn Thị Lan/.test(await c.textContent('.db')), 'Giám sát xem được hồ sơ thiếu');
  await c.click('[data-pre]'); await c.waitForTimeout(400);
  log(/chỉ xem/.test(await c.textContent('.db')), 'Giám sát chỉ xem, không có thao tác');
  await shot(c, 'p9-C-detail');

  // ===== Màn hình rộng =====
  const w = await mk({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  await login(w, 'quantri', 'quantri123');
  log((await overflow(w)) <= 0, 'Web 1440px không tràn ngang', await overflow(w));
  await w.click('#preBtn'); await w.waitForTimeout(500);
  await shot(w, 'p10-web-pre');

  [['A', a], ['B', b], ['C', c], ['web', w]].forEach(([n, p]) => log(p.errs.length === 0, 'Không có lỗi JavaScript (' + n + ')', p.errs.join(' | ')));
  await br.close();
  console.log(out.join('\n'));
  console.log('\nTổng: ' + out.length + ', lỗi: ' + out.filter(x => x.startsWith('FAIL')).length);
})();
