// GitHub Pages projects share an origin. Keep separate databases per app path.
const DATABASE = 'diary:' + new URL('./', import.meta.url).pathname;
const VERSION = 1;
const STORES = ['entries', 'photos'];
let connection;

function openDatabase() {
  if (connection) return connection;
  return connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result;
      // Add future migrations here, keeping existing stores and records.
      if (oldVersion < 1) {
        for (const name of STORES) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { connection = null; };
      db.onversionchange = () => {
        db.close();
        connection = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = null;
    throw error;
  });
}

function storageError(error) {
  if (error?.name === 'QuotaExceededError') {
    return new Error('设备存储空间不足，请腾出空间后重试。');
  }
  if (error?.name === 'VersionError') {
    return new Error('日记已升级，请重新打开应用。');
  }
  if (error instanceof DOMException) {
    return new Error('无法访问本机日记，请检查浏览器存储权限和可用空间。', { cause: error });
  }
  return error;
}

// Issue dependent requests inside IDB callbacks, never after awaiting unrelated
// work. Resolve only on commit. A synchronous exception must also roll back.
async function transact(names, mode, run) {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      let failure;
      let result;
      const abort = error => {
        failure = error;
        tx.abort();
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || new Error('本机存储操作已取消。'));
      tx.onerror = event => { failure ??= event.target.error; };
      try {
        const stores = Object.fromEntries(names.map(name => [name, tx.objectStore(name)]));
        run(stores, value => { result = value; }, abort);
      } catch (error) {
        abort(error);
      }
    });
  } catch (error) {
    throw storageError(error);
  }
}

const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const validTime = value => Number.isSafeInteger(value) && Math.abs(value) <= 8640000000000000;
const imageType = /^image\/(jpeg|jpg|png|webp|avif|heic|heif|gif|bmp|tiff)$/;

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(date + 'T00:00:00Z');
  return Number.isFinite(day.valueOf()) && day.toISOString().startsWith(date);
}

function validateEntry(entry) {
  if (!validId(entry?.id) || !validDate(entry.date) ||
      !validTime(entry.createdAt) || !validTime(entry.updatedAt) ||
      typeof entry.title !== 'string' || typeof entry.body !== 'string' ||
      typeof entry.mood !== 'string' || typeof entry.favorite !== 'boolean' ||
      !Array.isArray(entry.photos) || !entry.photos.every(validId) ||
      new Set(entry.photos).size !== entry.photos.length) {
    throw new Error('日记格式有误，未保存更改。');
  }
}

function validatePhoto(photo) {
  const valid = file => file instanceof Blob && file.size > 0 && imageType.test(file.type);
  if (!validId(photo?.id) || !valid(photo.blob) || !valid(photo.thumb)) {
    throw new Error('照片格式不受支持或文件已损坏。');
  }
}

// Some WebKit storage modes reject Blob records, and queuing several in
// the same transaction can stall it. Probe a single Blob before the first
// photo write. Numeric keys never conflict with user photos (string IDs).
let blobSupport;
async function canStoreBlobs() {
  try {
    await transact(['photos'], 'readwrite', ({ photos }) => {
      photos.add({ id: 0, blob: new Blob(['test'], { type: 'image/png' }) });
      photos.delete(0);
    });
    return true;
  } catch {
    return false;
  }
}
async function binaryPhoto(photo) {
  const encode = async blob => ({ buffer: await blob.arrayBuffer(), type: blob.type });
  return { id: photo.id, blob: await encode(photo.blob), thumb: await encode(photo.thumb) };
}

function asPhoto(photo) {
  if (!photo) return;
  const decode = file => file instanceof Blob ? file : new Blob([file.buffer], { type: file.type });
  return { id: photo.id, blob: decode(photo.blob), thumb: decode(photo.thumb) };
}

async function writePhotos(items, commit) {
  if (!items.length) return commit(items);
  items.forEach(validatePhoto);
  blobSupport ??= canStoreBlobs();
  if (await blobSupport) return commit(items);
  const encoded = [];
  for (const photo of items) encoded.push(await binaryPhoto(photo));
  return commit(encoded);
}

// Each photo belongs to exactly one entry. Never restore a partially valid set.
export function validateSnapshot({ entries, photos }) {
  if (!Array.isArray(entries) || !Array.isArray(photos)) throw new Error('备份结构不完整。');
  const ids = new Set();
  const available = new Set();
  for (const photo of photos) {
    validatePhoto(photo);
    if (available.has(photo.id)) throw new Error('备份中存在重复的照片编号。');
    available.add(photo.id);
  }
  for (const entry of entries) {
    validateEntry(entry);
    if (ids.has(entry.id)) throw new Error('备份中存在重复的日记编号。');
    ids.add(entry.id);
    for (const id of entry.photos) {
      if (!available.delete(id)) throw new Error('备份中的照片缺失或被重复引用。');
    }
  }
  if (available.size) throw new Error('备份中有未关联的照片。');
}

export async function listEntries() {
  const rows = await transact(['entries'], 'readonly', ({ entries }, done) => {
    entries.getAll().onsuccess = event => done(event.target.result);
  });
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

export async function getPhoto(id) {
  const photo = await transact(['photos'], 'readonly', ({ photos }, done) => {
    photos.get(id).onsuccess = event => done(event.target.result);
  });
  return asPhoto(photo);
}

function assertCurrent(previous, expected) {
  if (expected !== undefined && (previous?.updatedAt ?? null) !== expected) {
    throw new Error('这篇日记已在其他窗口更改，请先复制要保留的内容，再重新打开。');
  }
}

export async function saveEntry(entry, newPhotos = [], expected = undefined) {
  // Take a snapshot before waiting for the database so further edits are separate.
  const value = { ...entry, photos: [...entry.photos] };
  validateEntry(value);
  const keep = new Set(value.photos);
  const items = newPhotos.filter(p => keep.has(p.id)).map(p => ({...p}));
  return writePhotos(items, rows => commitEntry(value, keep, rows, expected));
}

function commitEntry(value, keep, rows, expected) {
  const incoming = new Map(rows.map(photo => [photo.id, photo]));
  return transact(STORES, 'readwrite', ({ entries, photos }, done, abort) => {
    entries.get(value.id).onsuccess = event => {
      try {
        assertCurrent(event.target.result, expected);
        const previous = new Set(event.target.result?.photos);
        for (const id of keep) {
          if (previous.has(id)) continue;
          if (!incoming.has(id)) throw new Error('找不到关联的照片，请重新添加照片。');
          photos.add(incoming.get(id));
        }
        for (const id of previous) {
          if (!keep.has(id)) photos.delete(id);
        }
        entries.put(value);
        done(value);
      } catch (error) {
        abort(error);
      }
    };
  });
}

export function deleteEntry(id, expected = undefined) {
  return transact(STORES, 'readwrite', ({ entries, photos }, done, abort) => {
    entries.get(id).onsuccess = event => {
      try {
        assertCurrent(event.target.result, expected);
        for (const photoId of event.target.result?.photos ?? []) photos.delete(photoId);
        entries.delete(id);
      } catch (error) {
        abort(error);
      }
    };
  });
}

export async function readSnapshot() {
  const result = await transact(STORES, 'readonly', ({ entries, photos }, done) => {
    const snapshot = {};
    entries.getAll().onsuccess = event => { snapshot.entries = event.target.result; };
    photos.getAll().onsuccess = event => { snapshot.photos = event.target.result; };
    done(snapshot);
  });
  result.photos = result.photos.map(asPhoto);
  return result;
}

export async function replaceSnapshot(snapshot) {
  validateSnapshot(snapshot);
  return writePhotos(snapshot.photos, rows => transact(STORES, 'readwrite', ({ entries, photos }) => {
    entries.clear();
    photos.clear();
    for (const entry of snapshot.entries) entries.add(entry);
    for (const photo of rows) photos.add(photo);
  }));
}
