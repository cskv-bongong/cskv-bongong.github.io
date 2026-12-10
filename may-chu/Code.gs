/**
 * TRA CỨU CÔNG DÂN – BACKEND (Google Apps Script)
 * Gắn vào Google Sheet riêng tư chứa danh sách công dân.
 * Giao diện web (index.html) đặt trên GitHub Pages gọi tới đây.
 *
 * QUY TRÌNH (HẬU KIỂM)
 *   Cán bộ bấm "Báo đã tích hợp" (ảnh minh chứng không bắt buộc) → tính ĐÃ TÍCH HỢP ngay.
 *   Người kiểm tra xem lại khi cần:
 *     - Hợp lệ     → ghi "đã kiểm tra"
 *     - Có vấn đề  → ghi lý do, hồ sơ quay về CHƯA tích hợp.
 *   - Một ảnh không được dùng cho 2 công dân (phát hiện ảnh trùng).
 *   - Người kiểm tra không tự xác nhận hồ sơ do chính mình báo (trừ admin).
 *   - Mọi thao tác ghi vào trang NhatKy.
 *
 * Trang tính:
 *  - CongDan : danh sách công dân (dòng 1 là tiêu đề, dán từ Excel vào)
 *              Cột: Họ và tên | Ngày sinh | Thôn/làng | Số hộ
 *              "Số hộ" chỉ dùng để nhóm người cùng nhà, KHÔNG BAO GIỜ gửi ra web.
 *  - TaiKhoan: Tên đăng nhập | Mật khẩu | Họ tên | Quyền (admin / kiemtra / canbo) | Trạng thái
 *  - NhatKy  : tự tạo
 *
 * Script Properties (không bắt buộc):
 *  - GEMINI_API_KEY : nếu có, ảnh được Gemini tự tóm tắt khi tải lên
 *  - GEMINI_MODEL   : tên mô hình, mặc định gemini-2.5-flash
 */

const SHEET_CD = 'CongDan';
// Trang dữ liệu của lượt xử lý hiện tại (theo cột "Trang dữ liệu" của tài khoản; trống = CongDan)
let TRANG = SHEET_CD;
const SHEET_TK = 'TaiKhoan';
const SHEET_LOG = 'NhatKy';
const PAGE_SIZE = 50;
const TZ = 'Asia/Ho_Chi_Minh';
const PHIEN_GIAY = 6 * 60 * 60; // phiên đăng nhập 6 giờ
const GIOI_HAN_TIM = 30;         // cán bộ: tối đa 30 lượt tìm / 10 phút

const TT = { DA: 'Đã tích hợp', VANDE: 'Có vấn đề' };

// Cột hệ thống tự thêm vào cuối trang CongDan nếu chưa có
const COT_THEM = {
  tichHop: 'Trạng thái ASXH',
  nguoiBao: 'Người báo',
  nguoiDuyet: 'Người kiểm tra',
  ngayDuyet: 'Ngày kiểm tra',
  lyDo: 'Vấn đề phát hiện',
  ngayCapNhat: 'Ngày cập nhật',
  canBo: 'Cán bộ cập nhật',
  anh: 'Ảnh',
  maAnh: 'Mã ảnh (hệ thống)',
  tomTat: 'Tóm tắt ảnh',
  daVanDong: 'Đã vận động',
  ghiChu: 'Ghi chú',
  raSoatSdt: 'Rà soát SĐT'
};

// Nhận diện cột theo tên tiêu đề (đã bỏ dấu, viết thường)
const KHOA_COT = {
  hoTen: ['ho va ten', 'ho ten', 'hoten', 'ten cong dan', 'ho va ten cong dan'],
  soDinhDanh: ['so dinh danh', 'so dinh danh ca nhan', 'so cccd', 'cccd', 'so can cuoc', 'can cuoc', 'so cmnd', 'cmnd', 'cccd/cmnd'],
  ngaySinh: ['ngay sinh', 'nam sinh', 'ntns', 'ngay thang nam sinh', 'ngay, thang, nam sinh', 'ngay/thang/nam sinh'],
  thon: ['thon', 'lang', 'thon/lang', 'thon lang', 'thon, lang', 'dia ban'],
  danToc: ['dan toc'],
  gioiTinh: ['gioi tinh'],
  sdt: ['so dien thoai', 'dien thoai', 'sdt', 'so dt'],
  soHo: ['so ho', 'ma ho', 'so ho khau', 'ma ho gia dinh', 'so ho gia dinh', 'ma so ho'],
  tichHop: ['trang thai asxh', 'da tich hop asxh', 'tich hop asxh', 'da tich hop', 'tinh trang tich hop'],
  nguoiBao: ['nguoi bao', 'nguoi gui duyet'],
  nguoiDuyet: ['nguoi kiem tra', 'nguoi duyet'],
  ngayDuyet: ['ngay kiem tra', 'ngay duyet'],
  lyDo: ['van de phat hien', 'ly do tu choi'],
  ngayCapNhat: ['ngay cap nhat'],
  canBo: ['can bo cap nhat'],
  anh: ['anh'],
  maAnh: ['ma anh (he thong)'],
  tomTat: ['tom tat anh'],
  daVanDong: ['da van dong'],
  ghiChu: ['ghi chu'],
  raSoatSdt: ['ra soat sdt']
};
const KHOA_GAN_DUNG = {
  hoTen: ['ho va ten', 'ho ten'],
  soDinhDanh: ['dinh danh', 'cccd', 'can cuoc', 'cmnd'],
  ngaySinh: ['ngay sinh', 'nam sinh', 'ntns'],
  thon: ['thon', 'lang'],
  danToc: ['dan toc'],
  gioiTinh: ['gioi tinh'],
  sdt: ['dien thoai', 'sdt'],
  soHo: ['so ho', 'ma ho']
};

/* ===================== TIỆN ÍCH ===================== */

const BANG_DAU = (function () {
  const m = {
    a: 'àáạảãâầấậẩẫăằắặẳẵ', e: 'èéẹẻẽêềếệểễ', i: 'ìíịỉĩ',
    o: 'òóọỏõôồốộổỗơờớợởỡ', u: 'ùúụủũưừứựửữ', y: 'ỳýỵỷỹ', d: 'đ'
  };
  const out = {};
  Object.keys(m).forEach(function (k) { m[k].split('').forEach(function (c) { out[c] = k; }); });
  return out;
})();

function norm(s) {
  s = String(s == null ? '' : s).toLowerCase();
  let r = '';
  for (let i = 0; i < s.length; i++) { const c = s[i]; r += BANG_DAU[c] || c; }
  return r.replace(/\s+/g, ' ').trim();
}

function fmt(v, coGio) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, coGio ? 'dd/MM/yyyy HH:mm' : 'dd/MM/yyyy');
  return String(v == null ? '' : v).trim();
}

function ss() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

// 'chua' | 'da' | 'vande'
// Lưu ý: ô ghi "Đã tích hợp"/"x"/"có" có sẵn từ Excel được coi là ĐÃ TÍCH HỢP.
function trangThai(v) {
  if (v === true || v === 1) return 'da';
  const n = norm(v);
  if (!n) return 'chua';
  if (n.indexOf('co van de') === 0 || n.indexOf('tu choi') === 0) return 'vande';
  if (n.indexOf('chua') === 0 || n === 'khong' || n === 'false' || n === '0') return 'chua';
  if (n.indexOf('da') === 0 || ['x', 'co', 'roi', 'true', '1', 'ok'].indexOf(n) >= 0) return 'da';
  return 'chua';
}

function loaiDanToc(v) {
  const n = norm(v).replace(/[\s'-]/g, '');
  if (!n) return 'khac';
  if (n.indexOf('giarai') >= 0 || n.indexOf('jrai') >= 0 || n.indexOf('jarai') >= 0) return 'giarai';
  if (n.indexOf('kinh') >= 0) return 'kinh';
  return 'khac';
}

function laNguoiDuyet(user) { return user.role === 'admin' || user.role === 'kiemtra'; }

/* ===================== DỮ LIỆU ===================== */

function dinhCot(header) {
  const map = {};
  const n = header.map(norm);
  const daDung = function (c) { return Object.keys(map).some(function (k) { return map[k] === c; }); };
  Object.keys(KHOA_COT).forEach(function (f) {
    for (let c = 0; c < n.length; c++) {
      if (KHOA_COT[f].indexOf(n[c]) >= 0 && !daDung(c)) { map[f] = c; break; }
    }
  });
  Object.keys(KHOA_GAN_DUNG).forEach(function (f) {
    if (map[f] != null) return;
    for (let c = 0; c < n.length; c++) {
      if (daDung(c) || !n[c]) continue;
      if (KHOA_GAN_DUNG[f].some(function (k) { return n[c].indexOf(k) >= 0; })) { map[f] = c; break; }
    }
  });
  return map;
}

// chiDoc = true: được phép lấy từ bộ nhớ đệm (chỉ dùng cho thao tác đọc)
function docDuLieu(chiDoc) {
  if (chiDoc) { const c = docCacheDL(); if (c) return c; }
  const sh = ss().getSheetByName(TRANG);
  if (!sh) throw new Error('Chưa có trang tính "' + TRANG + '".');
  let values = sh.getDataRange().getValues();
  let map = dinhCot(values[0] || []);
  const thieu = Object.keys(COT_THEM).filter(function (f) { return map[f] == null; });
  if (thieu.length) {
    const lastCol = Math.max(sh.getLastColumn(), 1);
    sh.getRange(1, lastCol + 1, 1, thieu.length).setValues([thieu.map(function (f) { return COT_THEM[f]; })])
      .setFontWeight('bold').setBackground('#d9ead3');
    SpreadsheetApp.flush();
    values = sh.getDataRange().getValues();
    map = dinhCot(values[0]);
  }
  if (map.hoTen == null && map.soDinhDanh == null) {
    throw new Error('Không tìm thấy cột "Họ và tên" hoặc "Số định danh" ở dòng 1 trang CongDan.');
  }
  if (chiDoc) ghiCacheDL(values);
  return { sh: sh, values: values, map: map };
}

/* ---- Bộ nhớ đệm dữ liệu (giảm số lần đọc Sheet) ---- */
function khoaDL() { return 'cd_v2_' + TRANG; }
function ghiCacheDL(values) {
  try {
    const str = JSON.stringify(values, function (k, v) { const o = this[k]; return o instanceof Date ? { $d: o.getTime() } : v; });
    const phan = {}, n = Math.ceil(str.length / 30000);
    for (let i = 0; i < n; i++) phan[khoaDL() + '_' + i] = str.slice(i * 30000, (i + 1) * 30000);
    phan[khoaDL() + '_n'] = String(n);
    CacheService.getScriptCache().putAll(phan, 600);
  } catch (e) { /* dữ liệu quá lớn thì bỏ qua bộ nhớ đệm */ }
}
function docCacheDL() {
  try {
    const c = CacheService.getScriptCache();
    const n = Number(c.get(khoaDL() + '_n') || 0);
    if (!n) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(khoaDL() + '_' + i);
    const got = c.getAll(keys);
    let str = '';
    for (let i = 0; i < n; i++) { if (got[keys[i]] == null) return null; str += got[keys[i]]; }
    const values = JSON.parse(str, function (k, v) { return (v && typeof v === 'object' && v.$d !== undefined) ? new Date(v.$d) : v; });
    return { sh: null, values: values, map: dinhCot(values[0]) };
  } catch (e) { return null; }
}
function xoaCacheDL() { try { CacheService.getScriptCache().remove(khoaDL() + '_n'); } catch (e) { } }
// Khi admin sửa tay trên Sheet thì xóa bộ nhớ đệm
function onEdit(e) {
  try { TRANG = e.range.getSheet().getName(); } catch (x) { }
  xoaCacheDL();
}

function g(r, map, f) { return map[f] == null ? '' : r[map[f]]; }
// Khóa nhận diện một dòng (không dùng Số hộ để không lộ ra web)
function khoaDong(r, map) { return fmt(g(r, map, 'soDinhDanh')) || (fmt(g(r, map, 'hoTen')) + '|' + fmt(g(r, map, 'ngaySinh'))); }
function soHo(r, map) { return fmt(g(r, map, 'soHo')); }
// Đếm thành viên và số đã tích hợp theo từng hộ
function demTheoHo(values, map) {
  const nhom = {};
  if (map.soHo == null) return nhom;
  for (let i = 1; i < values.length; i++) {
    const h = soHo(values[i], map);
    if (!h) continue;
    const x = nhom[h] || (nhom[h] = { n: 0, da: 0, vd: '' });
    x.n++;
    if (trangThai(g(values[i], map, 'tichHop')) === 'da') x.da++;
    const vd = fmt(g(values[i], map, 'daVanDong'));
    if (vd && !x.vd) x.vd = vd;
  }
  return nhom;
}
// Chặn chèn công thức: chữ bắt đầu bằng = + - @ được thêm dấu ' để Sheets coi là văn bản
function anToan(v) { return (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v; }
function dat(sh, row, map, f, v) { sh.getRange(row, map[f] + 1).setValue(anToan(v)); }

function dongAnh(cell) { return String(cell || '').split('\n').map(function (s) { return s.trim(); }).filter(String); }
function idTuLink(s) { const m = String(s).match(/\/d\/([\w-]{20,})/) || String(s).match(/id=([\w-]{20,})/); return m ? m[1] : ''; }
// Mỗi dòng mã ảnh: md5|thời điểm (ms)|người tải
function dongMa(cell) {
  return dongAnh(cell).map(function (s) { const p = s.split('|'); return { ma: p[0], luc: Number(p[1]) || 0, nguoi: p[2] || '' }; });
}

function toItem(r, row, map, nhom) {
  const h = nhom ? nhom[soHo(r, map)] : null;
  return {
    hoN: h ? h.n : 0,
    hoDa: h ? h.da : 0,
    hoVanDong: h ? h.vd : '',
    row: row,
    hoTen: fmt(g(r, map, 'hoTen')),
    soDinhDanh: fmt(g(r, map, 'soDinhDanh')),
    ngaySinh: fmt(g(r, map, 'ngaySinh')),
    gioiTinh: fmt(g(r, map, 'gioiTinh')),
    thon: fmt(g(r, map, 'thon')),
    danToc: fmt(g(r, map, 'danToc')),
    sdt: fmt(g(r, map, 'sdt')),
    trangThai: trangThai(g(r, map, 'tichHop')),
    nguoiBao: fmt(g(r, map, 'nguoiBao')),
    nguoiDuyet: fmt(g(r, map, 'nguoiDuyet')),
    ngayDuyet: fmt(g(r, map, 'ngayDuyet'), true),
    lyDo: fmt(g(r, map, 'lyDo')),
    ngayCapNhat: fmt(g(r, map, 'ngayCapNhat'), true),
    canBo: fmt(g(r, map, 'canBo')),
    soAnh: dongAnh(g(r, map, 'anh')).length,
    tomTat: fmt(g(r, map, 'tomTat')),
    ghiChu: fmt(g(r, map, 'ghiChu')),
    raSoatSdt: fmt(g(r, map, 'raSoatSdt'))
  };
}

function xacMinhDong(values, map, p) {
  const row = Number(p.row);
  if (!row || row < 2 || row > values.length) throw new Error('Không tìm thấy công dân. Hãy tìm lại.');
  const r = values[row - 1];
  if (String(p.key || '') !== khoaDong(r, map)) throw new Error('Danh sách vừa thay đổi. Hãy bấm tìm lại rồi thao tác.');
  return row;
}

function docLaiItem(sh, row, map) {
  SpreadsheetApp.flush();
  const values = sh.getDataRange().getValues();
  return toItem(values[row - 1], row, map, demTheoHo(values, map));
}

// Nhật ký ghi theo lô: gom vào bộ nhớ đệm, đủ 15 dòng hoặc quá 5 phút thì ghi xuống Sheet
function ghiNhatKy(user, hanhDong, ten, chiTiet) {
  const dong = [Date.now(), user.name + ' (' + user.u + ')' + (TRANG !== SHEET_CD ? ' · ' + TRANG : ''), hanhDong, ten || '', chiTiet || ''];
  try {
    const lock = LockService.getDocumentLock();
    if (!lock || !lock.tryLock(3000)) { ghiLogNgay([dong]); return; }
    try {
      const c = CacheService.getScriptCache();
      const ds = JSON.parse(c.get('log_q') || '[]');
      ds.push(dong);
      if (ds.length >= 15 || Date.now() - ds[0][0] > 5 * 60 * 1000) { ghiLogNgay(ds); c.remove('log_q'); }
      else c.put('log_q', JSON.stringify(ds), 21600);
    } finally { lock.releaseLock(); }
  } catch (e) {
    try { ghiLogNgay([dong]); } catch (e2) { /* không chặn thao tác chính */ }
  }
}
function ghiLogNgay(ds) {
  const s = ss();
  let sh = s.getSheetByName(SHEET_LOG);
  if (!sh) {
    sh = s.insertSheet(SHEET_LOG);
    sh.appendRow(['Thời gian', 'Cán bộ', 'Hành động', 'Công dân', 'Chi tiết']);
    sh.setFrozenRows(1);
  }
  const rows = ds.map(function (d) { return [new Date(d[0])].concat(d.slice(1).map(anToan)); });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 5).setValues(rows);
}
// Chạy tay nếu muốn ghi ngay các dòng nhật ký đang chờ
function ghiNhatKyDangCho() {
  const c = CacheService.getScriptCache();
  const ds = JSON.parse(c.get('log_q') || '[]');
  if (ds.length) { ghiLogNgay(ds); c.remove('log_q'); }
}

function dungKhoa(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); xoaCacheDL(); }
}

/* ===================== ĐĂNG NHẬP ===================== */

// Mật khẩu lưu dạng băm một chiều: sha256$muoi$maBam
function bamMatKhau(p, muoi) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, muoi + '|' + String(p), Utilities.Charset.UTF_8);
  return 'sha256$' + muoi + '$' + b.map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join('');
}
function kiemMatKhau(luu, p) {
  luu = String(luu);
  if (luu.indexOf('sha256$') === 0) return bamMatKhau(p, luu.split('$')[1]) === luu;
  return luu !== '' && luu === String(p); // mật khẩu cũ chưa băm
}
function muoiMoi() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }

function login(u, p) {
  u = String(u || '').trim().toLowerCase();
  if (!u || !p) throw new Error('Nhập tên đăng nhập và mật khẩu.');
  const cache = CacheService.getScriptCache();
  const failKey = 'fail_' + u;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= 5) {
    ghiNhatKy({ name: '—', u: u }, 'ĐĂNG NHẬP BỊ CHẶN', '', 'Đang bị khóa 10 phút do sai quá 5 lần');
    throw new Error('Sai quá 5 lần. Vui lòng thử lại sau 10 phút.');
  }
  const sh = ss().getSheetByName(SHEET_TK);
  if (!sh) throw new Error('Chưa có trang tính TaiKhoan. Hãy chạy hàm caiDat().');
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (String(r[0]).trim().toLowerCase() === u && kiemMatKhau(r[1], p)) {
      if (norm(r[4]).indexOf('khoa') === 0) {
        ghiNhatKy({ name: String(r[2] || u), u: u }, 'ĐĂNG NHẬP BỊ CHẶN', '', 'Tài khoản đã bị khóa');
        throw new Error('Tài khoản đã bị khóa.');
      }
      // Mật khẩu còn dạng chữ thường -> băm ngay
      if (String(r[1]).indexOf('sha256$') !== 0) sh.getRange(i + 1, 2).setValue(bamMatKhau(p, muoiMoi()));
      const q = norm(r[3]);
      const role = q === 'admin' ? 'admin' : (q.indexOf('kiem tra') >= 0 || q.indexOf('kiemtra') >= 0 || q.indexOf('duyet') >= 0 ? 'kiemtra' : 'canbo');
      // Cột F "Trang dữ liệu": trống = CongDan; "*" = quản lý tất cả các trang dữ liệu
      const user = { u: u, name: String(r[2] || u), role: role, trang: String(r[5] || '').trim() || SHEET_CD };
      if (user.trang !== '*' && !ss().getSheetByName(user.trang)) throw new Error('Tài khoản gắn với trang dữ liệu "' + user.trang + '" nhưng trang này không tồn tại.');
      const token = Utilities.getUuid();
      cache.put('tk_' + token, JSON.stringify(user), PHIEN_GIAY);
      cache.remove(failKey);
      ghiNhatKy(user, 'Đăng nhập', '', 'Thành công');
      const kq = { token: token, name: user.name, role: user.role, trang: user.trang };
      if (user.trang === '*') kq.dsTrang = dsTrangDuLieu();
      return kq;
    }
  }
  cache.put(failKey, String(fails + 1), 600);
  ghiNhatKy({ name: '—', u: u }, 'ĐĂNG NHẬP SAI', '', 'Sai lần ' + (fails + 1) + '/5');
  throw new Error('Sai tên đăng nhập hoặc mật khẩu.');
}

// Danh sách các trang chứa dữ liệu công dân (có cột Họ và tên), kèm tên làng để hiển thị
function dsTrangDuLieu() {
  return ss().getSheets().map(function (sh) {
    const ten = sh.getName();
    if (ten === SHEET_TK || ten === SHEET_LOG) return null;
    const soCot = sh.getLastColumn();
    if (!soCot) return null;
    const map = dinhCot(sh.getRange(1, 1, 1, soCot).getValues()[0]);
    if (map.hoTen == null) return null;
    let nhan = ten;
    if (map.thon != null && sh.getLastRow() > 1) { const v = fmt(sh.getRange(2, map.thon + 1).getValue()); if (v) nhan = v; }
    return { ten: ten, nhan: nhan };
  }).filter(Boolean);
}

// Chạy 1 lần trong trình soạn thảo: băm toàn bộ mật khẩu còn dạng chữ thường
function maHoaMatKhau() {
  const sh = ss().getSheetByName(SHEET_TK);
  const rows = sh.getDataRange().getValues();
  let n = 0;
  for (let i = 1; i < rows.length; i++) {
    const mk = String(rows[i][1]);
    if (mk && mk.indexOf('sha256$') !== 0) { sh.getRange(i + 1, 2).setValue(bamMatKhau(mk, muoiMoi())); n++; }
  }
  Logger.log('Đã mã hóa ' + n + ' mật khẩu.');
}

function kiemTraToken(token) {
  if (!token) throw new Error('AUTH');
  const cache = CacheService.getScriptCache();
  const s = cache.get('tk_' + token);
  if (!s) throw new Error('AUTH');
  cache.put('tk_' + token, s, PHIEN_GIAY);
  return JSON.parse(s);
}

/* ===================== THỐNG KÊ & TÌM KIẾM ===================== */

function tongQuan() {
  const d = docDuLieu(true);
  const v = d.values, map = d.map;
  const tong = { tong: 0, da: 0, con: 0, vande: 0, chuaKT: 0, ho: 0, hoCon: 0, giarai: { tong: 0, con: 0 }, kinh: { tong: 0, con: 0 }, khac: { tong: 0, con: 0 } };
  const theoThon = {};
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    if (!fmt(g(r, map, 'hoTen')) && !fmt(g(r, map, 'soDinhDanh'))) continue;
    const st = trangThai(g(r, map, 'tichHop'));
    const loai = loaiDanToc(g(r, map, 'danToc'));
    const thon = fmt(g(r, map, 'thon')) || '(Chưa rõ thôn)';
    const t = theoThon[thon] || (theoThon[thon] = { thon: thon, tong: 0, da: 0, vande: 0, con: 0, giaraiCon: 0, kinhCon: 0, khacCon: 0 });
    tong.tong++; tong[loai].tong++; t.tong++;
    if (st === 'da') { tong.da++; t.da++; if (!fmt(g(r, map, 'nguoiDuyet'))) tong.chuaKT++; }
    else {
      tong.con++; tong[loai].con++; t.con++; t[loai + 'Con']++;
      if (st === 'vande') { tong.vande++; t.vande++; }
    }
  }
  const nhom = demTheoHo(v, map);
  Object.keys(nhom).forEach(function (h) { tong.ho++; if (nhom[h].da < nhom[h].n) tong.hoCon++; });
  const dsThon = Object.keys(theoThon).sort(function (a, b) { return a.localeCompare(b, 'vi'); });
  return {
    tong: tong,
    coSoHo: map.soHo != null,
    coDanToc: map.danToc != null,
    dsThon: dsThon.length <= 100 ? dsThon : [],
    theoThon: dsThon.slice(0, 200).map(function (k) { return theoThon[k]; })
  };
}

// Năm sinh 4 chữ số: so đúng năm; dài hơn (vd 08012011): so cả chuỗi ngày sinh
function khopNamSinh(ngaySinh, ns) {
  const so = String(ngaySinh).replace(/\D/g, '');
  if (ns.length === 4) {
    const nam = String(ngaySinh).match(/(\d{4})/);
    return !!nam && nam[1] === ns;
  }
  return so.indexOf(ns) >= 0;
}

// tichHop: all | chua (chưa + có vấn đề) | da | chuakt (đã báo, chưa kiểm tra) | vande
function timKiem(p) {
  const d = docDuLieu(true);
  const v = d.values, map = d.map;
  // Tách ô tìm kiếm: phần chữ = họ tên, phần số = năm/ngày sinh (vd "pham 2011")
  const qGoc = norm(p.q || '');
  const qChu = qGoc.replace(/[0-9]/g, ' ').replace(/\s+/g, ' ').trim();
  const qSoTrongO = qGoc.replace(/\D/g, '');
  const namSinh = String(p.namSinh || '').replace(/\D/g, '') || (qChu ? qSoTrongO : '');
  const q = qChu;
  const qSo = qChu ? '' : qSoTrongO;
  const thonLoc = String(p.thon || '');
  const th = p.tichHop || 'all';
  const dt = p.danToc || 'all';
  const page = Math.max(0, Number(p.page) || 0);
  const ds = [];
  const sum = { tong: 0, da: 0, con: 0, vande: 0, chuaKT: 0, giaraiCon: 0, kinhCon: 0, khacCon: 0 };
  // Bộ lọc "hộ dở dang" (chỉ admin/kiểm tra): hộ có ít nhất 1 người đã tích hợp và còn người chưa
  const nhom = demTheoHo(v, map);
  const locHoDoDang = !!p.hoDoDang && !p.anSdt;
  const laHoDoDang = function (r) { const x = nhom[soHo(r, map)]; return !!x && x.da > 0 && x.da < x.n; };

  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    const ten = fmt(g(r, map, 'hoTen'));
    const so = fmt(g(r, map, 'soDinhDanh'));
    if (!ten && !so) continue;
    if (thonLoc && (fmt(g(r, map, 'thon')) || '(Chưa rõ thôn)') !== thonLoc) continue;
    const loai = loaiDanToc(g(r, map, 'danToc'));
    if (dt !== 'all' && loai !== dt) continue;
    if (locHoDoDang && !laHoDoDang(r)) continue;
    if (namSinh && !khopNamSinh(fmt(g(r, map, 'ngaySinh')), namSinh)) continue;
    if (q || qSo) {
      let trung = !!q && norm(ten).indexOf(q) >= 0;
      if (!trung && !q && qSo.length >= 2) {
        trung = so.replace(/\D/g, '').indexOf(qSo) >= 0 ||
                fmt(g(r, map, 'ngaySinh')).replace(/\D/g, '').indexOf(qSo) >= 0 ||
                (!p.anSdt && fmt(g(r, map, 'sdt')).replace(/\D/g, '').indexOf(qSo) >= 0);
      }
      if (!trung) continue;
    }
    const st = trangThai(g(r, map, 'tichHop'));
    const daKT = !!fmt(g(r, map, 'nguoiDuyet'));
    sum.tong++;
    if (st === 'da') { sum.da++; if (!daKT) sum.chuaKT++; }
    else { sum.con++; sum[loai + 'Con']++; if (st === 'vande') sum.vande++; }
    if (th === 'da' && st !== 'da') continue;
    if (th === 'chuakt' && !(st === 'da' && !daKT)) continue;
    if (th === 'vande' && st !== 'vande') continue;
    if (th === 'chua' && st === 'da') continue;
    ds.push(i);
  }
  // Tài khoản cán bộ: không xem cả danh sách, phải gõ tên (>= 3 chữ cái), tối đa 5 kết quả
  if (p.anSdt) {
    if (q.replace(/[^a-z]/g, '').length < 3) {
      return { total: 0, page: 0, pageSize: PAGE_SIZE, summary: sum, items: [], canNhapTen: true };
    }
    // Giới hạn số lượt tìm của cán bộ: GIOI_HAN_TIM lượt / 10 phút
    const cache = CacheService.getScriptCache();
    const keyRL = 'rl_' + p._u + '_' + Math.floor(Date.now() / 600000);
    const dem = Number(cache.get(keyRL) || 0) + 1;
    cache.put(keyRL, String(dem), 700);
    if (dem > GIOI_HAN_TIM) {
      if (dem === GIOI_HAN_TIM + 1) ghiNhatKy({ name: p._ten, u: p._u }, 'CHẶN tìm kiếm quá nhiều', '', 'Vượt ' + GIOI_HAN_TIM + ' lượt / 10 phút');
      throw new Error('Bạn đã tìm quá ' + GIOI_HAN_TIM + ' lượt trong 10 phút. Vui lòng đợi ít phút rồi thử lại.');
    }
    ghiNhatKy({ name: p._ten, u: p._u }, 'Tìm kiếm', '', 'Từ khóa: "' + String(p.q || '') + '"' + (namSinh ? ' · năm sinh ' + namSinh : '') + ' → ' + ds.length + ' kết quả');
    return {
      total: Math.min(ds.length, 5), page: 0, pageSize: PAGE_SIZE, summary: sum, soTrung: ds.length,
      items: ds.slice(0, 5).map(function (i) { return toItem(v[i], i + 1, map, nhom); })
    };
  }
  if (q || qSo || namSinh) {
    ghiNhatKy({ name: p._ten, u: p._u }, 'Tìm kiếm', '', 'Từ khóa: "' + String(p.q || '') + '"' + (namSinh ? ' · năm sinh ' + namSinh : '') + ' → ' + ds.length + ' kết quả');
  }
  if (locHoDoDang) {
    // Mỗi hộ chỉ hiện 1 người đại diện, ưu tiên người ĐÃ tích hợp (để liên hệ vận động cả nhà)
    const laDa = function (i) { return trangThai(g(v[i], map, 'tichHop')) === 'da' ? 1 : 0; };
    const hoDaVD = function (i) { const x = nhom[soHo(v[i], map)]; return x && x.vd ? 1 : 0; };
    ds.sort(function (a, b) { return soHo(v[a], map).localeCompare(soHo(v[b], map), 'vi', { numeric: true }) || (laDa(b) - laDa(a)) || a - b; });
    const daCo = {};
    const daiDien = ds.filter(function (i) { const h = soHo(v[i], map); if (daCo[h]) return false; daCo[h] = 1; return true; });
    // Hộ đã vận động xuống cuối danh sách
    const chuaVD = daiDien.filter(function (i) { return !hoDaVD(i); });
    const daVD = daiDien.filter(function (i) { return hoDaVD(i); });
    ds.length = 0;
    chuaVD.concat(daVD).forEach(function (i) { ds.push(i); });
    sum.soHoDoDang = ds.length;
    sum.soHoDaVanDong = daVD.length;
  }
  return {
    total: ds.length,
    page: page,
    pageSize: PAGE_SIZE,
    summary: sum,
    items: ds.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(function (i) { return toItem(v[i], i + 1, map, nhom); })
  };
}

// Đánh dấu hộ đã được vận động (admin/kiểm tra). Bỏ đánh dấu thì xóa cho cả hộ.
function vanDong(p, user) {
  if (!laNguoiDuyet(user)) throw new Error('Tài khoản không có quyền đánh dấu vận động.');
  return dungKhoa(function () {
    const d = docDuLieu();
    const sh = d.sh, map = d.map, v = d.values;
    const row = xacMinhDong(v, map, p);
    const ten = fmt(g(v[row - 1], map, 'hoTen'));
    const h = soHo(v[row - 1], map);
    if (p.daVanDong) {
      dat(sh, row, map, 'daVanDong', Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm') + ' – ' + user.name);
      ghiNhatKy(user, 'Đã vận động', ten, 'Hộ của ' + ten);
    } else {
      for (let i = 1; i < v.length; i++) {
        if ((h && soHo(v[i], map) === h) || i === row - 1) {
          if (fmt(g(v[i], map, 'daVanDong'))) dat(sh, i + 1, map, 'daVanDong', '');
        }
      }
      ghiNhatKy(user, 'Bỏ đánh dấu vận động', ten, 'Hộ của ' + ten);
    }
    return { item: docLaiItem(sh, row, map) };
  });
}

// Danh sách thành viên cùng hộ với công dân đang xem (không trả Số hộ)
function cungHo(p) {
  const d = docDuLieu(true);
  const v = d.values, map = d.map;
  const row = xacMinhDong(v, map, p);
  const h = soHo(v[row - 1], map);
  if (!h) return { items: [] };
  const nhom = demTheoHo(v, map);
  const items = [];
  for (let i = 1; i < v.length; i++) {
    if (soHo(v[i], map) === h) items.push(toItem(v[i], i + 1, map, nhom));
  }
  return { items: items };
}

/* ===================== THAO TÁC ===================== */

function capNhatGhiChu(p, user) {
  return dungKhoa(function () {
    const d = docDuLieu();
    const sh = d.sh, map = d.map;
    const row = xacMinhDong(d.values, map, p);
    dat(sh, row, map, 'ghiChu', String(p.ghiChu || '').slice(0, 1000));
    dat(sh, row, map, 'ngayCapNhat', new Date());
    dat(sh, row, map, 'canBo', user.name);
    ghiNhatKy(user, 'Sửa ghi chú', fmt(g(d.values[row - 1], map, 'hoTen')), '');
    return { item: docLaiItem(sh, row, map) };
  });
}

function thuMucAnh() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  const f = DriveApp.createFolder('Ảnh tra cứu công dân');
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}

function md5(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// Tìm xem ảnh (theo mã md5) đã được dùng ở dòng nào chưa
function timAnhTrung(values, map, ma) {
  for (let i = 1; i < values.length; i++) {
    if (dongMa(g(values[i], map, 'maAnh')).some(function (x) { return x.ma === ma; })) return i + 1;
  }
  return 0;
}

function taiAnh(p, user) {
  if (!p.data) throw new Error('Chưa có ảnh.');
  const bytes = Utilities.base64Decode(p.data);
  if (bytes.length > 8 * 1024 * 1024) throw new Error('Ảnh quá lớn (tối đa 8MB).');
  const mime = /^image\/(jpeg|png|webp)$/.test(p.mime) ? p.mime : 'image/jpeg';
  const ma = md5(bytes);

  // Kiểm tra trước khi lưu ảnh
  let d = docDuLieu();
  let row = xacMinhDong(d.values, d.map, p);
  const ten = fmt(g(d.values[row - 1], d.map, 'hoTen')) || 'congdan';
  const st0 = trangThai(g(d.values[row - 1], d.map, 'tichHop'));
  const trung = timAnhTrung(d.values, d.map, ma);
  if (trung) {
    const rt = d.values[trung - 1];
    ghiNhatKy(user, 'CHẶN ảnh trùng', ten, 'Ảnh đã dùng cho: ' + fmt(g(rt, d.map, 'hoTen')) + ' (dòng ' + trung + ')');
    throw new Error(trung === row
      ? 'Ảnh này đã được tải lên cho công dân này rồi.'
      : 'Ảnh này đã được dùng làm minh chứng cho công dân khác (' + fmt(g(rt, d.map, 'hoTen')) + ' – ' + fmt(g(rt, d.map, 'thon')) + '). Không được dùng lại ảnh.');
  }

  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmmss');
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const blob = Utilities.newBlob(bytes, mime, ten.replace(/[\\/:*?"<>|]/g, '') + '_' + stamp + '.' + ext);
  const file = thuMucAnh().createFile(blob);
  file.setDescription('Tải lên bởi ' + user.name + ' (' + user.u + ') lúc ' + stamp);

  let tomTat = '', canhBao = '';
  if (PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY')) {
    try { tomTat = geminiTomTat(blob); } catch (err) { canhBao = 'Đã lưu ảnh nhưng không tóm tắt được: ' + err.message; }
  }

  return dungKhoa(function () {
    d = docDuLieu();
    row = xacMinhDong(d.values, d.map, p);
    const sh = d.sh, map = d.map, r = d.values[row - 1];
    const anhCu = dongAnh(g(r, map, 'anh'));
    const maCu = dongAnh(g(r, map, 'maAnh'));
    anhCu.push(file.getUrl());
    maCu.push([ma, Date.now(), user.name.replace(/\|/g, '/')].join('|'));
    dat(sh, row, map, 'anh', anhCu.join('\n'));
    dat(sh, row, map, 'maAnh', maCu.join('\n'));
    if (tomTat) {
      const ttCu = fmt(g(r, map, 'tomTat'));
      const ngay = Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy');
      dat(sh, row, map, 'tomTat', (ttCu ? ttCu + '\n' : '') + '[' + ngay + ' – Gemini] ' + tomTat);
    }
    dat(sh, row, map, 'ngayCapNhat', new Date());
    dat(sh, row, map, 'canBo', user.name);
    ghiNhatKy(user, 'Tải ảnh minh chứng', ten, 'Ảnh #' + anhCu.length + (tomTat ? ', có tóm tắt Gemini' : ''));
    return { item: docLaiItem(sh, row, map), canhBao: canhBao };
  });
}

function baoTichHop(p, user) {
  return dungKhoa(function () {
    const d = docDuLieu();
    const sh = d.sh, map = d.map;
    const row = xacMinhDong(d.values, map, p);
    const r = d.values[row - 1];
    const st = trangThai(g(r, map, 'tichHop'));
    if (st === 'da') throw new Error('Hồ sơ đã được báo tích hợp.');
    const anh = dongMa(g(r, map, 'maAnh')); // ảnh minh chứng: không bắt buộc
    dat(sh, row, map, 'tichHop', TT.DA);
    dat(sh, row, map, 'nguoiBao', user.name + ' (' + user.u + ')');
    dat(sh, row, map, 'nguoiDuyet', '');
    dat(sh, row, map, 'ngayDuyet', '');
    dat(sh, row, map, 'ngayCapNhat', new Date());
    dat(sh, row, map, 'canBo', user.name);
    ghiNhatKy(user, 'Báo đã tích hợp', fmt(g(r, map, 'hoTen')), anh.length + ' ảnh minh chứng');
    return { item: docLaiItem(sh, row, map) };
  });
}

// Hậu kiểm. hopLe = true: xác nhận minh chứng đúng; false: có vấn đề (bắt buộc ghi lý do) → quay về chưa tích hợp.
function kiemTra(p, user) {
  if (!laNguoiDuyet(user)) throw new Error('Tài khoản không có quyền kiểm tra.');
  return dungKhoa(function () {
    const d = docDuLieu();
    const sh = d.sh, map = d.map;
    const row = xacMinhDong(d.values, map, p);
    const r = d.values[row - 1];
    const ten = fmt(g(r, map, 'hoTen'));
    const st = trangThai(g(r, map, 'tichHop'));
    const nguoiBao = fmt(g(r, map, 'nguoiBao'));
    const lyDo = String(p.lyDo || '').trim().slice(0, 500);
    if (st !== 'da') throw new Error('Chỉ kiểm tra được hồ sơ đã báo tích hợp.');

    if (p.hopLe) {
      if (user.role !== 'admin' && nguoiBao.indexOf('(' + user.u + ')') >= 0) {
        throw new Error('Không được tự xác nhận hồ sơ do chính mình báo.');
      }
      dat(sh, row, map, 'lyDo', '');
      ghiNhatKy(user, 'KIỂM TRA – HỢP LỆ', ten, 'Hồ sơ của ' + nguoiBao);
    } else {
      if (!lyDo) throw new Error('Phải ghi vấn đề phát hiện.');
      dat(sh, row, map, 'tichHop', TT.VANDE);
      dat(sh, row, map, 'lyDo', lyDo);
      ghiNhatKy(user, 'KIỂM TRA – CÓ VẤN ĐỀ', ten, lyDo + ' (hồ sơ của ' + nguoiBao + ')');
    }
    dat(sh, row, map, 'nguoiDuyet', user.name);
    dat(sh, row, map, 'ngayDuyet', new Date());
    return { item: docLaiItem(sh, row, map) };
  });
}

// Tóm tắt do cán bộ dán vào (lấy từ Gemini bản web) – chỉ để tham khảo
function luuTomTat(p, user) {
  const text = String(p.tomTat || '').replace(/\*\*/g, '').trim().slice(0, 2000);
  if (!text) throw new Error('Chưa có nội dung tóm tắt.');
  return dungKhoa(function () {
    const d = docDuLieu();
    const sh = d.sh, map = d.map;
    const row = xacMinhDong(d.values, map, p);
    const r = d.values[row - 1];
    const ttCu = fmt(g(r, map, 'tomTat'));
    const ngay = Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy');
    dat(sh, row, map, 'tomTat', (ttCu ? ttCu + '\n' : '') + '[' + ngay + ' – ' + user.name + ' dán] ' + text);
    dat(sh, row, map, 'ngayCapNhat', new Date());
    dat(sh, row, map, 'canBo', user.name);
    ghiNhatKy(user, 'Thêm tóm tắt', fmt(g(r, map, 'hoTen')), 'Dán từ Gemini web');
    return { item: docLaiItem(sh, row, map) };
  });
}

// Trả ảnh về dạng base64 để xem trên web (ảnh trong Drive vẫn riêng tư)
function xemAnh(p) {
  const d = docDuLieu(true);
  const row = xacMinhDong(d.values, d.map, p);
  const r = d.values[row - 1];
  const links = dongAnh(g(r, d.map, 'anh'));
  const mas = dongMa(g(r, d.map, 'maAnh'));
  const out = [];
  const tu = Math.max(0, links.length - 6);
  for (let i = tu; i < links.length; i++) {
    try {
      const b = DriveApp.getFileById(idTuLink(links[i])).getBlob();
      const m = mas[i] || {};
      out.push({
        stt: i + 1,
        mime: b.getContentType(),
        data: Utilities.base64Encode(b.getBytes()),
        luc: m.luc ? Utilities.formatDate(new Date(m.luc), TZ, 'dd/MM/yyyy HH:mm') : '',
        nguoi: m.nguoi || ''
      });
    } catch (e) { /* bỏ qua ảnh lỗi */ }
  }
  return { anh: out, tong: links.length };
}

/* ===================== GEMINI API (không bắt buộc) ===================== */

function geminiTomTat(blob) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('chưa cấu hình GEMINI_API_KEY');
  const model = props.getProperty('GEMINI_MODEL') || 'gemini-2.5-flash';
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
  const payload = {
    contents: [{
      parts: [
        { text: 'Bạn là trợ lý hành chính. Hãy tóm tắt ngắn gọn bằng tiếng Việt (tối đa 3–4 câu) nội dung chính của ảnh: đây là ảnh/giấy tờ gì và những thông tin quan trọng nhìn thấy được. Chỉ ghi những gì có trong ảnh, không suy đoán thêm. Trả lời bằng văn bản thường, không dùng ký hiệu markdown.' },
        { inline_data: { mime_type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) } }
      ]
    }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 400 }
  };
  const res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json',
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  const code = res.getResponseCode(), body = res.getContentText();
  if (code !== 200) {
    let msg = body;
    try { msg = JSON.parse(body).error.message; } catch (e) { }
    throw new Error('Gemini lỗi ' + code + ': ' + String(msg).slice(0, 200));
  }
  const parts = ((((JSON.parse(body).candidates || [])[0] || {}).content || {}).parts) || [];
  const text = parts.map(function (x) { return x.text || ''; }).join('').trim();
  if (!text) throw new Error('Gemini không trả về nội dung');
  return text.replace(/\*\*/g, '').replace(/\s*\n\s*/g, ' ');
}

/* ===================== WEB APP ===================== */

function doPost(e) {
  let out;
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (p.action === 'login') {
      out = login(p.u, p.p);
    } else {
      const user = kiemTraToken(p.token);
      if (user.trang === '*') {
        // Quản trị toàn bộ: được chọn trang dữ liệu, trừ trang tài khoản và nhật ký
        const t = String(p.trang || SHEET_CD);
        if (t === SHEET_TK || t === SHEET_LOG) throw new Error('Trang dữ liệu không hợp lệ.');
        TRANG = t;
      } else {
        TRANG = user.trang || SHEET_CD;
      }
      p.anSdt = user.role === 'canbo'; // cán bộ không được xem/tìm theo số điện thoại
      p._u = user.u; p._ten = user.name;
      switch (p.action) {
        case 'tongQuan': out = tongQuan(); break;
        case 'timKiem': out = timKiem(p); break;
        case 'ghiChu': out = capNhatGhiChu(p, user); break;
        case 'taiAnh': out = taiAnh(p, user); break;
        case 'baoTichHop': out = baoTichHop(p, user); break;
        case 'kiemTra': out = kiemTra(p, user); break;
        case 'xemAnh': out = xemAnh(p); break;
        case 'cungHo': out = cungHo(p); break;
        case 'vanDong': out = vanDong(p, user); break;
        case 'luuTomTat': out = luuTomTat(p, user); break;
        case 'logout': CacheService.getScriptCache().remove('tk_' + p.token); out = {}; break;
        default: throw new Error('Yêu cầu không hợp lệ.');
      }
      // Gửi kèm số liệu tổng quan để web khỏi phải gọi thêm một lần
      if ((p.action === 'timKiem' && p.kemTQ) || ['baoTichHop', 'kiemTra', 'vanDong'].indexOf(p.action) >= 0) {
        try { out.tq = tongQuan(); } catch (e) { }
      }
      if (p.anSdt) anSdt(out);
      out.user = user;
    }
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Xóa số điện thoại khỏi dữ liệu trả về cho tài khoản cán bộ
function anSdt(out) {
  if (out.item) { delete out.item.sdt; delete out.item.raSoatSdt; }
  if (out.items) out.items.forEach(function (x) { delete x.sdt; delete x.raSoatSdt; });
}

/* ===================== RÀ SOÁT SỐ ĐIỆN THOẠI TRÙNG ===================== */

// Đưa SĐT về 9 số cuối (bỏ 0 / 84 đầu). Không hợp lệ thì trả ''.
function chuanSdt(v) {
  let s = String(v == null ? '' : v).replace(/\D/g, '');
  if (s.length === 11 && s.indexOf('84') === 0) s = s.slice(2);
  if (s.length === 10 && s[0] === '0') s = s.slice(1);
  return s.length === 9 ? s : '';
}

// Rà toàn bộ các trang dữ liệu (CongDan, LeNgol, Làng Thoong Nha...). SĐT trùng → ghi vào cột "Rà soát SĐT".
// Chạy tay trong trình soạn thảo, hoặc menu "Tra cứu" trên Sheet.
function raSoatSdt() {
  const trangCu = TRANG;
  const dsTrang = dsTrangDuLieu().map(function (x) { return x.ten; });
  const nhom = {};   // sdt -> [{trang, row, ten, thon, ho}]
  const duLieu = {}; // trang -> {sh, map, n}
  dsTrang.forEach(function (t) {
    TRANG = t;
    const d = docDuLieu();
    duLieu[t] = { sh: d.sh, map: d.map, n: d.values.length };
    if (d.map.sdt == null) return;
    for (let i = 1; i < d.values.length; i++) {
      const r = d.values[i];
      const so = chuanSdt(g(r, d.map, 'sdt'));
      if (!so) continue;
      (nhom[so] = nhom[so] || []).push({ trang: t, row: i + 1, ten: fmt(g(r, d.map, 'hoTen')), thon: fmt(g(r, d.map, 'thon')) || t, ho: soHo(r, d.map) });
    }
  });
  const ghi = {}; // trang -> {row: chu}
  let soNguoi = 0, soSo = 0;
  Object.keys(nhom).forEach(function (so) {
    const ds = nhom[so];
    if (ds.length < 2) return;
    soSo++;
    ds.forEach(function (a) {
      const khac = ds.filter(function (b) { return b !== a; });
      const ten = khac.slice(0, 3).map(function (b) {
        return b.ten + ' – ' + b.thon + (b.trang === a.trang && a.ho && b.ho === a.ho ? ' (cùng hộ)' : '');
      }).join('; ') + (khac.length > 3 ? '; +' + (khac.length - 3) + ' người khác' : '');
      (ghi[a.trang] = ghi[a.trang] || {})[a.row] = 'Trùng SĐT với: ' + ten + ' (có thể không sử dụng)';
      soNguoi++;
    });
  });
  dsTrang.forEach(function (t) {
    const x = duLieu[t];
    if (x.n < 2) return;
    TRANG = t;
    dungKhoa(function () {
      const cot = x.map.raSoatSdt + 1;
      const rows = [];
      for (let row = 2; row <= x.n; row++) rows.push([(ghi[t] && ghi[t][row]) || '']);
      x.sh.getRange(2, cot, rows.length, 1).setValues(rows);
    });
  });
  TRANG = trangCu;
  const kq = 'Rà soát xong ' + dsTrang.length + ' trang: ' + soSo + ' số bị trùng, ' + soNguoi + ' người được ghi chú.';
  Logger.log(kq);
  return kq;
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Tra cứu')
    .addItem('Rà soát SĐT trùng', 'raSoatSdtMenu')
    .addToUi();
}
function raSoatSdtMenu() { SpreadsheetApp.getUi().alert(raSoatSdt()); }

function doGet() {
  return ContentService.createTextOutput('Máy chủ tra cứu công dân đang hoạt động.');
}

/* ===================== CÀI ĐẶT (chạy 1 lần trong trình soạn thảo) ===================== */

function caiDat() {
  const s = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', s.getId());

  let tk = s.getSheetByName(SHEET_TK);
  if (!tk) {
    tk = s.insertSheet(SHEET_TK);
    tk.appendRow(['Tên đăng nhập', 'Mật khẩu', 'Họ tên', 'Quyền (admin / kiemtra / canbo)', 'Trạng thái']);
    tk.appendRow(['admin', 'DoiMatKhau@123', 'Quản trị', 'admin', 'Hoạt động']);
    tk.setFrozenRows(1);
    tk.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#d9ead3');
  }
  let cd = s.getSheetByName(SHEET_CD);
  if (!cd) {
    cd = s.insertSheet(SHEET_CD);
    cd.appendRow(['STT', 'Họ và tên', 'Ngày sinh', 'Thôn/làng', 'Số hộ']);
    cd.setFrozenRows(1);
    cd.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#d9ead3');
  }
  docDuLieu();
  thuMucAnh();
  Logger.log('Cài đặt xong. Cột nhận diện được: ' + JSON.stringify(dinhCot(cd.getRange(1, 1, 1, cd.getLastColumn()).getValues()[0])));
}

// Bảo vệ cột hệ thống: chỉ chủ sheet sửa được (chạy 1 lần sau caiDat, không bắt buộc)
function baoVeCotHeThong() {
  const d = docDuLieu();
  ['tichHop', 'nguoiBao', 'nguoiDuyet', 'ngayDuyet', 'maAnh', 'anh'].forEach(function (f) {
    const pr = d.sh.getRange(1, d.map[f] + 1, d.sh.getMaxRows(), 1).protect();
    pr.setDescription('Cột hệ thống: ' + COT_THEM[f]);
    pr.removeEditors(pr.getEditors());
    if (pr.canDomainEdit()) pr.setDomainEdit(false);
  });
  Logger.log('Đã khóa các cột hệ thống.');
}
