// =============================================================
// 副菜の作り置き：足りない回分の計算・おまかせ・分量の掛け算
// -------------------------------------------------------------
// ・副菜の在庫は「回分」で数える（1回分＝2人分＝元のレシピ1つ分）
// ・目標10回分。週末に「10回分 − 今の在庫」を作る
// ・1品で作るのは5回分まで。1〜5回分なら1品、6〜10回分なら2品になるべく均等に分ける
// ・おまかせは「在庫が少ない副菜」と「今週の主菜のジャンルに合う副菜」を優先
// =============================================================
import { SIDE_TARGET, SIDE_MAX_PER_DISH } from '../data/recipes.js';
import { getRecipe, getSideRecipes } from './recipes.js';
import { getSides, sideServings } from './stock.js';
import { pairingIds } from './teishoku.js';
import { parseItem, formatNumber, normStep, formatSeconds } from './format.js';

// 今ある副菜の在庫（回分）の合計
export function sideTotal() {
  return getSides().reduce((n, s) => n + s.servings, 0);
}

// 今週作る回分（目標 − 在庫）
export function sideShortage() {
  return Math.max(0, SIDE_TARGET - sideTotal());
}

// 足りない回分を、1品5回分までで、なるべく均等に分ける
// 例：0 → []、3 → [3]、7 → [4, 3]、10 → [5, 5]
export function splitServings(need) {
  if (need <= 0) return [];
  const dishes = Math.ceil(need / SIDE_MAX_PER_DISH);
  const base = Math.floor(need / dishes);
  const extra = need % dishes;
  return Array.from({ length: dishes }, (_, i) => base + (i < extra ? 1 : 0));
}

// おまかせ：どの副菜を何回分作るか
// mainIds は今週作る主菜。[{ id, n }] を返す（回分が多いほうが先）
// 1品ずつ選ぶ。2品目は、1品目が合わない主菜に合う副菜を優先する（いろいろな主菜に合わせられるように）
//   点数 ＝ まだ合う副菜がない主菜のうち、合う数 × 2 − 今の在庫（回分）
//   同点なら、表（主菜との合わせ方）で前に書いてある副菜を優先
export function suggestSidePlan(need, mainIds = []) {
  const amounts = splitServings(need);
  if (!amounts.length) return [];
  const mains = mainIds.map(getRecipe).filter(Boolean);
  const sides = getSideRecipes();
  const chosen = [];
  for (const n of amounts) {
    const uncovered = mains.filter((m) => !chosen.some((c) => pairingIds(m).includes(c.id)));
    const best = sides
      .filter((r) => !chosen.some((c) => c.id === r.id))
      .map((r, order) => {
        const ranks = mains.map((m) => pairingIds(m).indexOf(r.id)).filter((i) => i >= 0);
        return {
          id: r.id,
          order,
          score: uncovered.filter((m) => pairingIds(m).includes(r.id)).length * 2 - sideServings(r.id),
          rank: ranks.length ? Math.min(...ranks) : 99,
        };
      })
      .sort((a, b) => b.score - a.score || a.rank - b.rank || a.order - b.order)[0];
    if (!best) break;
    chosen.push({ id: best.id, n });
  }
  return chosen;
}

// 副菜の計画の合計回分
export function planServings(sides) {
  return (sides || []).reduce((n, s) => n + s.n, 0);
}

// ---------- 分量の掛け算と、料理しやすい書き方 ----------
const TSP_PER_TBSP = 3;
const ML_PER_TSP = 5;
const ML_NOTE_FROM_TBSP = 5; // 大さじ5以上なら ml も書き添える

// 小さじの量を「大さじ1と小さじ2」「小さじ1と1/2」「大さじ10（150ml）」のようにする
export function spoonText(tsp) {
  if (tsp <= 0) return '';
  let text;
  if (tsp < TSP_PER_TBSP - 1e-9) {
    text = `小さじ${formatNumber(tsp)}`;
  } else {
    const tbsp = tsp / TSP_PER_TBSP;
    const half = Math.round(tbsp * 2) / 2;
    if (Math.abs(half - tbsp) < 1e-6) {
      text = `大さじ${formatNumber(half)}`; // 大さじ1・大さじ1と1/2 など
    } else {
      const big = Math.floor(tbsp + 1e-9);
      const rest = tsp - big * TSP_PER_TBSP;
      text = `大さじ${big}と小さじ${formatNumber(rest)}`;
    }
  }
  if (tsp / TSP_PER_TBSP >= ML_NOTE_FROM_TBSP - 1e-9) {
    // 計量カップで量りやすいように、きりのいい数でないときは5ml単位で「約」をつける
    const ml = tsp * ML_PER_TSP;
    text += Number.isInteger(ml) && ml % 5 === 0 ? `（${ml}ml）` : `（約${Math.round(ml / 5) * 5}ml）`;
  }
  return text;
}

// メモの中の「150g」のような量も、回分に合わせて掛ける
function scaleNote(note, n) {
  if (!note || n === 1) return note;
  return note.replace(/^(\d+(?:\.\d+)?)(g|ml)$/, (_, num, unit) => `${formatNumber(Number(num) * n)}${unit}`);
}

// 材料1つを n 回分にした文字（例：'にんじん|1/3|本' × 5 → 「にんじん1と2/3本」）
export function scaledItemText(raw, n) {
  const it = parseItem(raw);
  let text = it.name;
  if (it.amount != null) {
    const total = it.amount * n;
    if (it.unit === '小さじ') text += spoonText(total);
    else if (it.unit === '大さじ') text += spoonText(total * TSP_PER_TBSP);
    else text += `${formatNumber(total)}${it.unit}`;
  } else if (it.unit) {
    text += it.unit; // 適量・少々
  }
  const notes = [];
  const note = scaleNote(it.note, n);
  if (note) notes.push(note);
  if (it.opt) notes.push('お好みで');
  if (notes.length) text += `（${notes.join('・')}）`;
  return text;
}

// 手順を n 回分にする（ごま和えのみりんのレンジ時間など、回分で変わるもの）
export function scaledStep(step, n) {
  const s = normStep(step);
  if (!s.secN) return s;
  const s600 = s.secN[0] + s.secN[1] * (n - 1);
  const s1000 = Math.round(s600 * 0.6);
  return {
    ...s,
    t: s.t.replace('{s600}', formatSeconds(s600)).replace('{s1000}', formatSeconds(s1000)),
    sec: [s600, s1000],
  };
}
