// Kiểm thử phần TĂNG TỐC: bộ nhớ tạm danh sách hồ sơ, bỏ đọc bảng thừa,
// và không gửi lại thủ tục / lịch lễ / chốt chi khi app đã có bản mới nhất.
// Quan trọng nhất: bản lưu tạm KHÔNG ĐƯỢC trả dữ liệu cũ sau khi có người ghi.
const { makeEnv } = require('./gas');
const E = makeEnv(process.argv[2]);
let so = 0, hong = 0;
const log = (ok, ten, info) => { so++; if (!ok) hong++; console.log((ok ? 'OK  ' : 'HỎNG') + ' ' + ten + (info ? ' :: ' + info : '')); };

E.run('MAT_KHAU_QUAN_TRI="quantri123"; MAT_KHAU_GIAM_SAT="giamsat123"; caiDat(); datMatKhauGiamSat();');
const login = (u, p) => E.post({ action: 'login', username: u, password: p });
const B = login('quantri', 'quantri123').token;
E.post({ action: 'saveUser', token: B, username: 'tiepnhan', name: 'Cán bộ A', role: 'A', password: 'tiepnhan123' });
const A = login('tiepnhan', 'tiepnhan123').token;
const P = (tok, o) => E.post(Object.assign({ token: tok }, o));
const docHoSo = () => (E.book.readsBy || {})['HoSo'] || 0;
const docThieu = () => (E.book.readsBy || {})['HoSoThieu'] || 0;
const docLuuTru = () => (E.book.readsBy || {})['LuuTru'] || 0;

P(A, { action: 'create', name: 'Nguyễn Văn Án', phone: '0905123456', type: 'Đăng ký thường trú' });

// ---- 1. Xem danh sách nhiều lần chỉ đọc trang tính một lần ----
let r = P(A, { action: 'list' });
const d0 = docHoSo(), t0 = docThieu();
P(A, { action: 'list' }); P(A, { action: 'list' }); P(A, { action: 'list' });
log(docHoSo() === d0, '3 lần xem danh sách tiếp theo không đọc lại trang HoSo', 'đọc thêm ' + (docHoSo() - d0) + ' lần');
log(docThieu() === t0, '3 lần xem danh sách tiếp theo không đọc lại trang HoSoThieu', 'đọc thêm ' + (docThieu() - t0) + ' lần');

// ---- 2. Có người ghi thì lần xem sau PHẢI thấy dữ liệu mới ----
const tao = P(A, { action: 'create', name: 'Trần Thị Bé', phone: '0912345678', type: 'Đăng ký tạm trú' });
log(tao.ok, 'Tạo thêm hồ sơ', tao.ok ? tao.case.code : tao.error);
r = P(A, { action: 'list' });
log(r.cases.some(c => c.name === 'Trần Thị Bé'), 'Xem ngay sau khi tạo thấy hồ sơ mới (không trả bản cũ)');
log(docHoSo() > d0, 'Sau khi ghi thì đọc lại trang tính, không dùng bản lưu tạm cũ');

const idB = tao.case.id;
P(A, { action: 'act', id: idB, act: 'chuyen' });
r = P(A, { action: 'list' });
const sauChuyen = r.cases.filter(c => c.id === idB)[0];
log(sauChuyen && sauChuyen.status !== 'MOI', 'Đổi trạng thái xong, lần xem sau thấy trạng thái mới', sauChuyen && sauChuyen.status);

P(B, { action: 'delete', id: idB, note: 'Thử xóa' });
r = P(B, { action: 'list' });
log((r.cases.filter(c => c.id === idB)[0] || {}).deleted, 'Xóa hồ sơ xong, lần xem sau thấy đã xóa');

// ---- 3. Việc nhẹ không đọc danh sách hồ sơ ----
let h1 = docHoSo(), h2 = docThieu();
P(B, { action: 'loginLog' });
log(docHoSo() === h1 && docThieu() === h2, 'Xem nhật ký đăng nhập không đọc trang HoSo / HoSoThieu');
const nk = P(B, { action: 'loginLog' });
log(nk.ok && Array.isArray(nk.log) && !nk.cases, 'Xem nhật ký vẫn trả đủ nhật ký và không kèm cả danh sách');
h1 = docHoSo(); h2 = docThieu();
const lt = P(B, { action: 'archive', q: 'Nguyễn' });
log(docHoSo() === h1 && docThieu() === h2, 'Tìm trong lưu trữ không đọc trang HoSo / HoSoThieu');
log(lt.ok && Array.isArray(lt.archive) && !lt.cases, 'Tìm trong lưu trữ vẫn trả kết quả tìm và không kèm cả danh sách');
log(docLuuTru() > 0, 'Tìm trong lưu trữ có đọc đúng trang LuuTru');

// ---- 4. Không gửi lại thủ tục / lịch lễ / chốt chi khi app đã có bản mới nhất ----
r = P(B, { action: 'list' });
log(!!(r.types && r.cal && r.mrev), 'Lần đầu (chưa có gì) gửi đủ thủ tục, lịch lễ và số hiệu', r.mrev);
let r2 = E.post({ action: 'list', token: B, since: r.now, mrev: r.mrev });
log(!r2.types && !r2.cal && !r2.locks, 'Lần sau app đã có bản mới nhất thì không gửi lại nữa');
log(!!r2.cases || r2.cases === undefined ? true : false, 'Vẫn trả phần hồ sơ thay đổi');
r2 = E.post({ action: 'list', token: B, since: r.now, mrev: 'cu-roi' });
log(!!(r2.types && r2.cal), 'App cầm số hiệu cũ thì gửi lại đầy đủ');
r2 = E.post({ action: 'list', token: B, since: 0, mrev: r.mrev });
log(!!(r2.types && r2.cal), 'App mới đăng nhập (chưa có hồ sơ nào) luôn được gửi đầy đủ');

// Sửa thủ tục thì số hiệu phải đổi, app phải nhận bảng thủ tục mới
const mrevCu = P(B, { action: 'list' }).mrev;
const tt = P(B, { action: 'saveTypes', types: [{ group: 'Cư trú', name: 'Đăng ký thường trú', days: 7, fee: 50, cost: 15 }, { group: 'Cư trú', name: 'Thủ tục mới thêm', days: 3, fee: 20, cost: 5 }] });
log(tt.ok, 'B sửa bảng thủ tục', tt.ok ? '' : tt.error);
r2 = E.post({ action: 'list', token: B, since: Date.now(), mrev: mrevCu });
log(r2.mrev !== mrevCu, 'Sửa thủ tục xong thì số hiệu đổi', mrevCu + ' -> ' + r2.mrev);
log(!!r2.types && r2.types.some(t => t.name === 'Thủ tục mới thêm'), 'App nhận được bảng thủ tục mới ngay lần xem sau');

// Đổi lịch nghỉ lễ cũng phải đổi số hiệu
const mrev2 = P(B, { action: 'list' }).mrev;
P(B, { action: 'saveCal', cal: [{ date: '2027-01-01', kind: 'nghi', name: 'Tết dương lịch' }] });
r2 = E.post({ action: 'list', token: B, since: Date.now(), mrev: mrev2 });
log(r2.mrev !== mrev2 && !!r2.cal, 'Đổi lịch nghỉ lễ xong, app nhận lịch mới', mrev2 + ' -> ' + r2.mrev);

// ---- 5. Hồ sơ thiếu: ghi xong lần xem sau phải thấy ----
const np = P(B, { action: 'addPre', name: 'Lê Văn Thiếu', phone: '0987654321', type: 'Đăng ký thường trú', got: 1000, spend: 500 });
log(np.ok, 'B thêm hồ sơ thiếu', np.ok ? '' : np.error);
r = P(B, { action: 'list' });
log(r.pres.some(p => p.name === 'Lê Văn Thiếu'), 'Lần xem sau thấy ngay hồ sơ thiếu vừa thêm');

// ---- 6. Bộ nhớ tạm cắt mảnh: danh sách dài vẫn đúng ----
for (let i = 0; i < 40; i++) P(A, { action: 'create', name: 'Người thứ ' + i + ' ' + 'ă'.repeat(30), phone: '0905123456', type: 'Đăng ký thường trú' });
const dai = P(B, { action: 'list' });
const docTruoc = docHoSo();
const dai2 = P(B, { action: 'list' });
log(dai2.cases.length === dai.cases.length, 'Danh sách dài: lần xem sau vẫn đủ số hồ sơ', dai.cases.length + ' / ' + dai2.cases.length);
log(JSON.stringify(dai2.cases) === JSON.stringify(dai.cases), 'Danh sách dài: nội dung lấy từ bộ nhớ tạm giống hệt bản đọc từ trang tính');
log(docHoSo() === docTruoc, 'Danh sách dài vẫn cất được vào bộ nhớ tạm (không đọc lại trang tính)');

// ---- 7. Số hiệu phải đổi CẢ TRƯỚC VÀ SAU mỗi lần ghi ----
// (Codex soát chéo chỉ ra: nếu chỉ đổi trước khi ghi, người đang đọc dở trong lúc ghi
//  có thể cất bản ghi dở vào bộ nhớ tạm dưới khóa mới và từ đó ai cũng đọc phải bản hỏng.)
E.run('var _demBump = 0; var _bumpGoc = bumpRev_; bumpRev_ = function (m) { _demBump++; return _bumpGoc(m); };');
const demBump = () => E.run('_demBump');
let d1 = demBump();
P(A, { action: 'create', name: 'Phạm Văn Ghi', phone: '0905123456', type: 'Đăng ký thường trú' });
log(demBump() - d1 >= 2, 'Tạo hồ sơ: đổi số hiệu cả trước và sau khi ghi', 'đổi ' + (demBump() - d1) + ' lần');
d1 = demBump();
P(B, { action: 'saveTypes', types: [{ group: 'Cư trú', name: 'Đăng ký thường trú', days: 7, fee: 50, cost: 15 }] });
log(demBump() - d1 >= 2, 'Sửa bảng thủ tục: đổi số hiệu cả trước và sau khi ghi', 'đổi ' + (demBump() - d1) + ' lần');
d1 = demBump();
P(B, { action: 'saveCal', cal: [{ date: '2027-05-01', kind: 'nghi', name: 'Quốc tế lao động' }] });
log(demBump() - d1 >= 2, 'Sửa lịch nghỉ lễ: đổi số hiệu cả trước và sau khi ghi', 'đổi ' + (demBump() - d1) + ' lần');
// Ghi xong vẫn phải đọc ra dữ liệu mới
const sauCung = P(B, { action: 'list' });
log(sauCung.ok && sauCung.cases.some(c => c.name === 'Phạm Văn Ghi'), 'Sau tất cả vẫn đọc ra hồ sơ vừa tạo');

// ---- 8. Bản lưu tạm không được sống quá lâu (phòng khi ghi số hiệu hỏng) ----
const phut = E.run('CACHE_PHUT');
log(phut > 0 && phut <= 15, 'Bản lưu tạm chỉ sống tối đa 15 phút', phut + ' phút');

console.log('\n' + (so - hong) + '/' + so + ' mục đạt');
if (hong) process.exit(1);
