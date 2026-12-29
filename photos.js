// The picker can return an empty or incorrect MIME type. Only pass known
// raster formats to the browser decoder, then preserve the original bytes.
async function photoType(file) {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 64).arrayBuffer()));
  if (head.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (/^GIF8[79]a/.test(head)) return 'image/gif';
  if (head.startsWith('RIFF') && head.startsWith('WEBP', 8)) return 'image/webp';
  if (head.startsWith('BM')) return 'image/bmp';
  if (head.startsWith('II*\0') || head.startsWith('MM\0*')) return 'image/tiff';
  if (head.startsWith('ftyp', 4)) {
    const brand = head.slice(8, 12);
    if (['avif', 'avis'].includes(brand)) return 'image/avif';
    if (['heic', 'heix', 'hevc', 'hevx'].includes(brand)) return 'image/heic';
    if (['mif1', 'msf1'].includes(brand)) {
      return head.includes('avif', 16) ? 'image/avif' : 'image/heif';
    }
  }
  return '';
}

async function thumbnail(blob) {
  const image = new Image();
  const url = URL.createObjectURL(blob);
  const canvas = document.createElement('canvas');
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    // Modern Safari applies EXIF orientation to both natural dimensions
    // and drawImage. Applying a second manual rotation would undo it.
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error();
    const scale = Math.min(1, 640 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(), 'image/jpeg', 0.85);
    });
  } catch {
    throw new Error('当前设备无法解码这张照片，请换用 JPEG 或 PNG 图片。');
  } finally {
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
    // Free the backing store promptly on iOS when selecting many photos.
    canvas.width = canvas.height = 1;
  }
}

export async function preparePhoto(file) {
  if (!(file instanceof Blob) || !file.size) throw new Error('照片为空，请重新选择。');
  let type;
  try {
    type = await photoType(file);
  } catch {
    throw new Error('无法读取照片，请确认照片已下载到本机。');
  }
  if (!type) throw new Error('不支持此文件格式，请选择 JPEG、PNG 等照片。');
  const blob = file.slice(0, file.size, type);
  const thumb = await thumbnail(blob);
  return { id: crypto.randomUUID(), blob, thumb };
}
