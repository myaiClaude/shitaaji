// =============================================================
// おまかせセット（今週作る料理を選ぶ） ＋ 副菜の作り置き
// =============================================================
import { esc } from '../lib/format.js';
import { getRecipe, getSideRecipes } from '../lib/recipes.js';
import { getPlan, updatePlan, shortage, planBags, getFridge } from '../lib/plan.js';
import { suggestSet, swapOptions, candidates, setWaste } from '../lib/planner.js';
import { leftoverList, masterOf, fmtAmount } from '../lib/calc.js';
import { sideServings } from '../lib/stock.js';
import { sideShortage, sideTotal, planServings, suggestSidePlan } from '../lib/sides.js';
import { pairingIds } from '../lib/teishoku.js';
import { toast } from '../lib/ui.js';
import { GENRES, SIDE_TARGET, SIDE_MAX_PER_DISH, SIDE_BIG_NOTE } from '../data/recipes.js';

let swapIndex = -1; // 入れ替え中の料理の番号（-1は入れ替えていない）

// 主菜が決まったら、副菜もすぐ提案する
//   （副菜の画面で自分で回分を変えたら sidesManual になり、それからは勝手に変えない）
function autoSides(p) {
  if (p.sidesManual) return;
  p.sides = p.recipeIds.length ? suggestSidePlan(sideShortage(), p.recipeIds) : [];
}

function leftoverText(all) {
  const list = all.filter((x) => !x.keeps);
  if (!list.length) return '余りはほとんどなし';
  return list.slice(0, 4).map((x) => {
    const m = masterOf(x.name);
    return `${x.from === 'fridge' ? '冷蔵庫の' : ''}${x.name} ${fmtAmount(m, x.amount)}`;
  }).join('、') + (list.length > 4 ? ' ほか' : '');
}

function tagsOf(r) {
  return `<span class="tag">${esc(r.genre)}</span><span class="tag">${esc(r.main)}${r.mainNote ? `（${esc(r.mainNote)}）` : ''}</span>${r.yield > 1 ? `<span class="tag">1回で${r.yield}袋</span>` : ''}${r.effort === '時間がかかる' ? '<span class="tag heavy">時間がかかる</span>' : ''}`;
}

function recipeOptions(list) {
  return GENRES.filter((g) => g.name !== '副菜').map((g) => {
    const rs = list.filter((r) => r.genre === g.name);
    if (!rs.length) return '';
    return `<optgroup label="${esc(g.name)}">${rs.map((r) => `<option value="${esc(r.id)}">${esc(r.no)}．${esc(r.name)}</option>`).join('')}</optgroup>`;
  }).join('');
}

export function planScreen() {
  let plan = getPlan();
  // 主菜があって副菜がまだなら、ここで提案しておく
  if (plan.recipeIds.length && !plan.sides.length && !plan.sidesManual && sideShortage() > 0) plan = updatePlan(autoSides);
  const need = shortage();
  const fridge = getFridge();
  const chosenBags = planBags(plan.recipeIds);
  const sideNeed = sideShortage();
  const sideCard = plan.recipeIds.length ? `
    <div class="card">
      <div class="row-between">
        <h3 style="margin:0">🥬 副菜${plan.sidesManual ? '' : '（おまかせ）'}</h3>
        <a class="small-btn" href="#/sides">変える</a>
      </div>
      ${sideNeed === 0
        ? '<p class="muted" style="margin:6px 0 0">在庫が足りているので、今週は作らなくてOK</p>'
        : plan.sides.length
          ? `<ul class="items">${plan.sides.map((x) => `<li>${esc(getRecipe(x.id).name)}　<b>${x.n}回分</b></li>`).join('')}</ul>
             <p class="muted" style="margin:0">足りない${sideNeed}回分を、今週の主菜に合う副菜で作ります。</p>`
          : '<p class="muted" style="margin:6px 0 0">まだ選んでいません</p>'}
    </div>` : '';
  const { lines, fridgeLeft } = setWaste(plan.recipeIds, fridge);
  const allLeft = leftoverList(lines, fridgeLeft);
  const leftovers = allLeft.filter((x) => !x.keeps);
  const keepsLeft = allLeft.filter((x) => x.keeps);
  const usedFromFridge = lines.filter((l) => l.fromFridge > 0);

  const rows = plan.recipeIds.map((id, i) => {
    const r = getRecipe(id);
    let swap = '';
    if (i === swapIndex) {
      const opts = swapOptions(plan.recipeIds, i, fridge, plan.seed).filter((o) => o.recipe.id !== id).slice(0, 8);
      swap = `
        <div class="swap-box">
          <div class="section-label">入れ替えるなら（おすすめ順）</div>
          ${opts.map((o) => `
            <button class="swap-opt" data-swap-to="${esc(o.recipe.id)}">
              <b>${esc(o.recipe.name)}</b> ${tagsOf(o.recipe)}<br>
              <span class="muted">余りそう：${esc(leftoverText(o.leftovers))}</span>
            </button>`).join('')}
          <select class="input" id="swap-any"><option value="">ほかの料理から選ぶ</option>${recipeOptions(candidates())}</select>
          <button class="btn sub" id="swap-cancel" style="margin-top:8px">やめる</button>
        </div>`;
    }
    return `
      <div class="card plan-row">
        <div class="row-between">
          <a href="#/recipe/${esc(r.id)}" class="plan-name">${esc(r.name)}</a>
          <div style="flex:none">
            <button class="small-btn" data-swap="${i}">入れ替え</button>
            <button class="small-btn gray" data-remove="${i}">外す</button>
          </div>
        </div>
        <div>${tagsOf(r)}</div>
        ${swap}
      </div>`;
  }).join('');

  const html = `
    <div class="card">
      <div class="row-between">
        <div><div class="section-label">目標</div><div class="big-num">${need}<small>袋</small></div></div>
        <div style="text-align:right"><div class="section-label">選んでいる</div><div class="big-num ${chosenBags >= need ? 'ok' : ''}">${chosenBags}<small>袋</small></div></div>
      </div>
    </div>

    ${plan.recipeIds.length
      ? `<button class="btn sub" id="reroll">🎲 ほかの組み合わせにする</button>`
      : `<button class="btn" id="suggest">🎲 おまかせで${need}袋ぶん提案する</button>`}
    <p class="muted">選ぶ順番：①冷蔵庫の残り物を使い切る ②同じ食材の料理を組み合わせてパックを使い切る ③肉の種類とジャンルがかぶりすぎない</p>

    ${sideCard}
    ${plan.recipeIds.length ? '<div class="section-label" style="margin-top:12px">今週の主菜</div>' : ''}

    ${rows}

    ${plan.recipeIds.length && chosenBags < need ? `<button class="btn" id="fill">🎲 足りない${need - chosenBags}袋をおまかせで足す</button>` : ''}
    <select class="input" id="add" style="margin:10px 0"><option value="">＋ 料理を自分で追加する</option>${recipeOptions(candidates())}</select>

    ${plan.recipeIds.length ? `
      <div class="card ${leftovers.length ? 'box-label' : ''}">
        <h3>余りそうな食材</h3>
        <p class="muted">袋に入れるものと、当日に足すもの（卵・豆腐など）を合わせて計算しています。</p>
        ${leftovers.length
          ? `<ul class="items">${leftovers.map((x) => `<li>${x.from === 'fridge' ? '🧊 冷蔵庫の' : '🛒 '}${esc(x.name)}：${esc(fmtAmount(masterOf(x.name), x.amount))}${x.from === 'fridge' ? '（使われない）' : '（買ったパックの余り）'}</li>`).join('')}</ul>
             <p class="muted">料理を入れ替えると、計算し直します。</p>`
          : '<p>✅ 買ったパックや袋を、ほとんど使い切れます</p>'}
        ${keepsLeft.length ? `<p class="muted">日持ちするので余ってもOK：${keepsLeft.map((x) => esc(`${x.name} ${fmtAmount(masterOf(x.name), x.amount)}`)).join('、')}</p>` : ''}
        ${usedFromFridge.length ? `<div class="section-label" style="margin-top:10px">冷蔵庫から使うもの</div><ul class="items">${usedFromFridge.map((l) => `<li>${esc(l.name)}：${esc(fmtAmount(l.m, l.fromFridge))}</li>`).join('')}</ul>` : ''}
      </div>
      <a class="btn" href="#/shopping">次へ：買い物リスト ›</a>` : ''}
  `;

  return {
    title: 'おまかせセット',
    back: '/weekend',
    html,
    mount(root, rerender) {
      const suggest = (seedChange) => {
        updatePlan((p) => {
          if (seedChange) p.seed = Math.floor(Math.random() * 100000);
          p.recipeIds = suggestSet(need, fridge, p.seed);
          p.stocked = false;
          autoSides(p);
        });
        swapIndex = -1;
        rerender();
      };
      root.querySelector('#suggest')?.addEventListener('click', () => suggest(false));
      root.querySelector('#reroll')?.addEventListener('click', () => suggest(true));
      root.querySelector('#fill')?.addEventListener('click', () => {
        updatePlan((p) => {
          // 今の料理は残したまま、足りない分だけ選ぶ
          const extra = suggestSet(need - planBags(p.recipeIds), fridge, p.seed + p.recipeIds.length, p.recipeIds);
          p.recipeIds = [...p.recipeIds, ...extra];
          autoSides(p);
        });
        rerender();
      });
      root.querySelector('#add').addEventListener('change', (e) => {
        if (!e.target.value) return;
        updatePlan((p) => { p.recipeIds.push(e.target.value); autoSides(p); });
        rerender();
      });
      root.querySelector('#swap-any')?.addEventListener('change', (e) => {
        if (!e.target.value) return;
        updatePlan((p) => { p.recipeIds[swapIndex] = e.target.value; autoSides(p); });
        swapIndex = -1;
        rerender();
      });
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.swap != null) { swapIndex = Number(b.dataset.swap) === swapIndex ? -1 : Number(b.dataset.swap); rerender(); }
        if (b.dataset.remove != null) {
          updatePlan((p) => { p.recipeIds.splice(Number(b.dataset.remove), 1); autoSides(p); });
          swapIndex = -1;
          rerender();
        }
        if (b.dataset.swapTo) {
          updatePlan((p) => { p.recipeIds[swapIndex] = b.dataset.swapTo; autoSides(p); });
          toast('入れ替えて、余りを計算し直しました');
          swapIndex = -1;
          rerender();
        }
        if (b.id === 'swap-cancel') { swapIndex = -1; rerender(); }
      });
    },
    leave() { swapIndex = -1; },
  };
}

// =============================================================
// 副菜の作り置き：足りない回分を、どの副菜で何回分作るか決める
// （作ったら、仕込みモードの最後の「全部できた！」で在庫に入る）
// =============================================================
export function sidesScreen() {
  const plan = getPlan();
  const sides = getSideRecipes();
  const need = sideShortage();
  const stock = sideTotal();
  const chosen = planServings(plan.sides);
  const mains = plan.recipeIds.map(getRecipe).filter(Boolean);
  const nOf = (id) => plan.sides.find((x) => x.id === id)?.n || 0;

  const html = `
    <div class="card">
      <div class="row-between">
        <div><div class="section-label">今週つくる</div><div class="big-num">${need}<small>回分</small></div></div>
        <div style="text-align:right"><div class="section-label">選んでいる</div><div class="big-num ${need && chosen >= need ? 'ok' : ''}">${chosen}<small>回分</small></div></div>
      </div>
      <p class="muted" style="margin:6px 0 0">副菜の在庫はいま${stock}回分（目標${SIDE_TARGET}回分）。1回分＝2人分です。</p>
    </div>

    ${need === 0
      ? '<p class="done-msg">✅ 在庫が足りているので、今週は副菜を作らなくてOKです</p>'
      : `<button class="btn" id="side-omakase">🎲 おまかせで決める</button>
         <p class="muted">1品5回分まで。足りないのが6回分以上なら2品に分けます。在庫が少ない副菜と、今週の主菜に合う副菜を優先します。</p>`}

    ${sides.map((r) => {
      const n = nOf(r.id);
      const match = mains.filter((m) => pairingIds(m).includes(r.id)).length;
      return `
        <div class="card side-card ${n ? 'on' : ''}">
          <div class="row-between">
            <b>${esc(r.name)}</b>
            <a class="small-btn gray" href="#/recipe/${esc(r.id)}">作り方</a>
          </div>
          <div class="muted">いまの在庫：${sideServings(r.id)}回分${match ? `　今週の主菜${match}品に合う` : ''}</div>
          <div class="stepper" style="margin-top:8px">
            <button class="step-btn" data-side-n="${esc(r.id)}" data-d="-1" ${n <= 0 ? 'disabled' : ''}>−</button>
            <div class="input" style="display:flex;align-items:center;justify-content:center;margin:0"><b>${n}</b>&nbsp;回分</div>
            <button class="step-btn" data-side-n="${esc(r.id)}" data-d="1" ${n >= SIDE_MAX_PER_DISH ? 'disabled' : ''}>＋</button>
          </div>
          ${n >= 4 ? `<p class="note">${esc(SIDE_BIG_NOTE)}</p>` : ''}
        </div>`;
    }).join('')}
    <p class="muted">分量は「元のレシピ（1回分）× 作る回分」で計算して、作り方・買い物リスト・仕込みモードに出します。作ったら、仕込みモードの最後の「全部できた！」で在庫に入ります。</p>
    <p class="muted">おまかせセットで主菜を選ぶと、副菜もおまかせで提案します。ここで回分を変えると、そのあとは主菜を変えても副菜はそのままにします（「おまかせで決める」を押すと、また提案に戻ります）。</p>
    <a class="btn sub" href="#/shopping">次へ：買い物リスト ›</a>
  `;

  return {
    title: '副菜の作り置き',
    back: '/weekend',
    html,
    mount(root, rerender) {
      root.querySelector('#side-omakase')?.addEventListener('click', () => {
        updatePlan((p) => { p.sides = suggestSidePlan(need, p.recipeIds); p.sidesManual = false; });
        toast('副菜を決めました');
        rerender();
      });
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-side-n]');
        if (!b) return;
        const id = b.dataset.sideN;
        updatePlan((p) => {
          const cur = p.sides.find((x) => x.id === id);
          const n = Math.min(SIDE_MAX_PER_DISH, Math.max(0, (cur?.n || 0) + Number(b.dataset.d)));
          if (cur) cur.n = n;
          else p.sides.push({ id, n });
          p.sides = p.sides.filter((x) => x.n > 0);
          p.sidesManual = true;
        });
        rerender();
      });
    },
  };
}
