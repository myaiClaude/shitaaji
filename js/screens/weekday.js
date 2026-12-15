// =============================================================
// 平日のトップ：冷凍庫の在庫と期限
// ＋ 在庫を手で追加する画面
// =============================================================
import { esc } from '../lib/format.js';
import { shortDate, today } from '../lib/dates.js';
import {
  getBags, removeBag, restoreBag, getSides, eatSide, restoreSide, expiryOf, daysLeft,
  TARGET_BAGS, addBags, addSide, logEaten, unlogEaten,
} from '../lib/stock.js';
import { getRecipe, getMainRecipes, getSideRecipes, countsAsBag, needsThaw } from '../lib/recipes.js';
import { GENRES } from '../data/recipes.js';
import { toast } from '../lib/ui.js';

// 期限の表示（あと◯日）。3日以内は赤っぽく、切れていたら「期限切れ」
export function expiryHtml(madeOn) {
  const left = daysLeft(madeOn);
  const cls = left < 0 ? 'exp-over' : left <= 3 ? 'exp-near' : '';
  const text = left < 0 ? '期限切れ' : left === 0 ? '今日まで' : `あと${left}日`;
  return `<span class="exp ${cls}">${text}</span><span class="muted">（期限 ${shortDate(expiryOf(madeOn))}）</span>`;
}

export function weekdayScreen() {
  const bags = getBags();
  const sides = getSides();
  const count = bags.length;
  const pct = Math.min(100, Math.round((count / TARGET_BAGS) * 100));
  const sideTotal = sides.reduce((n, s) => n + s.servings, 0);

  const bagRows = bags.map((b) => {
    const r = getRecipe(b.recipeId);
    const over = daysLeft(b.madeOn) < 0;
    return `
      <div class="stock-row">
        <a class="stock-main" href="#/cook/${esc(r.id)}">
          <span class="name">${esc(r.name)}</span>
          ${needsThaw(r) ? '<span class="tag thaw">流水解凍＋30分</span>' : ''}
          <div>${expiryHtml(b.madeOn)}</div>
          <div class="muted">仕込み ${shortDate(b.madeOn)}</div>
        </a>
        <button class="eat-btn ${over ? 'over' : ''}" data-bag="${esc(b.id)}">${over ? '処分した' : '食べた'}<br><small>−1袋</small></button>
      </div>`;
  }).join('');

  // 副菜は、同じ副菜をまとめて合計の回分で見せる（期限は、いちばん近いもの）
  const sideGroups = [];
  for (const s of sides) {
    const g = sideGroups.find((x) => x.recipeId === s.recipeId);
    if (g) { g.servings += s.servings; g.parts += 1; } else sideGroups.push({ ...s, parts: 1 });
  }
  const sideRows = sideGroups.map((s) => {
    const r = getRecipe(s.recipeId);
    return `
      <div class="stock-row">
        <a class="stock-main" href="#/recipe/${esc(r.id)}">
          <span class="name">${esc(r.name)}</span>
          <span class="tag">残り${s.servings}回分</span>
          <div>${expiryHtml(s.madeOn)}</div>
          ${s.parts > 1 ? '<div class="muted">仕込み日がちがう分も合わせた回分です（食べると期限が近い分から減ります）</div>' : ''}
        </a>
        <button class="eat-btn" data-side="${esc(r.id)}">食べた<br><small>−1回分</small></button>
      </div>`;
  }).join('');

  const html = `
    <div class="card">
      <div class="row-between">
        <div><div class="section-label">冷凍庫の袋</div><div class="big-num">${count}<small> / ${TARGET_BAGS}袋</small></div></div>
        <div style="text-align:right"><div class="section-label">副菜</div><div class="big-num">${sideTotal}<small>回分</small></div></div>
      </div>
      <div class="meter"><div style="width:${pct}%"></div></div>
      <p class="muted" style="margin:6px 0 0">${count >= TARGET_BAGS ? '目標の10袋そろっています' : `あと${TARGET_BAGS - count}袋で目標の10袋`}</p>
    </div>

    <div class="grid2">
      <a class="btn big" href="#/today">🍽<br>今日の1袋</a>
      <a class="btn big green" href="#/line">💬<br>LINEで相談</a>
    </div>
    <a class="btn sub" href="#/weekday-shop" style="margin-bottom:10px">🛒 平日の買い足しリスト（料理ごと）</a>

    <h2 class="genre-title">冷凍庫の袋（期限が近い順）</h2>
    ${bags.length ? bagRows : '<p class="empty">冷凍庫の袋はありません。<br>週末に仕込むか、下のボタンから追加してください。</p>'}

    <h2 class="genre-title">副菜（1回分＝2人分）</h2>
    ${sides.length ? sideRows : '<p class="empty">副菜の在庫はありません</p>'}

    <a class="btn sub" href="#/stock-add" style="margin-top:16px">＋ 在庫を手で追加する</a>
  `;

  return {
    title: '平日',
    html,
    mount(root, rerender) {
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.bag) {
          const bag = removeBag(b.dataset.bag);
          if (!bag) return;
          const r = getRecipe(bag.recipeId);
          const ate = !b.classList.contains('over');
          if (ate) logEaten(bag.recipeId);
          rerender();
          toast(`${r.name}を1袋減らしました`, () => {
            restoreBag(bag);
            if (ate) unlogEaten(bag.recipeId);
            rerender();
          });
        }
        if (b.dataset.side) {
          const entry = eatSide(b.dataset.side);
          if (!entry) return;
          rerender();
          toast(`${getRecipe(b.dataset.side).name}を1回分減らしました`, () => { restoreSide(entry); rerender(); });
        }
      });
    },
  };
}

// =============================================================
// 在庫を手で追加する画面
// =============================================================
export function stockAddScreen() {
  const mains = getMainRecipes().filter(countsAsBag);
  const options = GENRES.filter((g) => g.name !== '副菜').map((g) => {
    const list = mains.filter((r) => r.genre === g.name);
    if (!list.length) return '';
    return `<optgroup label="${esc(g.name)}">${list.map((r) => `<option value="${esc(r.id)}">${esc(r.no)}．${esc(r.name)}</option>`).join('')}</optgroup>`;
  }).join('') + `<optgroup label="副菜（回分）">${getSideRecipes().map((r) => `<option value="${esc(r.id)}">${esc(r.no)}．${esc(r.name)}</option>`).join('')}</optgroup>`;

  return {
    title: '在庫を追加',
    back: '/weekday',
    html: `
      <div class="card form">
        <label>料理
          <select id="recipe" class="input">${options}</select>
        </label>
        <label>仕込み日
          <input id="date" class="input" type="date" value="${today()}" max="${today()}">
        </label>
        <label><span id="unit-label">袋の数</span>
          <div class="stepper">
            <button type="button" data-step="-1">−</button>
            <input id="count" class="input" type="number" inputmode="numeric" min="1" value="1">
            <button type="button" data-step="1">＋</button>
          </div>
        </label>
        <p class="muted" id="hint"></p>
        <button class="btn" id="add">冷凍庫に追加する</button>
      </div>`,
    mount(root) {
      const sel = root.querySelector('#recipe');
      const cnt = root.querySelector('#count');
      const sync = () => {
        const r = getRecipe(sel.value);
        const isSide = r.genre === '副菜';
        root.querySelector('#unit-label').textContent = isSide ? '回分（1回分＝2人分）' : '袋の数';
        cnt.value = r.yield || 1;
        root.querySelector('#hint').textContent = isSide
          ? '1回分＝2人分です。同じ副菜を同じ仕込み日で追加すると、1つにまとめて足します。'
          : r.yield > 1 ? `この料理は1回作ると${r.yield}袋になります。` : '';
      };
      sel.addEventListener('change', sync);
      sync();
      root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
        cnt.value = Math.max(1, Number(cnt.value || 1) + Number(b.dataset.step));
      }));
      root.querySelector('#add').addEventListener('click', () => {
        const r = getRecipe(sel.value);
        const n = Math.max(1, Number(cnt.value || 1));
        const date = root.querySelector('#date').value || today();
        if (r.genre === '副菜') addSide(r.id, date, n);
        else addBags(r.id, date, n);
        toast(`${r.name}を${n}${r.genre === '副菜' ? '回分' : '袋'}追加しました`);
        location.hash = '#/weekday';
      });
    },
  };
}
