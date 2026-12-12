// =============================================================
// レシピの材料・手順を、画面に出せる形に直す道具
// =============================================================

// HTMLに入れる前に、< や & などの記号を安全な形にする
export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 「1と1/2」→ 1.5、「1/2」→ 0.5、「2〜3」→ 3（幅があるときは多いほう）
export function parseQty(q) {
  if (q == null || q === '') return null;
  let s = String(q).trim();
  if (s.includes('〜')) s = s.split('〜').pop();
  let total = 0;
  for (const part of s.split('と')) {
    if (part.includes('/')) {
      const [a, b] = part.split('/').map(Number);
      total += a / b;
    } else {
      total += Number(part);
    }
  }
  return Number.isFinite(total) ? total : null;
}

// 大さじ・小さじは「大さじ2」のように単位を前に書く
const PREFIX_UNITS = ['大さじ', '小さじ'];

// '名前|量|単位|メモ' の文字を、材料のデータにする
export function parseItem(str) {
  if (typeof str !== 'string') return str; // もうデータになっているとき
  let opt = false;
  let s = str;
  if (s.startsWith('?')) { opt = true; s = s.slice(1); }
  const [name = '', qty = '', unit = '', note = ''] = s.split('|');
  return { name, qty, amount: parseQty(qty), unit, note, opt };
}

// 材料のデータを「玉ねぎ1/2個（薄切り）」のような文字にする
export function formatItem(item) {
  const it = parseItem(item);
  let text = it.name;
  if (it.qty) {
    text += PREFIX_UNITS.includes(it.unit) ? `${it.unit}${it.qty}` : `${it.qty}${it.unit}`;
  } else if (it.unit) {
    text += it.unit; // 少々・適量・たっぷり など
  }
  const notes = [];
  if (it.note) notes.push(it.note);
  if (it.opt) notes.push('お好みで');
  if (notes.length) text += `（${notes.join('・')}）`;
  return text;
}

// 数字を「1/2」「1と1/2」のような読みやすい形にする（合算した量の表示用）
export function formatNumber(n) {
  if (n == null) return '';
  const whole = Math.floor(n + 1e-9);
  const frac = n - whole;
  const fracs = [[1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [3 / 4, '3/4']];
  if (frac < 0.01) return String(whole);
  for (const [v, label] of fracs) {
    if (Math.abs(frac - v) < 0.02) return whole ? `${whole}と${label}` : label;
  }
  return String(Math.round(n * 10) / 10);
}

// 「、」で区切る。ただし（ ）の中の「、」では区切らない
export function splitList(text) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '（' || ch === '(') depth++;
    if (ch === '）' || ch === ')') depth--;
    if (ch === '、' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

// 文章の中の {{600Wのとき|1000Wのとき}} を、選んだW数のほうにする
export function applyWatt(text, watt) {
  return String(text ?? '').replace(/\{\{([^|}]*)\|([^}]*)\}\}/g, (_, a, b) => (Number(watt) === 1000 ? b : a));
}

// 手順のデータをそろえる。'文章' でも { t, min } でもOKにする
export function normStep(step) {
  if (typeof step === 'string') return { t: step };
  return step;
}

// 手順のタイマーの秒数（W数によって変わるものもある）
export function stepSeconds(step, watt) {
  const s = normStep(step);
  if (s.min) return Math.round(s.min * 60);
  if (Array.isArray(s.sec)) return Number(watt) === 1000 ? s.sec[1] : s.sec[0];
  if (s.sec) return s.sec;
  return 0;
}

// 秒数を「5分」「1分10秒」「30秒」の形にする
export function formatSeconds(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m && s) return `${m}分${s}秒`;
  if (m) return `${m}分`;
  return `${s}秒`;
}

// 材料グループを、1行ずつの文字のリストにする（設計書の書き方を優先）
export function groupLines(items, display) {
  if (display) return splitList(display);
  return (items || []).map(formatItem);
}
