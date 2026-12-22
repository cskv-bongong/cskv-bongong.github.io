/**
 * MÁY CHỦ QUẢN LÝ HỒ SƠ — Google Apps Script + Google Sheets
 * Cách dùng:
 *  1. Tạo Google Sheet mới → Tiện ích mở rộng → Apps Script → dán toàn bộ file này
 *     (hoặc tạo dự án riêng ở script.google.com và điền SHEET_ID).
 *  2. Đổi MAT_KHAU_QUAN_TRI bên dưới.
 *  3. Chọn hàm "caiDat" → bấm Chạy (cấp quyền khi được hỏi).
 *  4. Triển khai → Tùy chọn triển khai mới → Loại: Ứng dụng web
 *     Thực thi với tư cách: Tôi · Người có quyền truy cập: Bất kỳ ai → Triển khai.
 *  5. Sao chép địa chỉ .../exec, dán vào app (Cài đặt máy chủ).
 *  LƯU Ý khi cập nhật bản có đính kèm file: bản này cần thêm quyền Google Drive.
 *  Sau khi dán code mới, chọn hàm "caiDat" → bấm Chạy → cấp quyền Drive, rồi mới Triển khai bản mới.
 */
var SHEET_ID = '';   // mã Google Sheet; để trống nếu dán script từ menu Tiện ích của Sheet
var TEN_QUAN_TRI = 'quantri';
var MAT_KHAU_QUAN_TRI = '';   // chỉ cần điền khi cài lần đầu (chưa có tài khoản quản trị), xóa đi sau khi chạy caiDat
var TEN_GIAM_SAT = 'nhuvantoan';
var MAT_KHAU_GIAM_SAT = '';   // gõ mật khẩu vào đây, chạy hàm datMatKhauGiamSat, rồi XÓA đi và lưu lại
var MAX_SAI = 5, KHOA_PHUT = 15;   // nhập sai 5 lần thì khóa đăng nhập 15 phút
var APP_URL = 'https://cskv-bongong.github.io/hosodichvu/';
var TZ = 'Asia/Ho_Chi_Minh';
var PHIEN_NGAY = 30; // số ngày giữ đăng nhập
var LUU_TRU_NGAY = 365; // hồ sơ đã trả quá số ngày này tự chuyển sang trang LuuTru
var LUI_NGAY_TOI_DA = 3; // ngày tiếp nhận được lùi tối đa bao nhiêu ngày so với hôm nay
var MK_TOI_THIEU = 8; // độ dài mật khẩu tối thiểu
var DRIVE_THU_MUC = 'Hồ sơ dịch vụ'; // thư mục trên Google Drive chứa file kết quả đính kèm
var HASH_VONG = 5000; // số vòng băm mật khẩu

// ===== LÕI QUY TRÌNH (dùng chung cho app và máy chủ Apps Script) =====
var STATUS = {
  CHO_NHAN: {label: 'Đã tiếp nhận',        owner: 'B', stage: 1, cls: 'new'},
  DANG_XL:  {label: 'Đang xử lý',          owner: 'B', stage: 2, cls: 'run'},
  BO_SUNG:  {label: 'Chờ bổ sung',         owner: 'A', stage: 0, cls: 'hold'},
  CHO_TRA:  {label: 'Chờ trả kết quả',     owner: 'A', stage: 3, cls: 'ret'},
  DA_TRA:   {label: 'Đã trả kết quả',      owner: '',  stage: 4, cls: 'done'}
};
var STAGES = ['A tiếp nhận', 'B nhận xử lý', 'B xử lý xong', 'A trả kết quả'];
var FLOW = {
  nhan:     {label: 'Tiếp nhận xử lý',            from: ['CHO_NHAN'],          to: 'DANG_XL', roles: ['B'],      log: 'Tiếp nhận xử lý hồ sơ', main: true},
  xong:     {label: 'Đã xử lý – bàn giao kết quả', from: ['DANG_XL'],           to: 'CHO_TRA', roles: ['B'],      log: 'Đã xử lý xong, bàn giao kết quả cho bộ phận trả', result: 'Giải quyết', main: true},
  bosung:   {label: 'Yêu cầu bổ sung',            from: ['DANG_XL'],           to: 'BO_SUNG', roles: ['B'],      log: 'Yêu cầu bổ sung, chuyển về bộ phận tiếp nhận', needNote: true},
  dabosung: {label: 'Đã bổ sung hồ sơ',           from: ['BO_SUNG'],           to: 'CHO_NHAN', roles: ['A', 'B'], log: 'Đã bổ sung hồ sơ, chuyển về trạng thái đã tiếp nhận, chờ B xử lý', main: true},
  tuchoi:   {label: 'Từ chối giải quyết',         from: ['DANG_XL', 'BO_SUNG'], to: 'CHO_TRA', roles: ['B'],      log: 'Từ chối giải quyết, bàn giao văn bản trả lời', result: 'Từ chối', needNote: true, danger: true},
  tra:      {label: 'Trả kết quả cho công dân',   from: ['CHO_TRA'],           to: 'DA_TRA',  roles: ['A', 'B'], log: 'Đã trả kết quả cho công dân', main: true}
};
var ROLE_NAME = {A: 'Tiếp nhận & trả kết quả', B: 'Toàn quyền', C: 'Giám sát (chỉ xem)'};
// Tiền tính theo nghìn đồng: fee = tiền nhận (thu của dân), cost = tiền chi
function hideCost(o) { var r = {}; for (var k in o) if (k !== 'cost') r[k] = o[k]; return r; }
var DEFAULT_TYPES = [
  {group: 'Cư trú', name: 'Đăng ký thường trú', days: 7, fee: 50, cost: 15},
  {group: 'Cư trú', name: 'Đăng ký tạm trú', days: 3, fee: 0, cost: 0},
  {group: 'Cư trú', name: 'Gia hạn tạm trú', days: 3, fee: 0, cost: 0},
  {group: 'Cư trú', name: 'Xóa đăng ký thường trú', days: 5, fee: 0, cost: 0},
  {group: 'Cư trú', name: 'Xóa đăng ký tạm trú', days: 3, fee: 0, cost: 0},
  {group: 'Cư trú', name: 'Khai báo tạm vắng', days: 1, fee: 0, cost: 0},
  {group: 'Cư trú', name: 'Xác nhận thông tin về cư trú', days: 1, fee: 0, cost: 0},
  {group: 'Cư trú', name: 'Điều chỉnh thông tin trong CSDL cư trú', days: 3, fee: 0, cost: 0},
  {group: 'Căn cước', name: 'Cấp thẻ căn cước', days: 7, fee: 0, cost: 0},
  {group: 'Căn cước', name: 'Cấp đổi thẻ căn cước', days: 7, fee: 0, cost: 0},
  {group: 'Căn cước', name: 'Cấp lại thẻ căn cước', days: 7, fee: 0, cost: 0},
  {group: 'Căn cước', name: 'Tích hợp, cập nhật thông tin vào thẻ căn cước', days: 7, fee: 0, cost: 0},
  {group: 'Căn cước', name: 'Cấp tài khoản định danh điện tử mức 2', days: 3, fee: 0, cost: 0},
  {group: 'Tư pháp', name: 'Đăng ký khai sinh', days: 1, fee: 0, cost: 0},
  {group: 'Tư pháp', name: 'Đăng ký khai tử', days: 1, fee: 0, cost: 0},
  {group: 'Tư pháp', name: 'Đăng ký kết hôn', days: 1, fee: 0, cost: 0},
  {group: 'Tư pháp', name: 'Xác nhận tình trạng hôn nhân', days: 3, fee: 0, cost: 0},
  {group: 'Tư pháp', name: 'Chứng thực bản sao từ bản chính', days: 1, fee: 0, cost: 0},
  {group: 'Tư pháp', name: 'Chứng thực chữ ký', days: 1, fee: 0, cost: 0},
  {group: 'Tư pháp', name: 'Cấp bản sao trích lục hộ tịch', days: 1, fee: 0, cost: 0}
];
function atToDate(at) { var m = String(at || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
// Ngày dạng yyyy-mm-dd (chặn dữ liệu lạ, chống chèn mã qua ô ngày).
// Ngày phải có thật: 31/02 hay tháng 13 bị loại (dựng lại ngày rồi so với chuỗi ban đầu)
function isYmd(s) {
  s = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)));
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function addDaysYmd(s, n) { var d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + (Number(n) || 0))); return d.toISOString().slice(0, 10); }
// ----- Ngày làm việc: trừ thứ Bảy, Chủ nhật và ngày nghỉ lễ -----
// Ngày lễ dương lịch cố định (tự áp dụng mọi năm, từ năm ghi bên cạnh)
var LE_CO_DINH = [['01-01', 'Tết Dương lịch', 0], ['04-30', 'Ngày Chiến thắng', 0], ['05-01', 'Quốc tế Lao động', 0],
  ['07-27', 'Ngày Thương binh, liệt sĩ', 2027], ['09-02', 'Quốc khánh', 0], ['11-24', 'Ngày Văn hóa Việt Nam', 2026]];
// Ngày nghỉ theo thông báo hằng năm của Bộ Nội vụ (Tết Âm lịch, Giỗ Tổ, nghỉ bù) và ngày làm bù (thứ Bảy đi làm).
// Đây là dữ liệu ban đầu; tài khoản B sửa trong Cài đặt → Ngày nghỉ lễ.
var LICH_MAC_DINH = [
  {date: '2026-02-16', kind: 'nghi', name: 'Tết Bính Ngọ'}, {date: '2026-02-17', kind: 'nghi', name: 'Tết Bính Ngọ'},
  {date: '2026-02-18', kind: 'nghi', name: 'Tết Bính Ngọ'}, {date: '2026-02-19', kind: 'nghi', name: 'Tết Bính Ngọ'},
  {date: '2026-02-20', kind: 'nghi', name: 'Tết Bính Ngọ'},
  {date: '2026-08-22', kind: 'lambu', name: 'Làm bù cho ngày 31/8'},
  {date: '2026-08-31', kind: 'nghi', name: 'Nghỉ Quốc khánh (đổi ngày)'}, {date: '2026-09-01', kind: 'nghi', name: 'Nghỉ Quốc khánh'},
  {date: '2027-02-04', kind: 'nghi', name: 'Tết Đinh Mùi'}, {date: '2027-02-05', kind: 'nghi', name: 'Tết Đinh Mùi'},
  {date: '2027-02-08', kind: 'nghi', name: 'Tết Đinh Mùi'}, {date: '2027-02-09', kind: 'nghi', name: 'Tết Đinh Mùi'},
  {date: '2027-02-10', kind: 'nghi', name: 'Tết Đinh Mùi'},
  {date: '2027-04-16', kind: 'nghi', name: 'Giỗ Tổ Hùng Vương'},
  {date: '2027-05-03', kind: 'nghi', name: 'Nghỉ bù ngày 1/5'},
  {date: '2027-09-03', kind: 'nghi', name: 'Nghỉ Quốc khánh'}
];
function isWorkday(s, cal) {
  var list = cal || [], i;
  for (i = 0; i < list.length; i++) if (list[i].date === s) return list[i].kind === 'lambu';
  for (i = 0; i < LE_CO_DINH.length; i++) if (s.slice(5) === LE_CO_DINH[i][0] && +s.slice(0, 4) >= LE_CO_DINH[i][2]) return false;
  var wd = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))).getUTCDay();
  return wd !== 0 && wd !== 6;
}
// Cộng n ngày làm việc, tính từ ngày hôm sau ngày tiếp nhận
function addWorkdays(s, n, cal) {
  var left = Math.max(0, parseInt(n, 10) || 0), d = s, guard = 0;
  while (left > 0 && guard++ < 3660) { d = addDaysYmd(d, 1); if (isWorkday(d, cal)) left--; }
  return d;
}
// Bỏ dấu tiếng Việt để tìm kiếm không cần gõ dấu
function foldVN(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); }
// Số điện thoại di động Việt Nam (bỏ dấu cách, chấm, gạch trước khi kiểm tra)
var SDT_MAU = /^(0|\+84)(3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-46-9])[0-9]{7}$/;
function cleanPhone(v) { return str(v).replace(/[\s.\-()]/g, ''); }
// Cách viết còn lại của cùng một số (0905… ↔ +84905…) để tìm kiếm ra cả hai
function phoneAlt(v) { var p = cleanPhone(v); return p.indexOf('+84') === 0 ? '0' + p.slice(3) : (p.charAt(0) === '0' ? '+84' + p.slice(1) : p); }
function checkPhone(v) { var p = cleanPhone(v); if (!p) throw new Error('Bắt buộc nhập số điện thoại'); if (!SDT_MAU.test(p)) throw new Error('Số điện thoại không hợp lệ (ví dụ 0905123456 hoặc +84905123456)'); return p; }
// Mã hồ sơ tự cấp theo ngày tiếp nhận: HS-yyyymmdd-số thứ tự trong ngày (vd HS-20261207-001)
function nextCode(cases, received) {
  var pre = 'HS-' + received.replace(/-/g, '') + '-', max = 0;
  for (var i = 0; i < cases.length; i++) {
    var c = str(cases[i].code);
    if (c.indexOf(pre) === 0) { var n = parseInt(c.slice(pre.length), 10); if (n > max) max = n; }
  }
  return pre + ('00' + (max + 1)).slice(-Math.max(3, String(max + 1).length));
}
// Đếm số NGÀY LÀM VIỆC từ sau ngày a đến hết ngày b (bỏ thứ Bảy, Chủ nhật, ngày lễ).
// Dùng cho dòng "Còn N ngày / Trễ N ngày" để khớp với cách tính hạn trả.
function countWorkdays(a, b, cal) {
  var d = String(a), n = 0, guard = 0;
  while (d < String(b) && guard++ < 3660) { d = addDaysYmd(d, 1); if (isWorkday(d, cal)) n++; }
  return n;
}
// Quá hạn: chưa trả, chưa xóa, hạn trả trước hôm nay
function isLate(c, today) { return !c.deleted && !!c.due && c.status !== 'DA_TRA' && String(c.due) < String(today); }
function hasLateNote(c) { return (c.log || []).some(function (x) { return x.late; }); }
// Ai đang giữ hồ sơ: bộ phận của trạng thái hiện tại (B toàn quyền nên luôn giữ được)
function isHolder(role, c) {
  if (role === 'C' || c.deleted) return false;
  var st = STATUS[c.status];
  return !!st && (role === 'B' || st.owner === role);
}
// Giới hạn độ dài (mỗi ô Google Sheet tối đa 50.000 ký tự)
var MAX_LEN = {code: 50, name: 100, phone: 20, note: 1000};
function lim(v, k, label) { var s = str(v); if (s.length > MAX_LEN[k]) throw new Error(label + ' tối đa ' + MAX_LEN[k] + ' ký tự'); return s; }

function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function str(v) { return String(v == null ? '' : v).trim(); }
function findCase(cases, id) {
  for (var i = 0; i < cases.length; i++) if (cases[i].id === id) return cases[i];
  throw new Error('Không tìm thấy hồ sơ');
}
function noC(me) { if (me.role === 'C') throw new Error('Tài khoản giám sát chỉ được xem, không xử lý hồ sơ'); }
function canDo(role, act, c) {
  var f = FLOW[act];
  if (!f || c.deleted) return false;
  // Tài khoản giám sát chỉ được làm thay bộ phận xử lý đúng một bước: bàn giao kết quả (kèm file)
  if (role === 'C') return act === 'xong' && f.from.indexOf(c.status) >= 0;
  return f.from.indexOf(c.status) >= 0 && (role === 'B' || f.roles.indexOf(role) >= 0);
}
var C_LAM_DUOC = 'Tài khoản giám sát chỉ được đính kèm file và bàn giao kết quả, không làm bước khác';
// ----- File kết quả đính kèm (PDF hoặc ảnh), lưu trên Google Drive -----
var TEP_TOI_DA = 3;   // số file tối đa mỗi hồ sơ
var TEP_MB = 5;       // dung lượng tối đa mỗi file
var TEP_LOAI = {'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png'};
// Thủ tục này có bắt buộc đính kèm file kết quả không (đánh dấu trong Cài đặt → Nhóm thủ tục)
function needAttach(c, types) {
  for (var i = 0; i < (types || []).length; i++) if (types[i].name === c.type) return !!types[i].attach;
  return false;
}
function filesOf(c) { return (c && c.files) ? c.files : []; }
// Ai được đính kèm / bỏ file: hồ sơ chưa trả, chưa xóa; bộ phận đang giữ hồ sơ,
// hoặc tài khoản giám sát (được làm thay bộ phận xử lý ở riêng việc file này)
function canAttach(role, c) {
  if (!c || c.deleted || c.status === 'DA_TRA') return false;
  return role === 'C' ? true : isHolder(role, c);
}
function fileName(name, mime) {
  var n = str(name).replace(/[\/\\:*?"<>|\r\n\t]/g, '_').replace(/^\.+/, '').slice(-120) || 'ket-qua';
  var ext = TEP_LOAI[mime] || '';
  if (ext && n.toLowerCase().slice(-(ext.length + 1)) !== '.' + ext) n += '.' + ext;
  return n;
}
function fileSize(b64) { return Math.floor(String(b64 || '').replace(/[^A-Za-z0-9+\/]/g, '').length * 3 / 4); }
// Kiểm tra loại, dung lượng, số lượng file trước khi lưu
function checkFiles(c, ups) {
  if (!ups || !ups.length) throw new Error('Chưa chọn file nào');
  if (filesOf(c).length + ups.length > TEP_TOI_DA) throw new Error('Mỗi hồ sơ chỉ đính kèm tối đa ' + TEP_TOI_DA + ' file');
  return ups.map(function (f) {
    var mime = str(f.mime);
    if (!TEP_LOAI[mime]) throw new Error('Chỉ nhận file PDF, JPG hoặc PNG');
    if (!/^[A-Za-z0-9+\/=\s]+$/.test(String(f.data || ''))) throw new Error('Nội dung file không hợp lệ');
    var size = fileSize(f.data);
    if (!size) throw new Error('File "' + str(f.name) + '" rỗng');
    if (size > TEP_MB * 1048576) throw new Error('File "' + str(f.name) + '" lớn hơn ' + TEP_MB + ' MB');
    return {name: fileName(f.name, mime), mime: mime, size: size};
  });
}
// Hạn trả tự tính = ngày tiếp nhận + số NGÀY LÀM VIỆC của thủ tục; sau khi tạo không ai sửa được. Mã hồ sơ tự cấp.
function coreCreate(cases, me, d, at, today, types, cal, pres) {
  noC(me);
  var name = lim(d.name, 'name', 'Họ tên'), type = str(d.type);
  // Hồ sơ thiếu B đã bổ sung đủ: loại hồ sơ giữ nguyên theo hồ sơ thiếu, không đổi được khi tiếp nhận
  var pre = null;
  if (str(d.preId)) {
    pre = findPre(pres || [], str(d.preId));
    if (pre.status !== 'BS_CHO') throw new Error('Hồ sơ này chưa được bàn giao hoặc đã có người tiếp nhận. Hãy tải lại.');
    type = pre.type;
  }
  if (!name || !type) throw new Error('Cần nhập họ tên và thủ tục');
  var phone = checkPhone(d.phone);
  var ty = null;
  for (var k = 0; k < (types || []).length; k++) if (types[k].name === type) ty = types[k];
  if (!ty) throw new Error('Thủ tục "' + type + '" không có trong danh sách');
  var received = str(d.received) || today;
  if (!isYmd(received)) throw new Error('Ngày tiếp nhận không hợp lệ');
  var code = nextCode(cases, received);
  var c = {id: newId(), code: code, name: name, phone: phone, type: type, group: ty.group || 'Khác', doneDate: '', files: [], fee: Number(ty.fee) || 0, cost: Number(ty.cost) || 0,
    received: received, due: addWorkdays(received, ty.days, cal), status: 'CHO_NHAN', result: '',
    createdBy: me.name, assignee: '', note: lim(d.note, 'note', 'Ghi chú'), updatedAt: at,
    log: [{at: at, by: me.name, text: 'Tiếp nhận hồ sơ, chuyển sang bộ phận xử lý'}]};
  cases.unshift(c);
  // Đóng hồ sơ thiếu: ghi mã hồ sơ vừa cấp và phí thủ tục để tính doanh thu của B
  if (pre) {
    pre.status = 'BS_XONG'; pre.caseId = c.id; pre.caseCode = c.code; pre.fee = Number(c.fee) || 0; pre.takenAt = at;
    pre.log.push({at: at, by: me.name, text: 'Bộ phận tiếp nhận đã nhận hồ sơ đủ, cấp mã ' + c.code});
  }
  return c;
}
// Sửa được họ tên, SĐT, ghi chú (mã hồ sơ do hệ thống cấp); nhật ký ghi rõ cũ → mới.
// Riêng tài khoản toàn quyền (B) đổi được thủ tục sang thủ tục khác CÙNG NHÓM, cho tới trước khi
// trả kết quả: hạn trả tính lại từ ngày tiếp nhận theo thủ tục mới, tiền nhận / tiền chi theo bảng giá mới.
function coreUpdate(cases, me, d, at, types, cal) {
  noC(me);
  var c = findCase(cases, d.id);
  if (c.deleted) throw new Error('Hồ sơ đã bị xóa');
  // Đã trả kết quả thì khóa hẳn thông tin hồ sơ, kể cả tài khoản toàn quyền; muốn ghi thêm thì dùng Thêm ghi chú
  if (c.status === 'DA_TRA') throw new Error('Hồ sơ đã trả kết quả, không sửa được nữa. Muốn ghi thêm thì dùng Thêm ghi chú.');
  var v = {name: lim(d.name, 'name', 'Họ tên'), phone: cleanPhone(d.phone), note: lim(d.note, 'note', 'Ghi chú')};
  if (!v.name) throw new Error('Cần nhập họ tên');
  if (v.phone !== cleanPhone(c.phone)) v.phone = checkPhone(v.phone); // hồ sơ cũ chưa có SĐT vẫn sửa được phần khác
  else v.phone = str(c.phone);
  var label = {name: 'Họ tên', phone: 'SĐT', note: 'Ghi chú'}, ch = [];
  for (var k in label) if (str(c[k]) !== v[k]) { ch.push(label[k] + ': ' + (str(c[k]) || '(trống)') + ' → ' + (v[k] || '(trống)')); c[k] = v[k]; }
  // Đổi loại hồ sơ (thủ tục) sang thủ tục khác trong cùng nhóm
  var nt = str(d.type);
  if (nt && nt !== str(c.type)) {
    if (me.role !== 'B') throw new Error('Chỉ tài khoản toàn quyền được đổi loại hồ sơ');
    if (c.status === 'DA_TRA') throw new Error('Hồ sơ đã trả kết quả, không đổi được loại hồ sơ');
    var ty = findType(types, nt), gCu = str(c.group) || 'Khác', gMoi = str(ty.group) || 'Khác';
    if (gMoi !== gCu) throw new Error('Chỉ đổi được sang thủ tục khác trong cùng nhóm "' + gCu + '"');
    // Hồ sơ đã bàn giao kết quả: không để lọt thủ tục bắt buộc đính kèm mà chưa có file
    if (ty.attach && !filesOf(c).length && c.status === 'CHO_TRA')
      throw new Error('Thủ tục "' + nt + '" bắt buộc đính kèm file kết quả. Hãy đính kèm file trước khi đổi sang thủ tục này.');
    var dueMoi = isYmd(str(c.received)) ? addWorkdays(str(c.received), ty.days, cal) : str(c.due);
    ch.push('Loại hồ sơ: ' + (str(c.type) || '(trống)') + ' → ' + nt);
    if (str(c.due) !== dueMoi) ch.push('Hạn trả: ' + (str(c.due) || '(trống)') + ' → ' + dueMoi);
    c.type = nt; c.group = gMoi; c.fee = Number(ty.fee) || 0; c.cost = Number(ty.cost) || 0; c.due = dueMoi;
  }
  if (!ch.length) throw new Error('Chưa có thay đổi nào');
  c.updatedAt = at;
  c.log.push({at: at, by: me.name, text: 'Sửa thông tin hồ sơ: ' + ch.join('; ')});
  return c;
}
// Hồ sơ quá hạn: người đang giữ phải ghi lý do khi thao tác; đã có ghi chú trễ hạn của bộ phận đang giữ ở bước trước thì không bắt buộc nữa
function needLateNote(c, at) { return isLate(c, atToDate(at)) && !hasLateNote(c); }
function coreAct(cases, me, d, at, types) {
  if (me.role === 'C') { if (d.act !== 'xong') throw new Error(C_LAM_DUOC); } else noC(me);
  var c = findCase(cases, d.id);
  if (c.deleted) throw new Error('Hồ sơ đã bị xóa');
  var note = lim(d.note, 'note', 'Nội dung'), late = isLate(c, atToDate(at));
  if (d.act === 'ghichu') {
    if (!note) throw new Error('Chưa nhập nội dung ghi chú');
    var e = {at: at, by: me.name, text: 'Ghi chú: ' + note};
    // Chỉ ghi chú của bộ phận ĐANG GIỮ hồ sơ mới tính là lý do trễ hạn
    if (late && isHolder(me.role, c)) e.late = 1;
    c.log.push(e);
    c.updatedAt = at;
    return c;
  }
  if (!canDo(me.role, d.act, c)) throw new Error('Không thực hiện được thao tác này ở trạng thái hiện tại (có thể người khác vừa cập nhật). Hãy tải lại.');
  var f = FLOW[d.act];
  if (d.act === 'xong' && needAttach(c, types) && !filesOf(c).length) throw new Error('Thủ tục "' + c.type + '" bắt buộc đính kèm file kết quả (PDF hoặc ảnh) trước khi bàn giao');
  if (f.needNote && !note) throw new Error(d.act === 'bosung' ? 'Bắt buộc ghi lý do yêu cầu bổ sung' : 'Cần ghi rõ lý do / nội dung');
  if (late && !note && !hasLateNote(c)) throw new Error('Hồ sơ đã quá hạn: bắt buộc ghi lý do trễ hạn vào ô Nội dung');
  var en = {at: at, by: me.name, text: f.log + (note ? ': ' + note : '')};
  if (late && note) en.late = 1;
  c.status = f.to;
  if (f.result) c.result = f.result;
  if (f.to === 'DA_TRA') c.doneDate = atToDate(at);
  if (d.act === 'nhan') c.assignee = me.name;
  c.updatedAt = at;
  c.log.push(en);
  return c;
}
function coreDelete(cases, me, d, at) {
  if (me.role !== 'B') throw new Error('Chỉ tài khoản quản trị được xóa hồ sơ');
  var c = findCase(cases, d.id);
  if (c.deleted) throw new Error('Hồ sơ này đã bị xóa trước đó');
  if (!lim(d.note, 'note', 'Lý do')) throw new Error('Bắt buộc ghi lý do xóa hồ sơ');
  c.deleted = '1'; c.deletedBy = me.name; c.deletedAt = at; c.deleteReason = str(d.note);
  c.updatedAt = at;
  c.log.push({at: at, by: me.name, text: 'Xóa hồ sơ: ' + str(d.note)});
  return c;
}
function coreRestore(cases, me, d, at) {
  if (me.role !== 'B') throw new Error('Chỉ tài khoản quản trị được khôi phục hồ sơ');
  var c = findCase(cases, d.id);
  if (!c.deleted) throw new Error('Hồ sơ này chưa bị xóa');
  c.deleted = ''; c.updatedAt = at;
  var n = lim(d.note, 'note', 'Ghi chú');
  c.log.push({at: at, by: me.name, text: 'Khôi phục hồ sơ' + (n ? ': ' + n : '')});
  return c;
}
// Đổi họ tên: cập nhật tên trong mọi hồ sơ cũ (người tiếp nhận, xử lý, xóa, lịch sử)
function coreRenamePerson(cases, oldName, newName) {
  if (!oldName || oldName === newName) return 0;
  var n = 0;
  cases.forEach(function (c) {
    var hit = false;
    if (c.createdBy === oldName) { c.createdBy = newName; hit = true; }
    if (c.assignee === oldName) { c.assignee = newName; hit = true; }
    if (c.deletedBy === oldName) { c.deletedBy = newName; hit = true; }
    (c.log || []).forEach(function (x) { if (x.by === oldName) { x.by = newName; hit = true; } });
    if (hit) { c._dirty = true; n++; }
  });
  return n;
}
function checkUsername(u) {
  if (!/^[a-z0-9._-]{3,30}$/.test(u)) throw new Error('Tên đăng nhập 3–30 ký tự, chỉ gồm chữ thường không dấu, số, dấu chấm, gạch ngang, gạch dưới');
}
// Dữ liệu trả về theo quyền: A không thấy tiền chi và hồ sơ đã xóa; B, C thấy đủ
function viewCases(cases, role) {
  return cases.filter(function (c) { return role !== 'A' || !c.deleted; }).map(function (c) { return role === 'A' ? hideCost(c) : c; });
}
// ===== HỒ SƠ THIẾU (tài khoản B nhận hồ sơ chưa đủ giấy tờ, tự đi bổ sung) =====
// B nhận hồ sơ thiếu của công dân (tiền nhận, tiền thực chi để bổ sung) → bổ sung đủ → bàn giao cho
// bộ phận tiếp nhận (A). A tiếp nhận thì mới cấp mã hồ sơ, tính hạn trả và chạy như hồ sơ bình thường.
// A không thấy hồ sơ thiếu, không thấy tiền nhận / thực chi, chỉ thấy hồ sơ đã đủ chờ tiếp nhận.
var PRE_STATUS = {
  BS_LAM:  {label: 'Đang bổ sung',      owner: 'B', cls: 'run'},
  BS_CHO:  {label: 'Chờ A tiếp nhận',   owner: 'A', cls: 'new'},
  BS_XONG: {label: 'Đã thành hồ sơ',    owner: '',  cls: 'done'},
  BS_HUY:  {label: 'Đã hủy',            owner: '',  cls: 'late'}
};
var PRE_FLOW = {
  chuyen:  {label: 'Đã bổ sung đủ – bàn giao cho bộ phận tiếp nhận', from: ['BS_LAM'], to: 'BS_CHO', log: 'Bổ sung đủ hồ sơ, bàn giao cho bộ phận tiếp nhận', main: true},
  quaylai: {label: 'Lấy lại để bổ sung tiếp',  from: ['BS_CHO'], to: 'BS_LAM', log: 'Lấy lại hồ sơ để bổ sung tiếp'},
  huy:     {label: 'Hủy hồ sơ thiếu',          from: ['BS_LAM', 'BS_CHO'], to: 'BS_HUY', log: 'Hủy hồ sơ thiếu', needNote: true, danger: true}
};
// Doanh thu (nghìn đồng): A được phí thủ tục trừ tiền chi của thủ tục;
// B được phần chênh lệch của hồ sơ thiếu sau khi trừ tiền thực chi và phí thủ tục
function revA(c) { return (Number(c.fee) || 0) - (Number(c.cost) || 0); }
function revB(p) { return (Number(p.got) || 0) - (Number(p.spend) || 0) - (Number(p.fee) || 0); }
function numK(v, label) {
  var s = str(v).replace(/\s/g, '').replace(',', '.');
  if (s === '') return 0;
  var n = parseFloat(s);
  if (!isFinite(n) || n < 0) throw new Error(label + ' phải là số không âm (tính bằng nghìn đồng)');
  if (n > 1e7) throw new Error(label + ' quá lớn');
  return Math.round(n * 100) / 100;
}
function findPre(pres, id) {
  for (var i = 0; i < (pres || []).length; i++) if (pres[i].id === id) return pres[i];
  throw new Error('Không tìm thấy hồ sơ thiếu');
}
function onlyBpre(me) { if (me.role !== 'B') throw new Error('Chỉ tài khoản toàn quyền được làm việc với hồ sơ thiếu'); }
function findType(types, name) {
  for (var k = 0; k < (types || []).length; k++) if (types[k].name === name) return types[k];
  throw new Error('Thủ tục "' + name + '" không có trong danh sách');
}
function corePreCreate(pres, me, d, at, types) {
  onlyBpre(me);
  var name = lim(d.name, 'name', 'Họ tên'), tn = str(d.type);
  if (!name || !tn) throw new Error('Cần nhập họ tên và loại hồ sơ');
  var phone = checkPhone(d.phone), ty = findType(types, tn);
  var got = numK(d.got, 'Số tiền nhận'), spend = numK(d.spend, 'Tiền thực chi');
  var p = {id: newId(), name: name, phone: phone, type: tn, group: ty.group || 'Khác',
    got: got, spend: spend, fee: Number(ty.fee) || 0, status: 'BS_LAM',
    createdBy: me.name, createdAt: at, takenAt: '', note: lim(d.note, 'note', 'Ghi chú'), caseId: '', caseCode: '',
    log: [{at: at, by: me.name, text: 'Nhận hồ sơ thiếu của công dân: tiền nhận ' + got + 'k, thực chi ' + spend + 'k'}]};
  pres.unshift(p);
  return p;
}
// Sửa được cho đến khi A tiếp nhận; mọi thay đổi tiền đều ghi vào lịch sử.
// Loại hồ sơ đổi được sang thủ tục khác cùng nhóm (hồ sơ thiếu chưa có hạn trả nên chỉ đổi phí thủ tục)
function corePreUpdate(pres, me, d, at, types) {
  onlyBpre(me);
  var p = findPre(pres, d.id);
  if (p.status === 'BS_XONG') throw new Error('Hồ sơ đã được tiếp nhận và cấp mã, không sửa được nữa');
  if (p.status === 'BS_HUY') throw new Error('Hồ sơ thiếu này đã hủy');
  var v = {name: lim(d.name, 'name', 'Họ tên'), phone: checkPhone(d.phone), got: numK(d.got, 'Số tiền nhận'),
    spend: numK(d.spend, 'Tiền thực chi'), note: lim(d.note, 'note', 'Ghi chú')};
  if (!v.name) throw new Error('Cần nhập họ tên');
  var label = {name: 'Họ tên', phone: 'SĐT', got: 'Tiền nhận', spend: 'Thực chi', note: 'Ghi chú'}, ch = [];
  for (var k in label) {
    var o = (k === 'got' || k === 'spend') ? (Number(p[k]) || 0) : str(p[k]);
    if (o !== v[k]) { ch.push(label[k] + ': ' + (o === '' ? '(trống)' : o) + ' → ' + (v[k] === '' ? '(trống)' : v[k])); p[k] = v[k]; }
  }
  var ntp = str(d.type);
  if (ntp && ntp !== str(p.type)) {
    var typ = findType(types, ntp), gpCu = str(p.group) || 'Khác', gpMoi = str(typ.group) || 'Khác';
    if (gpMoi !== gpCu) throw new Error('Chỉ đổi được sang thủ tục khác trong cùng nhóm "' + gpCu + '"');
    ch.push('Loại hồ sơ: ' + (str(p.type) || '(trống)') + ' → ' + ntp);
    p.type = ntp; p.group = gpMoi; p.fee = Number(typ.fee) || 0;
  }
  if (!ch.length) throw new Error('Chưa có thay đổi nào');
  p.log.push({at: at, by: me.name, text: 'Sửa hồ sơ thiếu: ' + ch.join('; ')});
  return p;
}
function canPre(role, act, p) { var f = PRE_FLOW[act]; return !!f && role === 'B' && f.from.indexOf(p.status) >= 0; }
function corePreAct(pres, me, d, at) {
  onlyBpre(me);
  var p = findPre(pres, d.id), note = lim(d.note, 'note', 'Nội dung');
  if (d.act === 'ghichu') {
    if (!note) throw new Error('Chưa nhập nội dung ghi chú');
    p.log.push({at: at, by: me.name, text: 'Ghi chú: ' + note});
    return p;
  }
  if (!canPre(me.role, d.act, p)) throw new Error('Không làm được thao tác này ở trạng thái hiện tại (có thể người khác vừa cập nhật). Hãy tải lại.');
  var f = PRE_FLOW[d.act];
  if (f.needNote && !note) throw new Error('Bắt buộc ghi lý do hủy hồ sơ thiếu');
  p.status = f.to;
  p.log.push({at: at, by: me.name, text: f.log + (note ? ': ' + note : '')});
  return p;
}
// Dữ liệu hồ sơ thiếu trả về theo quyền: A chỉ thấy hồ sơ đã bổ sung đủ đang chờ mình tiếp nhận,
// và không thấy tiền nhận / thực chi / lịch sử bổ sung
function viewPres(pres, role) {
  if (role !== 'A') return pres;
  return pres.filter(function (p) { return p.status === 'BS_CHO'; }).map(function (p) {
    return {id: p.id, name: p.name, phone: p.phone, type: p.type, group: p.group, status: p.status};
  });
}
// Xóa một thủ tục khỏi Cài đặt thì hủy kèm hồ sơ thiếu CHƯA được tiếp nhận của thủ tục đó.
// Hồ sơ thiếu đang giữ tiền của dân nên chỉ đánh dấu "Đã hủy" (vẫn tra lại được), không xóa hẳn.
// Hồ sơ thiếu đã thành hồ sơ chính thức (BS_XONG) thì giữ nguyên, vì đã có mã và đã tính doanh thu.
function preMatThuTuc(pres, oldTypes, newTypes) {
  var con = {}, mat = {};
  (newTypes || []).forEach(function (t) { var n = str(t.name); if (n) con[n] = 1; });
  (oldTypes || []).forEach(function (t) { if (!con[str(t.name)]) mat[str(t.name)] = 1; });
  return (pres || []).filter(function (p) { return mat[str(p.type)] && (p.status === 'BS_LAM' || p.status === 'BS_CHO'); });
}
function coreHuyPreTheoThuTuc(list, me, at) {
  (list || []).forEach(function (p) {
    p.status = 'BS_HUY';
    p.log.push({at: at, by: me.name, text: 'Hủy hồ sơ thiếu: thủ tục "' + str(p.type) + '" đã bị xóa khỏi Cài đặt'});
  });
  return (list || []).length;
}
// ===== CHỐT TIỀN BÀN GIAO PHẦN CHI =====
// Mỗi tuần (thứ Hai → Chủ nhật), tiền chi của hồ sơ tiếp nhận trong tuần được bàn giao cho cán bộ
// từng nhóm thủ tục. Chốt theo từng nhóm, chốt được nhiều lần: phần đã chốt khóa lại, hồ sơ phát
// sinh thêm (hoặc hồ sơ đổi loại làm tiền chi thay đổi) sau đó hiện ở cột "chưa chốt" để chốt tiếp.
function weekMon(s) {
  var d = new Date(Date.UTC(+String(s).slice(0, 4), +String(s).slice(5, 7) - 1, +String(s).slice(8, 10)));
  return addDaysYmd(s, -((d.getUTCDay() + 6) % 7));
}
function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
// Tổng tiền chi theo nhóm của một tuần (bỏ hồ sơ đã xóa tạm, tính theo ngày tiếp nhận)
function chiTuan(cases, week) {
  var out = {};
  (cases || []).forEach(function (c) {
    if (c.deleted) return;   // hồ sơ đã xóa tạm: coreDelete ghi '1', không tính vào tiền bàn giao
    var r = str(c.received);
    if (!isYmd(r) || weekMon(r) !== week) return;
    var g = str(c.group) || 'Khác';
    out[g] = round2((out[g] || 0) + (Number(c.cost) || 0));
  });
  return out;
}
function daChot(locks, week, group) {
  var s = 0;
  (locks || []).forEach(function (x) { if (str(x.week) === week && str(x.group) === group) s += Number(x.amount) || 0; });
  return round2(s);
}
function coreLock(locks, cases, me, d, at, today) {
  if (me.role !== 'B') throw new Error('Chỉ tài khoản toàn quyền được chốt tiền bàn giao');
  var week = str(d.week), group = str(d.group);
  if (!isYmd(week) || weekMon(week) !== week) throw new Error('Tuần cần chốt không hợp lệ');
  if (week > str(today)) throw new Error('Chưa đến tuần này nên chưa chốt được');
  if (!group) throw new Error('Thiếu tên nhóm thủ tục');
  // Chốt cả phần chênh lệch ÂM: hồ sơ đã chốt rồi mà đổi sang thủ tục có tiền chi thấp hơn thì
  // lần chốt sau ghi nhận phần trả lại, để tổng đã chốt luôn khớp tiền chi thực tế của tuần
  var con = round2((chiTuan(cases, week)[group] || 0) - daChot(locks, week, group));
  if (con === 0) throw new Error('Nhóm ' + group + ' trong tuần này không còn chênh lệch nào để chốt (có thể người khác vừa chốt). Hãy tải lại.');
  var l = {id: newId(), week: week, group: group, amount: con, by: me.name, at: at, note: lim(d.note, 'note', 'Ghi chú')};
  locks.unshift(l);
  return l;
}
// ===== HẾT LÕI =====


var H_CASE = ['id','code','name','phone','type','received','due','status','result','createdBy','assignee','note','updatedAt','log','group','doneDate','fee','cost','deleted','deletedBy','deletedAt','deleteReason','rev','files'];
var H_PRE = ['id','name','phone','type','group','got','spend','fee','status','createdBy','createdAt','takenAt','note','log','caseId','caseCode'];
var H_USER = ['username','name','role','salt','hash','active'];
var H_TYPE = ['name','days','group','fee','cost','attach'];
var H_LOG = ['time','username','result','note','role'];
var H_CAL = ['date','kind','name'];
var H_LOCK = ['id','week','group','amount','by','at','note'];

function book_() { return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name, headers) {
  var ss = book_();
  var s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.getRange('A:Z').setNumberFormat('@');
    s.appendRow(headers);
    s.setFrozenRows(1);
    s.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e6f5c8');
  } else if (s.getLastColumn() < headers.length) {
    s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e6f5c8');
    s.getRange(1, s.getLastColumn() + 1, Math.max(s.getMaxRows(), 1), headers.length - s.getLastColumn() + 1).setNumberFormat('@');
  }
  return s;
}
function rows_(name, headers) {
  var s = sheet_(name, headers);
  var v = s.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    var o = {_row: i + 1};
    for (var j = 0; j < headers.length; j++) o[headers[j]] = v[i][j] === '' ? '' : String(v[i][j]);
    out.push(o);
  }
  return out;
}
// ===== BỘ NHỚ TẠM (tăng tốc): tài khoản và thủ tục =====
function cacheGet_(k) { try { var v = CacheService.getScriptCache().get(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function cachePut_(k, v) { try { CacheService.getScriptCache().put(k, JSON.stringify(v), 21600); } catch (e) {} }
function cacheClear_() { try { CacheService.getScriptCache().removeAll(['users', 'types', 'cal']); } catch (e) {} }
// Số hiệu dữ liệu: mỗi lần ghi là đổi, nên bản lưu tạm cũ không bao giờ bị đọc nhầm.
function dataRev_() { try { return props_().getProperty('dataRev') || '0'; } catch (e) { return String(Date.now()); } }
function metaRev_() { try { return props_().getProperty('metaRev') || '0'; } catch (e) { return String(Date.now()); } }
function bumpRev_(meta) {
  var v = String(Date.now()) + '-' + Math.floor(Math.random() * 1000);
  try { var o = {dataRev: v}; if (meta) o.metaRev = v; props_().setProperties(o); return; } catch (e) {}
  // Ghi số hiệu hỏng thì thử lại từng cái; vẫn hỏng thì bản lưu tạm chỉ sống tối đa CACHE_PHUT phút
  try { props_().setProperty('dataRev', v); } catch (e) {}
  if (meta) { try { props_().setProperty('metaRev', v); } catch (e) {} }
}
// Danh sách hồ sơ dài hơn 100 KB nên phải cắt thành nhiều mảnh mới cất được vào bộ nhớ tạm.
// Để tối đa 10 phút: lỡ ghi số hiệu hỏng thì cùng lắm chậm cập nhật 10 phút, không phải 6 tiếng.
var CHUNK_CHARS = 32000, CHUNK_MAX = 25, CACHE_PHUT = 10;
function bigGet_(key) {
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get(key));
    if (!(n > 0)) return null;
    var ks = [], i;
    for (i = 0; i < n; i++) ks.push(key + '_' + i);
    var got = c.getAll(ks), s = '';
    for (i = 0; i < n; i++) { if (got[ks[i]] == null) return null; s += got[ks[i]]; }
    return JSON.parse(s);
  } catch (e) { return null; }
}
function bigPut_(key, val) {
  try {
    var s = JSON.stringify(val), n = Math.ceil(s.length / CHUNK_CHARS) || 1;
    if (n > CHUNK_MAX) return;
    var o = {}, i;
    for (i = 0; i < n; i++) o[key + '_' + i] = s.substr(i * CHUNK_CHARS, CHUNK_CHARS);
    o[key] = String(n);
    CacheService.getScriptCache().putAll(o, CACHE_PHUT * 60);
  } catch (e) {}
}
// Lịch ngày nghỉ lễ / làm bù (trang NgayLe). Lần đầu chưa có trang thì nạp lịch mặc định.
function loadCal_() {
  var c = cacheGet_('cal'); if (c) return c;
  var fresh = !book_().getSheetByName('NgayLe');
  if (fresh) writeCal_(LICH_MAC_DINH);
  c = rows_('NgayLe', H_CAL).filter(function (x) { return isYmd(x.date); })
    .map(function (x) { return {date: x.date, kind: x.kind === 'lambu' ? 'lambu' : 'nghi', name: x.name || ''}; });
  c.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  cachePut_('cal', c); return c;
}
function cleanCal_(list) {
  var seen = {}, out = [];
  (list || []).forEach(function (x) {
    var dt = str(x && x.date);
    if (!isYmd(dt)) throw new Error('Ngày "' + dt + '" không hợp lệ');
    if (seen[dt]) throw new Error('Ngày ' + dt.split('-').reverse().join('/') + ' bị nhập hai lần');
    seen[dt] = 1;
    out.push({date: dt, kind: x.kind === 'lambu' ? 'lambu' : 'nghi', name: str(x.name).slice(0, 100)});
  });
  if (out.length > 1000) throw new Error('Danh sách ngày nghỉ quá dài');
  return out.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
}
function writeCal_(list) {
  bumpRev_(true);
  try {
  var ts = sheet_('NgayLe', H_CAL);
  var vals = cleanCal_(list).map(function (x) { return [x.date, x.kind, x.name]; });
  if (vals.length) ts.getRange(2, 1, vals.length, H_CAL.length).setNumberFormat('@').setValues(vals);
  var extra = ts.getLastRow() - 1 - vals.length;
  if (extra > 0) ts.deleteRows(vals.length + 2, extra);
  try { CacheService.getScriptCache().remove('cal'); } catch (e) {}
  } finally { bumpRev_(true); }   // ghi xong (hay lỗi giữa chừng) thì đổi số hiệu lần nữa
}
function users_() { var u = cacheGet_('users'); if (!u) { u = rows_('TaiKhoan', H_USER); cachePut_('users', u); } return u; }
function writeRow_(name, headers, obj, row) {
  if (name === 'TaiKhoan' || name === 'ThuTuc') cacheClear_();
  var meta = name === 'TaiKhoan' || name === 'ThuTuc' || name === 'ChotChi';
  bumpRev_(meta);
  var s = sheet_(name, headers);
  var vals = [headers.map(function (h) { var x = obj[h]; return x == null ? '' : (typeof x === 'object' ? JSON.stringify(x) : String(x)); })];
  if (row) s.getRange(row, 1, 1, headers.length).setValues(vals);
  else { var r = s.getLastRow() + 1; s.getRange(r, 1, 1, headers.length).setNumberFormat('@').setValues(vals); }
  bumpRev_(meta);
}
function nowStr_() { return Utilities.formatDate(new Date(), TZ, 'HH:mm dd/MM/yyyy'); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
// Mã băm cũ (1 vòng) — chỉ để kiểm tra mật khẩu cũ, đăng nhập đúng sẽ tự nâng cấp lên bản nhiều vòng
function hash_(salt, pass) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pass, Utilities.Charset.UTF_8));
}
// SHA-256 viết bằng JS (nhanh hơn gọi Utilities hàng nghìn lần)
var SHA_K_ = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function utf8_(s) { var b = [], t = unescape(encodeURIComponent(s)); for (var i = 0; i < t.length; i++) b.push(t.charCodeAt(i)); return b; }
function sha256_(bytes) {
  var h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19], K = SHA_K_;
  var m = bytes.slice(), l = bytes.length * 8; m.push(0x80); while (m.length % 64 !== 56) m.push(0);
  m.push(0, 0, 0, 0, (l >>> 24) & 255, (l >>> 16) & 255, (l >>> 8) & 255, l & 255);
  var w = new Array(64);
  for (var o = 0; o < m.length; o += 64) {
    for (var i = 0; i < 16; i++) w[i] = (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3];
    for (i = 16; i < 64; i++) {
      var x = w[i - 15], y = w[i - 2];
      var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3), s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (i = 0; i < 64; i++) {
      var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7)), ch = (e & f) ^ (~e & g);
      var t1 = (k + S1 + ch + K[i] + w[i]) | 0;
      var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10)), mj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + mj) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + k) | 0;
  }
  var out = []; for (i = 0; i < 8; i++) out.push((h[i] >>> 24) & 255, (h[i] >>> 16) & 255, (h[i] >>> 8) & 255, h[i] & 255);
  return out;
}
function hashV2_(salt, pass) {
  var sb = utf8_(salt), h = sha256_(utf8_(salt + '|' + pass));
  for (var i = 0; i < HASH_VONG; i++) h = sha256_(h.concat(sb));
  return 'v2$' + h.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
}
function checkPass_(u, pass) {
  pass = String(pass || '');
  return String(u.hash).indexOf('v2$') === 0 ? hashV2_(u.salt, pass) === u.hash : hash_(u.salt, pass) === u.hash;
}
function setPass_(u, pass) { u.salt = Utilities.getUuid(); u.hash = hashV2_(u.salt, String(pass)); return u; }
function checkNewPass_(p) { if (String(p || '').length < MK_TOI_THIEU) throw new Error('Mật khẩu cần ít nhất ' + MK_TOI_THIEU + ' ký tự'); }
function readCases_() {
  return rows_('HoSo', H_CASE).map(function (c) {
    try { c.log = JSON.parse(c.log || '[]'); } catch (e) { c.log = []; }
    try { c.files = JSON.parse(c.files || '[]'); } catch (e) { c.files = []; }
    return c;
  });
}
function loadCases_() {
  var key = 'hs_' + dataRev_(), hit = bigGet_(key);
  if (hit) return hit;
  var out = readCases_();
  bigPut_(key, out);
  return out;
}
function saveCase_(c) { c.rev = Date.now(); writeRow_('HoSo', H_CASE, c, c._row); }
// Hồ sơ thiếu (trang HoSoThieu): B nhận hồ sơ chưa đủ giấy tờ, tự đi bổ sung
function loadPres_() {
  var key = 'hst_' + dataRev_(), hit = bigGet_(key);
  if (hit) return hit;
  var out = rows_('HoSoThieu', H_PRE).map(function (p) {
    try { p.log = JSON.parse(p.log || '[]'); } catch (e) { p.log = []; }
    p.got = Number(p.got) || 0; p.spend = Number(p.spend) || 0; p.fee = Number(p.fee) || 0;
    return p;
  }).reverse();
  bigPut_(key, out);
  return out;
}
// Chốt tiền bàn giao phần chi (trang ChotChi): mỗi dòng là một lần chốt của một nhóm trong một tuần
var _locks = null;
function loadLocks_() {
  if (!_locks) _locks = rows_('ChotChi', H_LOCK).map(function (x) { x.amount = Number(x.amount) || 0; return x; }).reverse();
  return _locks;
}
function cleanLock_(l) { var o = {}; H_LOCK.forEach(function (h) { o[h] = l[h]; }); return o; }
function cleanPre_(p) { var o = {}; H_PRE.forEach(function (h) { o[h] = p[h]; }); return o; }
function savePre_(p) { writeRow_('HoSoThieu', H_PRE, p, p._row); }
function loadTypes_() {
  var c = cacheGet_('types'); if (c) return c;
  c = rows_('ThuTuc', H_TYPE).map(function (t) { return {group: t.group || 'Khác', name: t.name, days: Number(t.days) || 0, fee: Number(t.fee) || 0, cost: Number(t.cost) || 0, attach: t.attach === '1' || t.attach === 'true'}; });
  cachePut_('types', c); return c;
}
function writeTypes_(list) {
  var ts = sheet_('ThuTuc', H_TYPE);
  cacheClear_();
  bumpRev_(true);
  try {
  var vals = list.filter(function (t) { return str(t.name); }).map(function (t) {
    return [str(t.name), String(Math.max(0, parseInt(t.days, 10) || 0)), str(t.group) || 'Khác', String(Math.max(0, Number(t.fee) || 0)), String(Math.max(0, Number(t.cost) || 0)), t.attach ? '1' : ''];
  });
  if (!vals.length) return;
  // Ghi cả bảng một lần (không xóa trước rồi ghi từng dòng, tránh mất dữ liệu khi lỗi giữa chừng)
  ts.getRange(2, 1, vals.length, H_TYPE.length).setNumberFormat('@').setValues(vals);
  var extra = ts.getLastRow() - 1 - vals.length;
  if (extra > 0) ts.deleteRows(vals.length + 2, extra);
  cacheClear_();
  } finally { bumpRev_(true); }   // ghi xong (hay lỗi giữa chừng) thì đổi số hiệu lần nữa
}
// Mô tả thay đổi thủ tục/giá để ghi nhật ký
function typesDiff_(oldL, newL) {
  var o = {}, n = {}, ch = [];
  oldL.forEach(function (t) { o[t.name] = t; });
  newL.forEach(function (t) { if (str(t.name)) n[str(t.name)] = {name: str(t.name), group: str(t.group) || 'Khác', days: Math.max(0, parseInt(t.days, 10) || 0), fee: Math.max(0, Number(t.fee) || 0), cost: Math.max(0, Number(t.cost) || 0), attach: !!t.attach}; });
  Object.keys(n).forEach(function (k) {
    var a = o[k], b = n[k];
    if (!a) { ch.push('Thêm "' + k + '" (' + b.days + ' ngày, nhận ' + b.fee + ', chi ' + b.cost + (b.attach ? ', có đính kèm file' : '') + ')'); return; }
    var d = [];
    if (a.group !== b.group) d.push('nhóm ' + a.group + ' → ' + b.group);
    if (a.days !== b.days) d.push('số ngày ' + a.days + ' → ' + b.days);
    if (a.fee !== b.fee) d.push('nhận ' + a.fee + ' → ' + b.fee);
    if (a.cost !== b.cost) d.push('chi ' + a.cost + ' → ' + b.cost);
    if (!a.attach !== !b.attach) d.push(b.attach ? 'bật đính kèm file kết quả' : 'bỏ đính kèm file kết quả');
    if (d.length) ch.push('"' + k + '": ' + d.join(', '));
  });
  Object.keys(o).forEach(function (k) { if (!n[k]) ch.push('Xóa "' + k + '"'); });
  var s = ch.join('; ');
  return s.length > 2000 ? s.slice(0, 2000) + '…' : s;
}
// ===== FILE KẾT QUẢ TRÊN GOOGLE DRIVE =====
function subFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
// Thư mục riêng cho từng hồ sơ: "Hồ sơ dịch vụ / <năm> / <mã hồ sơ>" trên Drive của chủ bảng tính.
// File để riêng tư (không chia sẻ link), app lấy nội dung qua máy chủ này.
function caseFolder_(c) {
  var y = String(c.received || '').slice(0, 4);
  var root = subFolder_(DriveApp.getRootFolder(), DRIVE_THU_MUC);
  return subFolder_(subFolder_(root, /^\d{4}$/.test(y) ? y : 'khac'), str(c.code) || str(c.id));
}
// Tài khoản giám sát chỉ được đổi dấu "đính kèm", không được sửa tên, nhóm, số ngày hay tiền
function onlyAttach_(oldL, newL) {
  var nm = {}, out = [];
  (newL || []).forEach(function (t) { if (str(t.name)) nm[str(t.name)] = t; });
  var loi = 'Tài khoản giám sát chỉ được đổi dấu đính kèm file; tên, nhóm, số ngày và tiền phải để nguyên';
  if (Object.keys(nm).length !== oldL.length) throw new Error(loi);
  oldL.forEach(function (t) {
    var b = nm[t.name];
    if (!b) throw new Error(loi);
    if ((str(b.group) || 'Khác') !== t.group || (Math.max(0, parseInt(b.days, 10) || 0)) !== t.days
      || (Math.max(0, Number(b.fee) || 0)) !== t.fee || (Math.max(0, Number(b.cost) || 0)) !== t.cost) throw new Error(loi);
    out.push({name: t.name, group: t.group, days: t.days, fee: t.fee, cost: t.cost, attach: !!b.attach});
  });
  return out;
}
function pubUser_(u) { return {username: u.username, name: u.name, role: u.role, active: u.active !== 'false'}; }
function clean_(c) { var o = {}; H_CASE.forEach(function (h) { o[h] = c[h]; }); return o; }

/** Chạy 1 lần để tạo các trang tính và tài khoản quản trị */
function caiDat() {
  sheet_('HoSo', H_CASE);
  sheet_('HoSoThieu', H_PRE);
  sheet_('ChotChi', H_LOCK);
  loadCal_();
  var types = rows_('ThuTuc', H_TYPE);
  // Chưa có thủ tục, hoặc danh sách cũ chưa chia nhóm → nạp danh sách mẫu theo nhóm
  if (!types.length || !types.some(function (t) { return t.group; })) writeTypes_(DEFAULT_TYPES);
  var users = rows_('TaiKhoan', H_USER);
  if (!users.some(function (u) { return u.role === 'B'; })) {
    if (!MAT_KHAU_QUAN_TRI) throw new Error('Chưa có tài khoản quản trị: hãy điền MAT_KHAU_QUAN_TRI rồi chạy lại caiDat');
    checkNewPass_(MAT_KHAU_QUAN_TRI);
    writeRow_('TaiKhoan', H_USER, setPass_({username: TEN_QUAN_TRI, name: 'Quản trị', role: 'B', active: 'true'}, MAT_KHAU_QUAN_TRI));
  }
  var sh = book_().getSheetByName('Sheet1') || book_().getSheetByName('Trang tính1');
  if (sh && sh.getLastRow() === 0 && book_().getSheets().length > 1) book_().deleteSheet(sh);
  Logger.log('Đã cài đặt xong. Đăng nhập bằng: ' + TEN_QUAN_TRI);
}

/** Tạo tài khoản giám sát, hoặc đặt lại mật khẩu khi quên. Chạy xong nhớ xóa MAT_KHAU_GIAM_SAT */
function datMatKhauGiamSat() {
  if (String(MAT_KHAU_GIAM_SAT).length < 8) throw new Error('Gõ mật khẩu (ít nhất 8 ký tự) vào MAT_KHAU_GIAM_SAT rồi chạy lại');
  var ex = rows_('TaiKhoan', H_USER).filter(function (u) { return u.role === 'C'; })[0];
  if (ex) { setPass_(ex, MAT_KHAU_GIAM_SAT); ex.active = 'true'; writeRow_('TaiKhoan', H_USER, ex, ex._row); revokeSessions_(ex.username); }
  else writeRow_('TaiKhoan', H_USER, setPass_({username: TEN_GIAM_SAT, name: 'Giám sát', role: 'C', active: 'true'}, MAT_KHAU_GIAM_SAT));
  logLogin_(ex ? ex.username : TEN_GIAM_SAT, ex ? 'Đặt lại mật khẩu giám sát' : 'Tạo tài khoản giám sát', 'Chạy từ Apps Script', 'C');
  Logger.log('Xong. Giờ hãy XÓA mật khẩu trong MAT_KHAU_GIAM_SAT và bấm Lưu.');
}

function doGet(e) {
  if (e && e.parameter && e.parameter.ping) return out_({ok: true, msg: 'Máy chủ quản lý hồ sơ đang hoạt động'});
  return HtmlService.createHtmlOutput('<div style="font:16px sans-serif;padding:32px;text-align:center">'
    + '<h2>Ứng dụng Quản lý hồ sơ đã chuyển địa chỉ</h2><p><a target="_top" style="display:inline-block;padding:12px 20px;background:#0b4f9c;color:#fff;border-radius:10px;text-decoration:none" href="' + APP_URL + '">Mở ' + APP_URL.replace('https://', '') + '</a></p></div>')
    .setTitle('Quản lý hồ sơ').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var d = JSON.parse(e.postData.contents);
    // Chỉ khóa khi ghi dữ liệu; xem danh sách, nhật ký, lưu trữ thì không phải chờ nhau
    if (['list', 'loginLog', 'archive', 'getFile'].indexOf(d.action) < 0) lock.waitLock(20000);
    return out_(handle_(d));
  } catch (err) {
    var msg = String(err && err.message || err);
    if (/lock|timeout|timed out/i.test(msg) && !(err && err.auth)) msg = 'Máy chủ đang bận (nhiều người cùng lưu). Vui lòng thử lại sau ít giây.';
    return out_({ok: false, error: msg, auth: !!(err && err.auth)});
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

// ===== BẢO MẬT: khóa khi nhập sai, phiên đăng nhập, nhật ký =====
function props_() { return PropertiesService.getScriptProperties(); }
function logLogin_(username, result, note, role) {
  try {
    var s = sheet_('NhatKy', H_LOG);
    writeRow_('NhatKy', H_LOG, {time: nowStr_(), username: str(username), result: result, note: note || '', role: role || ''});
    if (s.getLastRow() > 3000) s.deleteRows(2, 1000);
  } catch (e) {}
}
function revokeSessions_(username, exceptToken, skipUsers) {
  var p = props_(), all = p.getProperties(), n = 0;
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('t_') !== 0 || k === 't_' + exceptToken) return;
    var s = {}; try { s = JSON.parse(all[k]); } catch (e) {}
    if (skipUsers && skipUsers.indexOf(s.username) >= 0 && s.exp > Date.now()) return;
    if (!username || s.username === username || !s.exp || s.exp < Date.now()) { p.deleteProperty(k); n++; }
  });
  return n;
}
function cleanExpired_() {
  var p = props_(), all = p.getProperties();
  Object.keys(all).forEach(function (k) {
    var s = {}; try { s = JSON.parse(all[k]); } catch (e) {}
    if (k.indexOf('t_') === 0 && (!s.exp || s.exp < Date.now())) p.deleteProperty(k);
    // bộ đếm nhập sai: xóa khi đã hết khóa và lần sai cuối quá 1 ngày
    if (k.indexOf('f_') === 0 && !(s.until > Date.now()) && !(s.t > Date.now() - 864e5)) p.deleteProperty(k);
  });
}
function login_(d) {
  var un = str(d.username).toLowerCase(), key = 'f_' + un, p = props_();
  var f = {}; try { f = JSON.parse(p.getProperty(key) || '{}'); } catch (e) {}
  if (f.until && f.until > Date.now()) {
    var m = Math.ceil((f.until - Date.now()) / 60000);
    logLogin_(un, 'Bị chặn', 'Đang khóa do nhập sai nhiều lần', '');
    throw new Error('Tài khoản đang tạm khóa do nhập sai mật khẩu nhiều lần. Thử lại sau ' + m + ' phút.');
  }
  var u = users_().filter(function (x) { return x.username === un; })[0];
  var ur = u ? u.role : '';
  if (!u) {
    // Tên không tồn tại: không lưu bộ đếm (tránh bị spam làm đầy bộ nhớ máy chủ)
    logLogin_(un.slice(0, 40), 'Sai mật khẩu', 'Tên đăng nhập không tồn tại', '');
    throw new Error('Sai tên đăng nhập hoặc mật khẩu');
  }
  if (u.active === 'false' || !checkPass_(u, d.password)) {
    var n = (f.n || 0) + 1;
    if (n >= MAX_SAI) {
      p.setProperty(key, JSON.stringify({n: 0, until: Date.now() + KHOA_PHUT * 60000}));
      logLogin_(un, 'Sai mật khẩu', 'Khóa ' + KHOA_PHUT + ' phút', ur);
      throw new Error('Nhập sai ' + MAX_SAI + ' lần. Tài khoản bị tạm khóa ' + KHOA_PHUT + ' phút.');
    }
    p.setProperty(key, JSON.stringify({n: n, t: Date.now()}));
    logLogin_(un, 'Sai mật khẩu', 'Lần ' + n + '/' + MAX_SAI, ur);
    throw new Error('Sai tên đăng nhập hoặc mật khẩu (còn ' + (MAX_SAI - n) + ' lần thử)');
  }
  p.deleteProperty(key);
  // Mật khẩu còn mã băm cũ (1 vòng): tự nâng cấp lên bản nhiều vòng
  if (String(u.hash).indexOf('v2$') !== 0) {
    var full = rows_('TaiKhoan', H_USER).filter(function (x) { return x.username === u.username; })[0];
    if (full) { setPass_(full, d.password); writeRow_('TaiKhoan', H_USER, full, full._row); }
  }
  cleanExpired_();
  var token = Utilities.getUuid();
  p.setProperty('t_' + token, JSON.stringify({username: u.username, exp: Date.now() + PHIEN_NGAY * 864e5}));
  logLogin_(u.username, 'Đăng nhập', '', u.role);
  return {ok: true, token: token, user: pubUser_(u)};
}

function renameEverywhere_(oldName, newName, cases) {
  if (!oldName || oldName === newName) return 0;
  var n = coreRenamePerson(cases, oldName, newName);
  cases.forEach(function (c) { if (c._dirty) { delete c._dirty; saveCase_(c); } });
  return n;
}
function moveSessions_(oldU, newU) {
  var p = props_(), all = p.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('t_') !== 0) return;
    var s = {}; try { s = JSON.parse(all[k]); } catch (e) {}
    if (s.username === oldU) { s.username = newU; p.setProperty(k, JSON.stringify(s)); }
  });
}
function nameTaken_(users, name, exceptUser) {
  return users.some(function (x) { return x.username !== exceptUser && str(x.name).toLowerCase() === str(name).toLowerCase(); });
}

// Mỗi ngày một lần: chuyển hồ sơ đã trả quá LUU_TRU_NGAY ngày sang trang LuuTru cho app nhẹ
function archiveIfDue_(cases) {
  var p = props_(), td = today_();
  if (p.getProperty('lastArchive') === td) return cases;
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (p.getProperty('lastArchive') === td) return cases;
    var cutoff = Utilities.formatDate(new Date(Date.now() - LUU_TRU_NGAY * 864e5), TZ, 'yyyy-MM-dd');
    var fresh = readCases_(), old = fresh.filter(function (c) { return c.status === 'DA_TRA' && c.doneDate && c.doneDate < cutoff; });
    if (!old.length) { p.setProperty('lastArchive', td); return fresh; }
    // Bỏ qua hồ sơ đã có trong LuuTru (lần trước bị ngắt giữa chừng), ghi một lần cho nhanh
    var have = {}; rows_('LuuTru', H_CASE).forEach(function (c) { have[c.id] = 1; });
    var vals = old.filter(function (c) { return !have[c.id]; }).map(function (c) {
      return H_CASE.map(function (h) { var x = c[h]; return x == null ? '' : (typeof x === 'object' ? JSON.stringify(x) : String(x)); });
    });
    var ls = sheet_('LuuTru', H_CASE);
    bumpRev_();          // sắp đổi số dòng: bỏ bản lưu tạm ngay, kẻo lỗi giữa chừng còn sót bản cũ
    if (vals.length) ls.getRange(ls.getLastRow() + 1, 1, vals.length, H_CASE.length).setNumberFormat('@').setValues(vals);
    SpreadsheetApp.flush();
    var sh = sheet_('HoSo', H_CASE);
    old.map(function (c) { return c._row; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    SpreadsheetApp.flush();
    bumpRev_();          // số dòng đã đổi, bỏ bản lưu tạm cũ
    p.setProperty('lastArchive', td);
    return loadCases_();
  } finally { try { lock.releaseLock(); } catch (x) {} }
}

function auth_(token) {
  var props = PropertiesService.getScriptProperties();
  var raw = token && props.getProperty('t_' + token);
  var fail = function () { var e = new Error('Phiên đăng nhập hết hạn, hãy đăng nhập lại'); e.auth = true; throw e; };
  if (!raw) fail();
  var s = JSON.parse(raw);
  if (s.exp < Date.now()) { props.deleteProperty('t_' + token); fail(); }
  var u = users_().filter(function (x) { return x.username === s.username; })[0];
  if (!u || u.active === 'false') { props.deleteProperty('t_' + token); fail(); }
  return pubUser_(u);
}

function handle_(d) {
  if (d.action === 'login') return login_(d);
  if (d.action === 'logout') {
    var raw = d.token && props_().getProperty('t_' + d.token);
    if (raw) { props_().deleteProperty('t_' + d.token); try { var lu = JSON.parse(raw).username, lr = (users_().filter(function (x) { return x.username === lu; })[0] || {}).role; logLogin_(lu, 'Đăng xuất', '', lr); } catch (e) {} }
    return {ok: true};
  }
  var t0 = Date.now();
  var me = auth_(d.token);
  var onlyB = function () { if (me.role !== 'B') throw new Error('Chỉ tài khoản toàn quyền được làm việc này'); };
  // Việc nhẹ (tìm trong lưu trữ, xem nhật ký) không cần danh sách hồ sơ, khỏi đọc cho nhanh
  var nhe = d.action === 'archive' || d.action === 'loginLog';
  var cases = nhe ? [] : loadCases_();
  var pres = nhe ? [] : loadPres_();
  var res = {ok: true}, changed = null;

  switch (d.action) {
    case 'list': cases = archiveIfDue_(cases); break;
    case 'archive':
      var qq = foldVN(str(d.q));
      if (qq.length < 2) throw new Error('Nhập ít nhất 2 ký tự để tìm trong lưu trữ');
      var qp = foldVN(cleanPhone(d.q)); // gõ SĐT có dấu cách vẫn tìm được
      var arc = rows_('LuuTru', H_CASE).filter(function (c) {
        var hay = foldVN([c.code, c.name, c.phone, phoneAlt(c.phone)].join(' '));
        return hay.indexOf(qq) >= 0 || (qp.length >= 2 && hay.indexOf(qp) >= 0);
      }).slice(-50);
      arc.forEach(function (c) { try { c.log = JSON.parse(c.log || '[]'); } catch (e) { c.log = []; } try { c.files = JSON.parse(c.files || '[]'); } catch (e) { c.files = []; } });
      res.archive = viewCases(arc.map(clean_), me.role);
      break;
    case 'create':
      var td0 = today_(), rc = str(d.received) || td0;
      if (isYmd(rc) && (rc > td0 || rc < addDaysYmd(td0, -LUI_NGAY_TOI_DA))) throw new Error('Ngày tiếp nhận chỉ được từ ' + addDaysYmd(td0, -LUI_NGAY_TOI_DA).split('-').reverse().join('/') + ' đến hôm nay');
      changed = coreCreate(cases, me, d, nowStr_(), td0, loadTypes_(), loadCal_(), pres);
      changed.rev = Date.now();
      writeRow_('HoSo', H_CASE, changed);
      if (str(d.preId)) savePre_(findPre(pres, str(d.preId)));
      res.case = clean_(changed);
      break;
    case 'update':
      changed = coreUpdate(cases, me, d, nowStr_(), loadTypes_(), loadCal_()); saveCase_(changed); res.case = clean_(changed); break;
    case 'act':
      changed = coreAct(cases, me, d, nowStr_(), loadTypes_()); saveCase_(changed); res.case = clean_(changed); break;
    case 'delete':
      changed = coreDelete(cases, me, d, nowStr_()); saveCase_(changed); res.case = clean_(changed);
      logLogin_(me.username, 'Xóa hồ sơ', changed.code + ' – ' + changed.name + ' | Lý do: ' + changed.deleteReason, me.role);
      break;
    case 'restore':
      changed = coreRestore(cases, me, d, nowStr_()); saveCase_(changed); res.case = clean_(changed);
      logLogin_(me.username, 'Khôi phục hồ sơ', changed.code + ' – ' + changed.name + (str(d.note) ? ' | ' + str(d.note) : ''), me.role);
      break;
    case 'addPre':
      var np = corePreCreate(pres, me, d, nowStr_(), loadTypes_());
      writeRow_('HoSoThieu', H_PRE, np);
      res.pre = np;
      logLogin_(me.username, 'Nhận hồ sơ thiếu', np.name + ' – ' + np.type + ' | nhận ' + np.got + 'k, thực chi ' + np.spend + 'k', me.role);
      break;
    case 'updatePre':
      res.pre = corePreUpdate(pres, me, d, nowStr_(), loadTypes_()); savePre_(res.pre);
      logLogin_(me.username, 'Sửa hồ sơ thiếu', res.pre.name + ' | ' + (res.pre.log[res.pre.log.length - 1] || {}).text, me.role);
      break;
    case 'actPre':
      res.pre = corePreAct(pres, me, d, nowStr_()); savePre_(res.pre);
      if (d.act === 'huy') logLogin_(me.username, 'Hủy hồ sơ thiếu', res.pre.name + ' – ' + res.pre.type + ' | Lý do: ' + str(d.note), me.role);
      break;
    case 'lock':
      var nlk = coreLock(loadLocks_(), cases, me, d, nowStr_(), today_());
      writeRow_('ChotChi', H_LOCK, nlk);
      res.lock = cleanLock_(nlk);
      logLogin_(me.username, 'Chốt tiền bàn giao', 'Tuần ' + nlk.week.split('-').reverse().join('/') + ' · nhóm ' + nlk.group + ' · ' + nlk.amount + 'k', me.role);
      break;
    case 'saveTypes':
      if (me.role === 'A') throw new Error('Chỉ tài khoản toàn quyền được làm việc này');
      if (!(d.types || []).some(function (t) { return str(t.name); })) throw new Error('Cần ít nhất 1 thủ tục');
      var tNew = me.role === 'C' ? onlyAttach_(loadTypes_(), d.types) : d.types;
      var tdiff = typesDiff_(loadTypes_(), tNew);
      // Thủ tục bị xóa mà còn hồ sơ thiếu đang theo dõi: phải xác nhận, rồi hủy kèm những hồ sơ đó
      var preMat = preMatThuTuc(pres, loadTypes_(), tNew);
      // d.huyPre là danh sách mã hồ sơ thiếu mà người dùng ĐÃ được cảnh báo và đồng ý hủy.
      // Hồ sơ thiếu phát sinh thêm sau lúc cảnh báo sẽ không bị hủy lén: bắt xác nhận lại.
      var xn = {}; (Array.isArray(d.huyPre) ? d.huyPre : []).forEach(function (x) { xn[str(x)] = 1; });
      var chuaXn = preMat.filter(function (p) { return !xn[str(p.id)]; });
      if (chuaXn.length) throw new Error('Thủ tục bị xóa còn ' + chuaXn.length
        + ' hồ sơ thiếu đang theo dõi (' + chuaXn.map(function (p) { return p.name; }).slice(0, 5).join(', ')
        + '). Những hồ sơ này sẽ bị hủy kèm. Hãy tải lại và xác nhận.');
      writeTypes_(tNew);
      if (preMat.length) {
        coreHuyPreTheoThuTuc(preMat, me, nowStr_());
        preMat.forEach(savePre_);
        logLogin_(me.username, 'Hủy hồ sơ thiếu theo thủ tục bị xóa',
          preMat.map(function (p) { return p.name + ' (' + p.type + ')'; }).join('; ').slice(0, 1000), me.role);
      }
      if (tdiff) logLogin_(me.username, 'Sửa thủ tục / giá', tdiff, me.role);
      break;
    case 'saveCal':
      onlyB();
      var oldCal = loadCal_(), newCal = cleanCal_(d.cal);
      writeCal_(newCal);
      var key = function (x) { return x.date + '|' + x.kind + '|' + x.name; }, om = {}, nm = {}, cd = [];
      oldCal.forEach(function (x) { om[key(x)] = x; }); newCal.forEach(function (x) { nm[key(x)] = x; });
      newCal.forEach(function (x) { if (!om[key(x)]) cd.push('Thêm ' + x.date.split('-').reverse().join('/') + (x.kind === 'lambu' ? ' (làm bù)' : '') + (x.name ? ' ' + x.name : '')); });
      oldCal.forEach(function (x) { if (!nm[key(x)]) cd.push('Bỏ ' + x.date.split('-').reverse().join('/') + (x.kind === 'lambu' ? ' (làm bù)' : '')); });
      if (cd.length) logLogin_(me.username, 'Sửa ngày nghỉ lễ', cd.join('; ').slice(0, 2000), me.role);
      break;
    case 'saveUser':
      onlyB();
      var un = str(d.username);
      if (!un) throw new Error('Thiếu tên đăng nhập');
      if (d.role !== 'A' && d.role !== 'B') throw new Error('Quyền không hợp lệ');
      un = un.toLowerCase();
      var us = rows_('TaiKhoan', H_USER), ex = us.filter(function (x) { return x.username === un; })[0];
      if (ex && ex.role === 'C') throw new Error('Tên đăng nhập này đã được dùng');
      if (ex) {
        if (un === me.username && (d.role !== 'B' || d.active === false)) throw new Error('Không thể tự hạ quyền hoặc khóa chính mình');
        var oldName = ex.name, newName = str(d.name) || ex.name;
        if (newName.length > MAX_LEN.name) throw new Error('Họ tên tối đa ' + MAX_LEN.name + ' ký tự');
        if (newName !== oldName && nameTaken_(us, newName, un)) throw new Error('Họ tên "' + newName + '" đã có người dùng, hãy thêm chữ để phân biệt');
        ex.name = newName; ex.role = d.role; ex.active = d.active === false ? 'false' : 'true';
        if (newName !== oldName) { renameEverywhere_(oldName, newName, cases); cases = loadCases_(); logLogin_(me.username, 'Sửa họ tên tài khoản ' + un, oldName + ' → ' + newName, me.role); }
        if (d.password) { checkNewPass_(d.password); setPass_(ex, d.password); logLogin_(me.username, 'Đặt lại mật khẩu tài khoản ' + un, '', me.role); }
        writeRow_('TaiKhoan', H_USER, ex, ex._row);
        if (d.password || ex.active === 'false') revokeSessions_(un, un === me.username ? d.token : null);
      } else {
        if (!d.password) throw new Error('Tài khoản mới cần mật khẩu');
        checkNewPass_(d.password);
        checkUsername(un);
        if (str(d.name).length > MAX_LEN.name) throw new Error('Họ tên tối đa ' + MAX_LEN.name + ' ký tự');
        if (nameTaken_(us, str(d.name) || un, '')) throw new Error('Họ tên này đã có người dùng, hãy thêm chữ để phân biệt');
        writeRow_('TaiKhoan', H_USER, setPass_({username: un, name: str(d.name) || un, role: d.role, active: 'true'}, d.password));
        logLogin_(me.username, 'Tạo tài khoản ' + un, 'Loại ' + d.role, me.role);
      }
      break;
    case 'updateProfile':
      var all = rows_('TaiKhoan', H_USER), mine = all.filter(function (x) { return x.username === me.username; })[0];
      if (!checkPass_(mine, d.old)) throw new Error('Mật khẩu hiện tại không đúng');
      var nu = str(d.username).toLowerCase() || mine.username, nn = str(d.name) || mine.name, changes = [];
      if (nu !== mine.username) {
        checkUsername(nu);
        if (all.some(function (x) { return x.username.toLowerCase() === nu; })) throw new Error('Tên đăng nhập "' + nu + '" đã có người dùng');
      }
      if (nn !== mine.name && nameTaken_(all, nn, mine.username)) throw new Error('Họ tên "' + nn + '" đã có người dùng, hãy thêm chữ để phân biệt');
      if (d.password) checkNewPass_(d.password);
      if (nn.length > MAX_LEN.name) throw new Error('Họ tên tối đa ' + MAX_LEN.name + ' ký tự');
      var oldU = mine.username, oldN = mine.name;
      if (nu !== oldU) { mine.username = nu; changes.push('tên đăng nhập ' + oldU + ' → ' + nu); }
      if (nn !== oldN) { mine.name = nn; changes.push('họ tên ' + oldN + ' → ' + nn); }
      if (d.password) { setPass_(mine, d.password); changes.push('mật khẩu'); }
      if (!changes.length) throw new Error('Chưa có thay đổi nào');
      writeRow_('TaiKhoan', H_USER, mine, mine._row);
      if (nu !== oldU) moveSessions_(oldU, nu);
      if (d.password) revokeSessions_(nu, d.token);
      if (nn !== oldN) { renameEverywhere_(oldN, nn, cases); cases = loadCases_(); }
      logLogin_(nu, 'Tự sửa tài khoản', 'Đổi ' + changes.join('; '), me.role);
      me = pubUser_(mine); res.user = me;
      break;
    case 'logoutAll':
      onlyB();
      res.revoked = revokeSessions_(null, d.token, users_().filter(function (x) { return x.role === 'C'; }).map(function (x) { return x.username; }));
      logLogin_(me.username, 'Đăng xuất mọi thiết bị', 'Hủy ' + res.revoked + ' phiên', me.role);
      break;
    case 'loginLog':
      if (me.role === 'A') throw new Error('Không có quyền xem nhật ký');
      res.log = rows_('NhatKy', H_LOG).filter(function (x) { return me.role === 'C' || x.role !== 'C'; })
        .slice(-200).reverse().map(function (x) { return {time: x.time, username: x.username, result: x.result, note: x.note, role: x.role}; });
      break;
    case 'upload':
      var cu = findCase(cases, d.id);
      if (!canAttach(me.role, cu)) throw new Error(cu.status === 'DA_TRA' ? 'Hồ sơ đã trả kết quả, không đính kèm thêm được' : 'Bạn không đính kèm được file cho hồ sơ ở trạng thái này');
      var metas = checkFiles(cu, d.files), atU = nowStr_(), fol = caseFolder_(cu), added = [];
      for (var iu = 0; iu < metas.length; iu++) {
        var fi = fol.createFile(Utilities.newBlob(Utilities.base64Decode(String(d.files[iu].data).replace(/\s/g, '')), metas[iu].mime, metas[iu].name));
        added.push({fid: fi.getId(), name: metas[iu].name, mime: metas[iu].mime, size: metas[iu].size, by: me.name, at: atU});
      }
      cu.files = filesOf(cu).concat(added);
      cu.updatedAt = atU;
      cu.log.push({at: atU, by: me.name, text: 'Đính kèm file kết quả: ' + added.map(function (x) { return x.name; }).join(', ')});
      saveCase_(cu); res.case = clean_(cu);
      break;
    case 'delFile':
      var cx = findCase(cases, d.id);
      if (!canAttach(me.role, cx)) throw new Error('Hồ sơ đã trả kết quả hoặc không thuộc bộ phận của bạn, không bỏ được file');
      var keep = [], gone = null;
      filesOf(cx).forEach(function (x) { if (x.fid === str(d.fid) && !gone) gone = x; else keep.push(x); });
      if (!gone) throw new Error('Không tìm thấy file này');
      try { DriveApp.getFileById(gone.fid).setTrashed(true); } catch (e) {}
      var atX = nowStr_();
      cx.files = keep; cx.updatedAt = atX;
      cx.log.push({at: atX, by: me.name, text: 'Bỏ file đính kèm: ' + gone.name});
      saveCase_(cx); res.case = clean_(cx);
      break;
    case 'getFile':
      var cf = findCase(cases, d.id), ent = null;
      if (me.role === 'A' && cf.deleted) throw new Error('Không tìm thấy hồ sơ');
      filesOf(cf).forEach(function (x) { if (x.fid === str(d.fid)) ent = x; });
      if (!ent) throw new Error('Không tìm thấy file này');
      var blob = DriveApp.getFileById(ent.fid).getBlob();
      return {ok: true, file: {fid: ent.fid, name: ent.name, mime: ent.mime, data: Utilities.base64Encode(blob.getBytes())}};
    default: throw new Error('Thao tác không hợp lệ');
  }
  var view = me.role === 'A' ? hideCost : function (x) { return x; };
  if (res.case) res.case = view(res.case);
  if (nhe) return res;   // việc nhẹ: trả đúng thứ app hỏi, không kèm cả danh sách
  // Chỉ gửi những hồ sơ thay đổi kể từ lần tải trước (since), kèm danh sách mã để app tự dọn hồ sơ không còn hiển thị
  var vis = viewCases(cases.map(clean_), me.role), since = Number(d.since) || 0;
  res.ids = vis.map(function (c) { return c.id; });
  res.cases = since ? vis.filter(function (c) { return Number(c.rev || 0) > since; }) : vis;
  res.delta = !!since; res.now = t0 - 120000; // lùi 2 phút: không bỏ sót thay đổi đang ghi dở lúc tải
  res.pres = viewPres(pres.map(cleanPre_), me.role);
  // Thủ tục, lịch nghỉ lễ, chốt chi, tài khoản ít khi đổi: app đã có bản mới nhất thì không gửi lại
  res.mrev = metaRev_();
  if (!(since && str(d.mrev) === res.mrev)) {
    res.types = loadTypes_().map(view);
    res.cal = loadCal_();
    if (me.role !== 'A') res.locks = loadLocks_().map(cleanLock_);
    if (me.role === 'B') res.users = users_().filter(function (x) { return x.role !== 'C'; }).map(pubUser_);
  }
  return res;
}
