import { icon, dayKey, time, sheet, sheetBar, toast, confirmAction } from './ui.js';
import { createBackup, readBackup, restoreBackup } from './backup.js';
import { startUpdates, checkForUpdate, applyUpdate } from './updates.js';

const updateLabels = {
  installing: '正在下载离线资源…', ready: '已可离线使用', checking: '正在检查更新…',
  available: '新版本已就绪', applying: '正在更新…', offline: '离线中，联网后可检查更新',
  unsupported: '请在 HTTPS 下使用支持离线的浏览器', error: '检查失败，轻点重试'
};
let state = 'installing';

function updateStatus() {
  const button = document.querySelector('.check-update');
  if (!button) return;
  button.querySelector('small').textContent = updateLabels[state];
  button.querySelector('strong').textContent = state === 'available' ? '更新并重新打开' : '检查更新';
  button.disabled = ['checking','installing','applying','unsupported'].includes(state);
}

export function initUpdates(settingsButton) {
  startUpdates(value => {
    state = value;
    settingsButton.classList.toggle('has-update', state === 'available');
    updateStatus();
  });
}

function row(cls, symbol, title, detail = '') {
  return `<button class="setting-row ${cls}">${icon(symbol,21)}
    <span><strong>${title}</strong><small>${detail}</small></span>${icon('right',16)}</button>`;
}

export function openSettings(entries, onRestore) {
  const n = entries.reduce((sum,e) => sum + e.photos.length, 0);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const settings = sheet('settings', '设置', `
    <div class="sheetbar"><span></span><h2>设置</h2><button data-close>完成</button></div>
    <div class="scroll">
      <div class="intro">
        ${icon('lock',27)}<h3>仅保存在本机</h3><p>${entries.length} 篇日记 · ${n} 张照片</p>
      </div>
      <div class="group">
        ${row('export','lock','导出加密备份','包含全部日记和原始照片')}
        ${row('restore','restore','从备份恢复')}
        ${row('archive','download','导出可读文件','文本、JSON 和原图 · 未加密')}
      </div>
      <p>日记不会自动上传。本机数据未额外加密，请保护好设备。清除网站数据、移除应用或设备空间不足可能导致记录丢失，建议定期导出备份。</p>
      <div class="group">
        ${row('check-update','sync','检查更新')}
        ${standalone ? '' : row('install','share','添加到 iPhone 主屏幕')}
        ${navigator.storage?.persist ? row('persist','shield','请求持久存储') : ''}
      </div>
      <p>联网时自动检查更新。新版本下载完成后，关闭所有願い窗口再打开即可使用。</p>
    </div>`);
  const find = selector => settings.querySelector(selector);
  find('.export').onclick = () => backupSheet(false);
  find('.archive').onclick = archiveSheet;
  find('.restore').onclick = () => backupSheet(true, () => {
    settings.close();
    onRestore();
  });
  if (!standalone) find('.install').onclick = () => sheet('settings', '添加到主屏幕', `
    ${sheetBar('添加到主屏幕')}
    <div class="scroll help">
      <ol><li>用 iPhone 的 Safari 打开願い，轻点分享按钮 ${icon('share',18)}。</li>
        <li>选择“添加到主屏幕”。如果看到“作为网页 App 打开”，请将它打开，然后轻点“添加”。</li>
        <li>从主屏幕打开願い，保持联网，直到设置中显示“已可离线使用”。</li></ol>
      <p>主屏幕应用与浏览器可能使用不同的存储空间。若已在浏览器写过日记，请先导出备份，再到主屏幕应用中恢复。</p>
    </div>`);
  find('.check-update').onclick = async () => {
    if (state === 'available' && applyUpdate()) return;
    if (await checkForUpdate() === 'ready') toast('已是最新版本');
  };
  updateStatus();
  const persist = find('.persist');
  if (persist) {
    function show(granted) {
      persist.querySelector('strong').textContent = granted ? '已启用持久存储' : '请求持久存储';
      persist.querySelector('small').textContent = granted ? '仍需定期备份' : '由浏览器决定是否允许';
      persist.disabled = granted;
    }
    navigator.storage.persisted?.().then(show).catch(() => {});
    persist.onclick = async () => {
      const granted = await navigator.storage.persist().catch(() => false);
      show(granted);
      if (!granted) toast('浏览器未授予持久存储，请定期备份。');
    };
  }
}

function offerDownload(dialog, blob, extension) {
  const output = dialog.querySelector('.output');
  const name = `願い-${dayKey()}-${time(Date.now()).replace(':','')}.${extension}`;
  const url = URL.createObjectURL(blob);
  dialog.addEventListener('close', () => setTimeout(() => URL.revokeObjectURL(url), 30000));
  const size = blob.size < 1048576 ? Math.ceil(blob.size/1024) + ' KB' : (blob.size/1048576).toFixed(2) + ' MB';
  output.innerHTML = `<a class="primary wide" download="${name}" href="${url}">${icon('download',19)}${extension === 'zip' ? '下载 ZIP' : '下载备份'}</a>
    <p>${name} · ${size}</p>`;
  const files = [new File([blob],name,{type:blob.type})];
  if (navigator.canShare?.({ files })) {
    const share = document.createElement('button');
    share.className = 'wide share';
    share.innerHTML = icon('share',19) + '存储到“文件”或分享';
    share.onclick = async () => {
      try { await navigator.share({files}); } catch (error) {
        if (error.name !== 'AbortError') toast('分享失败，请使用下载按钮。');
      }
    };
    output.append(share);
  }
}

async function archiveSheet() {
  if (!await confirmAction('导出未加密的 ZIP 文件？',
    '任何拿到此文件的人都可以阅读日记和查看原图。此文件用于阅读，恢复数据请使用加密备份。','继续导出')) return;
  const dialog = sheet('settings archive-view', '导出可读文件', `
    ${sheetBar('导出可读文件')}
    <div class="scroll">
      <div class="intro">${icon('download', 30)}<h3>正在整理日记和照片…</h3>
        <p>文件未加密，请保存在安全的位置。</p>
      </div>
      <div class="output"></div>
    </div>`);
  try {
    const { createArchive } = await import('./archive.js');
    const blob = await createArchive();
    if (!dialog.open) return;
    dialog.querySelector('h3').textContent = '可读文件已生成';
    offerDownload(dialog, blob, 'zip');
  } catch (error) {
    dialog.querySelector('h3').textContent = '导出失败';
    dialog.querySelector('p').textContent = error.message;
  }
}

function backupSheet(restore, onRestore) {
  let busy = false;
  const title = restore ? '从备份恢复' : '导出加密备份';
  const dialog = sheet('settings backup', title, `
    ${sheetBar(title)}
    <div class="scroll">
      <div class="intro">${icon(restore ? 'restore' : 'lock',30)}
        <h3>${restore ? '选择願い备份文件' : '设置备份密码'}</h3>
        <p>${restore ? '校验文件后，你可以先查看备份摘要。' : '请妥善保管密码，忘记后无法恢复备份。'}</p>
      </div>
      <form autocomplete="off">
        <div class="group">
          ${restore ? '<label class="file-pick">选择 .diary 文件<input type="file" required></label>' : ''}
          <input type="password" aria-label="备份密码" autocomplete="off" placeholder="${restore ? '备份密码' : '备份密码（至少 8 位）'}" required>
          ${restore ? '' : '<input type="password" autocomplete="off" placeholder="再次输入密码" aria-label="确认密码" required>'}
        </div>
        <p class="error" role="alert"></p>
        <button type="submit" class="primary wide">${restore ? '验证备份' : '生成备份'}</button>
      </form>
      <div class="output"></div>
    </div>`, target => { if (!busy) target.close(); });
  const form = dialog.querySelector('form');
  const submit = form.querySelector('button');
  const [password, confirm] = form.querySelectorAll('input[type=password]');
  const feedback = form.querySelector('.error');
  const action = submit.textContent;
  function setBusy(flag) {
    busy = flag;
    dialog.querySelector('[data-close]').disabled = flag;
    submit.disabled = flag;
    submit.textContent = flag ? '正在处理…' : action;
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    if (!restore && confirm.value !== password.value) {
      feedback.textContent = '两次输入的密码不一致。';
      return;
    }
    setBusy(true);
    feedback.textContent = '';
    try {
      if (restore) {
        const backup = await readBackup(form.querySelector('input[type=file]').files[0],password.value);
        const stamp = dayKey(new Date(backup.exportedAt)) + ' ' + time(backup.exportedAt);
        if (await confirmAction('用备份替换本机数据？',
          `${stamp} 的备份包含 ${backup.entries.length} 篇日记和 ${backup.photos.length} 张照片。恢复将覆盖当前全部日记和照片，无法撤销。`, '替换并恢复')) {
          await restoreBackup(backup);
          dialog.close();
          onRestore();
          toast('日记和照片已恢复');
        }
      } else {
        const blob = await createBackup(password.value);
        form.hidden = true;
        dialog.querySelector('.intro h3').textContent = '加密备份已生成';
        dialog.querySelector('.intro p').textContent = '请保存到可靠的位置，备份密码无法找回。';
        offerDownload(dialog, blob, 'diary');
      }
      form.reset();
    } catch (error) {
      feedback.textContent = error.message || '处理失败，请检查文件及设备可用空间。';
    } finally {
      setBusy(false);
    }
  };
}
