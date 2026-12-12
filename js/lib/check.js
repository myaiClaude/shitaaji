// =============================================================
// レシピデータの自動チェック
// 設定画面の「データのチェック」から実行できます。
// 品数、材料名が食材マスタにあるか、ジャンルや冷凍タイプの書き間違いを調べます。
// =============================================================
import { RECIPES, GENRES, FREEZE_TYPES, MAIN_INGREDIENTS } from '../data/recipes.js';
import { INGREDIENT_BY_NAME } from '../data/ingredients.js';
import { parseItem, normStep } from './format.js';

export function checkRecipes(recipes = RECIPES) {
  const problems = [];
  const mains = recipes.filter((r) => r.genre !== '副菜');
  const sides = recipes.filter((r) => r.genre === '副菜');
  const genreNames = GENRES.map((g) => g.name);
  const freezeNames = FREEZE_TYPES.map((f) => f.name);
  const ids = new Set();

  for (const r of recipes) {
    const where = `${r.no}. ${r.name}`;
    if (ids.has(r.id)) problems.push(`${where}：番号（id）が重なっています`);
    ids.add(r.id);
    if (!genreNames.includes(r.genre)) problems.push(`${where}：ジャンル「${r.genre}」が一覧にありません`);
    if (!freezeNames.includes(r.freeze)) problems.push(`${where}：冷凍タイプ「${r.freeze}」が一覧にありません`);
    if (!MAIN_INGREDIENTS.includes(r.main)) problems.push(`${where}：メインの食材「${r.main}」が一覧にありません`);
    if (!r.dayMin) problems.push(`${where}：当日の時間がありません`);
    if (!r.steps?.length) problems.push(`${where}：手順がありません`);

    const allItems = [
      ...(r.bag || []).flatMap((g) => g.items),
      ...(r.sauce?.items || []),
      ...(r.dayOf || []),
    ];
    for (const raw of allItems) {
      const it = parseItem(raw);
      if (!INGREDIENT_BY_NAME[it.name]) problems.push(`${where}：材料「${it.name}」が食材マスタにありません`);
      if (it.qty && it.amount == null) problems.push(`${where}：「${it.name}」の量「${it.qty}」が読めません`);
    }
    for (const st of [...r.steps, ...(r.bag || []).flatMap((g) => g.steps || [])]) {
      const s = normStep(st);
      if (!s.t) problems.push(`${where}：中身のない手順があります`);
    }
  }

  return {
    mainCount: mains.length,
    sideCount: sides.length,
    timerSteps: recipes.flatMap((r) => r.steps.map(normStep)).filter((s) => s.min || s.sec).length,
    problems,
  };
}
