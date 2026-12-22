// Giả lập Google Drive trong bộ nhớ, dùng chung cho kiểm thử đính kèm file và cho máy chủ thử
function gan(E) {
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
  return { folders, files, fol };
}
module.exports = { gan };
