import { listEntries } from './storage.js';
import {
  icon, escape, dayKey, dateOf, weekday, monthDay, fullDate, time, moods,
  toast, clearThumbs, loadThumbs, openPhoto, pad
} from './ui.js';
import { editEntry, readEntry } from './editor.js';
import { initUpdates, openSettings } from './settings.js';

const main = document.querySelector('#main');
const tabs = document.querySelector('#tabs');
const names = {journal:'日记', calendar:'日历', album:'相册', favorite:'收藏'};
tabs.innerHTML = Object.entries(names).map(([key, label]) =>
  `<button data-tab="${key}">${icon(key,21)}<span>${label}</span></button>`).join('');

let entries = [], tab = 'journal', today = dayKey(), selectedDay = today, sort = 'new';
let search = null, dbError, request = 0;
const orders = {new:'最新优先', old:'最早优先', edited:'最近编辑'};
const searchButton = document.querySelector('#search');
const settingsButton = document.querySelector('#settings');
searchButton.innerHTML = icon('search',24);
settingsButton.innerHTML = icon('settings',24);
settingsButton.onclick = () => openSettings(entries, () => {
  tab = 'journal';
  search = null;
  refresh();
});
initUpdates(settingsButton);

async function refresh() {
  const token = ++request;
  try {
    const rows = await listEntries();
    if (token !== request) return;
    entries = rows;
    dbError = null;
  } catch (error) {
    dbError = error.message;
  }
  render();
}

function navigate(next) {
  tab = next;
  search = null;
  render();
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-tab]').forEach(btn => btn.onclick = () => navigate(btn.dataset.tab));

searchButton.onclick = () => {
  search = search === null ? '' : null;
  render();
  window.scrollTo(0, 0);
  main.querySelector('input[type=search]')?.focus();
};

function hero() {
  const [,month,day] = today.split('-').map(Number);
  return `<section class="hero" aria-label="今天">
    <h1 aria-label="${fullDate(today)} ${weekday(today)}">
      <span class="dayline"><b>${month}</b>月<b>${day}</b>日</span>
      <span class="weekday">${weekday(today)}</span>
    </h1>
    <p>写下今天的小小奇迹</p>
    <button class="primary compose" data-write>${icon('write',19)}写日记</button>
  </section>`;
}

function heading(name, count, units = '篇', showSort = true) {
  return `<div class="section-title">
    <h2>${name}</h2><span class="total">${count} ${units}</span>
    ${showSort ? `<label class="sorter">${icon('sort',18)}${orders[sort]}
      <select aria-label="日记排序">${Object.keys(orders).map(key =>
        `<option value="${key}"${sort === key ? ' selected' : ''}>${orders[key]}</option>`).join('')}</select></label>` : ''}
  </div>`;
}

function empty(title, note, illustration) {
  return `<div class="empty ${illustration === 'book' ? 'first' : ''}">
    ${illustration === 'book' ? '<img src="./kyubey.webp" width="204" height="136" alt="">' :
      `<div class="empty-icon">${icon(illustration,36)}</div>`}
    <h3>${title}</h3><p>${note}</p></div>`;
}

function entryList(rows, originals = false) {
  const sorted = [...rows];
  if (sort === 'old') sorted.reverse();
  if (sort === 'edited') sorted.sort((a,b) => b.updatedAt-a.updatedAt);
  return `<div class="entry-list">${sorted.map(row => {
    const title = row.title.trim();
    const excerpt = row.body.trim().replace(/\s+/g, ' ').slice(0, 220);
    const meta = row.date.slice(0,4) === today.slice(0,4) ? monthDay(row.date) : fullDate(row.date);
    return `<article class="entry-row">
      <button class="row-open" data-id="${row.id}">
      <span class="row-text">
        <span class="metadata">${meta} · ${weekday(row.date)}　${time(row.createdAt)}
          ${row.favorite ? `<span class="is-favorite" aria-label="已收藏">${icon('favorite',16)}</span>` : ''}
          ${moods.get(row.mood) || ''}</span>
        ${title ? `<strong>${escape(title.slice(0,120))}</strong>` : ''}
        ${excerpt ? `<span class="excerpt">${escape(excerpt)}</span>` : !title ? '<strong>照片日记</strong>' : ''}
      </span>
      ${!originals && row.photos.length ? `<span class="row-photo"><img data-photo="${row.photos[0]}" alt="日记照片">
        ${row.photos.length > 1 ? `<small>${row.photos.length}</small>` : ''}</span>` : ''}
      </button>
      ${originals && row.photos.length ? `<div class="originals">${row.photos.map((id,i) =>
        `<button data-original="${id}" aria-label="查看原图 ${i+1}"><img data-full data-photo="${id}" alt="日记照片 ${i+1}"></button>`).join('')}</div>` : ''}
    </article>`;
  }).join('')}</div>`;
}

function calendar() {
  const day = dateOf(selectedDay);
  const month = selectedDay.slice(0, 7);
  const marked = new Set(entries.map(e => e.date));
  const offset = (dateOf(month + '-01').getDay() + 6) % 7;
  const max = new Date(day.getFullYear(),day.getMonth()+1,0).getDate();
  const rows = entries.filter(row => row.date === selectedDay);
  return `<section class="calendar">
    <div class="month-bar">
      <label class="month-picker">${day.getFullYear()}年${day.getMonth()+1}月 ${icon('down',16)}
        <input type="month" aria-label="选择月份" value="${month}" min="0001-01" max="9999-12">
      </label>
      <button data-shift="-1" class="icon-btn" aria-label="上个月">${icon('left',19)}</button>
      <button data-today>今天</button>
      <button data-shift="1" class="icon-btn" aria-label="下个月">${icon('right',19)}</button>
    </div>
    <div class="days">
      ${[...'一二三四五六日'].map(d => `<span>${d}</span>`).join('')}
      ${'<span></span>'.repeat(offset)}
      ${Array.from({length:max}, (_,i) => {
        const key = month + '-' + pad(i+1);
        return `<button aria-label="${fullDate(key)}${marked.has(key)?'，有日记':''}" data-day="${key}"
          aria-pressed="${selectedDay === key}" class="${today === key?'today ':''}${marked.has(key)?'marked':''}"><span>${i+1}</span></button>`;
      }).join('')}
    </div>
  </section>
  <div class="day-heading"><h2>${monthDay(selectedDay)} <small>${weekday(selectedDay)}</small></h2>
    <button class="primary" data-write>${icon('write',17)}写日记</button></div>
  ${rows.length ? entryList(rows) : empty('这一天还没有日记','可以为这一天补上一段回忆。','calendar')}`;
}

function album() {
  const groups = new Map();
  let count = 0;
  for (const entry of entries) {
    if (!entry.photos.length) continue;
    const key = entry.date.slice(0,7);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(...entry.photos);
    count += entry.photos.length;
  }
  return heading('相册', count, '张', false) + (count ? [...groups].map(([key,ids]) =>
    `<h3 class="month-label">${key.slice(0,4)}年${+key.slice(5)}月</h3>
    <div class="album">${ids.map(id =>
      `<button data-image="${id}"><img data-photo="${id}" alt="日记照片"></button>`).join('')}</div>`).join('')
    : empty('还没有照片','写日记时添加的照片会出现在这里。','album'));
}

function searchResults() {
  const results = main.querySelector('.results');
  clearThumbs(results);
  const words = search.toLowerCase().trim().split(/\s+/);
  const rows = entries.filter(e => {
    const content = [e.title,e.body,e.mood,e.date,fullDate(e.date),weekday(e.date)].join(' ').toLowerCase();
    return words.every(w => content.includes(w));
  });
  results.innerHTML = heading(search.trim() ? '搜索结果' : '全部日记', rows.length) +
    (rows.length ? entryList(rows) : empty('没有找到日记', '试试标题、正文、心情或日期。','search'));
  loadThumbs(results);
}

function render() {
  const searching = search !== null;
  const input = main.querySelector('input[type=search]');
  const focused = document.activeElement === input;
  clearThumbs(main);
  tabs.querySelectorAll('button').forEach(btn => {
    btn.setAttribute('aria-current', !searching && btn.dataset.tab === tab ? 'page' : 'false');
  });
  searchButton.setAttribute('aria-pressed', String(searching));
  if (dbError) {
    main.innerHTML = `<div class="empty"><h3>无法读取日记</h3><p>${escape(dbError)}</p>
      <button class="primary" data-retry>重新加载</button></div>`;
  } else if (searching) {
    main.innerHTML = `<div class="search-bar"><label>${icon('search',20)}
      <input type="search" placeholder="搜索日记、心情或日期" aria-label="搜索内容" autocomplete="off" spellcheck="false"></label>
      <button data-cancel>取消</button></div><div class="results"></div>`;
    const field = main.querySelector('input');
    field.value = search;
    if (focused) field.focus();
    field.oninput = () => {
      search = field.value;
      searchResults();
    };
    searchResults();
    return;
  } else if (tab === 'journal') {
    main.innerHTML = hero() + heading('全部日记', entries.length) +
      (entries.length ? entryList(entries, true) : empty('还没有日记', '如果能许一个愿望，你会写下什么？', 'book'));
  } else if (tab === 'calendar') {
    main.innerHTML = calendar();
  } else if (tab === 'album') {
    main.innerHTML = album();
  } else {
    const rows = entries.filter(row => row.favorite);
    main.innerHTML = heading('我的收藏', rows.length) +
      (rows.length ? entryList(rows) : empty('还没有收藏','轻点日记里的爱心，收藏喜欢的片刻。','favorite'));
  }
  loadThumbs(main);
}

function selectDay(key) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key) && key.slice(0,4) !== '0000' &&
      Number.isFinite(dateOf(key).getTime())) {
    selectedDay = key;
    render();
  }
}

main.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if ('write' in data) {
    if (!crypto.randomUUID) return toast('请通过 HTTPS 或 localhost 打开願い。');
    editEntry(null, tab === 'calendar' ? selectedDay : dayKey(), refresh);
  } else if (data.id) {
    readEntry(entries.find(e => e.id === data.id), refresh);
  } else if (data.original) {
    const row = entries.find(e => e.photos.includes(data.original));
    if (row) openPhoto(row.photos, row.photos.indexOf(data.original), null, () => readEntry(row, refresh));
  } else if (data.image) {
    const ids = entries.flatMap(e => e.photos);
    openPhoto(ids, ids.indexOf(data.image), null, id =>
      readEntry(entries.find(e => e.photos.includes(id)), refresh));
  } else if (data.shift) {
    const day = dateOf(selectedDay);
    day.setMonth(day.getMonth() + Number(data.shift), 1);
    selectDay(dayKey(day));
  } else if (data.day) selectDay(data.day);
  else if ('today' in data) selectDay(today);
  else if ('cancel' in data) navigate(tab);
  else if ('retry' in data) refresh();
});

main.addEventListener('change', event => {
  const input = event.target;
  if (input.matches('select')) {
    sort = input.value;
    render();
  } else if (input.matches('.month-picker input')) selectDay(input.value + '-01');
});

document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape' && search !== null) navigate(tab);
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault();
    searchButton.click();
  }
});

function updateDay() {
  const current = dayKey();
  if (today === current) return;
  if (selectedDay === today) selectedDay = current;
  today = current;
  render();
}
setInterval(updateDay, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    updateDay();
    refresh();
  }
});
refresh();
