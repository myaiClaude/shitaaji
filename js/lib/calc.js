// =============================================================
// 材料の計算：合算・冷蔵庫の残り物の差し引き・パック数・余り
// -------------------------------------------------------------
// 量はいったん食材マスタの base 単位（g・個・大さじ など）に直してから足します。
// 直せない単位（チューブの cm と 小さじ など）は、単位ごとに別々に足します。
// =============================================================
import { INGREDIENT_BY_NAME } from '../data/ingredients.js';
import { parseItem, formatNumber } from './format.js';
import { getRecipe } from './recipes.js';
import { spoonText } from './sides.js';

const EPS = 1e-6;

export function masterOf(name) {
  return INGREDIENT_BY_NAME[name];
}

// 肉・魚は、パックではなくグラム（または枚・切れ）で必要な分だけ買う
// → パック数も「パックの余り」も出さない
export function isByWeight(m) {
  return !!m && m.cat === '肉・魚';
}

// 材料の量を base 単位に直す（直せないときは null）
export function toBase(it) {
  const m = masterOf(it.name);
  if (!m || it.amount == null) return null;
  if (it.unit === m.base) return it.amount;
  if (m.units && m.units[it.unit] != null) return it.amount * m.units[it.unit];
  return null;
}

// 週末の仕込みで使う材料（袋に入れるもの・週末に作るもの）
// ラザニアのように、ほかの料理のソースを使うものは、その材料も足す
// times は何倍にするか（副菜は作る回分）
export function weekendItems(r, times = 1) {
  const out = [];
  for (const g of r.bag || []) {
    for (const raw of g.items) {
      const it = parseItem(raw);
      out.push({ ...it, amount: it.amount == null ? null : it.amount * times, recipeId: r.id });
    }
  }
  for (const u of r.uses || []) {
    const src = getRecipe(u.id);
    if (!src) continue;
    const raws = [...(src.bag || []).flatMap((g) => g.items), ...(u.sauce && src.sauce ? src.sauce.items : [])];
    for (const raw of raws) {
      const it = parseItem(raw);
      if ((u.without || []).includes(it.name)) continue;
      out.push({ ...it, amount: it.amount == null ? null : it.amount * u.ratio, recipeId: r.id });
    }
  }
  return out;
}

// 平日（当日）に使う材料（当日足すもの・当日混ぜるタレ）
export function weekdayItems(r) {
  const times = r.perPerson ? 2 : 1;
  return [...(r.dayOf || []), ...(r.sauce?.items || [])].map((raw) => {
    const it = parseItem(raw);
    return { ...it, amount: it.amount == null ? null : it.amount * times, recipeId: r.id };
  });
}

// 材料のリストを、食材ごとにまとめる
// 返り値：[{ name, m, need, other: {単位: 量}, some, optOnly, recipeIds }]
//   need   : base 単位に直せた量の合計
//   other  : base に直せなかった量（単位ごと）
//   some   : 「少々」「適量」など、量がないものが入っている
//   optOnly: 全部「お好みで」の材料
export function aggregate(items) {
  const map = new Map();
  for (const it of items) {
    const m = masterOf(it.name);
    if (!m || m.hidden) continue; // 水は出さない
    if (!map.has(it.name)) {
      map.set(it.name, { name: it.name, m, need: 0, other: {}, some: false, optOnly: true, recipeIds: new Set() });
    }
    const e = map.get(it.name);
    e.recipeIds.add(it.recipeId);
    if (it.opt) continue; // お好みのものは量に入れない
    e.optOnly = false;
    const base = toBase(it);
    if (base != null) e.need += base;
    else if (it.amount != null) e.other[it.unit] = (e.other[it.unit] || 0) + it.amount;
    else e.some = true;
  }
  return [...map.values()];
}

// まとめた材料から冷蔵庫の残り物を差し引き、買う量と余りを出す
// fridge は { 食材名: base 単位の量 }。使った分を減らした「残りの冷蔵庫」も返す
export function computeLines(items, fridge = {}) {
  const left = { ...fridge };
  const lines = aggregate(items).map((e) => {
    const line = { ...e, fromFridge: 0, toBuy: 0, packs: 0, leftover: 0 };
    if (e.need > EPS) {
      const have = left[e.name] || 0;
      line.fromFridge = Math.min(have, e.need);
      left[e.name] = have - line.fromFridge;
      line.toBuy = e.need - line.fromFridge;
      const s = e.m.sell;
      if (s && line.toBuy > EPS && !isByWeight(e.m)) {
        line.packs = Math.ceil(line.toBuy / s.size - EPS);
        line.leftover = line.packs * s.size - line.toBuy;
      }
    }
    return line;
  });
  for (const k of Object.keys(left)) if (left[k] <= EPS) delete left[k];
  return { lines, fridgeLeft: left };
}

// 余りやすい食材か（売り単位があって、家に常備するものではない）
export function isPerishable(m) {
  return !!(m && m.sell && !m.pantry && !m.keeps);
}

// 「ムダの多さ」の点数。小さいほど食材を使い切れている
//   買ったパックの余り ＋ 使われない冷蔵庫の残り物（こちらは2倍重く数える）
export function wasteScore(lines, fridgeLeft) {
  let score = 0;
  for (const l of lines) {
    if (isPerishable(l.m) && l.leftover > EPS) score += l.leftover / l.m.sell.size;
  }
  for (const [name, amt] of Object.entries(fridgeLeft)) {
    const m = masterOf(name);
    if (isPerishable(m)) score += (2 * amt) / m.sell.size;
  }
  return score;
}

// 余りそうな食材のリスト（表示用）
// keeps: true は日持ちするもの（冷凍・乾物・卵など）。余ってもムダではない
export function leftoverList(lines, fridgeLeft) {
  const out = [];
  for (const l of lines) {
    if (l.m.sell && !l.m.pantry && l.leftover > EPS) out.push({ name: l.name, amount: l.leftover, from: 'buy', keeps: !!l.m.keeps });
  }
  for (const [name, amt] of Object.entries(fridgeLeft)) {
    const m = masterOf(name);
    if (m && amt > EPS) out.push({ name, amount: amt, from: 'fridge', keeps: !!m.keeps });
  }
  return out;
}

// ---------- 量の表示 ----------
const PREFIX = ['大さじ', '小さじ'];
const BASE_SHOWN = ['パック', '箱', '本']; // g・ml の食材で、この売り単位なら g・ml で見せる

// 1/4 か 1/3 きざみの、いちばん近い数にする
export function roundNice(x) {
  const q = Math.round(x * 4) / 4;
  const t = Math.round(x * 3) / 3;
  return Math.abs(q - x) <= Math.abs(t - x) ? q : t;
}

// 1.58本 のように分数で書けない数は、近い分数にして「約」をつける（例：約1と1/2本）
function niceNumber(n) {
  const text = formatNumber(n);
  if (!text.includes('.')) return text;
  const r = roundNice(n);
  return r > 0 ? `約${formatNumber(r)}` : '少し';
}

function withUnit(n, unit) {
  return PREFIX.includes(unit) ? `${unit}${niceNumber(n)}` : `${niceNumber(n)}${unit}`;
}

// base 単位の量を、わかりやすい言い方にする（例：えのき 300 → 「1と1/2袋（300g）」）
export function fmtAmount(m, base) {
  if (base == null) return '';
  if (isByWeight(m)) return withUnit(Math.round(base * 100) / 100, m.base); // 肉はグラム（または枚）で
  const s = m.sell;
  if (!s || s.unit === m.base || !m.base) return withUnit(Math.round(base * 100) / 100, m.base);
  if ((m.base === 'g' || m.base === 'ml') && BASE_SHOWN.includes(s.unit)) return `${Math.round(base)}${m.base}`;
  // 卵（1パック10個）のように、数えられるものをパックで売っているときは「3個」と数で見せる
  if (s.unit === 'パック' && m.base !== 'g' && m.base !== 'ml') return withUnit(Math.round(base * 100) / 100, m.base);
  const n = roundNice(base / s.size);
  const sub = m.base === 'g' || m.base === 'ml' ? `（${Math.round(base)}${m.base}）` : '';
  if (n === 0) return `少し${sub}`;
  return `${formatNumber(n)}${s.unit}${sub}`;
}

// 必要な量の文字（base の量 ＋ 直せなかった量 ＋ 少々）
export function fmtNeed(line) {
  const parts = [];
  if (line.need > EPS) parts.push(fmtAmount(line.m, line.need));
  // 大さじと小さじは合わせて「大さじ13（195ml）」のようにする
  const tsp = (line.other['大さじ'] || 0) * 3 + (line.other['小さじ'] || 0);
  if (tsp > EPS) parts.push(spoonText(Math.round(tsp * 100) / 100));
  for (const [unit, n] of Object.entries(line.other)) {
    if (unit === '大さじ' || unit === '小さじ') continue;
    parts.push(withUnit(Math.round(n * 100) / 100, unit));
  }
  if (line.some && !parts.length) parts.push('少し');
  else if (line.some) parts.push('少々');
  if (line.optOnly) return 'お好みで';
  return parts.join('＋');
}

export function fmtPacks(line) {
  return line.packs ? `${line.packs}${line.m.sell.unit}` : '';
}
