// =============================================================
// レシピのカロリー（1人分の目安）
// -------------------------------------------------------------
// 材料（袋に入れるもの・ほかの料理から使う分・当日足すもの・タレ）の合計を、人数で割ります。
//   ・ふつうの料理：1袋＝2人分（1回で2袋できる料理は、材料を袋の数で割ってから）
//   ・1人分ずつ作るパスタ（perPerson）：材料がそのまま1人分
//   ・副菜：1回分＝2人分
//   ・「お好みで」の材料は入れない
//   ・揚げ焼きの油（大さじ3以上）は 1/3 だけ数える
// カロリー表（js/data/kcal.js）にない材料は数えず、missing に名前を返します。
// =============================================================
import { KCAL, FRY_OIL_MIN, FRY_OIL_RATE, RICE_BOWL_KCAL } from '../data/kcal.js';
import { parseItem, parseQty } from './format.js';
import { masterOf } from './calc.js';
import { getRecipe } from './recipes.js';

const OILS = ['油', 'ごま油', 'オリーブオイル'];

// 「2〜3」のような幅のある量は、まんなかで数える
function amountOf(it) {
  if (it.amount != null) return it.amount;
  if (it.qty && it.qty.includes('〜')) {
    const [a, b] = it.qty.split('〜').map((x) => parseQty(x));
    if (a != null && b != null) return (a + b) / 2;
  }
  return null;
}

// 材料1つのカロリー。わからなければ null
export function itemKcal(raw, times = 1) {
  const it = parseItem(raw);
  if (it.opt) return 0;
  const table = KCAL[it.name];
  const amount = amountOf(it);
  if (amount == null) {
    // 量が書いていない（少々・適量・たっぷり など）
    if (!table) return null;
    return (table[it.unit] ?? (it.unit ? 0 : table['']) ?? 0) * times;
  }
  if (!table) return null;
  if (!Object.keys(table).length) return 0; // 塩・こしょう・水など、カロリーがほぼないもの
  let per = table[it.unit];
  let n = amount;
  if (per == null) {
    // 食材マスタの単位の換算（例：えのき1袋＝200g）を使って、表の単位に直す
    const m = masterOf(it.name);
    const toBase = m?.units?.[it.unit];
    if (toBase != null && table[m.base] != null) { per = table[m.base]; n = amount * toBase; }
    else if (m && it.unit === m.base && table[m.base] != null) per = table[m.base];
  }
  if (per == null) return null;
  let k = per * n;
  if (OILS.includes(it.name) && it.unit === '大さじ' && amount >= FRY_OIL_MIN) k *= FRY_OIL_RATE;
  return k * times;
}

// レシピ1人分のカロリー
//   { kcal, missing: [食材名], rice: ご飯を別に食べる料理なら、ご飯1杯のカロリー }
export function recipeKcal(r) {
  if (!r) return null;
  let total = 0;
  const missing = new Set();
  const add = (raw, times = 1) => {
    const k = itemKcal(raw, times);
    if (k == null) missing.add(parseItem(raw).name);
    else total += k;
  };
  const bags = r.yield || 1;
  // 週末に作る分（1回で何袋もできるときは、1袋分にする）
  for (const g of r.bag || []) for (const raw of g.items) add(raw, 1 / bags);
  for (const u of r.uses || []) {
    const src = getRecipe(u.id);
    if (!src) continue;
    const raws = [...(src.bag || []).flatMap((g) => g.items), ...(u.sauce && src.sauce ? src.sauce.items : [])];
    for (const raw of raws) {
      if ((u.without || []).includes(parseItem(raw).name)) continue;
      add(raw, u.ratio / bags);
    }
  }
  // 当日の分（1袋を作るとき）
  for (const raw of [...(r.dayOf || []), ...(r.sauce?.items || [])]) add(raw);
  const people = r.perPerson ? 1 : 2;
  const kcal = total / people;
  // 定食のおかずは、ご飯を別に食べる（うどんなど主食が入っている料理はのぞく）
  const allRaw = [...(r.bag || []).flatMap((g) => g.items), ...(r.dayOf || [])];
  const hasStaple = allRaw.some((raw) => { const m = masterOf(parseItem(raw).name); return m && m.cat === '主食・麺・皮' && !m.name.endsWith('の皮'); });
  const rice = r.genre === '定食おかず' && !hasStaple ? RICE_BOWL_KCAL : 0;
  return { kcal, missing: [...missing], rice };
}

// 「約450kcal」（10の位で丸める）
export function kcalText(n) {
  return `約${Math.round(n / 10) * 10}kcal`;
}
