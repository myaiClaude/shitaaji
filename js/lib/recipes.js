// =============================================================
// レシピを取り出す窓口
// -------------------------------------------------------------
// 画面はレシピを使うとき、必ずここを通します。
// 設計書のレシピ（js/data/recipes.js）に、スマホの中に保存した
//   'recipeEdits' : { レシピid: 編集したレシピ }   … 設計書のレシピを自分で直したもの
//   'userRecipes' : [ 自分で追加したレシピ ]
// を重ねて使います。設計書のレシピのファイル自体は書きかえません。
// =============================================================
import { RECIPES, GENRES } from '../data/recipes.js';
import { load, save } from './store.js';

let cache = null;

export function getAllRecipes() {
  if (!cache) {
    const edits = load('recipeEdits', {});
    const added = load('userRecipes', []).map((r) => ({ ...r, userMade: true }));
    cache = [...RECIPES.map((r) => (edits[r.id] ? { ...edits[r.id], edited: true } : r)), ...added];
  }
  return cache;
}

// 保存したあとに呼んで、次に読むときに作り直す
export function clearRecipeCache() {
  cache = null;
}

export function getRecipe(id) {
  return getAllRecipes().find((r) => r.id === id);
}

// 設計書のもとのレシピ（編集する前のもの）
export function getOriginalRecipe(id) {
  return RECIPES.find((r) => r.id === id);
}

export function isBuiltIn(id) {
  return RECIPES.some((r) => r.id === id);
}

// レシピを保存する（設計書のレシピなら「編集」、それ以外は「追加したレシピ」）
export function saveRecipe(recipe) {
  const clean = { ...recipe };
  delete clean.edited;
  delete clean.userMade;
  if (isBuiltIn(clean.id)) {
    const edits = load('recipeEdits', {});
    edits[clean.id] = clean;
    save('recipeEdits', edits);
  } else {
    const list = load('userRecipes', []);
    const i = list.findIndex((r) => r.id === clean.id);
    if (i >= 0) list[i] = clean;
    else list.push(clean);
    save('userRecipes', list);
  }
  clearRecipeCache();
}

// 設計書のレシピを、元の内容に戻す
export function resetRecipe(id) {
  const edits = load('recipeEdits', {});
  delete edits[id];
  save('recipeEdits', edits);
  clearRecipeCache();
}

// 自分で追加したレシピを消す
export function deleteUserRecipe(id) {
  save('userRecipes', load('userRecipes', []).filter((r) => r.id !== id));
  clearRecipeCache();
}

// 追加するレシピの、新しい番号
export function newRecipeIds() {
  const list = load('userRecipes', []);
  const n = list.reduce((max, r) => Math.max(max, Number(String(r.no).replace(/\D/g, '')) || 0), 0) + 1;
  return { id: `u${Date.now().toString(36)}`, no: `U${n}` };
}

export function getMainRecipes() {
  return getAllRecipes().filter((r) => r.genre !== '副菜');
}

export function getSideRecipes() {
  return getAllRecipes().filter((r) => r.genre === '副菜');
}

export function genreDesc(name) {
  return GENRES.find((g) => g.name === name)?.desc || '';
}

// 冷凍庫の在庫に数えるかどうか（冷凍なしのパスタ3品と副菜は数えない）
export function countsAsBag(recipe) {
  return recipe.genre !== '副菜' && recipe.freeze !== '冷凍なし（当日レンジ）';
}

// 流水解凍が必要か
export function needsThaw(recipe) {
  return recipe.freeze === '当日流水解凍';
}

// 一覧で使う短い冷凍タイプ名
export function freezeShort(freeze) {
  return {
    凍ったまま: '凍ったまま',
    当日流水解凍: '流水解凍＋30分',
    包んで生のまま冷凍: '包んで冷凍',
    完成品冷凍: '完成品',
    '冷凍なし（当日レンジ）': '冷凍なし',
    小分け冷凍: '小分け冷凍',
  }[freeze] || freeze;
}
