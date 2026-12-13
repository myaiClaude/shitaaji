// =============================================================
// 食材の売り単位（1パック何g など）を直す画面  #/sell
// -------------------------------------------------------------
// 買い物リストの「何パック買うか」「いくつ余るか」の計算に使う量です。
// 直した量はこのスマホに保存され（'sellEdits'）、バックアップにも入ります。
// 「元に戻す」で、最初の量にもどせます。
// =============================================================
import { esc, formatNumber } from '../lib/format.js';
import { INGREDIENTS } from '../data/ingredients.js';
import { setSellSize, originalSellSize } from '../lib/master.js';
import { toast } from '../lib/ui.js';

const CAT_ORDER = ['野菜', '冷凍野菜', '卵・豆腐・乳製品', '主食・麺・皮', '缶詰・乾物', '調味料', 'そのほか'];
let query = '';

export function sellScreen() {
  // 売り単位と、量の単位がちがうものだけ（「1本＝1本」のようなものは直すところがない）
  // 肉・魚はグラムで買うので、ここには出さない
  const items = INGREDIENTS.filter((m) => m.sell && !m.hidden && m.sell.unit !== m.base && m.cat !== '肉・魚');
  const shown = items.filter((m) => !query || m.name.includes(query));
  const cats = CAT_ORDER.filter((c) => shown.some((m) => m.cat === c));
  const changed = items.filter((m) => m.sell.size !== originalSellSize(m.name)).length;

  const html = `
    <p class="muted">お店で売っている1パック・1袋の量です。買い物リストの「何パック買うか」「いくつ余るか」の計算に使います。いつも買うお店の量に合わせて直してください。</p>
    <input class="input" type="search" id="sell-q" placeholder="食材の名前でさがす（例：えのき、豆腐）" value="${esc(query)}">
    ${changed ? `<p class="muted">直した食材：${changed}品</p>` : ''}
    ${cats.map((c) => `
      <div class="card">
        <div class="section-label">${esc(c)}</div>
        <ul class="items">
          ${shown.filter((m) => m.cat === c).map((m) => {
            const orig = originalSellSize(m.name);
            const edited = m.sell.size !== orig;
            return `
              <li>
                <div class="sell-row">
                  <b>${esc(m.name)}</b>
                  <span class="sell-edit">1${esc(m.sell.unit)}＝<input class="input" type="number" inputmode="decimal" step="any" min="0" data-sell="${esc(m.name)}" value="${m.sell.size}">${esc(m.base)}</span>
                </div>
                ${edited ? `<div class="sell-row"><span class="muted small">最初は 1${esc(m.sell.unit)}＝${formatNumber(orig)}${esc(m.base)}</span><button class="small-btn gray" data-reset="${esc(m.name)}">元に戻す</button></div>` : ''}
              </li>`;
          }).join('')}
        </ul>
      </div>`).join('') || '<p class="empty">見つかりませんでした</p>'}
    <p class="muted">肉・魚は、買い物リストで必要なグラム（または枚）をそのまま出すので、ここにはありません。にんじん1本、玉ねぎ1個など、1つずつ買うものも直すところがありません。</p>
  `;

  return {
    title: '食材の売り単位',
    back: '/settings',
    html,
    mount(root, rerender) {
      const q = root.querySelector('#sell-q');
      q.addEventListener('change', () => { query = q.value.trim(); rerender(); });
      q.addEventListener('search', () => { query = q.value.trim(); rerender(); });
      root.querySelectorAll('[data-sell]').forEach((inp) => inp.addEventListener('change', () => {
        const v = Number(inp.value);
        if (!(v > 0)) { toast('0より大きい数を入れてください'); rerender(); return; }
        setSellSize(inp.dataset.sell, v);
        toast(`${inp.dataset.sell}の量を直しました`);
        rerender();
      }));
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-reset]');
        if (!b) return;
        setSellSize(b.dataset.reset, null);
        toast(`${b.dataset.reset}を最初の量に戻しました`);
        rerender();
      });
    },
    leave() { query = ''; },
  };
}
