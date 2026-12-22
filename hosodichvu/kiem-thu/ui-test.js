const { chromium, devices } = require('playwright');
const U = 'http://localhost:8800/';
const out = [];
const log = (ok, n, i) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (i !== undefined && i !== '' ? ' :: ' + i : ''));
(async () => {
  const br = await chromium.launch();
  const mk = async (opt) => {
    const ctx = await br.newContext(Object.assign({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, opt || {}));
    await ctx.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    const p = await ctx.newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.errs.push('DIALOG ' + d.message()); d.dismiss(); });
    await p.goto(U); return p;
  };
  const login = async (p, u, pw) => { await p.fill('[name=username]', u); await p.fill('[name=password]', pw); await p.click('#loginBtn'); await p.waitForSelector('#appView:not([hidden])'); await p.waitForTimeout(400); };
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  // Danh sách trống: nút nổi ẩn, lối tiếp nhận nằm trong ô trạng thái trống (#newBtn2)
  const canNew = async p => (await p.isVisible('#newBtn')) || (await p.isVisible('#newBtn2'));
  const clickNew = async p => { if (await p.isVisible('#newBtn')) await p.click('#newBtn'); else await p.click('#newBtn2'); };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOT_DIR || 'shots/') + n + '.png', fullPage: false });

  // ===== A =====
  const a = await mk();
  await shot(a, '00-login');
  await login(a, 'tiepnhan', 'tiepnhan123');
  log(await canNew(a), 'A có lối tiếp nhận hồ sơ (nút nổi hoặc ô trạng thái trống)');
  log(!(await a.isVisible('#repBtn')), 'A không thấy Báo cáo');
  log((await overflow(a)) <= 0, 'Màn danh sách không tràn ngang ở 360px', await overflow(a));
  await shot(a, '01-A-list');
  await clickNew(a); await a.waitForSelector('#f');
  const code0 = await a.inputValue('#fCode');
  log(/^HS-\d{8}-\d{3}$/.test(code0), 'Form tạo: mã hồ sơ xem trước', code0);
  const codeFit = await a.evaluate(() => { const i = document.getElementById('fCode'); return i.scrollWidth - i.clientWidth; });
  log(codeFit <= 0, 'Ô mã hồ sơ hiện đủ, không bị cắt', codeFit);
  const due0 = await a.inputValue('[name=due]');
  await a.selectOption('[name=group]', 'Tư pháp'); await a.waitForTimeout(100);
  const due1 = await a.inputValue('[name=due]');
  log(due0 !== due1, 'Đổi thủ tục → hạn trả xem trước đổi', due0 + ' → ' + due1);
  log((await a.getAttribute('[name=received]', 'min')) !== null, 'Ô ngày tiếp nhận có giới hạn min/max');
  log((await overflow(a)) <= 0, 'Form tạo không tràn ngang', await overflow(a));
  await shot(a, '02-A-form');
  await a.selectOption('[name=group]', 'Cư trú');
  await a.fill('[name=name]', 'Nguyễn Văn Án <img src=x onerror=alert(1)>');
  await a.fill('[name=phone]', '0123456789');
  await a.click('#f [type=submit]'); await a.waitForTimeout(300);
  const phErr = await a.textContent('label:has([name=phone]) .ferr').catch(() => '');
  log(/không hợp lệ/.test(phErr), 'Form: SĐT sai báo lỗi ngay dưới ô số điện thoại', phErr);
  await a.fill('[name=phone]', '+84 905 123 456');
  await a.click('#f [type=submit]'); await a.waitForTimeout(800);
  // Tiêu đề hộp chi tiết: h2 là tên thủ tục, dòng dưới (.dh p) mới là họ tên công dân
  const hdr = await a.textContent('.dh').catch(() => '');
  log(/Nguyễn Văn Án/.test(hdr), 'Tạo xong mở chi tiết hồ sơ', hdr.replace(/\s+/g,' ').trim().slice(0,80));
  log(!(await a.$('.dh img')), 'Họ tên có mã HTML không bị chạy (chống chèn mã)');
  const info = await a.textContent('.info');
  log(!/Tiền chi/.test(info), 'A không thấy Tiền chi trong chi tiết');
  await shot(a, '03-A-detail');
  log((await overflow(a)) <= 0, 'Chi tiết không tràn ngang', await overflow(a));
  await a.click('[data-a=close]'); await a.waitForTimeout(200);
  // tạo thêm 1 hồ sơ
  await clickNew(a); await a.waitForSelector('#f');
  await a.fill('[name=name]', 'Trần Thị Bích'); await a.fill('[name=phone]', '0912345678');
  await a.click('#f [type=submit]'); await a.waitForTimeout(800); await a.click('[data-a=close]');
  // Tìm không dấu
  await a.click('[data-f=all]');
  await a.fill('#q', 'tran thi bich'); await a.waitForTimeout(150);
  log((await a.$$('.case')).length === 1, 'Tìm không dấu "tran thi bich"', (await a.$$('.case')).length);
  await a.fill('#q', 'nguyen van an'); await a.waitForTimeout(150);
  log((await a.$$('.case')).length >= 1, 'Tìm không dấu "nguyen van an"', (await a.$$('.case')).length);
  await a.fill('#q', '0905123456'); await a.waitForTimeout(150);
  log((await a.$$('.case')).length >= 1, 'Tìm SĐT dạng 0905… khi lưu dạng +84905…', (await a.$$('.case')).length + ' kết quả');
  await a.fill('#q', '0912 345 678'); await a.waitForTimeout(150);
  log((await a.$$('.case')).length >= 1, 'Tìm SĐT có dấu cách "0912 345 678"', (await a.$$('.case')).length + ' kết quả');
  const today = await a.evaluate(() => { const d = new Date(); return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); });
  await a.fill('#q', 'HS-' + today); await a.waitForTimeout(150);
  log((await a.$$('.case')).length >= 2, 'Tìm theo đầu mã HS-yyyymmdd', (await a.$$('.case')).length);
  await a.fill('#q', today); await a.waitForTimeout(150);
  log((await a.$$('.case')).length >= 2, 'Tìm theo ngày yyyymmdd (lọc theo mã)', (await a.$$('.case')).length);
  await a.fill('#q', ''); await a.waitForTimeout(100);
  // Hồ sơ cũ không SĐT: sửa ghi chú
  const old = await a.$('.case[data-id=old1]');
  if (old) {
    await old.click(); await a.waitForTimeout(200);
    await a.click('[data-a=edit]'); await a.waitForSelector('#f');
    await a.fill('[name=note]', 'Bổ sung ghi chú cho hồ sơ cũ');
    await a.click('#f [type=submit]'); await a.waitForTimeout(600);
    const stillForm = await a.$('#f');
    const valid = await a.evaluate(() => { const i = document.querySelector('#f [name=phone]'); return i ? i.validationMessage : ''; });
    log(!stillForm, 'Hồ sơ cũ không có SĐT: sửa được ghi chú mà không cần nhập SĐT', stillForm ? 'Bị chặn: ' + (valid || (await a.textContent('#fErr'))) : '');
    if (await a.$('[data-a=back]')) await a.click('[data-a=back]');
    if (await a.$('[data-a=close]')) await a.click('[data-a=close]');
  } else log(false, 'Không thấy hồ sơ cũ old1');
  // Bộ lọc
  await a.click('#ftog');
  log(await a.isVisible('#fbox'), 'Mở hộp lọc ngày/người');
  log((await overflow(a)) <= 0, 'Hộp lọc không tràn ngang', await overflow(a));
  await shot(a, '04-A-filter');
  await a.selectOption('#fby', 'Cán bộ A').catch(() => {});
  await a.waitForTimeout(100);
  const nBy = (await a.$$('.case')).length;
  log(nBy >= 3, 'Lọc theo người tiếp nhận', nBy);
  const td = await a.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
  await a.fill('#fda', td); await a.dispatchEvent('#fda', 'change'); await a.waitForTimeout(100);
  const nDay = (await a.$$('.case')).length;
  log(nDay === 2, 'Lọc theo ngày tiếp nhận hôm nay', nDay);
  await a.fill('#fdb', '2020-01-01'); await a.dispatchEvent('#fdb', 'change'); await a.waitForTimeout(100);
  log(true, 'Đến ngày < Từ ngày → số kết quả', (await a.$$('.case')).length + ' (không báo lỗi/đảo ngày)');
  await a.click('#fclr'); await a.waitForTimeout(100);

  // ===== B =====
  const b = await mk();
  await login(b, 'quantri', 'quantri123');
  log(await b.isVisible('#repBtn'), 'B thấy Báo cáo');
  const todoB = await b.textContent('#todo b');
  log(+todoB >= 3, 'B: "Cần bạn xử lý" đếm hồ sơ mới', todoB);
  await shot(b, '05-B-list');
  const first = await b.$('.case:has-text("Trần Thị Bích")');
  await first.click(); await b.waitForTimeout(200);
  log(/Tiền chi/.test(await b.textContent('.fin')), 'B thấy Tiền chi'); // tiền nằm ở khối .fin, không còn ở .info
  await shot(b, '06-B-detail');
  log((await overflow(b)) <= 0, 'B chi tiết không tràn ngang', await overflow(b));
  const pills = await b.evaluate(() => [...document.querySelectorAll('.case .pill')].map(p => p.scrollWidth - p.clientWidth));
  log(pills.every(x => x <= 0), 'Nhãn trạng thái trên thẻ không tràn khung', JSON.stringify(pills));
  await b.click('[data-k=nhan]'); await b.waitForTimeout(600);
  log(/Đang xử lý/.test(await b.textContent('.db .pill')), 'B nhận xử lý (cập nhật ngay)');
  await b.click('[data-k=bosung]'); await b.waitForTimeout(400);
  log(/Bắt buộc/.test(await b.evaluate(() => document.getElementById('toast').textContent)), 'B yêu cầu bổ sung trống lý do → báo lỗi', await b.evaluate(() => document.getElementById('toast').textContent));
  await b.click('[data-a=close]');
  // Cài đặt
  await b.click('#setBtn'); await b.waitForTimeout(300);
  log((await overflow(b)) <= 0, 'Cài đặt không tràn ngang', await overflow(b));
  await shot(b, '07-B-settings');
  const calOff = await b.inputValue('#calOff');
  log(/04\/02\/2027/.test(calOff), 'Cài đặt có danh sách ngày nghỉ (Tết 2027)');
  await b.fill('#calOff', calOff + '\n30/02/2027 | Ngày không tồn tại');
  await b.click('[data-a=saveCal]'); await b.waitForTimeout(500);
  const sErr = await b.evaluate(() => (document.getElementById('sErr') || {}).textContent || document.getElementById('toast').textContent);
  log(/ngày/.test(sErr) && !/Đã lưu/.test(sErr), 'Lịch nghỉ: nhập 30/02/2027 bị chặn', sErr || '(không báo gì)');
  await b.click('[data-a=close]').catch(() => {});
  // Báo cáo
  await b.click('#repBtn'); await b.waitForTimeout(300);
  log((await overflow(b)) <= 0, 'Báo cáo không tràn ngang trang (bảng cuộn riêng)', await overflow(b));
  await shot(b, '08-B-report');
  await b.click('[data-a=close]');

  // ===== Đồng bộ giữa 2 máy =====
  await a.click('#refreshBtn'); await a.waitForTimeout(500);
  const stA = await a.evaluate(() => [...document.querySelectorAll('.case')].map(x => x.querySelector('.pill').textContent).join('|'));
  log(/Đang xử lý|Chờ bổ sung/.test(stA), 'A tải lại thấy thay đổi B vừa làm', stA);

  // ===== Quá hạn =====
  const c = await mk();
  await login(c, 'nhuvantoan', 'giamsat123');
  log(!(await canNew(c)), 'Giám sát không có lối tiếp nhận hồ sơ');
  await (await c.$('.case')).click(); await c.waitForTimeout(200);
  log(!(await c.$('[data-a=act]')) && !(await c.$('[data-a=edit]')), 'Giám sát không có nút thao tác/sửa');
  await shot(c, '09-C-detail');
  await c.click('[data-a=close]');

  // hồ sơ old1 đã quá hạn (hạn 23/11) → B nhận phải ghi lý do
  await b.click('[data-f=all]').catch(() => {});
  await b.fill('#q', 'ho so cu'); await b.waitForTimeout(150);
  await (await b.$('.case')).click(); await b.waitForTimeout(200);
  // từ bản có đính kèm file, khối .acts đầu tiên là "File kết quả" nên phải xem cả các khối .acts
  const actsAll = (await b.$$eval('.acts', es => es.map(e => e.textContent).join(' '))).replace(/\s+/g, ' ');
  log(/quá hạn/i.test(actsAll), 'Hồ sơ quá hạn hiện cảnh báo bắt buộc ghi lý do');
  await b.click('[data-k=nhan]'); await b.waitForTimeout(400);
  log(/quá hạn/.test(await b.evaluate(() => document.getElementById('toast').textContent)), 'Quá hạn: bấm chuyển không lý do bị chặn ngay trên app');
  await b.fill('#note', 'Chờ xác minh cư trú'); await b.click('[data-k=nhan]'); await b.waitForTimeout(600);
  log(/Đang xử lý/.test(await b.textContent('.db .pill')), 'Quá hạn: có lý do thì chuyển được');
  log(!/bắt buộc/.test(await b.textContent('.acts')), 'Bước sau không còn bắt buộc ghi lý do');
  await shot(b, '10-B-late');

  // Màn hình rộng + tối
  const d = await mk({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, colorScheme: 'dark' });
  await login(d, 'quantri', 'quantri123'); await shot(d, '11-desktop-dark');
  const e = await mk({ viewport: { width: 320, height: 640 } });
  await login(e, 'tiepnhan', 'tiepnhan123');
  log((await overflow(e)) <= 0, 'Màn 320px không tràn ngang', await overflow(e));
  await shot(e, '12-320');
  await clickNew(e); await e.waitForTimeout(200); await shot(e, '13-320-form');
  log((await overflow(e)) <= 0, 'Form ở 320px không tràn ngang', await overflow(e));

  for (const [n, p] of [['A', a], ['B', b], ['C', c], ['D', d], ['E', e]]) log(!p.errs.length, 'Không có lỗi JS trên máy ' + n, p.errs.join(' | '));
  console.log(out.join('\n'));
  console.log('\nTổng: ' + out.length + ', lỗi: ' + out.filter(x => x.startsWith('FAIL')).length);
  await br.close();
})().catch(e => { console.log(out.join('\n')); console.error('CRASH', e); process.exit(1); });
