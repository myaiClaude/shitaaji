// =============================================================
// 今日の1袋：ジャンルで選ぶか、期限が近い順におまかせ
// =============================================================
import { esc } from '../lib/format.js';
import { bagsByRecipe, daysLeft } from '../lib/stock.js';
import { getMainRecipes, needsThaw } from '../lib/recipes.js';
import { ratingBonusDays, getRating } from '../lib/ratings.js';
import { expiryHtml } from './weekday.js';
import { GENRES } from '../data/recipes.js';
import { mealKcalHtml, sideRecoLine, mealKcal } from './sidereco.js';

let genre = 'すべて';
let sortBy = 'expiry'; // 並び順：expiry＝期限が近い順、kcal＝カロリーが低い順
let pickIndex = -1; // おまかせで何番目の候補を見せているか（-1は未選択）

// おまかせの順番：期限が近いほど・★が高いほど先
function omakaseOrder(groups) {
  return [...groups].sort((a, b) =>
    (daysLeft(a.madeOn) - ratingBonusDays(a.recipe.id)) - (daysLeft(b.madeOn) - ratingBonusDays(b.recipe.id)));
}

function stars(id) {
  const r = getRating(id);
  return r?.stars ? `<span class="stars">${'★'.repeat(r.stars)}</span>` : '';
}

function groupRow(g) {
  const r = g.recipe;
  return `
    <a class="recipe-row" href="#/cook/${esc(r.id)}">
      <span class="body">
        <span class="name">${esc(r.name)}</span>${g.bags.length > 1 ? ` <span class="tag">×${g.bags.length}袋</span>` : ''} ${stars(r.id)}<br>
        ${needsThaw(r) ? '<span class="tag thaw">流水解凍＋30分</span>' : ''}<span class="tag">当日${r.dayMin}分</span><br>
        ${mealKcalHtml(r)}<br>
        ${expiryHtml(g.madeOn)}<br>
        ${sideRecoLine(r)}
      </span>
      <span class="arrow">›</span>
    </a>`;
}

export function todayScreen() {
  const all = bagsByRecipe();
  const genresInStock = GENRES.map((g) => g.name).filter((n) => all.some((x) => x.recipe.genre === n));
  if (genre !== 'すべて' && !genresInStock.includes(genre)) genre = 'すべて';
  const total = (r) => mealKcal(r)?.total ?? 99999;
  const filtered = all.filter((x) => genre === 'すべて' || x.recipe.genre === genre);
  const list = sortBy === 'kcal' ? [...filtered].sort((a, b) => total(a.recipe) - total(b.recipe)) : filtered;
  const order = omakaseOrder(list);
  const noFreeze = getMainRecipes().filter((r) => r.freeze === '冷凍なし（当日レンジ）');
  if (sortBy === 'kcal') noFreeze.sort((a, b) => total(a) - total(b));

  let pickHtml = '';
  if (pickIndex >= 0 && order.length) {
    const g = order[pickIndex % order.length];
    const r = g.recipe;
    pickHtml = `
      <div class="card pick">
        <div class="section-label">おまかせ（${(pickIndex % order.length) + 1} / ${order.length}）</div>
        <div class="pick-name">${esc(r.name)} ${stars(r.id)}</div>
        <div>${needsThaw(r) ? '<span class="tag thaw">流水解凍＋30分</span>' : ''}<span class="tag">${esc(r.genre)}</span><span class="tag">当日${r.dayMin}分</span></div>
        <div style="margin-top:4px">${mealKcalHtml(r)}</div>
        <div>${sideRecoLine(r)}</div>
        <div style="margin:6px 0 12px">${expiryHtml(g.madeOn)}</div>
        <div class="grid2">
          <button class="btn sub" id="next">ほかの候補</button>
          <a class="btn" href="#/cook/${esc(r.id)}">これにする</a>
        </div>
      </div>`;
  }

  const html = `
    <div class="chips" id="genres">
      ${['すべて', ...genresInStock].map((g) => `<button class="chip ${g === genre ? 'on' : ''}" data-genre="${esc(g)}">${esc(g)}</button>`).join('')}
    </div>
    ${order.length ? `<button class="btn" id="omakase">🎲 おまかせで選ぶ</button><p class="muted" style="margin:6px 0 12px">期限が近いものと、★が高いものが先に出ます</p>` : ''}
    ${pickHtml}
    <div class="chips" id="sort">
      <button class="chip ${sortBy === 'expiry' ? 'on' : ''}" data-sort="expiry">期限が近い順</button>
      <button class="chip ${sortBy === 'kcal' ? 'on' : ''}" data-sort="kcal">🔥 カロリーが低い順</button>
    </div>
    <h2 class="genre-title">冷凍庫の袋（${sortBy === 'kcal' ? 'カロリーが低い順' : '期限が近い順'}）</h2>
    ${sortBy === 'kcal' ? '<p class="muted genre-desc">ご飯と副菜も入れた1人分のカロリーで並べています</p>' : ''}
    ${list.length ? list.map(groupRow).join('') : '<p class="empty">冷凍庫に袋がありません</p>'}

    <h2 class="genre-title">ストックがなくても作れる</h2>
    <p class="muted genre-desc">週末の仕込みなし。当日に耐熱容器でチンするだけ（1人分ずつ2つ作る）</p>
    ${noFreeze.map((r) => `
      <a class="recipe-row" href="#/cook/${esc(r.id)}">
        <span class="body"><span class="name">${esc(r.name)}</span> ${stars(r.id)}<br><span class="tag nofreeze">冷凍なし</span><span class="tag">当日${r.dayMin}分</span><br>${mealKcalHtml(r)}<br>${sideRecoLine(r)}</span>
        <span class="arrow">›</span>
      </a>`).join('')}
  `;

  return {
    title: '今日の1袋',
    back: '/weekday',
    html,
    mount(root, rerender) {
      root.querySelector('#genres').addEventListener('click', (e) => {
        const b = e.target.closest('.chip');
        if (!b) return;
        genre = b.dataset.genre;
        pickIndex = -1;
        rerender();
      });
      root.querySelector('#sort').addEventListener('click', (e) => {
        const b = e.target.closest('.chip');
        if (!b) return;
        sortBy = b.dataset.sort;
        rerender();
      });
      root.querySelector('#omakase')?.addEventListener('click', () => { pickIndex = 0; rerender(); });
      root.querySelector('#next')?.addEventListener('click', () => { pickIndex += 1; rerender(); });
    },
  };
}
