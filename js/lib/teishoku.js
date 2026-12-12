// =============================================================
// お盆の定食セット：主菜に合う副菜を、在庫の中から選ぶ
// 設計書の「主菜との合わせ方」の表（SIDE_PAIRING）を使います。汁物はいつも味噌玉。
// =============================================================
import { SIDE_PAIRING } from '../data/recipes.js';
import { getRecipe } from './recipes.js';
import { sideServings } from './stock.js';

// その主菜に合う副菜の id のリスト
export function pairingIds(recipe) {
  if (recipe.genre === '麺・パスタ') return SIDE_PAIRING[recipe.sub || 'パスタ'] || [];
  return SIDE_PAIRING[recipe.genre] || [];
}

// { inStock: [{ recipe, servings }], missing: [recipe] }
export function suggestSides(recipe) {
  const inStock = [];
  const missing = [];
  for (const id of pairingIds(recipe)) {
    const side = getRecipe(id);
    if (!side) continue;
    const servings = sideServings(id);
    if (servings > 0) inStock.push({ recipe: side, servings });
    else missing.push(side);
  }
  return { inStock, missing };
}
