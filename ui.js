import { getPhoto } from './storage.js';

const paths = {
  journal: '<path d="M12 6C10 4 6 3.5 2 4.5v15c4-1 8-.5 10 1.5 2-2 6-2.5 10-1.5v-15C18 3.5 14 4 12 6v15"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4M16.5 3v4M3 10h18M8 14h1m3 0h1m3 0h.2M8 17h1m3 0h1"/>',
  album: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m3 17 4-4q1-1 2 0l2 2 5-5q1-1 2 0l3 3"/>',
  favorite: '<path d="M12 20.6C9 18 2.3 13.6 2.3 8.5c0-5.6 6.8-7.3 9.7-2.3 2.9-5 9.7-3.3 9.7 2.3 0 5.1-6.7 9.5-9.7 12.1Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  settings: '<path d="M10 2h4l.5 2.3 1.9.8 2-1.1 2.8 3-1.2 1.9.8 1.8 2 .6v3.4l-2 .6-.8 1.8 1.2 1.9-2.8 3-2-1.1-1.9.8L14 24h-4l-.5-2.3-1.9-.8-2 1.1-2.8-3L4 17.1l-.8-1.8-2-.6v-3.4l2-.6L4 8.9 2.8 7l2.8-3 2 1.1 1.9-.8Z" transform="translate(1.2 .3) scale(.9)"/><circle cx="12" cy="12" r="3.6"/>',
  write: '<path d="M12 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-6M9 15l.9-3.8L18.5 2.6a2 2 0 0 1 2.9 2.9l-8.6 8.6L9 15ZM17 4.2l2.8 2.8"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 4v16m-8-8h16"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  sort: '<path d="M3.5 6h12M3.5 11h8m-8 5H8m9-6v10m-3.5-3.5L17 20l3.5-3.5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  shield: '<path d="M12 2 3.5 5v6c0 5.3 3.7 8.7 8.5 11 4.8-2.3 8.5-5.7 8.5-11V5L12 2Z"/><path d="m8 12 2.5 2.5L16 9"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  restore: '<path d="M3 4v6h6M3 10A9 9 0 1 1 4.5 17M12 7v5l3.5 2"/>',
  sync: '<path d="M21 4v6h-6m-12 10v-6h6M3 10a9 9 0 0 1 17.5-1M21 14a9 9 0 0 1-17.5 1"/>',
  share: '<path d="M12 15V2M8 6l4-4 4 4M7 9H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 13q0 2 2 2h8q2 0 2-2l1-13M10 10v7m4-7v7"/>',
  smile: '<circle cx="12" cy="12" r="9.5"/><path d="M8 14q4 5 8 0M9 9h.1m5.8 0h.1"/>',
};

export const icon = (name, size = 22) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${paths[name]}</svg>`;

export const escape = value => String(value).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
export const pad = n => String(n).padStart(2, '0');
export const dayKey = (day = new Date()) =>
  `${String(day.getFullYear()).padStart(4, '0')}-${pad(day.getMonth()+1)}-${pad(day.getDate())}`;
export const dateOf = key => new Date(key + 'T12:00:00');
export const weekday = key => '星期' + '日一二三四五六'[dateOf(key).getDay()];
export const monthDay = key => `${+key.slice(5,7)}月${+key.slice(8)}日`;
export const fullDate = key => key.slice(0,4) + '年' + monthDay(key);
export const time = ts => `${pad(new Date(ts).getHours())}:${pad(new Date(ts).getMinutes())}`;
export const moods = new Map([
  ['开心','😊'], ['平静','😌'], ['期待','🤩'], ['疲惫','😮‍💨'], ['难过','😢'], ['生气','😠']
]);

export function toast(message) {
  document.querySelector('.toast')?.remove();
  const note = document.createElement('div');
  note.className = 'toast';
  note.setAttribute('role', 'status');
  note.textContent = message;
  (Array.from(document.querySelectorAll('dialog[open]')).at(-1) || document.body).append(note);
  setTimeout(() => note.remove(), 3200);
}

export function sheet(name, title, content, onDismiss) {
  const dialog = document.createElement('dialog');
  dialog.className = name;
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = content;
  document.body.append(dialog);
  const dismiss = () => onDismiss ? onDismiss(dialog) : dialog.close();
  dialog.addEventListener('cancel', e => {
    e.preventDefault();
    dismiss();
  });
  dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = dismiss);
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right ||
        event.clientY < top || event.clientY > bottom) dismiss();
  });
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  dialog.showModal();
  return dialog;
}

export function confirmAction(title, detail, action) {
  return new Promise(resolve => {
    const dialog = sheet('confirm', title, `
      <div><h3>${escape(title)}</h3><p>${escape(detail)}</p></div>
      <div class="choices"><button data-close>取消</button><button class="danger">${escape(action)}</button></div>`);
    dialog.querySelector('.danger').onclick = () => dialog.close('yes');
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), {once:true});
  });
}

export function sheetBar(title) {
  return `<div class="sheetbar"><button data-close class="icon-btn" aria-label="返回">${icon('left')}</button>
    <h2>${title}</h2><span></span></div>`;
}

// Only request visible photos. Release the URL after decoding.
const thumbObserver = new IntersectionObserver(changes => {
  for (const { target, isIntersecting } of changes) {
    if (!isIntersecting) continue;
    thumbObserver.unobserve(target);
    displayPhoto(target, target.dataset.photo, target.hasAttribute('data-full'));
  }
}, {rootMargin: '280px'});

export function entryPhotos(ids) {
  if (!ids.length) return '';
  const layout = ids.length === 1 ? 'single' : [2, 4].includes(ids.length) ? 'pair' : 'triple';
  const cells = ids.slice(0, 9).map((id, index) => {
    const more = index === 8 ? ids.length - 9 : 0;
    const label = `查看第 ${index + 1} 张原图` + (more ? `，另有 ${more} 张` : '');
    return `<button data-index="${index}" aria-label="${label}">
      <img ${ids.length === 1 ? 'data-full' : ''} data-photo="${id}" alt="日记照片 ${index + 1}">
      ${more ? `<span class="more-photos" aria-hidden="true">+${more}</span>` : ''}
    </button>`;
  });
  return `<div class="entry-photos ${layout}">${cells.join('')}</div>`;
}

export function loadThumbs(root) {
  root.querySelectorAll('img[data-photo]').forEach(img => thumbObserver.observe(img));
}

export function clearThumbs(root) {
  root.querySelectorAll('img[data-photo]').forEach(img => thumbObserver.unobserve(img));
}

export async function displayPhoto(img, id, full = false, localPhoto) {
  try {
    const photo = localPhoto || await getPhoto(id);
    if (!img.isConnected) return;
    if (!photo) throw new Error();
    const url = URL.createObjectURL(full ? photo.blob : photo.thumb);
    img.onload = img.onerror = event => {
      URL.revokeObjectURL(url);
      if (event.type === 'error' && img.isConnected) {
        if (full) displayPhoto(img, id, false, photo);
        else img.alt = '照片无法显示';
      }
    };
    img.src = url;
  } catch {
    img.alt = '无法读取照片';
  }
}

export function openPhoto(ids, start, local, onEntry) {
  let index = start;
  const dialog = sheet('viewer', '照片预览', `
    <div class="sheetbar">
      <button data-close class="icon-btn" aria-label="关闭照片">${icon('close',26)}</button>
      <span class="count"></span>
      <button class="view-entry" ${onEntry ? '' : 'hidden'}>查看日记</button>
    </div>
    <div class="frame"></div>
    <button class="prev icon-btn" aria-label="上一张">${icon('left',30)}</button>
    <button class="next icon-btn" aria-label="下一张">${icon('right',30)}</button>`);
  const frame = dialog.querySelector('.frame');
  function show(next) {
    if (next < 0 || next >= ids.length) return;
    index = next;
    dialog.querySelector('.count').textContent = `${index + 1} / ${ids.length}`;
    dialog.querySelector('.prev').hidden = index === 0;
    dialog.querySelector('.next').hidden = index === ids.length - 1;
    const img = new Image();
    img.alt = '日记照片';
    frame.replaceChildren(img);
    displayPhoto(img, ids[index], true, local?.get(ids[index]));
  }
  show(index);
  dialog.querySelector('.view-entry').onclick = () => {
    dialog.close();
    onEntry(ids[index]);
  };
  dialog.querySelector('.prev').onclick = () => show(index - 1);
  dialog.querySelector('.next').onclick = () => show(index + 1);
  dialog.onkeydown = e => {
    if (e.key === 'ArrowLeft') show(index - 1);
    if (e.key === 'ArrowRight') show(index + 1);
  };
  let x, y;
  frame.ontouchstart = e => {
    x = e.touches.length === 1 ? e.touches[0].clientX : null;
    y = e.touches[0].clientY;
  };
  frame.ontouchend = e => {
    const dx = e.changedTouches[0].clientX - x;
    if (x !== null && Math.abs(dx) > Math.max(55, Math.abs(e.changedTouches[0].clientY - y))) {
      show(index - Math.sign(dx));
    }
  };
}
