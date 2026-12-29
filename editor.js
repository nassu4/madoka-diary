import { deleteEntry, saveEntry } from './storage.js';
import { preparePhoto } from './photos.js';
import {
  icon, escape, fullDate, weekday, time, moods, toast, sheet, confirmAction,
  openPhoto, displayPhoto, loadThumbs, clearThumbs
} from './ui.js';

function favoriteButton(favorite) {
  return `<button class="icon-btn heart" aria-label="收藏日记" aria-pressed="${favorite}">${icon('favorite',23)}</button>`;
}

async function removeEntry(entry) {
  const yes = await confirmAction('删除这篇日记？', '日记和其中的照片将从本机删除。此操作无法撤销。', '删除');
  if (!yes) return false;
  try {
    await deleteEntry(entry.id, entry.updatedAt);
    return true;
  } catch (error) {
    toast(error.message);
    return false;
  }
}

export function readEntry(entry, refresh) {
  if (!entry) return;
  const dialog = sheet('paper reader', '阅读日记', `
    <div class="sheetbar">
      <button class="icon-btn" data-close aria-label="返回">${icon('left')}</button>
      <span></span>
      <div class="actions">${favoriteButton(entry.favorite)}
        <button class="edit">编辑</button>
      </div>
    </div>
    <article class="scroll">
      <div class="metadata">${fullDate(entry.date)}　${weekday(entry.date)}　${time(entry.createdAt)}</div>
      ${moods.has(entry.mood) ? `<span class="mood-label">${moods.get(entry.mood)} ${escape(entry.mood)}</span>` : ''}
      ${entry.title.trim() ? `<h2>${escape(entry.title)}</h2>` : ''}
      <p>${escape(entry.body)}</p>
      <div class="originals">${entry.photos.map((id,i) =>
        `<button data-index="${i}"><img data-full data-photo="${id}" alt="查看照片 ${i+1}"></button>`).join('')}</div>
      <button class="danger delete">${icon('trash',17)}删除日记</button>
    </article>`);
  loadThumbs(dialog);
  dialog.addEventListener('close', () => clearThumbs(dialog));
  dialog.querySelectorAll('[data-index]').forEach(btn => btn.onclick = () =>
    openPhoto(entry.photos, Number(btn.dataset.index)));
  const heart = dialog.querySelector('.heart');
  const edit = dialog.querySelector('.edit');
  const remove = dialog.querySelector('.delete');
  heart.onclick = async () => {
    heart.disabled = edit.disabled = remove.disabled = true;
    try {
      entry = await saveEntry({
        ...entry, favorite: !entry.favorite, updatedAt: Math.max(Date.now(),entry.updatedAt + 1)
      }, [], entry.updatedAt);
      heart.setAttribute('aria-pressed', String(entry.favorite));
      refresh();
    } catch (error) {
      toast(error.message);
    } finally {
      heart.disabled = edit.disabled = remove.disabled = false;
    }
  };
  edit.onclick = () => {
    dialog.close();
    editEntry(entry, entry.date, refresh);
  };
  remove.onclick = async () => {
    if (await removeEntry(entry)) {
      dialog.close();
      refresh();
      toast('已删除日记');
    }
  };
}

export function editEntry(original, date, refresh) {
  const entry = original ? { ...original, photos: [...original.photos] } : {
    id: crypto.randomUUID(), date, createdAt: Date.now(), title: '', body: '',
    photos: [], mood: '', favorite: false
  };
  const dialog = sheet('paper editor', '写日记', `
    <div class="sheetbar">
      <button class="icon-btn" data-close aria-label="返回">${icon('left')}</button>
      <small role="status"></small>
      <div class="actions">${favoriteButton(entry.favorite)}<button data-close class="done">完成</button></div>
    </div>
    <div class="scroll">
      <div class="editor-meta">
        <label class="date-picker">${icon('calendar',17)}<span></span>${icon('down',14)}
          <input type="date" aria-label="日记日期" min="0001-01-01" max="9999-12-31" value="${date}">
        </label>
        <button class="mood" aria-label="选择心情"></button>
      </div>
      <input class="entry-title" aria-label="标题" placeholder="标题（选填）" autocomplete="off" spellcheck="false">
      <textarea aria-label="正文" placeholder="写下此刻的想法…" spellcheck="false" autocomplete="off"></textarea>
      <div class="gallery"></div>
    </div>
    <div class="editor-foot">
      <button class="add-photo">${icon('album')}<span>添加照片</span></button>
      <input type="file" hidden multiple accept="image/*" aria-label="选择照片">
      <span class="word-count"></span>
      <button class="icon-btn delete" aria-label="删除日记">${icon('trash',20)}</button>
    </div>`, finish);
  const find = selector => dialog.querySelector(selector);
  const title = find('.entry-title');
  const body = find('textarea');
  const status = find('[role=status]');
  const local = new Map();
  let revision = 0, saved = 0, timer, importing = false, closing = false;
  let queue = Promise.resolve(true);
  title.value = entry.title;
  body.value = entry.body;

  const hasContent = () => Boolean(title.value.trim() || body.value.trim() || entry.photos.length);
  function dateLabel() {
    find('.date-picker span').textContent = `${fullDate(entry.date)} ${weekday(entry.date)}`;
  }
  function moodLabel() {
    find('.mood').innerHTML = moods.has(entry.mood)
      ? `${moods.get(entry.mood)} ${escape(entry.mood)}` : icon('smile',19) + '心情';
  }
  function textMetrics() {
    find('.word-count').textContent = body.value.replace(/\s/g,'').length + ' 字';
    const scroll = find('.scroll');
    const top = scroll.scrollTop;
    body.style.height = 'auto';
    body.style.height = body.scrollHeight + 'px';
    scroll.scrollTop = top;
  }
  function changed() {
    revision++;
    status.textContent = hasContent() ? '等待保存' : '';
    clearTimeout(timer);
    timer = setTimeout(flush, 650);
  }

  // A single queue serializes background saves, the Done button and deletion.
  function flush() {
    clearTimeout(timer);
    queue = queue.then(async () => {
      if (saved === revision || !hasContent()) return true;
      const current = revision;
      const data = {
        ...entry, photos: [...entry.photos], title: title.value, body: body.value,
        updatedAt: Math.max(Date.now(), (entry.updatedAt || 0) + 1)
      };
      status.textContent = '正在保存…';
      try {
        await saveEntry(data, [...local.values()], entry.updatedAt ?? null);
        entry.updatedAt = data.updatedAt;
        for (const id of data.photos) local.delete(id);
        saved = current;
        status.textContent = saved === revision ? '已存到本机' : '等待保存';
        return true;
      } catch (error) {
        status.textContent = '保存失败';
        toast(error.message);
        return false;
      }
    });
    return queue;
  }
  async function finish() {
    if (closing || importing) return;
    closing = true;
    const success = await flush();
    if (!hasContent() && entry.updatedAt != null) {
      if (!await removeEntry(entry)) {
        closing = false;
        return;
      }
    } else if (!success && !await confirmAction('放弃未保存的修改？',
      '保存失败。请先复制需要保留的内容，或者取消并重试保存。', '放弃修改')) {
      closing = false;
      return;
    }
    if (success && hasContent() && revision !== saved) {
      closing = false;
      return finish();
    }
    dialog.close();
    refresh();
  }
  function showPhotos() {
    const list = find('.gallery');
    list.innerHTML = entry.photos.map((id,i) =>
      `<div><button class="preview" aria-label="预览照片 ${i+1}"><img alt="日记照片"></button>
        <button class="remove" aria-label="移除照片 ${i+1}">${icon('close',16)}</button></div>`).join('');
    Array.from(list.children).forEach((item,i) => {
      const id = entry.photos[i];
      displayPhoto(item.querySelector('img'), id, false, local.get(id));
      item.querySelector('.preview').onclick = () => openPhoto([...entry.photos], i, local);
      item.querySelector('.remove').onclick = async () => {
        if (!await confirmAction('移除这张照片？', '只从这篇日记中移除，不影响系统相册。','移除')) return;
        entry.photos = entry.photos.filter(value => value !== id);
        local.delete(id);
        showPhotos();
        changed();
      };
    });
  }

  function backgroundSave() {
    if (document.hidden && !closing) flush();
  }
  // iPhone Safari moves the visual viewport independently of the layout
  // viewport while the software keyboard is present.
  const viewport = window.visualViewport;
  function fitKeyboard() {
    const raised = viewport.scale === 1 && window.innerHeight - viewport.height > 100;
    dialog.classList.toggle('keyboard', raised);
    if (!raised) return;
    dialog.style.setProperty('--editor-height', viewport.height + 'px');
    dialog.style.setProperty('--editor-top', viewport.offsetTop + 'px');
  }
  viewport?.addEventListener('resize', fitKeyboard);
  viewport?.addEventListener('scroll', fitKeyboard);
  document.addEventListener('visibilitychange', backgroundSave);
  window.addEventListener('pagehide',flush);
  const observer = new ResizeObserver(textMetrics);
  observer.observe(find('.scroll'));
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    observer.disconnect();
    viewport?.removeEventListener('resize', fitKeyboard);
    viewport?.removeEventListener('scroll', fitKeyboard);
    document.removeEventListener('visibilitychange', backgroundSave);
    window.removeEventListener('pagehide',flush);
    local.clear();
  });
  find('.delete').onclick = async () => {
    if (closing || importing) return;
    closing = true;
    clearTimeout(timer);
    await queue;
    if (entry.updatedAt == null && !hasContent() || await removeEntry(entry)) {
      dialog.close();
      refresh();
    } else {
      closing = false;
      flush();
    }
  };
  find('.date-picker input').onchange = event => {
    const field = event.target;
    if (!field.value || !field.validity.valid) {
      field.value = entry.date;
      return;
    }
    entry.date = field.value;
    dateLabel();
    changed();
  };
  const heart = find('.heart');
  heart.onclick = () => {
    entry.favorite = !entry.favorite;
    heart.setAttribute('aria-pressed', String(entry.favorite));
    changed();
  };
  find('.mood').onclick = () => {
    const picker = sheet('mood-picker', '选择心情', `<h3>此刻的心情</h3>
      <div>${[...moods].map(([label,face]) => `<button data-mood="${label}" aria-pressed="${entry.mood === label}">
        <span>${face}</span>${label}</button>`).join('')}</div>
      <button data-mood="">不记录心情</button><button data-close>取消</button>`);
    picker.querySelectorAll('[data-mood]').forEach(button => button.onclick = () => {
      entry.mood = button.dataset.mood;
      moodLabel();
      picker.close();
      changed();
    });
  };
  title.oninput = changed;
  title.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) body.focus();
  };
  body.oninput = () => {
    textMetrics();
    changed();
  };
  const files = find('input[type=file]');
  const add = find('.add-photo');
  add.onclick = () => files.click();
  files.onchange = async () => {
    const selected = Array.from(files.files);
    files.value = '';
    importing = true;
    add.disabled = true;
    dialog.querySelectorAll('[data-close]').forEach(b => b.disabled = true);
    let failed = 0, message;
    for (const file of selected) {
      add.querySelector('span').textContent = '正在添加…';
      try {
        const photo = await preparePhoto(file);
        entry.photos.push(photo.id);
        local.set(photo.id,photo);
        changed();
      } catch (error) {
        failed++;
        message = error.message;
      }
    }
    importing = false;
    add.disabled = false;
    dialog.querySelectorAll('[data-close]').forEach(b => b.disabled = false);
    add.querySelector('span').textContent = '添加照片';
    showPhotos();
    if (failed) toast(`${failed} 张照片添加失败。${message}`);
    find('.gallery').scrollIntoView({block:'nearest'});
    flush();
  };
  dateLabel();
  moodLabel();
  textMetrics();
  showPhotos();
  body.focus({preventScroll:true});
}
