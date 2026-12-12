// =============================================================
// バックアップ（JSONファイル）の書き出し・読み込み
// -------------------------------------------------------------
// スマホの中に保存している「shitaaji.」で始まるデータを全部、1つのファイルにします。
// 読み込むと、今のデータはファイルの中身に置きかわります。
// =============================================================
import { load, save } from './store.js';
import { today } from './dates.js';

const PREFIX = 'shitaaji.';

export function buildBackup() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key.startsWith(PREFIX) && key !== PREFIX + 'timers') {
      data[key.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(key));
    }
  }
  return { app: '下味冷凍', version: 1, exportedAt: new Date().toISOString(), data };
}

export function backupFileName() {
  return `shitaaji-backup-${today()}.json`;
}

// ファイルを書き出す。iPhone では共有画面（「ファイルに保存」など）を出す
export async function exportBackup() {
  const text = JSON.stringify(buildBackup(), null, 2);
  const name = backupFileName();
  const file = new File([text], name, { type: 'application/json' });
  save('lastBackup', today());
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancel';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

// 読み込み。中身をたしかめてから置きかえる
export function parseBackup(text) {
  const obj = JSON.parse(text);
  if (!obj || obj.app !== '下味冷凍' || typeof obj.data !== 'object') {
    throw new Error('このアプリのバックアップファイルではないようです');
  }
  return obj;
}

export function restoreBackup(obj) {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key.startsWith(PREFIX)) keys.push(key);
  }
  keys.forEach((k) => localStorage.removeItem(k));
  for (const [k, v] of Object.entries(obj.data)) localStorage.setItem(PREFIX + k, JSON.stringify(v));
}

export function lastBackupDate() {
  return load('lastBackup', null);
}
