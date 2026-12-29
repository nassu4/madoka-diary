import { readSnapshot, validateSnapshot } from './storage.js';

const encoder = new TextEncoder();
const checksumTable = new Uint32Array(256);
for (let n = 0; n < checksumTable.length; n++) {
  let crc = n;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  checksumTable[n] = crc;
}

async function crc32(blob) {
  let crc = 0xffffffff;
  const chunk = 1024 * 1024;
  for (let offset = 0; offset < blob.size; offset += chunk) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + chunk).arrayBuffer());
    for (let i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ checksumTable[(crc ^ bytes[i]) & 255];
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ZIP32, stored (method 0). Keep original photos as Blob references instead of
// constructing one large ArrayBuffer. Reject ZIP64 sizes before reading files.
async function zip(files, now) {
  if (files.length >= 0xffff) throw new Error('照片数量超过 ZIP 上限（65,532 张），请使用加密备份。');
  let offset = 0;
  let directorySize = 0;
  for (const file of files) {
    file.name = encoder.encode(file.path);
    file.offset = offset;
    offset += 30 + file.name.length + file.blob.size;
    directorySize += 46 + file.name.length;
    if (offset + directorySize + 22 >= 0xffffffff) {
      throw new Error('导出文件达到 ZIP 大小上限（约 4 GiB），请使用加密备份。');
    }
  }
  const content = [];
  const directory = [];
  const year = Math.max(1980, Math.min(2107, now.getFullYear()));
  const date = ((year - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  for (const file of files) {
    const { name, blob } = file;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, await crc32(blob), true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, name.length, true);
    content.push(local, name, blob);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 4), 6);
    central.setUint32(42, file.offset, true);
    directory.push(central, name);
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...content, ...directory, end], { type: 'application/zip' });
}

export async function createArchive() {
  const snapshot = await readSnapshot();
  validateSnapshot(snapshot);
  const now = new Date();
  const entries = snapshot.entries.sort((a, b) =>
    a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const originals = new Map(snapshot.photos.map(photo => [photo.id, photo.blob]));
  const photos = [];
  const text = ['我的日记', '共 ' + entries.length + ' 篇', ''];
  for (const entry of entries) {
    const tags = [entry.date, entry.mood, entry.favorite ? '已收藏' : ''];
    text.push('────────────────────', tags.filter(Boolean).join('  ·  '));
    if (entry.title) text.push(entry.title);
    if (entry.body) text.push('', entry.body);
    if (entry.photos.length) text.push('', '照片');
    for (const id of entry.photos) {
      // Paths contain only generated indices and validated image extensions.
      // Never splice titles, IDs or original filenames into archive paths.
      const { type, size } = originals.get(id);
      const ext = type === 'image/jpeg' ? 'jpg' : type.slice(6);
      const path = 'photos/' + String(photos.length + 1).padStart(5, '0') + '.' + ext;
      photos.push({ id, path, type, size });
      text.push(path);
    }
    text.push('');
  }
  const data = { exportedAt: now.getTime(), entries, photos };
  return zip([
    { path: '日记.txt', blob: new Blob([text.join('\n')]) },
    { path: 'entries.json', blob: new Blob([JSON.stringify(data, null, 2)]) },
    ...photos.map(({ path, id }) => ({ path, blob: originals.get(id) }))
  ], now);
}
