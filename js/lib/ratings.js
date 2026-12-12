// =============================================================
// 美味しかった評価（★とメモ）
// 'ratings' に { レシピid: { stars: 1〜5, memo: '...' } } の形で保存
// =============================================================
import { load, save } from './store.js';

export function getRating(recipeId) {
  return load('ratings', {})[recipeId] || null;
}

export function setRating(recipeId, stars, memo) {
  const all = load('ratings', {});
  all[recipeId] = { stars, memo: memo || '' };
  save('ratings', all);
}

// おまかせのときの「出やすさ」：★が高いほど、期限が◯日近いのと同じくらい優先する
// ★3（ふつう）や評価なしは 0、★5 は 4日分、★1 は −4日分
export function ratingBonusDays(recipeId) {
  const r = getRating(recipeId);
  if (!r || !r.stars) return 0;
  return (r.stars - 3) * 2;
}
