// Đo độ lag khi chuyển trạng thái, sửa, tiếp nhận mới: máy yếu (CPU chậm) và máy chủ trễ.
// Chạy: SO_HO_SO=1000 node server.js .. ../may-chu/Code.gs 8810 & CONG=8810 node do-lag.js
// CPU=4 (số lần chậm), TRE=2500 (ms máy chủ trễ), LAN=5 (số lần đo, lấy trung vị)
const { chromium } = require('playwright');
const U = `http://localhost:${process.env.CONG || 8810}/`, CPU = +process.env.CPU || 4, TRE = +process.env.TRE || 2500, LAN = +process.env.LAN || 5;
const giua = a => Math.round(a.slice().sort((x, y) => x - y)[a.length >> 1]);
(async () => {
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await ctx.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
  await ctx.addInitScript(() => {
    window.__dai = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__dai.push([e.startTime, e.duration]))).observe({ entryTypes: ['longtask'] });
    document.addEventListener('click', () => { window.__bam = performance.now(); window.__doi = window.__xong = 0; }, true);
    // Từ lúc bấm tới lúc màn hình đã VẼ xong thay đổi (điều kiện đúng rồi chờ qua một khung hình)
    window.__cho = (dk, ten) => { const f = () => { if (dk()) requestAnimationFrame(() => setTimeout(() => { window[ten] = performance.now() - window.__bam; })); else requestAnimationFrame(f); }; f(); };
  });
  const p = await ctx.newPage(); p.setDefaultTimeout(60000);
  await p.goto(U); await p.fill('[name=username]', 'quantri'); await p.fill('[name=password]', 'quantri123');
  await p.click('#loginBtn'); await p.waitForSelector('#appView:not([hidden])'); await p.waitForSelector('.case');
  await p.click('.chip[data-f=all]');
  const so = await p.$$eval('.case', l => l.length);
  await ctx.route('**/api', async r => { await new Promise(k => setTimeout(k, TRE)); await r.continue(); });
  await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const kq = {};
  const do1 = async (ten, nut, doi, xong) => {
    await p.waitForTimeout(400);
    await p.evaluate(([d, x]) => { window.__dai.length = 0; window.__doi = window.__xong = 0;
      document.querySelector('#toast').textContent = ''; // không bắt nhầm chữ 'Đã lưu' còn sót của lần trước
      document.addEventListener('click', () => { const D = new Function('return ' + d), X = new Function('return ' + x); window.__cho(D, '__doi'); window.__cho(X, '__xong'); }, { once: true, capture: true }); }, [doi, xong]);
    await p.locator(nut).first().evaluate(e => e.click()); // bấm thẳng, không tính thời gian Playwright cuộn tới nút
    await p.waitForFunction(() => window.__xong > 0 && window.__doi > 0); await p.waitForTimeout(1200);
    const m = await p.evaluate(() => { const b = window.__bam, L = window.__dai.filter(x => x[0] + x[1] >= b), t = L.map(x => x[1]);
      return { doi: window.__doi, xong: window.__xong, lucBam: L.filter(x => x[0] < b + 1000).reduce((s, x) => s + x[1], 0), sau: L.filter(x => x[0] >= b + 1000).reduce((s, x) => s + x[1], 0), daiNhat: Math.max(0, ...t) }; });
    const o = kq[ten] = kq[ten] || {}; Object.keys(m).forEach(k => (o[k] = o[k] || []).push(m[k]));
  };
  const chu = t => `document.querySelector('#toast').classList.contains('on')&&/${t}/.test(document.querySelector('#toast').textContent)`;
  const mo = async id => { await p.evaluate(i => document.querySelector(`.case[data-id="${i}"]`).click(), id); await p.waitForSelector('#dlg [data-a=act]'); };
  // Đóng hộp rồi chờ mọi lần lưu xong mới đo tiếp
  const dong = async () => { await p.evaluate(() => document.querySelector('#dlg [data-a=close]').click()); await p.waitForTimeout(600); };
  let dangGoi = 0; p.on('request', r => { if (r.url().endsWith('/api')) dangGoi++; }); ['requestfinished', 'requestfailed'].forEach(k => p.on(k, r => { if (r.url().endsWith('/api')) dangGoi--; }));
  for (let i = 0; i < LAN; i++) {
    // hồ sơ số 4i đang "chờ tiếp nhận", 4i+1 đang xử lý
    await mo('lon' + 4 * i);
    // "xong" của chuyển trạng thái = màn hình yên sau khi máy chủ trả lời
    let n = 0; const dem = r => { if (r.url().endsWith('/api')) p.evaluate(() => { window.__tra = performance.now(); }).catch(() => {}); }; p.on('requestfinished', dem);
    await p.evaluate(() => { window.__tra = 0; });
    await do1('chuyen trang thai', '#dlg [data-a=act][data-k=nhan]', `!document.querySelector('#dlg [data-k=nhan]')`, `window.__tra>window.__bam`);
    p.off('requestfinished', dem);
    await dong(); await mo('lon' + (4 * i + 1));
    await p.click('#dlg [data-a=edit]'); await p.fill('#f [name=name]', 'Người giả đã sửa ' + i);
    await do1('sua', '#f [type=submit]', `/Đang lưu/.test(document.querySelector('#dlg').innerText)||!document.querySelector('#f')`, chu('^Đã lưu'));
    await dong();
    await p.evaluate(() => document.querySelector('#newBtn').click()); await p.fill('#f [name=name]', 'Người mới ' + i); await p.fill('#f [name=phone]', '0905123456');
    await do1('tiep nhan moi', '#f [type=submit]', `/Đang lưu/.test(document.querySelector('#dlg').innerText)||!document.querySelector('#f')`, chu('^Đã (tiếp nhận|lưu)'));
    await dong(); while (dangGoi > 0) await p.waitForTimeout(100);
  }
  console.log(`\n${so} hồ sơ, CPU chậm ${CPU} lần, máy chủ trễ ${TRE} ms, trung vị ${LAN} lần (ms)`);
  for (const k in kq) { const o = kq[k]; console.log(`${k.padEnd(18)} màn hình đổi ${giua(o.doi)} | máy chủ xong ${giua(o.xong)} | khựng lúc bấm ${giua(o.lucBam)} | khựng lúc máy chủ trả lời ${giua(o.sau)} | lần khựng dài nhất ${giua(o.daiNhat)}`); }
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
