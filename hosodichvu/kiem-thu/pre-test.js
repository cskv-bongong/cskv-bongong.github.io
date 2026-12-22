// Kiểm thử luồng "Hồ sơ thiếu" (B nhận bổ sung → A tiếp nhận) và doanh thu A/B
const { makeEnv } = require('./gas');
const E = makeEnv(process.argv[2]);
const out = [];
const log = (ok, name, info) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : ''));
const okR = (name, r) => { log(r.ok, name, r.ok ? '' : r.error); return r; };
const errR = (name, r, re) => { log(!r.ok && (!re || re.test(r.error)), name, r.ok ? 'KHÔNG báo lỗi' : r.error); return r; };

E.run('MAT_KHAU_QUAN_TRI="quantri123"; MAT_KHAU_GIAM_SAT="giamsat123"; caiDat(); datMatKhauGiamSat();');
const login = (u, p) => E.post({ action: 'login', username: u, password: p });
const B = login('quantri', 'quantri123').token;
const C = login('nhuvantoan', 'giamsat123').token;
E.post({ action: 'saveUser', token: B, username: 'tiepnhan', name: 'Cán bộ A', role: 'A', password: 'tiepnhan123' });
const A = login('tiepnhan', 'tiepnhan123').token;
const P = (tok, o) => E.post(Object.assign({ token: tok }, o));
const today = E.run('today_()');

// ---- Quyền ----
errR('A không thêm được hồ sơ thiếu', P(A, { action: 'addPre', name: 'X', phone: '0905123456', type: 'Đăng ký thường trú', got: 1000, spend: 500 }), /toàn quyền/);
errR('C (giám sát) không thêm được hồ sơ thiếu', P(C, { action: 'addPre', name: 'X', phone: '0905123456', type: 'Đăng ký thường trú', got: 1000, spend: 500 }), /toàn quyền/);

// ---- B nhận hồ sơ thiếu ----
let r = okR('B nhận hồ sơ thiếu', P(B, { action: 'addPre', name: 'Nguyễn Thị Lan', phone: '0905 222 111', type: 'Đăng ký thường trú', got: 1000, spend: 500, note: 'Thiếu giấy chủ hộ' }));
const p1 = r.pre;
log(p1.status === 'BS_LAM', 'Trạng thái đầu là Đang bổ sung', p1.status);
log(p1.fee === 50, 'Phí thủ tục chụp theo bảng giá lúc nhận', String(p1.fee));
log(p1.phone === '0905222111', 'SĐT bỏ dấu cách', p1.phone);
log(!p1.code, 'Hồ sơ thiếu chưa có mã hồ sơ', String(p1.code));
log(E.run(`revB(${JSON.stringify({ got: 1000, spend: 500, fee: 50 })})`) === 450, 'Doanh thu B = 1000 - 500 - 50 = 450');
errR('SĐT sai bị chặn', P(B, { action: 'addPre', name: 'X', phone: '0123456789', type: 'Đăng ký thường trú', got: 10, spend: 0 }), /không hợp lệ/);
errR('Thiếu SĐT bị chặn', P(B, { action: 'addPre', name: 'X', phone: '', type: 'Đăng ký thường trú', got: 10, spend: 0 }), /Bắt buộc nhập số điện thoại/);
errR('Thủ tục bịa bị chặn', P(B, { action: 'addPre', name: 'X', phone: '0905123456', type: 'Bịa', got: 10, spend: 0 }), /không có trong danh sách/);
errR('Tiền âm bị chặn', P(B, { action: 'addPre', name: 'X', phone: '0905123456', type: 'Đăng ký thường trú', got: -5, spend: 0 }), /không âm/);
errR('Tiền chèn mã bị chặn', P(B, { action: 'addPre', name: 'X', phone: '0905123456', type: 'Đăng ký thường trú', got: '<img src=x onerror=alert(1)>', spend: 0 }), /không âm/);
errR('Tiền quá lớn bị chặn', P(B, { action: 'addPre', name: 'X', phone: '0905123456', type: 'Đăng ký thường trú', got: 1e9, spend: 0 }), /quá lớn/);

// ---- A chưa thấy gì khi B đang bổ sung ----
r = P(A, { action: 'list' });
log((r.pres || []).length === 0, 'A không thấy hồ sơ thiếu đang bổ sung', JSON.stringify(r.pres));
r = P(B, { action: 'list' });
log((r.pres || []).length === 1, 'B thấy hồ sơ thiếu', String((r.pres || []).length));
log((P(C, { action: 'list' }).pres || []).length === 1, 'Giám sát thấy hồ sơ thiếu');

// ---- B sửa tiền, có lịch sử ----
r = okR('B sửa tiền nhận và thực chi', P(B, { action: 'updatePre', id: p1.id, name: 'Nguyễn Thị Lan', phone: '0905222111', got: 1200, spend: 600, note: 'Thiếu giấy chủ hộ' }));
log(r.pre.got === 1200 && r.pre.spend === 600, 'Tiền đã đổi', r.pre.got + '/' + r.pre.spend);
log(/Tiền nhận: 1000 → 1200/.test(JSON.stringify(r.pre.log)) && /Thực chi: 500 → 600/.test(JSON.stringify(r.pre.log)), 'Lịch sử ghi rõ cũ → mới');
errR('A không sửa được hồ sơ thiếu', P(A, { action: 'updatePre', id: p1.id, name: 'Hack', phone: '0905222111', got: 0, spend: 0 }), /toàn quyền/);
errR('A không bàn giao được hồ sơ thiếu', P(A, { action: 'actPre', id: p1.id, act: 'chuyen' }), /toàn quyền/);

// ---- B bàn giao cho A ----
r = okR('B bàn giao hồ sơ đã bổ sung đủ', P(B, { action: 'actPre', id: p1.id, act: 'chuyen' }));
log(r.pre.status === 'BS_CHO', 'Trạng thái Chờ A tiếp nhận', r.pre.status);
const av = (P(A, { action: 'list' }).pres || [])[0] || {};
log(!!av.id && av.name === 'Nguyễn Thị Lan', 'A thấy hồ sơ chờ tiếp nhận', JSON.stringify(av.name));
log(av.got === undefined && av.spend === undefined && av.fee === undefined, 'A KHÔNG thấy tiền nhận / thực chi / phí', JSON.stringify(av));
log(av.log === undefined && av.note === undefined, 'A không thấy lịch sử bổ sung và ghi chú của B');

// ---- A tiếp nhận: thành hồ sơ bình thường ----
r = okR('A tiếp nhận hồ sơ đã bổ sung đủ', P(A, { action: 'create', preId: p1.id, name: 'Nguyễn Thị Lan', phone: '0905222111', type: 'Đăng ký tạm trú' }));
const c1 = r.case;
log(/^HS-\d{8}-001$/.test(c1.code), 'Được cấp mã hồ sơ lúc A tiếp nhận', c1.code);
log(c1.type === 'Đăng ký thường trú', 'Loại hồ sơ giữ theo hồ sơ thiếu, A không đổi được', c1.type);
log(c1.received === today, 'Ngày tiếp nhận là ngày A nhận', c1.received);
log(c1.due === E.run(`addWorkdays('${today}',7,loadCal_())`), 'Hạn trả tính từ lúc A nhận (7 ngày làm việc)', c1.due);
log(c1.fee === 50, 'Phí hồ sơ theo bảng giá thủ tục', String(c1.fee));
log(c1.cost === undefined, 'A vẫn không thấy tiền chi');
log(c1.status === 'CHO_NHAN', 'Trạng thái: Đã tiếp nhận, chờ B xử lý', c1.status);
log(!/bổ sung|thiếu/i.test(JSON.stringify(c1.log)), 'Lịch sử hồ sơ của A không hé ra nguồn hồ sơ thiếu', JSON.stringify(c1.log));
const p1b = (P(B, { action: 'list' }).pres || []).filter(x => x.id === p1.id)[0];
log(p1b.status === 'BS_XONG' && p1b.caseCode === c1.code, 'Hồ sơ thiếu đã khóa và gắn mã hồ sơ', p1b.status + ' ' + p1b.caseCode);
log(Number(p1b.fee) === 50, 'Phí trên hồ sơ thiếu khớp phí hồ sơ chính', String(p1b.fee));
log(E.run(`revB(${JSON.stringify({ got: p1b.got, spend: p1b.spend, fee: p1b.fee })})`) === 550, 'Doanh thu B = 1200 - 600 - 50 = 550');
log((P(A, { action: 'list' }).pres || []).length === 0, 'A không còn thấy hồ sơ chờ tiếp nhận');
errR('Không tiếp nhận hai lần', P(A, { action: 'create', preId: p1.id, name: 'Nguyễn Thị Lan', phone: '0905222111', type: 'Đăng ký thường trú' }), /chưa được bàn giao|đã có người tiếp nhận/);
errR('B không sửa hồ sơ thiếu đã thành hồ sơ', P(B, { action: 'updatePre', id: p1.id, name: 'Nguyễn Thị Lan', phone: '0905222111', got: 9, spend: 0 }), /không sửa được/);
errR('preId bịa bị chặn', P(A, { action: 'create', preId: 'khongco', name: 'X', phone: '0905123456', type: 'Đăng ký thường trú' }), /Không tìm thấy/);

// ---- Hồ sơ bình thường vẫn chạy như cũ, doanh thu A = phí - chi ----
log(E.run(`revA({fee:50,cost:15})`) === 35, 'Doanh thu A = 50 - 15 = 35');
r = okR('A tạo hồ sơ bình thường (không có hồ sơ thiếu)', P(A, { action: 'create', name: 'Trần Văn Nam', phone: '0912777444', type: 'Đăng ký thường trú' }));
log(r.case.code.endsWith('-002'), 'Mã hồ sơ tiếp theo trong ngày', r.case.code);

// ---- Lấy lại và hủy ----
const p2 = okR('B nhận hồ sơ thiếu thứ 2', P(B, { action: 'addPre', name: 'Lê Văn Hủy', phone: '0987654321', type: 'Đăng ký thường trú', got: 300, spend: 100 })).pre;
okR('B bàn giao hồ sơ thiếu thứ 2', P(B, { action: 'actPre', id: p2.id, act: 'chuyen' }));
r = okR('B lấy lại để bổ sung tiếp', P(B, { action: 'actPre', id: p2.id, act: 'quaylai' }));
log(r.pre.status === 'BS_LAM', 'Về lại Đang bổ sung', r.pre.status);
errR('Hủy mà không ghi lý do bị chặn', P(B, { action: 'actPre', id: p2.id, act: 'huy' }), /lý do/);
r = okR('B hủy hồ sơ thiếu kèm lý do', P(B, { action: 'actPre', id: p2.id, act: 'huy', note: 'Công dân không làm nữa' }));
log(r.pre.status === 'BS_HUY', 'Trạng thái Đã hủy', r.pre.status);
errR('Hồ sơ thiếu đã hủy thì không bàn giao được', P(B, { action: 'actPre', id: p2.id, act: 'chuyen' }), /không làm được/i);
log(/Hủy hồ sơ thiếu/.test(JSON.stringify(P(C, { action: 'loginLog' }).log)), 'Nhật ký ghi việc hủy hồ sơ thiếu cho giám sát');
log(/Nhận hồ sơ thiếu/.test(JSON.stringify(P(C, { action: 'loginLog' }).log)), 'Nhật ký ghi việc nhận hồ sơ thiếu');

// ---- Ghi chú ----
const p3 = P(B, { action: 'addPre', name: 'Phạm Ghi Chú', phone: '0934111222', type: 'Đăng ký thường trú', got: 100, spend: 0 }).pre;
errR('Ghi chú rỗng bị chặn', P(B, { action: 'actPre', id: p3.id, act: 'ghichu', note: '' }), /Chưa nhập nội dung/);
r = okR('B thêm ghi chú', P(B, { action: 'actPre', id: p3.id, act: 'ghichu', note: 'Đã hẹn công dân thứ Năm' }));
log(/Đã hẹn công dân thứ Năm/.test(JSON.stringify(r.pre.log)), 'Ghi chú vào lịch sử');

console.log(out.join('\n'));
console.log('\nTổng: ' + out.length + ', lỗi: ' + out.filter(x => x.startsWith('FAIL')).length);
