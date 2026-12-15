// =============================================================
// 冷凍庫の在庫（主菜の袋・副菜の回分）
// -------------------------------------------------------------
// 主菜の袋  ： 'bags'  に [{ id, recipeId, madeOn }] の形で1袋ずつ保存
// 副菜      ： 'sides' に [{ id, recipeId, madeOn, servings }] の形で保存
//              servings は残りの回分（1回分＝2人分）
// 食べた記録： 'eaten' に [{ recipeId, date }] の形で保存
// 保存期限は、仕込み日から2週間（14日）
// =============================================================
import { load, save } from './store.js';
import { today, addDays, daysBetween } from './dates.js';
import { getRecipe, countsAsBag } from './recipes.js';

export const TARGET_BAGS = 10; // 在庫の目標
export const KEEP_DAYS = 14;   // 保存期限（仕込み日から）

const newId = () => Math.random().toString(36).slice(2, 10);

export function expiryOf(madeOn) {
  return addDays(madeOn, KEEP_DAYS);
}

// 期限まであと何日か（0なら今日まで、マイナスは期限切れ）
export function daysLeft(madeOn) {
  return daysBetween(today(), expiryOf(madeOn));
}

const byExpiry = (a, b) => (a.madeOn < b.madeOn ? -1 : a.madeOn > b.madeOn ? 1 : 0);

// ---------- 主菜の袋 ----------
export function getBags() {
  // 消えたレシピの袋は出さない
  return load('bags', []).filter((b) => getRecipe(b.recipeId)).sort(byExpiry);
}

export function bagCount() {
  return getBags().length;
}

export function addBags(recipeId, madeOn, count = 1) {
  const r = getRecipe(recipeId);
  if (!r || !countsAsBag(r)) return;
  const bags = load('bags', []);
  for (let i = 0; i < count; i++) bags.push({ id: newId(), recipeId, madeOn });
  save('bags', bags);
}

export function removeBag(id) {
  const bags = load('bags', []);
  const bag = bags.find((b) => b.id === id);
  save('bags', bags.filter((b) => b.id !== id));
  return bag;
}

export function restoreBag(bag) {
  save('bags', [...load('bags', []), bag]);
}

// 料理ごとにまとめた在庫（期限が近い順）
// [{ recipe, bags: [...], madeOn: いちばん古い仕込み日 }]
export function bagsByRecipe() {
  const map = new Map();
  for (const b of getBags()) {
    if (!map.has(b.recipeId)) map.set(b.recipeId, { recipe: getRecipe(b.recipeId), bags: [] });
    map.get(b.recipeId).bags.push(b);
  }
  return [...map.values()].map((g) => ({ ...g, madeOn: g.bags[0].madeOn }));
}

// 料理を1袋食べた（いちばん期限が近い袋を減らす）
export function eatRecipe(recipeId) {
  const bag = getBags().find((b) => b.recipeId === recipeId);
  if (!bag) return null;
  removeBag(bag.id);
  logEaten(recipeId);
  return bag;
}

// ---------- 副菜 ----------
export function getSides() {
  // 前に別々に入れた「同じ副菜・同じ仕込み日」の分は、ここで1つにまとめておく
  const raw = load('sides', []);
  const merged = [];
  for (const s of raw) {
    const same = merged.find((x) => x.recipeId === s.recipeId && x.madeOn === s.madeOn);
    if (same) same.servings += s.servings; else merged.push({ ...s });
  }
  if (merged.length !== raw.length) save('sides', merged);
  return merged.filter((s) => getRecipe(s.recipeId) && s.servings > 0).sort(byExpiry);
}

export function addSide(recipeId, madeOn, servings = 3) {
  const sides = load('sides', []);
  // 同じ副菜・同じ仕込み日なら、1つにまとめて回分を足す（5回分＋1回分 → 6回分）
  const same = sides.find((s) => s.recipeId === recipeId && s.madeOn === madeOn && s.servings > 0);
  if (same) same.servings += servings;
  else sides.push({ id: newId(), recipeId, madeOn, servings });
  save('sides', sides);
}

// 副菜ごとの残り回分の合計
export function sideServings(recipeId) {
  return getSides().filter((s) => s.recipeId === recipeId).reduce((n, s) => n + s.servings, 0);
}

// 副菜を1回分食べた（期限が近いものから減らす）。元に戻すための情報を返す
export function eatSide(recipeId) {
  const sides = load('sides', []);
  const target = sides.filter((s) => s.recipeId === recipeId && s.servings > 0).sort(byExpiry)[0];
  if (!target) return null;
  target.servings -= 1;
  save('sides', sides.filter((s) => s.servings > 0));
  return { ...target, servings: 1 };
}

export function restoreSide(entry) {
  const sides = load('sides', []);
  const same = sides.find((s) => s.id === entry.id);
  if (same) same.servings += entry.servings;
  else sides.push(entry);
  save('sides', sides);
}

export function removeSideEntry(id) {
  save('sides', load('sides', []).filter((s) => s.id !== id));
}

// ---------- 食べた記録 ----------
export function logEaten(recipeId) {
  const list = load('eaten', []);
  list.push({ recipeId, date: today() });
  save('eaten', list.slice(-300));
}

export function unlogEaten(recipeId) {
  const list = load('eaten', []);
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].recipeId === recipeId) { list.splice(i, 1); break; }
  }
  save('eaten', list);
}
