// =============================================================
// 週末の入り口 ＋ 冷蔵庫の残り物
// =============================================================
import { esc, formatNumber } from '../lib/format.js';
import { INGREDIENTS } from '../data/ingredients.js';
import { bagCount, TARGET_BAGS, getSides } from '../lib/stock.js';
import { getPlan, resetPlan, shortage, planBags, getFridge, setFridgeItem } from '../lib/plan.js';
import { masterOf, fmtAmount, roundNice } from '../lib/calc.js';
import { getRecipe } from '../lib/recipes.js';
import { sideShortage, planServings } from '../lib/sides.js';
import { SIDE_TARGET } from '../data/recipes.js';
import { toast } from '../lib/ui.js';
import { weekendShopDone } from './shopping.js';
import { labelsDone } from './prep.js';

// =============================================================
// 週末の入り口
// =============================================================
export function weekendScreen() {
  const plan = getPlan();
  const count = bagCount();
  const need = shortage();
  const chosen = planBags(plan.recipeIds);
  const fridgeCount = Object.keys(getFridge()).length;
  const sideStock = getSides().reduce((n, s) => n + s.servings, 0);
  const sideNeed = sideShortage();

  const step = (no, href, title, sub, done) => `
    <a class="step-row ${done ? 'done' : ''}" href="${href}">
      <span class="step-no">${done ? '✓' : no}</span>
      <span class="body"><span class="name">${esc(title)}</span><br><span class="muted">${esc(sub)}</span></span>
      <span class="arrow">›</span>
    </a>`;

  const html = `
    <div class="card">
      <div class="section-label">今週の仕込み</div>
      <div class="big-num">${need}<small>袋つくろう</small></div>
      <p class="muted" style="margin:4px 0 0">冷凍庫にいま${count}袋（目標${TARGET_BAGS}袋）</p>
      <p class="muted" style="margin:4px 0 0">副菜はいま${sideStock}回分（目標${SIDE_TARGET}回分）→ ${sideNeed ? `${sideNeed}回分つくろう` : '今週は作らなくてOK'}</p>
    </div>

    ${step(1, '#/fridge', '冷蔵庫の残り物', fridgeCount ? `${fridgeCount}品 入っています` : 'まだ何も入っていません', fridgeCount > 0)}
    ${step(2, '#/plan', 'おまかせセット', plan.recipeIds.length ? `${chosen}袋ぶん選んでいます（目標${need}袋）` : `${need}袋ぶん提案します`, plan.recipeIds.length > 0 && chosen >= need)}
    ${step(3, '#/sides', '副菜の作り置き', sideNeed === 0 ? `在庫が${sideStock}回分あるので、今週は作らなくてOK` : plan.sides.length ? plan.sides.map((x) => `${getRecipe(x.id).name} ${x.n}回分`).join('・') : `${sideNeed}回分つくる（在庫 ${sideStock}回分／目標${SIDE_TARGET}回分）`, sideNeed === 0 || planServings(plan.sides) >= sideNeed)}
    ${step(4, '#/shopping', '買い物リスト', weekendShopDone(plan) ? '週末の分は全部買いました' : '週末の仕込みで買うもの（平日の分は平日タブへ）', weekendShopDone(plan))}
    ${step(5, '#/prep', '仕込みモード', plan.stocked ? '在庫に追加しました' : 'まとめて作る順番で案内', plan.stocked)}
    ${step(6, '#/labels', '袋ラベル', labelsDone(plan) ? '全部の袋に書きました' : '袋に料理名と仕込み日を書く', labelsDone(plan))}

    <button class="btn sub" id="reset" style="margin-top:20px">新しい週を始める</button>
    <p class="muted" style="text-align:center">今週選んだ料理と、買い物・仕込みのチェックを消します。<br>冷蔵庫の残り物と、家にある調味料のチェックはそのまま残ります。</p>
  `;
  return {
    title: '週末',
    html,
    mount(root, rerender) {
      root.querySelector('#reset').addEventListener('click', () => {
        if (!confirm('今週選んだ料理と、チェックを消して、新しい週を始めますか？')) return;
        resetPlan();
        rerender();
        toast('新しい週を始めました');
      });
    },
  };
}

// =============================================================
// 冷蔵庫の残り物
// =============================================================
let picking = null; // 量を入れようとしている食材の名前

// 量のボタン：g・ml で数える食材は g・ml で、それ以外は売り単位の分数で
function amountChoices(m) {
  // 肉・魚はグラム（枚・切れで数えるものは数）で
  if (m.cat === '肉・魚') {
    const list = m.base === 'g' ? [50, 100, 150, 200, 300, 400] : [1, 2, 3, 4, 6, 8];
    return list.map((v) => ({ label: `${v}${m.base}`, base: v }));
  }
  if ((m.base === 'g' || m.base === 'ml') && ['パック', '箱', '本'].includes(m.sell.unit)) {
    const list = m.base === 'ml' ? [100, 200, 300, 500] : [50, 100, 150, 200, 300];
    return list.map((v) => ({ label: `${v}${m.base}`, base: v }));
  }
  return [1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 2].map((f) => ({ label: `${formatNumber(f)}${m.sell.unit}`, base: f * m.sell.size }));
}

export function fridgeScreen() {
  const fridge = getFridge();
  const common = INGREDIENTS.filter((m) => m.stock);
  const others = INGREDIENTS.filter((m) => !m.stock && m.sell && !m.pantry && !m.hidden);
  const cats = [...new Set(common.map((m) => m.cat))];

  let picker = '';
  if (picking) {
    const m = masterOf(picking);
    const cur = fridge[picking] || 0;
    picker = `
      <div class="card picker">
        <div class="row-between"><h3 style="margin:0">${esc(m.name)}</h3><button class="small-btn" id="close">閉じる</button></div>
        <p class="muted">残っている量をえらんでください${cur ? `（いま：${esc(fmtAmount(m, cur))}）` : ''}</p>
        <div class="amount-grid">
          ${amountChoices(m).map((c) => `<button class="chip" data-set="${c.base}">${esc(c.label)}</button>`).join('')}
        </div>
        <label class="muted" style="display:block;margin-top:10px">または数字で（${esc(m.base)}）
          <div class="stepper"><input id="manual" class="input" type="number" inputmode="decimal" min="0" step="any" value="${cur ? Math.round(cur * 100) / 100 : ''}"><button id="manual-ok" class="small-btn" style="width:auto">決定</button></div>
        </label>
        ${cur ? '<button class="btn sub" id="remove" style="margin-top:10px">冷蔵庫から消す</button>' : ''}
      </div>`;
  }

  const listHtml = Object.keys(fridge).length
    ? Object.entries(fridge).map(([name, base]) => {
      const m = masterOf(name);
      return `<button class="fridge-item" data-pick="${esc(name)}"><span>${esc(name)}</span><b>${esc(m ? fmtAmount(m, base) : base)}</b></button>`;
    }).join('')
    : '<p class="muted">まだ何も入っていません。下のボタンから選んでください。</p>';

  const html = `
    <div class="card">
      <h3>いま冷蔵庫にある残り物</h3>
      ${listHtml}
    </div>
    ${picker}
    <h2 class="genre-title">よく使う食材</h2>
    ${cats.map((c) => `
      <div class="section-label">${esc(c)}</div>
      <div class="food-grid">
        ${common.filter((m) => m.cat === c).map((m) => `<button class="food-btn ${fridge[m.name] ? 'on' : ''}" data-pick="${esc(m.name)}">${esc(m.name)}</button>`).join('')}
      </div>`).join('')}
    <div class="section-label">そのほかの食材</div>
    <select id="other" class="input">
      <option value="">えらんでください</option>
      ${others.map((m) => `<option value="${esc(m.name)}">${esc(m.name)}</option>`).join('')}
    </select>
    <p class="muted">おまかせセットと買い物リストは、ここに入れた量を使い切るように考えます。仕込みのあとに余った食材は、仕込みモードの最後で、そのままここに引き継げます。</p>
  `;

  return {
    title: '冷蔵庫の残り物',
    back: '/weekend',
    html,
    mount(root, rerender) {
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.pick) { picking = b.dataset.pick; rerender(); window.scrollTo(0, 0); }
        if (b.id === 'close') { picking = null; rerender(); }
        if (b.dataset.set) {
          setFridgeItem(picking, Number(b.dataset.set));
          toast(`${picking}を入れました`);
          picking = null;
          rerender();
        }
        if (b.id === 'manual-ok') {
          setFridgeItem(picking, Number(root.querySelector('#manual').value || 0));
          picking = null;
          rerender();
        }
        if (b.id === 'remove') {
          setFridgeItem(picking, 0);
          picking = null;
          rerender();
        }
      });
      root.querySelector('#other').addEventListener('change', (e) => {
        if (!e.target.value) return;
        picking = e.target.value;
        rerender();
        window.scrollTo(0, 0);
      });
    },
    leave() { picking = null; },
  };
}

export { roundNice };
