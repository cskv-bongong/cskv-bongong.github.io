// Giả lập Google Apps Script tối thiểu để chạy Code.gs trong Node (dữ liệu chỉ trong bộ nhớ)
const vm = require('vm'), fs = require('fs'), crypto = require('crypto');

function makeEnv(codePath) {
  let offset = 0; // dịch đồng hồ (ms) để thử quá hạn
  const RealDate = Date;
  class FDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(RealDate.now() + offset); else super(...a); }
    static now() { return RealDate.now() + offset; }
  }
  const book = { sheets: [] };
  const ok = x => x;
  function Sheet(name) {
    this.name = name; this.data = []; // mảng hàng, mỗi hàng là mảng
    this.fmt = {}; // col -> '@'
  }
  const P = Sheet.prototype;
  P.getName = function () { return this.name; };
  P.getLastRow = function () { return this.data.length; };
  P.getLastColumn = function () { return this.data.reduce((m, r) => Math.max(m, r.length), 0); };
  P.getMaxRows = function () { return Math.max(1000, this.data.length); };
  P.appendRow = function (r) { this.data.push(r.map(String)); };
  P.setFrozenRows = ok;
  P.deleteRows = function (start, n) { this.data.splice(start - 1, n); };
  P.deleteRow = function (r) { this.data.splice(r - 1, 1); };
  P.getDataRange = function () { const s = this; book.reads = (book.reads || 0) + 1; book.readsBy = book.readsBy || {}; book.readsBy[s.name] = (book.readsBy[s.name] || 0) + 1; return { getValues: () => s.data.map(r => { const w = s.getLastColumn(); const o = r.slice(); while (o.length < w) o.push(''); return o.map(v => conv(v, s)); }) }; };
  function conv(v, s) { return v; }
  P.getRange = function (a, b, c, d) {
    const s = this;
    let row = a, col = b || 1, nr = c || 1, nc = d || 1;
    if (typeof a === 'string') { row = 1; col = 1; nr = 1; nc = 26; }
    const rg = {
      setNumberFormat() { return rg; }, setFontWeight() { return rg; }, setBackground() { return rg; },
      setValues(vals) {
        for (let i = 0; i < vals.length; i++) {
          while (s.data.length < row + i) s.data.push([]);
          const r = s.data[row + i - 1];
          for (let j = 0; j < vals[i].length; j++) { while (r.length < col + j) r.push(''); r[col + j - 1] = vals[i][j]; }
        }
        return rg;
      }
    };
    return rg;
  };
  const ss = {
    getSheetByName: n => book.sheets.find(s => s.name === n) || null,
    insertSheet: n => { const s = new Sheet(n); book.sheets.push(s); return s; },
    getSheets: () => book.sheets.slice(),
    deleteSheet: s => { book.sheets = book.sheets.filter(x => x !== s); }
  };
  const cache = {};
  const props = {};
  const fmtParts = (d, tz) => {
    const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d).forEach(x => p[x.type] = x.value);
    if (p.hour === '24') p.hour = '00';
    return p;
  };
  const ctx = {
    Date: FDate, Math, JSON, String, Number, Object, Array, Error, RegExp, isNaN, parseInt, parseFloat, encodeURIComponent, unescape, escape,
    SpreadsheetApp: { openById: () => ss, getActiveSpreadsheet: () => ss, flush: ok },
    CacheService: { getScriptCache: () => ({
      get: k => (k in cache ? cache[k] : null),
      getAll: ks => { const o = {}; ks.forEach(k => { if (k in cache) o[k] = cache[k]; }); return o; },
      put: (k, v) => { cache[k] = v; },
      putAll: o => { Object.keys(o).forEach(k => { cache[k] = o[k]; }); },
      remove: k => { delete cache[k]; },
      removeAll: ks => ks.forEach(k => delete cache[k])
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
      setProperties: o => { Object.keys(o).forEach(k => { props[k] = String(o[k]); }); },
      deleteProperty: k => { delete props[k]; },
      getProperties: () => Object.assign({}, props)
    }) },
    LockService: { getScriptLock: () => ({ waitLock: ok, releaseLock: ok }) },
    Utilities: {
      formatDate: (d, tz, f) => { const p = fmtParts(d, tz); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute); },
      getUuid: () => crypto.randomUUID(),
      base64Encode: b => Buffer.from(b).toString('base64'),
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map(x => x > 127 ? x - 256 : x),
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }
    },
    ContentService: { createTextOutput: t => ({ text: t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    HtmlService: { createHtmlOutput: h => ({ h, setTitle() { return this; }, addMetaTag() { return this; } }) },
    Logger: { log: () => {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(codePath, 'utf8'), ctx, { filename: 'Code.gs' });
  return {
    ctx, book, props, cache,
    setOffset(ms) { offset = ms; },
    post(obj) { const r = ctx.doPost({ postData: { contents: JSON.stringify(obj) } }); return JSON.parse(r.text); },
    run(fn) { return vm.runInContext(fn, ctx); },
    // Gọi thẳng một hàm trong Code.gs với tham số là dữ liệu, không ghép chuỗi mã
    call(ten) { return ctx[ten].apply(ctx, Array.prototype.slice.call(arguments, 1)); }
  };
}
module.exports = { makeEnv };
