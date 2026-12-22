// Kiểm thử mục C sau khi người dùng chốt ngày 22/12/2026:
//  C2 — hồ sơ đã trả kết quả thì khóa hẳn, chỉ còn thêm ghi chú
//  C3 — xóa thủ tục khỏi Cài đặt thì hủy kèm hồ sơ thiếu chưa được tiếp nhận
const { makeEnv } = require('./gas');
const E = makeEnv(process.argv[2]);
const out = [];
const log = (ok, name, info) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : ''));
const okr = (name, r) => { log(r.ok, name, r.ok ? '' : r.error); return r; };
const err = (name, r, re) => { log(!r.ok && (!re || re.test(r.error)), name, r.ok ? 'KHÔNG báo lỗi' : r.error); return r; };

E.run('MAT_KHAU_QUAN_TRI="quantri123"; MAT_KHAU_GIAM_SAT="giamsat123"; caiDat(); datMatKhauGiamSat();');
const login = (u, p) => E.post({ action: 'login', username: u, password: p });
const B = login('quantri', 'quantri123').token;
E.post({ action: 'saveUser', token: B, username: 'tiepnhan', name: 'Cán bộ A', role: 'A', password: 'tiepnhan123' });
const A = login('tiepnhan', 'tiepnhan123').token;
const P = (tok, o) => E.post(Object.assign({ token: tok }, o));

// ===== C2: hồ sơ đã trả kết quả =====
const c = okr('A tạo hồ sơ', P(A, { action: 'create', name: 'Nguyễn Văn Án', phone: '0905123456', type: 'Đăng ký tạm trú' })).case;
okr('B nhận xử lý', P(B, { action: 'act', id: c.id, act: 'nhan' }));
okr('B xử lý xong', P(B, { action: 'act', id: c.id, act: 'xong' }));
okr('A sửa được khi chưa trả kết quả', P(A, { action: 'update', id: c.id, name: 'Nguyễn Văn Án Sửa', phone: '0905123456', note: '' }));
okr('A trả kết quả', P(A, { action: 'act', id: c.id, act: 'tra' }));
err('A không sửa được hồ sơ đã trả', P(A, { action: 'update', id: c.id, name: 'Đổi tên', phone: '0905123456', note: '' }), /không sửa được/);
err('B cũng không sửa được hồ sơ đã trả', P(B, { action: 'update', id: c.id, name: 'Đổi tên', phone: '0905123456', note: '' }), /không sửa được/);
err('B không đổi được loại hồ sơ đã trả', P(B, { action: 'update', id: c.id, name: 'Nguyễn Văn Án Sửa', phone: '0905123456', note: '', type: 'Gia hạn tạm trú' }), /không sửa được|không đổi được/);
const g = okr('B vẫn thêm được ghi chú vào hồ sơ đã trả', P(B, { action: 'act', id: c.id, act: 'ghichu', note: 'Dân đã nhận đủ giấy tờ' }));
log(/Dân đã nhận đủ giấy tờ/.test(JSON.stringify(g.case && g.case.log)), 'Ghi chú vào được lịch sử');
log((g.case || {}).name === 'Nguyễn Văn Án Sửa', 'Thông tin hồ sơ giữ nguyên sau khi ghi chú', (g.case || {}).name);

// ===== C3: xóa thủ tục kèm hồ sơ thiếu =====
const types = () => JSON.parse(JSON.stringify(E.run('loadTypes_()')));
const mk = (name, type) => okr('B nhận hồ sơ thiếu ' + name, P(B, { action: 'addPre', name: name, phone: '0905123456', type: type, got: 1000, spend: 300 })).pre;
const p1 = mk('Đang bổ sung', 'Khai báo tạm vắng');
const p2 = mk('Chờ A tiếp nhận', 'Khai báo tạm vắng');
const p3 = mk('Đã thành hồ sơ', 'Khai báo tạm vắng');
const p4 = mk('Thủ tục khác', 'Gia hạn tạm trú');
okr('B bàn giao p2', P(B, { action: 'actPre', id: p2.id, act: 'chuyen' }));
okr('B bàn giao p3', P(B, { action: 'actPre', id: p3.id, act: 'chuyen' }));
okr('A tiếp nhận p3 thành hồ sơ chính thức', P(A, { action: 'create', name: p3.name, phone: p3.phone, type: p3.type, preId: p3.id }));

const boThuTuc = (ten, extra) => P(B, Object.assign({ action: 'saveTypes', types: types().filter(t => t.name !== ten) }, extra || {}));
err('Xóa thủ tục còn hồ sơ thiếu: chưa xác nhận thì bị chặn', boThuTuc('Khai báo tạm vắng'), /hồ sơ thiếu đang theo dõi/);
let r = P(B, { action: 'list', token: B });
log(r.pres.filter(p => p.status === 'BS_HUY').length === 0, 'Bị chặn thì chưa hủy hồ sơ nào');
log(types().some(t => t.name === 'Khai báo tạm vắng'), 'Bị chặn thì thủ tục vẫn còn');

// Xác nhận phải kèm ĐÚNG danh sách mã hồ sơ thiếu đã được cảnh báo: hồ sơ phát sinh
// thêm sau lúc cảnh báo không được hủy lén theo xác nhận cũ.
err('Xác nhận thiếu một hồ sơ thì vẫn bị chặn', boThuTuc('Khai báo tạm vắng', { huyPre: [p1.id] }),
  /hồ sơ thiếu đang theo dõi/);
log(P(B, { action: 'list' }).pres.filter(p => p.status === 'BS_HUY').length === 0, 'Xác nhận thiếu thì chưa hủy hồ sơ nào');
err('Xác nhận bằng cờ cũ (không phải danh sách) thì bị chặn', boThuTuc('Khai báo tạm vắng', { huyPre: 1 }),
  /hồ sơ thiếu đang theo dõi/);
r = okr('Xác nhận đủ danh sách thì xóa được', boThuTuc('Khai báo tạm vắng', { huyPre: [p1.id, p2.id] }));
log(!types().some(t => t.name === 'Khai báo tạm vắng'), 'Thủ tục đã bị xóa');
const byId = {};
P(B, { action: 'list' }).pres.forEach(p => byId[p.id] = p);
log(byId[p1.id].status === 'BS_HUY', 'Hồ sơ thiếu đang bổ sung bị hủy kèm', byId[p1.id].status);
log(byId[p2.id].status === 'BS_HUY', 'Hồ sơ thiếu chờ A tiếp nhận bị hủy kèm', byId[p2.id].status);
log(byId[p3.id].status === 'BS_XONG', 'Hồ sơ thiếu đã thành hồ sơ chính thức GIỮ NGUYÊN', byId[p3.id].status);
log(byId[p4.id].status === 'BS_LAM', 'Hồ sơ thiếu của thủ tục khác không bị đụng', byId[p4.id].status);
log(/đã bị xóa khỏi Cài đặt/.test(JSON.stringify(byId[p1.id].log)), 'Lịch sử ghi rõ lý do hủy');
log(Number(byId[p1.id].got) === 1000, 'Tiền đã nhận của dân vẫn còn trong hồ sơ đã hủy', String(byId[p1.id].got));
const nk = P(B, { action: 'loginLog' }).log || [];
log(nk.some(x => /Hủy hồ sơ thiếu theo thủ tục bị xóa/.test(x.result)), 'Nhật ký ghi việc hủy kèm');

okr('Sửa thủ tục bình thường (không xóa) vẫn lưu được', P(B, { action: 'saveTypes', types: types().map(t => t.name === 'Gia hạn tạm trú' ? Object.assign({}, t, { days: 4 }) : t) }));
log(byId[p4.id] && P(B, { action: 'list' }).pres.find(p => p.id === p4.id).status === 'BS_LAM', 'Không xóa thủ tục thì không hủy hồ sơ nào');

console.log(out.join('\n'));
const bad = out.filter(x => x.indexOf('FAIL') === 0).length;
console.log('\nTổng: ' + out.length + ', lỗi: ' + bad);
process.exit(bad ? 1 : 0);
