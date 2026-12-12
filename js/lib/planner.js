// =============================================================
// おまかせセット：足りない袋数ぶんの料理を選ぶ
// -------------------------------------------------------------
// 1品ずつ、いちばん「点数」がよい料理を足していきます。点数の考え方：
//   ① 冷蔵庫の残り物を使い切れる      … 使われない残り物は、ムダとして2倍重く数える
//   ② 買ったパックや袋を使い切れる    … 同じ食材を使う料理どうしだと、パックの余りが減る
//   ③ 肉の種類とジャンルがかぶりすぎない … 同じものが重なるほど点数を下げる
//   そのほか：★が高い料理は少し出やすく、冷凍庫にもうある料理・週末に時間がかかる料理は少し出にくく
//   「ほかの組み合わせ」を押すと、くじ引きの番号（seed）が変わって、少しちがう組み合わせになります
// =============================================================
import { getMainRecipes, getRecipe, countsAsBag } from './recipes.js';
import { weekendItems, weekdayItems, computeLines, wasteScore, leftoverList } from './calc.js';
import { ratingBonusDays } from './ratings.js';
import { getBags } from './stock.js';

const W = {
  waste: 3,       // ムダ（余り）1袋分あたり
  sameMain: 1.2,  // 同じ肉の種類が重なったとき（重なるほど大きく）
  sameGenre: 0.8, // 同じジャンルが重なったとき
  inStock: 0.8,   // 冷凍庫にもう同じ料理があるとき（1袋ごと）
  heavy: 1.5,     // 週末に時間がかかる料理
  rating: 0.4,    // ★1つあたり
  jitter: 3,      // くじ引きのゆらぎ（大きいほど「ほかの組み合わせ」で変わりやすい）
};

// 決まった番号から、0〜1のばらばらな数を作る（同じ番号なら同じ結果になる）
function rand(seed, text) {
  let h = 2166136261 ^ seed;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

export function candidates() {
  return getMainRecipes().filter(countsAsBag);
}

// 料理の組み合わせ全体の「ムダ」
// 当日足すもの（キャベツ・豆腐など）も、冷蔵庫の残り物を使い切れるので一緒に数える
export function setWaste(ids, fridge) {
  const items = ids.flatMap((id) => [...weekendItems(getRecipe(id)), ...weekdayItems(getRecipe(id))]);
  const { lines, fridgeLeft } = computeLines(items, fridge);
  return { score: wasteScore(lines, fridgeLeft), lines, fridgeLeft };
}

// すでに選んだ料理（others）に、料理 r を足したときの点数（小さいほどよい）
export function costOf(r, others, fridge, seed, extraIds = []) {
  const ids = [...others, ...extraIds, r.id];
  let cost = W.waste * setWaste(ids, fridge).score;
  const otherRecipes = others.map(getRecipe);
  const sameMain = otherRecipes.filter((o) => o.main === r.main && o.mainNote === r.mainNote).length;
  const sameGenre = otherRecipes.filter((o) => o.genre === r.genre).length;
  const dup = others.filter((id) => id === r.id).length;
  cost += W.sameMain * sameMain * sameMain;
  cost += W.sameGenre * sameGenre * sameGenre;
  cost += dup * 6; // 同じ料理を2回は、よほどでないと選ばない
  cost += W.inStock * getBags().filter((b) => b.recipeId === r.id).length;
  if (r.effort === '時間がかかる') cost += W.heavy;
  cost -= W.rating * ratingBonusDays(r.id);
  cost += W.jitter * rand(seed, r.id);
  return cost;
}

// 足りない袋数ぶん、おまかせで選ぶ
// start に今の料理を渡すと、それを残したまま足りない分だけ選んで、足した料理だけを返す
export function suggestSet(bagsNeeded, fridge, seed, start = []) {
  const chosen = [...start];
  let bags = 0;
  const list = candidates();
  while (bags < bagsNeeded) {
    let best = null;
    let bestCost = Infinity;
    for (const r of list) {
      // ロール餃子（2袋）は、残りが1袋のときは選ばない
      if ((r.yield || 1) > bagsNeeded - bags) continue;
      const c = costOf(r, chosen, fridge, seed);
      if (c < bestCost) { bestCost = c; best = r; }
    }
    if (!best) break;
    chosen.push(best.id);
    bags += best.yield || 1;
  }
  return chosen.slice(start.length);
}

// 入れ替えの候補：index 番目の料理を入れ替えるとき、よい順に並べる
export function swapOptions(ids, index, fridge, seed) {
  const others = ids.filter((_, i) => i !== index);
  return candidates()
    .map((r) => {
      const next = [...others, r.id];
      const w = setWaste(next, fridge);
      return { recipe: r, cost: costOf(r, others, fridge, seed), leftovers: leftoverList(w.lines, w.fridgeLeft) };
    })
    .sort((a, b) => a.cost - b.cost);
}
