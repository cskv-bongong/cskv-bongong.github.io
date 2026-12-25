// Máy chủ thử: phục vụ index.html (trỏ API về máy giả lập) + API chạy Code.gs trong bộ nhớ
const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv } = require('./gas');
const APP = process.argv[2], CODE = process.argv[3], PORT = +process.argv[4] || 8800;
const E = makeEnv(CODE);
require('./drive-gia').gan(E);   // có Drive giả nên thử được cả phần đính kèm file
E.run('MAT_KHAU_QUAN_TRI="quantri123"; MAT_KHAU_GIAM_SAT="giamsat123"; caiDat(); datMatKhauGiamSat();');
const tB = E.post({ action: 'login', username: 'quantri', password: 'quantri123' }).token;
E.post({ action: 'saveUser', token: tB, username: 'tiepnhan', name: 'Cán bộ A', role: 'A', password: 'tiepnhan123' });
E.post({ action: 'saveUser', token: tB, username: 'xuly2', name: 'Cán bộ B2', role: 'B', password: 'xuly21234' });
// Hồ sơ cũ (trước bản 9): không có SĐT, mã tự nhập
E.run(`(function(){var c={id:'old1',code:'HS-001',name:'Hồ sơ cũ không SĐT',phone:'',type:'Đăng ký tạm trú',group:'Cư trú',received:'2026-11-20',due:'2026-11-23',status:'CHO_NHAN',result:'',createdBy:'Cán bộ A',assignee:'',note:'',updatedAt:'08:00 20/11/2026',log:[{at:'08:00 20/11/2026',by:'Cán bộ A',text:'Tiếp nhận hồ sơ'}],fee:0,cost:0,doneDate:''};saveCase_(c);})()`);
// Dữ liệu giả số lượng lớn để đo tốc độ: SO_HO_SO=1000 node server.js ...
if (+process.env.SO_HO_SO) E.run(`(function(){
  var T=[['Đăng ký thường trú','Cư trú'],['Đăng ký tạm trú','Cư trú']],S=['CHO_NHAN','DANG_XL','CHO_TRA','DA_TRA'],hn=nowStr_(),nay=atToDate(hn);
  for(var i=0;i<${+process.env.SO_HO_SO};i++){var t=T[i%2],s=S[i%4],l=[{at:hn,by:'Cán bộ A',text:'Tiếp nhận hồ sơ, chuyển sang bộ phận xử lý'}];
    if(i%4)l.push({at:hn,by:'Cán bộ B2',text:'Nhận hồ sơ, bắt đầu xử lý'});if(i%4>1)l.push({at:hn,by:'Cán bộ B2',text:'Hoàn thành, bàn giao kết quả'});if(i%4>2)l.push({at:hn,by:'Cán bộ A',text:'Đã trả kết quả'});
    saveCase_({id:'lon'+i,code:'GIA-'+i,name:'Người giả '+i,phone:'0905123456',type:t[0],group:t[1],received:nay,due:addDaysYmd(nay,5),status:s,result:i%4===3?'Đã giải quyết':'',createdBy:'Cán bộ A',assignee:i%4?'Cán bộ B2':'',note:'',updatedAt:hn,log:l,fee:20,cost:5,doneDate:i%4===3?nay:''})}})();`);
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
  // Chỉ phục vụ đúng mấy file app cần: tên file lấy từ danh sách cố định bên dưới,
  // không ghép địa chỉ người gọi gửi vào đường dẫn, nên không có đường nào đọc ra ngoài thư mục app.
  const CHO_PHEP = ['manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png',
    'icon-maskable-512.png', 'pdfjs/pdf.min.js', 'pdfjs/pdf.worker.min.js'];
  const i = CHO_PHEP.indexOf(f);
  if (i >= 0) {
    const p = path.join(APP, CHO_PHEP[i]);
    if (fs.existsSync(p)) { res.writeHead(200); return res.end(fs.readFileSync(p)); }
  }
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log('ready ' + PORT));
