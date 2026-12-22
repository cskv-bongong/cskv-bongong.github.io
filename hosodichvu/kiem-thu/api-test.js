const { makeEnv } = require('./gas');
const CODE = process.argv[2];
const E = makeEnv(CODE);
const out = [];
const log = (ok, name, info) => { out.push((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : '')); };
const expectOk = (name, r) => { log(r.ok, name, r.ok ? '' : r.error); return r; };
const expectErr = (name, r, re) => { log(!r.ok && (!re || re.test(r.error)), name, r.ok ? 'KHÔNG báo lỗi' : r.error); return r; };

E.run('MAT_KHAU_QUAN_TRI="quantri123"; MAT_KHAU_GIAM_SAT="giamsat123"; caiDat(); datMatKhauGiamSat();');
const login = (u, p) => E.post({ action: 'login', username: u, password: p });
const B = expectOk('B đăng nhập', login('quantri', 'quantri123')).token;
const C = expectOk('C đăng nhập', login('nhuvantoan', 'giamsat123')).token;
expectOk('B tạo tài khoản A', E.post({ action: 'saveUser', token: B, username: 'tiepnhan', name: 'Cán bộ A', role: 'A', password: 'tiepnhan123' }));
expectOk('B tạo tài khoản B2', E.post({ action: 'saveUser', token: B, username: 'xuly2', name: 'Cán bộ B2', role: 'B', password: 'xuly21234' }));
const A = expectOk('A đăng nhập', login('tiepnhan', 'tiepnhan123')).token;
const B2 = login('xuly2', 'xuly21234').token;
const today = E.run('today_()');
const P = (tok, o) => E.post(Object.assign({ token: tok }, o));

// ---- Tạo hồ sơ, mã, hạn trả, SĐT ----
let r = expectOk('A tạo hồ sơ hợp lệ', P(A, { action: 'create', name: 'Nguyễn Văn Án', phone: '0905 123 456', type: 'Đăng ký thường trú' }));
const c1 = r.case;
log(/^HS-\d{8}-001$/.test(c1.code), 'Mã hồ sơ đầu tiên dạng HS-yyyymmdd-001', c1.code);
log(c1.phone === '0905123456', 'SĐT được bỏ dấu cách', c1.phone);
log(c1.cost === undefined, 'A không thấy tiền chi trong hồ sơ trả về', JSON.stringify(c1.cost));
log(c1.due === E.run(`addWorkdays('${today}',7,loadCal_())`), 'Hạn trả = 7 ngày làm việc', c1.due);
r = expectOk('A tạo hồ sơ thứ 2 cùng ngày', P(A, { action: 'create', name: 'Trần Thị Bé', phone: '+84912345678', type: 'Đăng ký tạm trú' }));
const c2 = r.case;
log(c2.code.endsWith('-002'), 'Mã thứ 2 trong ngày là -002', c2.code);
expectErr('Thiếu SĐT bị chặn', P(A, { action: 'create', name: 'X', phone: '', type: 'Đăng ký tạm trú' }), /Bắt buộc nhập số điện thoại/);
['0123456789', '090512345', '09051234567', '0205123456', '84905123456', 'abc', '0905-123-45a'].forEach(p =>
  expectErr('SĐT sai bị chặn: ' + p, P(A, { action: 'create', name: 'X', phone: p, type: 'Đăng ký tạm trú' }), /không hợp lệ/));
['0321234567', '0561234567', '0591234567', '0701234567', '0761234567', '0791234567', '0811234567', '0891234567', '0901234567', '0941234567', '0961234567', '0991234567', '(090) 512.3456'].forEach(p =>
  log(E.run(`(function(){try{checkPhone(${JSON.stringify(p)});return true}catch(e){return false}})()`), 'SĐT đúng được nhận: ' + p));
expectErr('Thủ tục không có trong danh sách', P(A, { action: 'create', name: 'X', phone: '0905123456', type: 'Bịa' }), /không có trong danh sách/);
expectErr('Ngày tiếp nhận tương lai bị chặn', P(A, { action: 'create', name: 'X', phone: '0905123456', type: 'Đăng ký tạm trú', received: E.run(`addDaysYmd('${today}',1)`) }), /Ngày tiếp nhận/);
expectErr('Ngày tiếp nhận lùi 4 ngày bị chặn', P(A, { action: 'create', name: 'X', phone: '0905123456', type: 'Đăng ký tạm trú', received: E.run(`addDaysYmd('${today}',-4)`) }), /Ngày tiếp nhận/);
expectErr('Ngày tiếp nhận chèn mã bị chặn', P(A, { action: 'create', name: 'X', phone: '0905123456', type: 'Đăng ký tạm trú', received: '<img src=x onerror=alert(1)>' }), /không hợp lệ/);
r = expectOk('Ngày tiếp nhận lùi 3 ngày được nhận', P(A, { action: 'create', name: 'Lùi Ngày', phone: '0905123456', type: 'Đăng ký tạm trú', received: E.run(`addDaysYmd('${today}',-3)`) }));
const cBack = r.case;
log(cBack.code.indexOf(E.run(`addDaysYmd('${today}',-3)`).replace(/-/g, '')) > 0, 'Mã theo ngày tiếp nhận (lùi) chứ không theo ngày nhập', cBack.code);
r = P(A, { action: 'create', name: 'Mã giả', phone: '0905123456', type: 'Đăng ký tạm trú', code: 'HS-TU-CHON', due: '2099-01-01' });
log(r.ok && r.case.code !== 'HS-TU-CHON' && r.case.due !== '2099-01-01', 'Không tự đặt được mã/hạn trả qua yêu cầu', r.ok ? r.case.code + ' ' + r.case.due : r.error);
expectErr('C không tạo được hồ sơ', P(C, { action: 'create', name: 'X', phone: '0905123456', type: 'Đăng ký tạm trú' }), /giám sát/);
expectErr('Họ tên 101 ký tự bị chặn', P(A, { action: 'create', name: 'x'.repeat(101), phone: '0905123456', type: 'Đăng ký tạm trú' }), /tối đa/);

// ---- Sửa hồ sơ ----
expectErr('Sửa không được đổi hạn trả (không thay đổi gì)', P(A, { action: 'update', id: c1.id, name: c1.name, phone: c1.phone, note: '', due: '2099-01-01' }), /Chưa có thay đổi/);
r = expectOk('A sửa họ tên', P(A, { action: 'update', id: c1.id, name: 'Nguyễn Văn An', phone: c1.phone, note: '' }));
log(r.case.due === c1.due && r.case.code === c1.code, 'Sửa không làm đổi mã/hạn trả');
expectErr('Sửa SĐT sai bị chặn', P(A, { action: 'update', id: c1.id, name: 'Nguyễn Văn An', phone: '123', note: '' }), /không hợp lệ/);
expectErr('C không sửa được', P(C, { action: 'update', id: c1.id, name: 'Y', phone: c1.phone }), /giám sát/);

// ---- Luồng ----
expectErr('A không "nhận" được (việc của B)', P(A, { action: 'act', id: c1.id, act: 'nhan' }), /Không thực hiện/);
expectOk('B nhận xử lý', P(B, { action: 'act', id: c1.id, act: 'nhan' }));
expectErr('B yêu cầu bổ sung không lý do bị chặn', P(B, { action: 'act', id: c1.id, act: 'bosung' }), /Bắt buộc/);
expectOk('B yêu cầu bổ sung có lý do', P(B, { action: 'act', id: c1.id, act: 'bosung', note: 'Thiếu giấy' }));
expectOk('A xác nhận đã bổ sung', P(A, { action: 'act', id: c1.id, act: 'dabosung' }));
expectOk('B nhận lại', P(B, { action: 'act', id: c1.id, act: 'nhan' }));
expectErr('A không "xong" được', P(A, { action: 'act', id: c1.id, act: 'xong' }), /Không thực hiện/);
expectOk('B xong', P(B, { action: 'act', id: c1.id, act: 'xong' }));
expectOk('A trả kết quả', P(A, { action: 'act', id: c1.id, act: 'tra' }));
expectErr('Trả lần 2 bị chặn', P(A, { action: 'act', id: c1.id, act: 'tra' }), /Không thực hiện/);
expectErr('A không sửa được hồ sơ đã trả', P(A, { action: 'update', id: c1.id, name: 'Z', phone: c1.phone }), /đã trả/);
expectErr('Thao tác bịa bị chặn', P(B, { action: 'act', id: c2.id, act: '__proto__' }));
expectErr('Thao tác toString bị chặn', P(B, { action: 'act', id: c2.id, act: 'toString' }));
expectErr('C không ghi chú được', P(C, { action: 'act', id: c2.id, act: 'ghichu', note: 'x' }), /giám sát/);
expectErr('B từ chối không lý do bị chặn', P(B, { action: 'act', id: c2.id, act: 'tuchoi' }));

// ---- Xóa / khôi phục / quyền xem ----
expectErr('A không xóa được', P(A, { action: 'delete', id: c2.id, note: 'x' }), /quản trị/);
expectErr('Xóa không lý do bị chặn', P(B, { action: 'delete', id: c2.id, note: '' }), /lý do/);
expectOk('B xóa có lý do', P(B, { action: 'delete', id: c2.id, note: 'Nhập nhầm' }));
r = P(A, { action: 'list' });
log(r.ok && !r.cases.some(c => c.id === c2.id), 'A không thấy hồ sơ đã xóa');
log(r.ok && r.cases.every(c => !('cost' in c)) && r.types.every(t => !('cost' in t)), 'A không thấy tiền chi (hồ sơ và thủ tục)');
log(r.ok && !r.users, 'A không nhận danh sách tài khoản');
r = P(C, { action: 'list' });
log(r.ok && r.cases.some(c => c.id === c2.id && c.deleted), 'C thấy hồ sơ đã xóa');
log(r.ok && !r.users, 'C không nhận danh sách tài khoản');
expectErr('A không xem nhật ký', P(A, { action: 'loginLog' }));
r = P(B, { action: 'loginLog' });
log(r.ok && !r.log.some(x => x.role === 'C'), 'B không thấy nhật ký của C');
r = P(B, { action: 'list' });
log(r.ok && !r.users.some(u => u.role === 'C'), 'B không thấy tài khoản C');
expectErr('B không sửa được tài khoản C', P(B, { action: 'saveUser', username: 'nhuvantoan', role: 'A', name: 'x' }), /đã được dùng/);
expectErr('B không tạo được tài khoản loại C', P(B, { action: 'saveUser', username: 'gsat2', role: 'C', password: 'abcdefgh' }), /Quyền/);
expectErr('A không lưu thủ tục', P(A, { action: 'saveTypes', types: [{ name: 'x', days: 1 }] }), /toàn quyền/);
expectErr('A không lưu ngày lễ', P(A, { action: 'saveCal', cal: [] }), /toàn quyền/);
expectErr('C không lưu ngày lễ', P(C, { action: 'saveCal', cal: [] }), /toàn quyền/);
expectErr('Mật khẩu 7 ký tự bị chặn', P(B, { action: 'saveUser', username: 'abc', role: 'A', password: '1234567' }), /8/);
expectErr('Tên đăng nhập có dấu bị chặn', P(B, { action: 'saveUser', username: 'người', role: 'A', password: '12345678' }));
expectErr('Token giả bị chặn', E.post({ action: 'list', token: 'xyz' }), /Phiên/);
expectErr('Không token bị chặn', E.post({ action: 'list' }), /Phiên/);
expectOk('B khôi phục', P(B, { action: 'restore', id: c2.id }));

// ---- Đăng nhập sai / khóa ----
for (let i = 0; i < 4; i++) login('xuly2', 'sai');
expectErr('Sai lần 5 khóa 15 phút', login('xuly2', 'sai'), /khóa/);
expectErr('Đúng mật khẩu khi đang khóa vẫn bị chặn', login('xuly2', 'xuly21234'), /khóa/);
expectErr('Tài khoản bị khóa (active=false) không đăng nhập', (P(B, { action: 'saveUser', username: 'tiepnhan', role: 'A', name: 'Cán bộ A', active: false }), login('tiepnhan', 'tiepnhan123')));
expectErr('Phiên của tài khoản bị khóa bị hủy', P(A, { action: 'list' }), /Phiên/);
P(B, { action: 'saveUser', username: 'tiepnhan', role: 'A', name: 'Cán bộ A', active: true });
const A2 = login('tiepnhan', 'tiepnhan123').token;

// ---- Quá hạn & ghi chú trễ hạn ----
r = expectOk('Tạo hồ sơ 1 ngày (để thử quá hạn)', P(A2, { action: 'create', name: 'Trễ Hạn', phone: '0905123456', type: 'Đăng ký khai sinh' }));
const cl = r.case;
const due = cl.due;
// dịch đồng hồ đến sau hạn 2 ngày
const daysTo = (E.run(`(function(){var a=new Date(Date.UTC(+'${due}'.slice(0,4),+'${due}'.slice(5,7)-1,+'${due}'.slice(8,10)));return a.getTime()})()`) - Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10))) / 864e5;
E.setOffset((daysTo + 2) * 864e5);
expectErr('Quá hạn: B nhận không ghi lý do bị chặn', P(B, { action: 'act', id: cl.id, act: 'nhan' }), /quá hạn/);
expectOk('Quá hạn: B nhận có lý do', P(B, { action: 'act', id: cl.id, act: 'nhan', note: 'Chờ xác minh' }));
expectOk('Quá hạn: B xong không cần lý do nữa', P(B, { action: 'act', id: cl.id, act: 'xong' }));
expectOk('Quá hạn: A trả không cần lý do (bước trước đã ghi)', P(A2, { action: 'act', id: cl.id, act: 'tra' }));
// A ghi chú khi hồ sơ đang ở B → B có còn bắt buộc không?
E.setOffset(0);
r = P(A2, { action: 'create', name: 'Trễ Hạn 2', phone: '0905123456', type: 'Đăng ký khai sinh' });
const cl2 = r.case;
E.setOffset((daysTo + 2) * 864e5);
P(A2, { action: 'act', id: cl2.id, act: 'ghichu', note: 'A ghi chú hộ' });
r = P(B, { action: 'act', id: cl2.id, act: 'nhan' });
log(!r.ok, 'Quá hạn: ghi chú của A (không giữ hồ sơ) không miễn bắt buộc cho B', r.ok ? 'B chuyển bước KHÔNG cần lý do vì A đã ghi chú' : r.error);
expectOk('Quá hạn: B ghi chú rồi chuyển bước không cần lý do', (P(B, { action: 'act', id: cl2.id, act: 'ghichu', note: 'B đang xác minh' }), P(B, { action: 'act', id: cl2.id, act: 'nhan' })));
E.setOffset(0);

// ---- Hạn trả theo ngày làm việc ----
const W = (s, n) => E.run(`addWorkdays('${s}',${n},loadCal_())`);
log(W('2026-12-04', 1) === '2026-12-07', 'Thứ Sáu 04/12 + 1 ngày → Thứ Hai 07/12', W('2026-12-04', 1));
log(W('2026-11-23', 1) === '2026-11-25', '23/11/2026 + 1 → bỏ 24/11 (Ngày Văn hóa) → 25/11', W('2026-11-23', 1));
log(W('2026-12-31', 1) === '2027-01-04', '31/12/2026 + 1 → bỏ 1/1 (T6), T7, CN → 04/01/2027', W('2026-12-31', 1));
log(W('2027-02-03', 1) === '2027-02-11', '03/02/2027 + 1 → bỏ Tết 4–10/2 → 11/02/2027', W('2027-02-03', 1));
log(W('2027-04-29', 1) === '2027-05-04', '29/04/2027 + 1 → bỏ 30/4, 1/5, CN, 3/5 nghỉ bù → 04/05', W('2027-04-29', 1));
log(W('2027-07-26', 1) === '2027-07-28', '26/07/2027 + 1 → bỏ 27/7 → 28/07', W('2027-07-26', 1));
log(W('2027-09-01', 1) === '2027-09-06', '01/09/2027 + 1 → bỏ 2/9, 3/9, T7, CN → 06/09', W('2027-09-01', 1));
log(W('2026-08-21', 1) === '2026-08-22', 'Thứ Bảy 22/8/2026 là ngày làm bù → tính', W('2026-08-21', 1));
log(W('2028-04-28', 1), '2028: 29/4 T7, 30/4 CN, 1/5 T2 → hạn (không có nghỉ bù tự động)', W('2028-04-28', 1));
log(W('2026-12-07', 0) === '2026-12-07', '0 ngày → hạn là chính ngày tiếp nhận', W('2026-12-07', 0));

// ---- Lịch nghỉ: lưu, chặn trùng, lưu rỗng ----
expectErr('Lịch nghỉ: ngày sai bị chặn', P(B, { action: 'saveCal', cal: [{ date: '2027-13-01', kind: 'nghi' }] }));
log(E.run(`isYmd('2027-02-30')`) === false, 'isYmd chặn ngày không tồn tại 30/02', String(E.run(`isYmd('2027-02-30')`)));
log(E.run(`isYmd('2027-13-01')`) === false, 'isYmd chặn tháng 13');
log(E.run(`isYmd('2027-04-31')`) === false, 'isYmd chặn 31/04');
log(E.run(`isYmd('2028-02-29')`) === true, 'isYmd nhận 29/02 năm nhuận');
log(E.run(`isYmd('2027-02-28')`) === true, 'isYmd nhận ngày thường');
expectErr('Lịch nghỉ: 30/02 bị chặn', P(B, { action: 'saveCal', cal: [{ date: '2027-02-30', kind: 'nghi' }] }));
log(E.run(`phoneAlt('+84905123456')`) === '0905123456', 'phoneAlt +84 → 0', E.run(`phoneAlt('+84905123456')`));
log(E.run(`phoneAlt('0905123456')`) === '+84905123456', 'phoneAlt 0 → +84', E.run(`phoneAlt('0905123456')`));
expectErr('Lịch nghỉ: trùng ngày bị chặn', P(B, { action: 'saveCal', cal: [{ date: '2027-01-02', kind: 'nghi' }, { date: '2027-01-02', kind: 'lambu' }] }), /hai lần/);

// ---- Tìm trong lưu trữ ----
expectErr('Lưu trữ: 1 ký tự bị chặn', P(A2, { action: 'archive', q: 'a' }));

// ---- Đồng bộ phần thay đổi (delta) ----
const full = P(B, { action: 'list' });
const s1 = full.now;
P(A2, { action: 'create', name: 'Đồng Bộ', phone: '0905123456', type: 'Đăng ký tạm trú' });
r = P(B, { action: 'list', since: s1 });
log(r.delta && r.cases.some(c => c.name === 'Đồng Bộ'), 'Delta: có hồ sơ mới');
log(r.ids.length === full.ids.length + 1, 'Delta: danh sách mã đầy đủ');

// ---- Đổi họ tên tài khoản cập nhật hồ sơ cũ ----
expectOk('B đổi họ tên A', P(B, { action: 'saveUser', username: 'tiepnhan', role: 'A', name: 'Cán bộ A mới' }));
r = P(B, { action: 'list' });
log(r.cases.filter(c => c.createdBy === 'Cán bộ A').length === 0, 'Đổi họ tên: không còn tên cũ trong hồ sơ');

// ---- Mã khi đã có hồ sơ cũ mã tự nhập ----
log(E.run(`nextCode([{code:'HS-20261207-009'},{code:'HS-20261207-1000'}],'2026-12-07')`) === 'HS-20261207-1001', 'Mã vượt 999 vẫn tăng đúng', E.run(`nextCode([{code:'HS-20261207-009'},{code:'HS-20261207-1000'}],'2026-12-07')`));
log(E.run(`nextCode([{code:'hs-20261207-005'}],'2026-12-07')`), 'Mã chữ thường (nhập tay cũ) có được tính?', E.run(`nextCode([{code:'hs-20261207-005'}],'2026-12-07')`));

// ---- Tìm không dấu ----
log(E.run(`foldVN('Nguyễn Đức Thắng Rơ Châm H’Nhi')`) === "nguyen duc thang ro cham h’nhi", 'foldVN', E.run(`foldVN('Nguyễn Đức Thắng Rơ Châm H’Nhi')`));

console.log(out.join('\n'));
console.log('\nTổng: ' + out.length + ', lỗi: ' + out.filter(x => x.startsWith('FAIL')).length);
