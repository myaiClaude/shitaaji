// =============================================================
// 週末の計画（今週作るもの）と、冷蔵庫の残り物・家にある調味料
// -------------------------------------------------------------
// 'plan'   : { recipeIds: [今週作る主菜], sides: [{ id: 副菜, n: 作る回分 }],
//              seed: おまかせのくじ引きの番号, shopChecks: {買ったもの},
//              prepChecks: {仕込みでやったこと}, stocked: 在庫に追加したか }
// 'fridge' : { 食材名: base 単位の量 }   … 冷蔵庫の残り物
// 'pantry' : { 調味料名: true }          … 家にあるので買い物リストから外す（次の週も覚えておく）
// =============================================================
import { load, save } from './store.js';
import { getRecipe } from './recipes.js';
import { bagCount, TARGET_BAGS } from './stock.js';
import { weekendItems, weekdayItems, computeLines } from './calc.js';

const EMPTY_PLAN = { recipeIds: [], sides: [], seed: 1, shopChecks: {}, prepChecks: {}, stocked: false };

export function getPlan() {
  const p = { ...EMPTY_PLAN, ...load('plan', {}) };
  p.recipeIds = p.recipeIds.filter((id) => getRecipe(id));
  // 前の形（sideIds：3倍量で3回分ずつ）から引き継ぐ
  if (p.sideIds) {
    if (!p.sides.length) p.sides = p.sideIds.map((id) => ({ id, n: 3 }));
    delete p.sideIds;
    delete p.sidesDone;
  }
  p.sides = p.sides.filter((s) => getRecipe(s.id) && s.n > 0);
  return p;
}

export function savePlan(p) {
  save('plan', p);
}

export function updatePlan(fn) {
  const p = getPlan();
  fn(p);
  savePlan(p);
  return p;
}

// 新しい週を始める（冷蔵庫の残り物と、家にある調味料のチェックは残す）
export function resetPlan() {
  save('plan', { ...EMPTY_PLAN, seed: Math.floor(Math.random() * 100000) });
}

// 今週作る袋の数（目標10袋 − 今の在庫）
export function shortage() {
  return Math.max(0, TARGET_BAGS - bagCount());
}

// 計画の袋の数（ロール餃子は1回で2袋）
export function planBags(recipeIds) {
  return recipeIds.reduce((n, id) => n + (getRecipe(id)?.yield || 1), 0);
}

// ---------- 冷蔵庫の残り物 ----------
export function getFridge() {
  return load('fridge', {});
}

export function setFridgeItem(name, base) {
  const f = getFridge();
  if (!base || base <= 0) delete f[name];
  else f[name] = base;
  save('fridge', f);
}

export function setFridge(obj) {
  save('fridge', obj);
}

// ---------- 家にある調味料 ----------
export function getPantry() {
  return load('pantry', {});
}

export function togglePantry(name) {
  const p = getPantry();
  if (p[name]) delete p[name];
  else p[name] = true;
  save('pantry', p);
}

// ---------- 計画の材料計算 ----------
// 週末の仕込み＋平日に使うもの、全部を合わせた計算（買い物の数と、1週間後に残りそうな量）
// 副菜は「元のレシピ（1回分）× 作る回分」
export function allItems(plan = getPlan()) {
  const recipes = plan.recipeIds.map(getRecipe);
  return {
    wItems: [
      ...recipes.flatMap((r) => weekendItems(r)),
      ...plan.sides.flatMap((s) => weekendItems(getRecipe(s.id), s.n)),
    ],
    dItems: recipes.flatMap(weekdayItems),
  };
}

export function allCalc(plan = getPlan(), fridge = getFridge()) {
  const { wItems, dItems } = allItems(plan);
  return computeLines([...wItems, ...dItems], fridge);
}
