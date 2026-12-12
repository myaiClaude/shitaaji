// =============================================================
// 美味しかった評価（★とメモ）の部品
// 焼き方ガイドの「できあがり」と、レシピ詳細の両方で使います。
// ★が高い料理は、「今日の1袋」のおまかせと、週末のおまかせセットに出やすくなります。
// =============================================================
import { esc } from '../lib/format.js';
import { getRating, setRating } from '../lib/ratings.js';
import { toast } from '../lib/ui.js';

export function ratingHtml(recipeId) {
  const r = getRating(recipeId) || { stars: 0, memo: '' };
  return `
    <div class="rating-box" data-rating="${esc(recipeId)}">
      <h3>美味しかった？</h3>
      <div class="stars-input">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="${n <= r.stars ? 'on' : ''}" aria-label="★${n}">★</button>`).join('')}
      </div>
      <textarea class="input" id="rating-memo" rows="2" placeholder="メモ（例：味が濃いめでよかった、次はネギ多め）">${esc(r.memo)}</textarea>
      <button type="button" class="btn sub" id="rating-save" style="margin-top:8px">評価を保存</button>
    </div>`;
}

export function mountRating(root, rerender) {
  const box = root.querySelector('.rating-box');
  if (!box) return;
  const id = box.dataset.rating;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const memo = box.querySelector('#rating-memo').value;
    if (b.dataset.star) {
      const cur = getRating(id)?.stars || 0;
      const n = Number(b.dataset.star);
      // 同じ★をもう一度押すと、★を消す
      setRating(id, n === cur ? 0 : n, memo);
      rerender();
    }
    if (b.id === 'rating-save') {
      setRating(id, getRating(id)?.stars || 0, memo);
      toast('評価を保存しました');
    }
  });
}
