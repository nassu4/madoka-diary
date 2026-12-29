import { readSnapshot, replaceSnapshot, validateSnapshot } from './storage.js';

// DIARY001: magic (8), salt (16), IV prefix (8), then 1 MiB AES-GCM
// records, each followed by its 16-byte tag. The final record can be shorter.
// Plaintext: uint32 BE JSON byte count, UTF-8 index, then raw image pairs.
const encoder = new TextEncoder();
const magic = encoder.encode('DIARY001');
const headerSize = 32;
const chunkSize = 1024 * 1024;
const tagSize = 16;
const maxIndexSize = 64 * 1024 * 1024;
const invalid = () => new Error('备份文件不完整或格式有误。');

async function deriveKey(password, header, usage) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('当前环境无法使用加密功能，请通过 HTTPS 打开应用。');
  }
  if (typeof password !== 'string' || !password.trim()) throw new Error('请输入备份密码。');
  const material = await crypto.subtle.importKey(
    'raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']
  );
  return crypto.subtle.deriveKey({
    name: 'PBKDF2', salt: header.subarray(8, 24), iterations: 600000, hash: 'SHA-256'
  }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

function parameters(header, number, final) {
  if (number >= 2 ** 32) throw new Error('备份文件过大。');
  const iv = new Uint8Array(12);
  iv.set(header.subarray(24));
  new DataView(iv.buffer).setUint32(8, number);
  // Authenticate the header and the end marker to also reject truncation
  // exactly at a record boundary.
  const additionalData = new Uint8Array(headerSize + 1);
  additionalData.set(header);
  additionalData[headerSize] = Number(final);
  return { name: 'AES-GCM', iv, additionalData, tagLength: 128 };
}

function pack(snapshot) {
  validateSnapshot(snapshot);
  const images = [];
  const photos = snapshot.photos.map(({ id, blob, thumb }) => {
    images.push(blob, thumb);
    return { id, blob: [blob.size, blob.type], thumb: [thumb.size, thumb.type] };
  });
  const index = encoder.encode(JSON.stringify({
    exportedAt: Date.now(), entries: snapshot.entries, photos
  }));
  if (index.length > maxIndexSize) throw new Error('备份的文字和索引超过 64 MiB。');
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, index.length);
  return new Blob([length, index, ...images]);
}

async function unpack(payload) {
  if (payload.size < 4) throw invalid();
  const length = new DataView(await payload.slice(0, 4).arrayBuffer()).getUint32(0);
  let offset = length + 4;
  if (!length || length > maxIndexSize || offset > payload.size) throw invalid();
  let index;
  try {
    const bytes = await payload.slice(4, offset).arrayBuffer();
    index = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw invalid();
  }
  if (!Number.isSafeInteger(index?.exportedAt) || !Array.isArray(index.photos)) throw invalid();
  function takeImage(info) {
    if (!Array.isArray(info) || info.length !== 2) throw invalid();
    const [size, type] = info;
    if (!Number.isSafeInteger(size) || size <= 0 || size > payload.size - offset ||
        typeof type !== 'string') throw invalid();
    const image = payload.slice(offset, offset + size, type);
    offset += size;
    return image;
  }
  const photos = index.photos.map(photo => ({
    id: photo?.id, blob: takeImage(photo?.blob), thumb: takeImage(photo?.thumb)
  }));
  if (offset !== payload.size) throw invalid();
  const snapshot = { entries: index.entries, photos, exportedAt: index.exportedAt };
  validateSnapshot(snapshot);
  return snapshot;
}

export async function createBackup(password) {
  if (typeof password !== 'string' || password.trim().length < 8) {
    throw new Error('备份密码至少需要 8 位。');
  }
  const header = crypto.getRandomValues(new Uint8Array(headerSize));
  header.set(magic);
  const key = await deriveKey(password, header, 'encrypt');
  const payload = pack(await readSnapshot());
  const parts = [header];
  for (let start = 0, n = 0; start < payload.size; start += chunkSize, n++) {
    const end = start + chunkSize;
    const input = await payload.slice(start, end).arrayBuffer();
    const params = parameters(header, n, end >= payload.size);
    parts.push(new Blob([await crypto.subtle.encrypt(params, key, input)]));
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

// Reading a backup never writes to IndexedDB. Show the preview and ask for
// confirmation before passing the snapshot to restoreBackup.
export async function readBackup(file, password) {
  if (!(file instanceof Blob) || file.size <= headerSize + tagSize) throw invalid();
  const header = new Uint8Array(await file.slice(0, headerSize).arrayBuffer());
  if (!magic.every((byte, i) => byte === header[i])) {
    throw new Error('无法识别此备份，请检查文件或更新应用。');
  }
  const key = await deriveKey(password, header, 'decrypt');
  const parts = [];
  for (let start = headerSize, n = 0; start < file.size; start += chunkSize + tagSize, n++) {
    const end = start + chunkSize + tagSize;
    const input = await file.slice(start, end).arrayBuffer();
    const params = parameters(header, n, end >= file.size);
    let output;
    try {
      output = await crypto.subtle.decrypt(params, key, input);
    } catch {
      throw new Error('备份密码错误或文件已损坏。');
    }
    parts.push(new Blob([output]));
  }
  return unpack(new Blob(parts));
}

export function restoreBackup(snapshot) {
  return replaceSnapshot(snapshot);
}
