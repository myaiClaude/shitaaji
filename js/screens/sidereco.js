// =============================================================
// おすすめの副菜とカロリーの表示（レシピ・今日の1袋で使う）
// =============================================================
import { esc } from '../lib/format.js';
import { recommendedSides } from '../lib/teishoku.js';
import { recipeKcal, kcalText } from '../lib/kcal.js';

// 1人分のカロリー（数字）。出せないときは 0
export function kcalOf(r) {
  const k = recipeKcal(r);
  return k && k.kcal > 0 ? k.kcal : 0;
}

// 主菜1人分 ＋ ご飯（定食のおかずのとき）＋ いちばんおすすめの副菜1人分
export function mealKcal(r) {
  const k = recipeKcal(r);
  if (!k || k.kcal <= 0) return null;
  const side = recommendedSides(r)[0];
  const sideK = side ? kcalOf(side.recipe) : 0;
  return { main: k.kcal, rice: k.rice, side, sideK, total: k.kcal + k.rice + sideK };
}

// 一覧用の短い1行（例：🥬 副菜：ごま和え 約140kcal（残り3回分））
export function sideRecoLine(r) {
  const list = recommendedSides(r);
  if (!list.length) return '';
  const s = list[0];
  const k = kcalOf(s.recipe);
  const stock = s.servings > 0 ? `残り${s.servings}回分` : '在庫なし';
  return `<span class="side-reco">🥬 おすすめ副菜：${esc(s.recipe.name)}${k ? ` ${esc(kcalText(k))}` : ''}（${stock}）</span>`;
}

// 一覧用：カロリーの札（主菜だけ）と、ご飯・副菜も入れた合計
export function mealKcalHtml(r) {
  const m = mealKcal(r);
  if (!m) return '';
  const extras = [m.rice ? 'ご飯' : '', m.side ? '副菜' : ''].filter(Boolean).join('と');
  return `<span class="tag kcal">🔥 1人${esc(kcalText(m.main))}</span>${extras ? ` <span class="muted small">${extras}も入れると ${esc(kcalText(m.total))}</span>` : ''}`;
}

// レシピの詳しい画面用：合う副菜を全部（在庫・カロリーつき）
export function sideRecoCard(r) {
  const list = recommendedSides(r);
  if (!list.length) return '';
  return `
    <div class="card">
      <h3 style="margin-top:0">🥬 おすすめの副菜</h3>
      ${list.map((s, i) => {
        const k = kcalOf(s.recipe);
        return `
        <a class="recipe-row" href="#/recipe/${esc(s.recipe.id)}">
          <span class="body">
            <span class="name">${esc(s.recipe.name)}</span>${i === 0 ? ' <span class="tag">いちばんおすすめ</span>' : ''}<br>
            ${k ? `<span class="tag kcal">🔥 1人${esc(kcalText(k))}</span>` : ''}<span class="tag">${s.servings > 0 ? `在庫 残り${s.servings}回分` : '在庫なし'}</span>
          </span>
          <span class="arrow">›</span>
        </a>`;
      }).join('')}
      <p class="muted small" style="margin:6px 0 0">在庫がある副菜から先に出しています。</p>
    </div>`;
}
