// =============================================================
// スマホの中（localStorage）にデータを保存・読み出しする道具
// =============================================================
// 保存するデータには、すべて名前の頭に「shitaaji.」をつけています。
// バックアップ（JSONファイル）は、この頭がついたデータをまとめて書き出します。

const PREFIX = 'shitaaji.';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

// ---------- 設定 ----------
const DEFAULT_SETTINGS = { watt: 600 };

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...load('settings', {}) };
}

export function setSetting(name, value) {
  save('settings', { ...getSettings(), [name]: value });
}
