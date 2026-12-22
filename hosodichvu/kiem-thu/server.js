// Máy chủ thử: phục vụ index.html (trỏ API về máy giả lập) + API chạy Code.gs trong bộ nhớ
const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv } = require('./gas');
const APP = process.argv[2], CODE = process.argv[3], PORT = +process.argv[4] || 8800;
const E = makeEnv(CODE);
E.run('MAT_KHAU_QUAN_TRI="quantri123"; MAT_KHAU_GIAM_SAT="giamsat123"; caiDat(); datMatKhauGiamSat();');
const tB = E.post({ action: 'login', username: 'quantri', password: 'quantri123' }).token;
E.post({ action: 'saveUser', token: tB, username: 'tiepnhan', name: 'Cán bộ A', role: 'A', password: 'tiepnhan123' });
E.post({ action: 'saveUser', token: tB, username: 'xuly2', name: 'Cán bộ B2', role: 'B', password: 'xuly21234' });
// Hồ sơ cũ (trước bản 9): không có SĐT, mã tự nhập
E.run(`(function(){var c={id:'old1',code:'HS-001',name:'Hồ sơ cũ không SĐT',phone:'',type:'Đăng ký tạm trú',group:'Cư trú',received:'2026-11-20',due:'2026-11-23',status:'CHO_NHAN',result:'',createdBy:'Cán bộ A',assignee:'',note:'',updatedAt:'08:00 20/11/2026',log:[{at:'08:00 20/11/2026',by:'Cán bộ A',text:'Tiếp nhận hồ sơ'}],fee:0,cost:0,doneDate:''};saveCase_(c);})()`);
const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8').replace(/window\.QLHS_API='[^']*'/, `window.QLHS_API='http://localhost:${PORT}/api'`);
http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url.startsWith('/api')) {
    let b = ''; req.on('data', d => b += d); req.on('end', () => {
      let out;
      try { out = E.post(JSON.parse(b)); } catch (e) { out = { ok: false, error: 'MOCK ' + e.message }; }
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(JSON.stringify(out));
    }); return;
  }
  if (req.url.startsWith('/__clock')) { const d = +new URL(req.url, 'http://x').searchParams.get('days') || 0; E.setOffset(d * 864e5); res.writeHead(200, cors); return res.end('ok'); }
  const f = req.url === '/' || req.url.startsWith('/?') ? 'index.html' : req.url.slice(1).split('?')[0];
  if (f === 'index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
  // Chỉ phục vụ file thật nằm trong thư mục app: chặn ../ và đường dẫn tuyệt đối
  const goc = path.resolve(APP);
  const p = path.resolve(goc, path.normalize(f).replace(/^(\.\.(\/|\\|$))+/, ''));
  if ((p === goc || p.startsWith(goc + path.sep)) && fs.existsSync(p) && fs.statSync(p).isFile()) {
    res.writeHead(200); return res.end(fs.readFileSync(p));
  }
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log('ready ' + PORT));
