// Kiểm thử tính năng đính kèm file kết quả (giả lập Google Drive trong bộ nhớ)
const { makeEnv } = require('../gas');
const CODE = process.argv[2];
const E = makeEnv(CODE);
const out = [];
const log = (ok, name, info) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : ''));
const okr = (n, r) => { log(r.ok, n, r.ok ? '' : r.error); return r; };
const err = (n, r, re) => { log(!r.ok && (!re || re.test(r.error)), n, r.ok ? 'KHÔNG báo lỗi' : r.error); return r; };

// ---- Giả lập Drive ----
const folders = { ROOT: true }, files = {};
let seq = 0;
function fol(path) {
  return {
    getFoldersByName: n => { const k = path + '/' + n; const has = !!folders[k]; return { hasNext: () => has, next: () => fol(k) }; },
    createFolder: n => { const k = path + '/' + n; folders[k] = true; return fol(k); },
    createFile: b => { const id = 'drv' + (++seq); files[id] = { id, name: b.name, mime: b.mime, bytes: b.bytes, folder: path, trashed: false }; return { getId: () => id }; }
  };
}
E.ctx.DriveApp = {
  getRootFolder: () => fol('ROOT'),
  getFileById: id => {
    if (!files[id]) throw new Error('No item with the given ID could be found');
    return { getBlob: () => ({ getBytes: () => files[id].bytes }), setTrashed: t => { files[id].trashed = !!t; } };
  }
};
E.ctx.Utilities.newBlob = (bytes, mime, name) => ({ bytes, mime, name, getBytes: () => bytes });
E.ctx.Utilities.base64Decode = s => Array.from(Buffer.from(s, 'base64'));

E.run('MAT_KHAU_QUAN_TRI="quantri123"; MAT_KHAU_GIAM_SAT="giamsat123"; caiDat(); datMatKhauGiamSat();');
const login = (u, p) => E.post({ action: 'login', username: u, password: p });
const B = login('quantri', 'quantri123').token;
const C = login('nhuvantoan', 'giamsat123').token;
E.post({ action: 'saveUser', token: B, username: 'tiepnhan', name: 'Cán bộ A', role: 'A', password: 'tiepnhan123' });
const A = login('tiepnhan', 'tiepnhan123').token;
const P = (t, o) => E.post(Object.assign({ token: t }, o));
const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const pdf = { name: 'ket qua.pdf', mime: 'application/pdf', data: b64('%PDF-1.4 ket qua that') };
const png = { name: 'anh/ket*qua', mime: 'image/png', data: b64('PNGPNGPNG') };

// ---- B bật đính kèm cho "Đăng ký thường trú" ----
let types = P(B, { action: 'list' }).types.map(t => Object.assign({}, t));
types.find(t => t.name === 'Đăng ký thường trú').attach = true;
okr('B bật đính kèm cho Đăng ký thường trú', P(B, { action: 'saveTypes', token: B, types }));
log(P(B, { action: 'list' }).types.find(t => t.name === 'Đăng ký thường trú').attach === true, 'Dấu đính kèm được lưu lại');
log(P(A, { action: 'list' }).types.find(t => t.name === 'Đăng ký thường trú').attach === true, 'A cũng nhận được dấu đính kèm');
log(/đính kèm/.test(P(B, { action: 'loginLog' }).log.map(x => x.note).join(' ')), 'Nhật ký ghi việc bật đính kèm');

// ---- Luồng chính: thủ tục bắt buộc đính kèm ----
const c1 = P(A, { action: 'create', name: 'Nguyễn Văn Án', phone: '0905123456', type: 'Đăng ký thường trú' }).case;
log(Array.isArray(c1.files) && !c1.files.length, 'Hồ sơ mới có danh sách file rỗng');
err('A chưa giữ hồ sơ thì không đính kèm được', P(A, { action: 'upload', id: c1.id, files: [pdf] }), /không đính kèm được/);
okr('B nhận xử lý', P(B, { action: 'act', id: c1.id, act: 'nhan' }));
err('Chưa có file thì không bàn giao được', P(B, { action: 'act', id: c1.id, act: 'xong' }), /bắt buộc đính kèm file kết quả/);
err('File lạ (word) bị chặn', P(B, { action: 'upload', id: c1.id, files: [{ name: 'a.docx', mime: 'application/msword', data: b64('x') }] }), /PDF, JPG hoặc PNG/);
err('File quá 5 MB bị chặn', P(B, { action: 'upload', id: c1.id, files: [{ name: 'to.pdf', mime: 'application/pdf', data: 'A'.repeat(8 * 1024 * 1024) }] }), /lớn hơn 5 MB/);
err('File rỗng bị chặn', P(B, { action: 'upload', id: c1.id, files: [{ name: 'r.pdf', mime: 'application/pdf', data: '' }] }), /rỗng|không hợp lệ/);
err('Quá 3 file bị chặn', P(B, { action: 'upload', id: c1.id, files: [pdf, pdf, pdf, pdf] }), /tối đa 3 file/);
let r = okr('B đính kèm 1 file PDF', P(B, { action: 'upload', id: c1.id, files: [pdf] }));
log(r.case.files.length === 1 && r.case.files[0].name === 'ket qua.pdf', 'Hồ sơ có 1 file, giữ đúng tên', JSON.stringify(r.case.files[0]));
log(r.case.files[0].size === Buffer.from(pdf.data, 'base64').length, 'Dung lượng ghi đúng', r.case.files[0].size);
log(/Đính kèm file kết quả: ket qua.pdf/.test(r.case.log.map(x => x.text).join('|')), 'Lịch sử ghi việc đính kèm');
log(Object.keys(folders).some(k => k.indexOf('/Hồ sơ dịch vụ/' + c1.received.slice(0, 4) + '/' + c1.code) > 0), 'Thư mục Drive đúng dạng Hồ sơ dịch vụ/năm/mã', Object.keys(folders).join(' , '));
r = okr('B đính kèm thêm 1 ảnh PNG', P(B, { action: 'upload', id: c1.id, files: [png] }));
log(r.case.files[1].name === 'anh_ket_qua.png', 'Tên file lạ được làm sạch và thêm .png', r.case.files[1].name);
const fid = r.case.files[0].fid, fid2 = r.case.files[1].fid;

// ---- Xem file ----
r = okr('A xem được file', P(A, { action: 'getFile', id: c1.id, fid }));
log(r.file && Buffer.from(r.file.data, 'base64').toString() === '%PDF-1.4 ket qua that', 'Nội dung file trả về đúng');
log(r.cases === undefined, 'Lấy file không kéo theo cả danh sách hồ sơ (nhẹ)');
okr('Giám sát xem được file', P(C, { action: 'getFile', id: c1.id, fid }));
err('Không lấy được file lạ ngoài hồ sơ', P(A, { action: 'getFile', id: c1.id, fid: 'drv999' }), /Không tìm thấy file/);

// ---- Bỏ file khi chưa trả ----
r = okr('B bỏ bớt 1 file', P(B, { action: 'delFile', id: c1.id, fid: fid2 }));
log(r.case.files.length === 1 && r.case.files[0].fid === fid, 'Chỉ còn 1 file đúng');
log(files[fid2].trashed === true, 'File đã bỏ được chuyển vào thùng rác Drive');
err('File đã bỏ thì không xem được nữa', P(A, { action: 'getFile', id: c1.id, fid: fid2 }), /Không tìm thấy file/);

// ---- Bàn giao và trả kết quả ----
okr('Có file rồi thì bàn giao được', P(B, { action: 'act', id: c1.id, act: 'xong' }));
err('Không bàn giao lại hồ sơ đã bàn giao', P(B, { action: 'act', id: c1.id, act: 'xong' }), /Không thực hiện được/);
okr('A đính kèm thêm được khi đang giữ để trả', P(A, { action: 'upload', id: c1.id, files: [pdf] }));
okr('A trả kết quả', P(A, { action: 'act', id: c1.id, act: 'tra' }));
err('Đã trả: không đính kèm thêm', P(B, { action: 'upload', id: c1.id, files: [pdf] }), /đã trả kết quả/i);
err('Đã trả: không bỏ file', P(B, { action: 'delFile', id: c1.id, fid }), /đã trả/i);
err('Đã trả: giám sát cũng không bỏ được file', P(C, { action: 'delFile', id: c1.id, fid }), /đã trả/i);
okr('Đã trả: A vẫn xem và in được file', P(A, { action: 'getFile', id: c1.id, fid }));

// ---- Thủ tục không bắt buộc ----
const c2 = P(A, { action: 'create', name: 'Trần Thị Bé', phone: '0912345678', type: 'Đăng ký tạm trú' }).case;
okr('B nhận xử lý hồ sơ không cần file', P(B, { action: 'act', id: c2.id, act: 'nhan' }));
okr('Thủ tục không bắt buộc: bàn giao không cần file', P(B, { action: 'act', id: c2.id, act: 'xong' }));

// ---- Giám sát làm thay B ----
const c3 = P(A, { action: 'create', name: 'Lê Văn Cường', phone: '0987654321', type: 'Đăng ký thường trú' }).case;
P(B, { action: 'act', id: c3.id, act: 'nhan' });
r = okr('Giám sát đính kèm thay B', P(C, { action: 'upload', id: c3.id, files: [pdf] }));
log(r.case.files.length === 1, 'File của giám sát được lưu');
okr('Giám sát bỏ được file khi chưa trả', P(C, { action: 'delFile', id: c3.id, fid: r.case.files[0].fid }));
err('Giám sát chưa có file thì chưa bàn giao được', P(C, { action: 'act', id: c3.id, act: 'xong' }), /bắt buộc đính kèm/);
okr('Giám sát đính kèm lại file', P(C, { action: 'upload', id: c3.id, files: [pdf] }));
r = okr('Giám sát bàn giao kết quả thay B', P(C, { action: 'act', id: c3.id, act: 'xong' }));
log(r.case.status === 'CHO_TRA', 'Hồ sơ sang Chờ trả kết quả', r.case.status);
log(/Đã xử lý xong, bàn giao/.test(r.case.log[r.case.log.length - 1].text) && r.case.log[r.case.log.length - 1].by === 'Giám sát', 'Lịch sử ghi rõ giám sát bàn giao', JSON.stringify(r.case.log[r.case.log.length - 1]));
err('Giám sát không trả kết quả cho dân được', P(C, { action: 'act', id: c3.id, act: 'tra' }), /chỉ được đính kèm file và bàn giao/);
const c4 = P(A, { action: 'create', name: 'Phạm Thị Dung', phone: '0934111222', type: 'Đăng ký thường trú' }).case;
err('Giám sát không nhận xử lý được', P(C, { action: 'act', id: c4.id, act: 'nhan' }), /chỉ được đính kèm file và bàn giao/);
err('Giám sát không thêm ghi chú được', P(C, { action: 'act', id: c4.id, act: 'ghichu', note: 'thử' }), /chỉ được đính kèm file và bàn giao/);
P(B, { action: 'act', id: c4.id, act: 'nhan' });
err('Giám sát không yêu cầu bổ sung được', P(C, { action: 'act', id: c4.id, act: 'bosung', note: 'thiếu giấy' }), /chỉ được đính kèm file và bàn giao/);
err('Giám sát không từ chối được', P(C, { action: 'act', id: c4.id, act: 'tuchoi', note: 'không đủ điều kiện' }), /chỉ được đính kèm file và bàn giao/);
err('Giám sát vẫn không tạo hồ sơ được', P(C, { action: 'create', name: 'X', phone: '0905123456', type: 'Đăng ký tạm trú' }), /chỉ được xem/);
err('Giám sát vẫn không sửa hồ sơ được', P(C, { action: 'update', id: c4.id, name: 'Đổi tên', phone: '0905123456' }), /chỉ được xem/);
err('Giám sát vẫn không xóa hồ sơ được', P(C, { action: 'delete', id: c4.id, note: 'thử' }), /quản trị/);

// ---- Quyền sửa thủ tục của giám sát ----
let t2 = P(C, { action: 'list' }).types.map(t => Object.assign({}, t));
t2.find(t => t.name === 'Đăng ký tạm trú').attach = true;
okr('Giám sát bật được dấu đính kèm', P(C, { action: 'saveTypes', types: t2 }));
log(P(B, { action: 'list' }).types.find(t => t.name === 'Đăng ký tạm trú').attach === true, 'Dấu đính kèm của giám sát được lưu');
let t3 = P(C, { action: 'list' }).types.map(t => Object.assign({}, t));
t3.find(t => t.name === 'Đăng ký tạm trú').fee = 999;
err('Giám sát sửa tiền bị chặn', P(C, { action: 'saveTypes', types: t3 }), /chỉ được đổi dấu đính kèm/);
let t4 = P(C, { action: 'list' }).types.map(t => Object.assign({}, t)).slice(1);
err('Giám sát bỏ thủ tục bị chặn', P(C, { action: 'saveTypes', types: t4 }), /chỉ được đổi dấu đính kèm/);
let t5 = P(C, { action: 'list' }).types.map(t => Object.assign({}, t));
t5[0].days = 99;
err('Giám sát sửa số ngày bị chặn', P(C, { action: 'saveTypes', types: t5 }), /chỉ được đổi dấu đính kèm/);
err('A không sửa được thủ tục', P(A, { action: 'saveTypes', types: t2 }), /toàn quyền/);

// ---- Hồ sơ cũ chưa có cột files ----
E.run(`(function(){var c={id:'old1',code:'HS-001',name:'Hồ sơ cũ',phone:'',type:'Đăng ký thường trú',group:'Cư trú',received:'2026-11-20',due:'2026-11-23',status:'DANG_XL',result:'',createdBy:'Cán bộ A',assignee:'Cán bộ xử lý',note:'',updatedAt:'08:00 20/11/2026',log:[{at:'08:00 20/11/2026',by:'Cán bộ A',text:'Tiếp nhận hồ sơ'}],fee:0,cost:0,doneDate:''};saveCase_(c);})()`);
err('Hồ sơ cũ: vẫn bắt buộc file khi bàn giao', P(B, { action: 'act', id: 'old1', act: 'xong', note: 'quá hạn do chờ cấp trên' }), /bắt buộc đính kèm/);
r = okr('Hồ sơ cũ: đính kèm được', P(B, { action: 'upload', id: 'old1', files: [pdf] }));
log(r.case.files.length === 1, 'Hồ sơ cũ nhận file bình thường');

console.log(out.join('\n'));
const bad = out.filter(x => x.startsWith('FAIL'));
console.log('\nTổng: ' + out.length + ', lỗi: ' + bad.length);
process.exit(bad.length ? 1 : 0);
