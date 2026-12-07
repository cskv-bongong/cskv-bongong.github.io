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

function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function str(v) { return String(v == null ? '' : v).trim(); }
function findCase(cases, id) {
  for (var i = 0; i < cases.length; i++) if (cases[i].id === id) return cases[i];
  throw new Error('Không tìm thấy hồ sơ');
}
function noC(me) { if (me.role === 'C') throw new Error('Tài khoản giám sát chỉ được xem, không xử lý hồ sơ'); }
function canDo(role, act, c) {
  var f = FLOW[act];
  return !!f && !c.deleted && role !== 'C' && f.from.indexOf(c.status) >= 0 && (role === 'B' || f.roles.indexOf(role) >= 0);
}
function coreCreate(cases, me, d, at, today, types) {
  noC(me);
  var code = str(d.code), name = str(d.name), type = str(d.type);
  if (!code || !name || !type) throw new Error('Cần nhập mã hồ sơ, họ tên và thủ tục');
  var ty = null;
  for (var k = 0; k < (types || []).length; k++) if (types[k].name === type) ty = types[k];
  if (!ty) throw new Error('Thủ tục "' + type + '" không có trong danh sách');
  for (var i = 0; i < cases.length; i++) if (str(cases[i].code).toLowerCase() === code.toLowerCase()) throw new Error('Mã hồ sơ ' + code + ' đã tồn tại');
  var c = {id: newId(), code: code, name: name, phone: str(d.phone), type: type, group: ty.group || 'Khác', doneDate: '', fee: Number(ty.fee) || 0, cost: Number(ty.cost) || 0,
    received: str(d.received) || today, due: str(d.due), status: 'CHO_NHAN', result: '',
    createdBy: me.name, assignee: '', note: str(d.note), updatedAt: at,
    log: [{at: at, by: me.name, text: 'Tiếp nhận hồ sơ, chuyển sang bộ phận xử lý'}]};
  cases.unshift(c);
  return c;
}
function coreUpdate(cases, me, d, at) {
  noC(me);
  var c = findCase(cases, d.id);
  if (c.deleted) throw new Error('Hồ sơ đã bị xóa');
  if (c.status === 'DA_TRA' && me.role !== 'B') throw new Error('Hồ sơ đã trả kết quả, không sửa được');
  var code = str(d.code);
  if (!code || !str(d.name)) throw new Error('Cần nhập mã hồ sơ và họ tên');
  for (var i = 0; i < cases.length; i++) if (cases[i] !== c && str(cases[i].code).toLowerCase() === code.toLowerCase()) throw new Error('Mã hồ sơ ' + code + ' đã tồn tại');
  c.code = code; c.name = str(d.name); c.phone = str(d.phone);
  c.received = str(d.received) || c.received; c.due = str(d.due); c.note = str(d.note);
  c.updatedAt = at;
  c.log.push({at: at, by: me.name, text: 'Sửa thông tin hồ sơ'});
  return c;
}
function coreAct(cases, me, d, at) {
  noC(me);
  var c = findCase(cases, d.id);
  if (c.deleted) throw new Error('Hồ sơ đã bị xóa');
  if (d.act === 'ghichu') {
    if (!str(d.note)) throw new Error('Chưa nhập nội dung ghi chú');
    c.log.push({at: at, by: me.name, text: 'Ghi chú: ' + str(d.note)});
    c.updatedAt = at;
    return c;
  }
  if (!canDo(me.role, d.act, c)) throw new Error('Không thực hiện được thao tác này ở trạng thái hiện tại (có thể người khác vừa cập nhật). Hãy tải lại.');
  var f = FLOW[d.act];
  if (f.needNote && !str(d.note)) throw new Error(d.act === 'bosung' ? 'Bắt buộc ghi lý do yêu cầu bổ sung' : 'Cần ghi rõ lý do / nội dung');
  c.status = f.to;
  if (f.result) c.result = f.result;
  if (f.to === 'DA_TRA') c.doneDate = atToDate(at);
  if (d.act === 'nhan') c.assignee = me.name;
  c.updatedAt = at;
  c.log.push({at: at, by: me.name, text: f.log + (str(d.note) ? ': ' + str(d.note) : '')});
  return c;
}
function coreDelete(cases, me, d, at) {
  if (me.role !== 'B') throw new Error('Chỉ tài khoản quản trị được xóa hồ sơ');
  var c = findCase(cases, d.id);
  if (c.deleted) throw new Error('Hồ sơ này đã bị xóa trước đó');
  if (!str(d.note)) throw new Error('Bắt buộc ghi lý do xóa hồ sơ');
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
  c.log.push({at: at, by: me.name, text: 'Khôi phục hồ sơ' + (str(d.note) ? ': ' + str(d.note) : '')});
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
// ===== HẾT LÕI =====


var H_CASE = ['id','code','name','phone','type','received','due','status','result','createdBy','assignee','note','updatedAt','log','group','doneDate','fee','cost','deleted','deletedBy','deletedAt','deleteReason','rev'];
var H_USER = ['username','name','role','salt','hash','active'];
var H_TYPE = ['name','days','group','fee','cost'];
var H_LOG = ['time','username','result','note','role'];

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
function cacheClear_() { try { CacheService.getScriptCache().removeAll(['users', 'types']); } catch (e) {} }
function users_() { var u = cacheGet_('users'); if (!u) { u = rows_('TaiKhoan', H_USER); cachePut_('users', u); } return u; }
function writeRow_(name, headers, obj, row) {
  if (name === 'TaiKhoan' || name === 'ThuTuc') cacheClear_();
  var s = sheet_(name, headers);
  var vals = [headers.map(function (h) { var x = obj[h]; return x == null ? '' : (typeof x === 'object' ? JSON.stringify(x) : String(x)); })];
  if (row) s.getRange(row, 1, 1, headers.length).setValues(vals);
  else { var r = s.getLastRow() + 1; s.getRange(r, 1, 1, headers.length).setNumberFormat('@').setValues(vals); }
}
function nowStr_() { return Utilities.formatDate(new Date(), TZ, 'HH:mm dd/MM/yyyy'); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function hash_(salt, pass) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pass, Utilities.Charset.UTF_8));
}
function loadCases_() {
  return rows_('HoSo', H_CASE).map(function (c) {
    try { c.log = JSON.parse(c.log || '[]'); } catch (e) { c.log = []; }
    return c;
  });
}
function saveCase_(c) { c.rev = Date.now(); writeRow_('HoSo', H_CASE, c, c._row); }
function loadTypes_() {
  var c = cacheGet_('types'); if (c) return c;
  c = rows_('ThuTuc', H_TYPE).map(function (t) { return {group: t.group || 'Khác', name: t.name, days: Number(t.days) || 0, fee: Number(t.fee) || 0, cost: Number(t.cost) || 0}; });
  cachePut_('types', c); return c;
}
function writeTypes_(list) {
  var ts = sheet_('ThuTuc', H_TYPE);
  cacheClear_();
  if (ts.getLastRow() > 1) ts.deleteRows(2, ts.getLastRow() - 1);
  list.forEach(function (t) { if (str(t.name)) writeRow_('ThuTuc', H_TYPE, {name: str(t.name), days: Number(t.days) || 0, group: str(t.group) || 'Khác', fee: Math.max(0, Number(t.fee) || 0), cost: Math.max(0, Number(t.cost) || 0)}); });
}
function pubUser_(u) { return {username: u.username, name: u.name, role: u.role, active: u.active !== 'false'}; }
function clean_(c) { var o = {}; H_CASE.forEach(function (h) { o[h] = c[h]; }); return o; }

/** Chạy 1 lần để tạo các trang tính và tài khoản quản trị */
function caiDat() {
  sheet_('HoSo', H_CASE);
  var types = rows_('ThuTuc', H_TYPE);
  // Chưa có thủ tục, hoặc danh sách cũ chưa chia nhóm → nạp danh sách mẫu theo nhóm
  if (!types.length || !types.some(function (t) { return t.group; })) writeTypes_(DEFAULT_TYPES);
  var users = rows_('TaiKhoan', H_USER);
  if (!users.some(function (u) { return u.role === 'B'; })) {
    if (!MAT_KHAU_QUAN_TRI) throw new Error('Chưa có tài khoản quản trị: hãy điền MAT_KHAU_QUAN_TRI rồi chạy lại caiDat');
    var salt = Utilities.getUuid();
    writeRow_('TaiKhoan', H_USER, {username: TEN_QUAN_TRI, name: 'Quản trị', role: 'B', salt: salt, hash: hash_(salt, MAT_KHAU_QUAN_TRI), active: 'true'});
  }
  var sh = book_().getSheetByName('Sheet1') || book_().getSheetByName('Trang tính1');
  if (sh && sh.getLastRow() === 0 && book_().getSheets().length > 1) book_().deleteSheet(sh);
  Logger.log('Đã cài đặt xong. Đăng nhập bằng: ' + TEN_QUAN_TRI);
}

/** Tạo tài khoản giám sát, hoặc đặt lại mật khẩu khi quên. Chạy xong nhớ xóa MAT_KHAU_GIAM_SAT */
function datMatKhauGiamSat() {
  if (String(MAT_KHAU_GIAM_SAT).length < 8) throw new Error('Gõ mật khẩu (ít nhất 8 ký tự) vào MAT_KHAU_GIAM_SAT rồi chạy lại');
  var salt = Utilities.getUuid(), hash = hash_(salt, MAT_KHAU_GIAM_SAT);
  var ex = rows_('TaiKhoan', H_USER).filter(function (u) { return u.role === 'C'; })[0];
  if (ex) { ex.salt = salt; ex.hash = hash; ex.active = 'true'; writeRow_('TaiKhoan', H_USER, ex, ex._row); revokeSessions_(ex.username); }
  else writeRow_('TaiKhoan', H_USER, {username: TEN_GIAM_SAT, name: 'Giám sát', role: 'C', salt: salt, hash: hash, active: 'true'});
  logLogin_(ex ? ex.username : TEN_GIAM_SAT, ex ? 'Đặt lại mật khẩu giám sát' : 'Tạo tài khoản giám sát', 'Chạy từ Apps Script', 'C');
  Logger.log('Xong. Giờ hãy XÓA mật khẩu trong MAT_KHAU_GIAM_SAT và bấm Lưu.');
}

function doGet(e) {
  if (e && e.parameter && e.parameter.ping) return out_({ok: true, msg: 'Máy chủ quản lý hồ sơ đang hoạt động'});
  return HtmlService.createHtmlOutput('<div style="font:16px sans-serif;padding:32px;text-align:center">'
    + '<h2>Ứng dụng Quản lý hồ sơ đã chuyển địa chỉ</h2><p><a target="_top" style="display:inline-block;padding:12px 20px;background:#00463c;color:#fff;border-radius:10px;text-decoration:none" href="' + APP_URL + '">Mở ' + APP_URL.replace('https://', '') + '</a></p></div>')
    .setTitle('Quản lý hồ sơ').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var d = JSON.parse(e.postData.contents);
    // Chỉ khóa khi ghi dữ liệu; xem danh sách, nhật ký, lưu trữ thì không phải chờ nhau
    if (['list', 'loginLog', 'archive'].indexOf(d.action) < 0) lock.waitLock(20000);
    return out_(handle_(d));
  } catch (err) {
    return out_({ok: false, error: String(err && err.message || err), auth: !!(err && err.auth)});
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
    if (k.indexOf('t_') !== 0) return;
    var s = {}; try { s = JSON.parse(all[k]); } catch (e) {}
    if (!s.exp || s.exp < Date.now()) p.deleteProperty(k);
  });
}
function login_(d) {
  var un = str(d.username), key = 'f_' + un.toLowerCase(), p = props_();
  var f = {}; try { f = JSON.parse(p.getProperty(key) || '{}'); } catch (e) {}
  if (f.until && f.until > Date.now()) {
    var m = Math.ceil((f.until - Date.now()) / 60000);
    logLogin_(un, 'Bị chặn', 'Đang khóa do nhập sai nhiều lần', '');
    throw new Error('Tài khoản đang tạm khóa do nhập sai mật khẩu nhiều lần. Thử lại sau ' + m + ' phút.');
  }
  var u = users_().filter(function (x) { return x.username === un; })[0];
  var ur = u ? u.role : '';
  if (!u || u.active === 'false' || hash_(u.salt, String(d.password || '')) !== u.hash) {
    var n = (f.n || 0) + 1;
    if (n >= MAX_SAI) {
      p.setProperty(key, JSON.stringify({n: 0, until: Date.now() + KHOA_PHUT * 60000}));
      logLogin_(un, 'Sai mật khẩu', 'Khóa ' + KHOA_PHUT + ' phút', ur);
      throw new Error('Nhập sai ' + MAX_SAI + ' lần. Tài khoản bị tạm khóa ' + KHOA_PHUT + ' phút.');
    }
    p.setProperty(key, JSON.stringify({n: n}));
    logLogin_(un, 'Sai mật khẩu', 'Lần ' + n + '/' + MAX_SAI, ur);
    throw new Error('Sai tên đăng nhập hoặc mật khẩu (còn ' + (MAX_SAI - n) + ' lần thử)');
  }
  p.deleteProperty(key);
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
    p.setProperty('lastArchive', td);
    var cutoff = Utilities.formatDate(new Date(Date.now() - LUU_TRU_NGAY * 864e5), TZ, 'yyyy-MM-dd');
    var fresh = loadCases_(), old = fresh.filter(function (c) { return c.status === 'DA_TRA' && c.doneDate && c.doneDate < cutoff; });
    if (!old.length) return fresh;
    old.forEach(function (c) { writeRow_('LuuTru', H_CASE, c); });
    var sh = sheet_('HoSo', H_CASE);
    old.map(function (c) { return c._row; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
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
  var cases = loadCases_();
  var res = {ok: true}, changed = null;

  switch (d.action) {
    case 'list': cases = archiveIfDue_(cases); break;
    case 'archive':
      var qq = str(d.q).toLowerCase();
      if (qq.length < 2) throw new Error('Nhập ít nhất 2 ký tự để tìm trong lưu trữ');
      var arc = rows_('LuuTru', H_CASE).filter(function (c) { return [c.code, c.name, c.phone].join(' ').toLowerCase().indexOf(qq) >= 0; }).slice(-50);
      arc.forEach(function (c) { try { c.log = JSON.parse(c.log || '[]'); } catch (e) { c.log = []; } });
      res.archive = viewCases(arc.map(clean_), me.role);
      break;
    case 'create':
      changed = coreCreate(cases, me, d, nowStr_(), today_(), loadTypes_());
      changed.rev = Date.now();
      writeRow_('HoSo', H_CASE, changed);
      res.case = clean_(changed);
      break;
    case 'update':
      changed = coreUpdate(cases, me, d, nowStr_()); saveCase_(changed); res.case = clean_(changed); break;
    case 'act':
      changed = coreAct(cases, me, d, nowStr_()); saveCase_(changed); res.case = clean_(changed); break;
    case 'delete':
      changed = coreDelete(cases, me, d, nowStr_()); saveCase_(changed); res.case = clean_(changed);
      logLogin_(me.username, 'Xóa hồ sơ', changed.code + ' – ' + changed.name + ' | Lý do: ' + changed.deleteReason, me.role);
      break;
    case 'restore':
      changed = coreRestore(cases, me, d, nowStr_()); saveCase_(changed); res.case = clean_(changed);
      logLogin_(me.username, 'Khôi phục hồ sơ', changed.code + ' – ' + changed.name + (str(d.note) ? ' | ' + str(d.note) : ''), me.role);
      break;
    case 'saveTypes':
      onlyB();
      if (!(d.types || []).some(function (t) { return str(t.name); })) throw new Error('Cần ít nhất 1 thủ tục');
      writeTypes_(d.types);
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
        if (newName !== oldName && nameTaken_(us, newName, un)) throw new Error('Họ tên "' + newName + '" đã có người dùng, hãy thêm chữ để phân biệt');
        ex.name = newName; ex.role = d.role; ex.active = d.active === false ? 'false' : 'true';
        if (newName !== oldName) { renameEverywhere_(oldName, newName, cases); cases = loadCases_(); logLogin_(me.username, 'Sửa họ tên tài khoản ' + un, oldName + ' → ' + newName, me.role); }
        if (d.password) logLogin_(me.username, 'Đặt lại mật khẩu tài khoản ' + un, '', me.role);
        if (d.password) { ex.salt = Utilities.getUuid(); ex.hash = hash_(ex.salt, String(d.password)); }
        writeRow_('TaiKhoan', H_USER, ex, ex._row);
        if (d.password || ex.active === 'false') revokeSessions_(un, un === me.username ? d.token : null);
      } else {
        if (!d.password) throw new Error('Tài khoản mới cần mật khẩu');
        checkUsername(un);
        if (nameTaken_(us, str(d.name) || un, '')) throw new Error('Họ tên này đã có người dùng, hãy thêm chữ để phân biệt');
        var salt = Utilities.getUuid();
        writeRow_('TaiKhoan', H_USER, {username: un, name: str(d.name) || un, role: d.role, salt: salt, hash: hash_(salt, String(d.password)), active: 'true'});
      }
      break;
    case 'changePass':
      var mu = rows_('TaiKhoan', H_USER).filter(function (x) { return x.username === me.username; })[0];
      if (hash_(mu.salt, String(d.old || '')) !== mu.hash) throw new Error('Mật khẩu cũ không đúng');
      if (String(d.password || '').length < 4) throw new Error('Mật khẩu mới cần ít nhất 4 ký tự');
      mu.salt = Utilities.getUuid(); mu.hash = hash_(mu.salt, String(d.password));
      writeRow_('TaiKhoan', H_USER, mu, mu._row);
      revokeSessions_(me.username, d.token);
      break;
    case 'updateProfile':
      var all = rows_('TaiKhoan', H_USER), mine = all.filter(function (x) { return x.username === me.username; })[0];
      if (hash_(mine.salt, String(d.old || '')) !== mine.hash) throw new Error('Mật khẩu hiện tại không đúng');
      var nu = str(d.username).toLowerCase() || mine.username, nn = str(d.name) || mine.name, changes = [];
      if (nu !== mine.username) {
        checkUsername(nu);
        if (all.some(function (x) { return x.username.toLowerCase() === nu; })) throw new Error('Tên đăng nhập "' + nu + '" đã có người dùng');
      }
      if (nn !== mine.name && nameTaken_(all, nn, mine.username)) throw new Error('Họ tên "' + nn + '" đã có người dùng, hãy thêm chữ để phân biệt');
      if (d.password && String(d.password).length < 4) throw new Error('Mật khẩu mới cần ít nhất 4 ký tự');
      var oldU = mine.username, oldN = mine.name;
      if (nu !== oldU) { mine.username = nu; changes.push('tên đăng nhập ' + oldU + ' → ' + nu); }
      if (nn !== oldN) { mine.name = nn; changes.push('họ tên ' + oldN + ' → ' + nn); }
      if (d.password) { mine.salt = Utilities.getUuid(); mine.hash = hash_(mine.salt, String(d.password)); changes.push('mật khẩu'); }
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
    default: throw new Error('Thao tác không hợp lệ');
  }
  var view = me.role === 'A' ? hideCost : function (x) { return x; };
  // Chỉ gửi những hồ sơ thay đổi kể từ lần tải trước (since), kèm danh sách mã để app tự dọn hồ sơ không còn hiển thị
  var vis = viewCases(cases.map(clean_), me.role), since = Number(d.since) || 0;
  res.ids = vis.map(function (c) { return c.id; });
  res.cases = since ? vis.filter(function (c) { return Number(c.rev || 0) > since; }) : vis;
  res.delta = !!since; res.now = t0;
  res.types = loadTypes_().map(view);
  if (res.case) res.case = view(res.case);
  if (me.role === 'B') res.users = users_().filter(function (x) { return x.role !== 'C'; }).map(pubUser_);
  return res;
}
