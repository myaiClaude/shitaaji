// =============================================================
// 画面の小物：下に出るお知らせ（トースト）など
// =============================================================
import { esc } from './format.js';

let toastTimer = null;

// message を数秒だけ下に出す。undo を渡すと「元に戻す」ボタンがつく
export function toast(message, undo) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.innerHTML = `<span>${esc(message)}</span>${undo ? '<button id="toast-undo">元に戻す</button>' : ''}`;
  el.classList.add('show');
  if (undo) {
    el.querySelector('#toast-undo').onclick = () => {
      undo();
      el.classList.remove('show');
    };
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 6000 : 3000);
}

// 文字をコピーする（https でないときのための予備の方法つき）
export async function copyText(text, textarea) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 下の方法でやり直す */ }
  if (textarea) {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    try { return document.execCommand('copy'); } catch { return false; }
  }
  return false;
}
