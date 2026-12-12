// =============================================================
// 食材マスタの「自分で直した分」を重ねる
// -------------------------------------------------------------
//   'sellEdits'       : { 食材名: 売り単位1つあたりの量 }  … 設定画面で直した売り単位
//   'userIngredients' : [ レシピ編集で新しく出てきた食材 ]
// アプリを開いたときと、保存したときに applyMasterChanges() を呼びます。
// =============================================================
import { INGREDIENTS, INGREDIENT_BY_NAME } from '../data/ingredients.js';
import { load, save } from './store.js';

// 設計書どおりの売り単位を覚えておく（「元に戻す」に使う）
const ORIGINAL_SIZE = Object.fromEntries(INGREDIENTS.filter((m) => m.sell).map((m) => [m.name, m.sell.size]));

export function originalSellSize(name) {
  return ORIGINAL_SIZE[name];
}

export function applyMasterChanges() {
  for (const m of load('userIngredients', [])) {
    if (!INGREDIENT_BY_NAME[m.name]) {
      INGREDIENTS.push(m);
      INGREDIENT_BY_NAME[m.name] = m;
    }
  }
  const edits = load('sellEdits', {});
  for (const m of INGREDIENTS) {
    if (!m.sell) continue;
    m.sell.size = edits[m.name] ?? ORIGINAL_SIZE[m.name] ?? m.sell.size;
  }
}

export function setSellSize(name, size) {
  const edits = load('sellEdits', {});
  if (!size || size === ORIGINAL_SIZE[name]) delete edits[name];
  else edits[name] = size;
  save('sellEdits', edits);
  applyMasterChanges();
}

// レシピ編集で、マスタにない食材名が出てきたら「そのほか」として足す
export function addUserIngredient(name, unit) {
  if (!name || INGREDIENT_BY_NAME[name]) return;
  const list = load('userIngredients', []);
  list.push({ name, cat: 'そのほか', base: unit || '' });
  save('userIngredients', list);
  applyMasterChanges();
}
