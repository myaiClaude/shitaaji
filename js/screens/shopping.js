// =============================================================
// 買い物リスト
// -------------------------------------------------------------
// ① 週末の仕込みで使うもの（主菜の袋＋副菜）… 冷蔵庫の残り物を差し引き、パック・袋の数で
// ② 平日に使うもの（当日足すもの・タレ）    … 卵・豆腐・麺など
// ③ 調味料・家にあるもの                   … 「家にある」にチェックすると外れる（次の週も覚えておく）
// =============================================================
import { esc } from '../lib/format.js';
import { getRecipe } from '../lib/recipes.js';
import { getPlan, updatePlan, getFridge, getPantry, togglePantry, allItems } from '../lib/plan.js';
import { computeLines, aggregate, fmtNeed, fmtAmount, fmtPacks } from '../lib/calc.js';
import { toast, copyText } from '../lib/ui.js';

const CAT_ORDER = ['肉・魚', '野菜', '冷凍野菜', '卵・豆腐・乳製品', '主食・麺・皮', '缶詰・乾物', '調味料', 'そのほか'];

function isPantryItem(l) {
  return l.m.pantry;
}

// 買い物リストのデータを作る（画面と「送る」の両方で使う）
// 同じ食材を2回買わないように、週末と平日の量を合わせてからパック数を出す。
// 週末の仕込みで使うものは①に、平日だけで使うものは②に入れる。
export function buildShopping(plan = getPlan()) {
  const { wItems, dItems } = allItems(plan);
  const all = computeLines([...wItems, ...dItems], getFridge()).lines;
  const wAgg = Object.fromEntries(aggregate(wItems).map((e) => [e.name, e]));
  const dAgg = Object.fromEntries(aggregate(dItems).map((e) => [e.name, e]));
  for (const l of all) { l.w = wAgg[l.name]; l.d = dAgg[l.name]; }
  const notPantry = all.filter((l) => !isPantryItem(l));
  const weekend = notPantry.filter((l) => l.w && !l.w.optOnly);
  const weekday = notPantry.filter((l) => !(l.w && !l.w.optOnly));
  const pantry = all.filter(isPantryItem);
  return { weekend, weekday, pantry };
}

function buyText(l) {
  if (l.optOnly) return 'お好みで';
  if (l.packs) return fmtPacks(l);
  if (l.need > 0 && l.toBuy <= 1e-6) return '冷蔵庫の分で足ります';
  if (l.m.sell && !l.need) return `1${l.m.sell.unit}くらい`;
  return fmtNeed(l);
}

function lineHtml(l, key, checks) {
  const checked = !!checks[key];
  const enough = l.need > 0 && l.toBuy <= 1e-6;
  const sub = [];
  const both = l.w && l.d && !l.w.optOnly && !l.d.optOnly;
  if (both) sub.push(`週末 ${fmtNeed(l.w)}・平日 ${fmtNeed(l.d)}`);
  else if (l.need > 0) sub.push(`使う量 ${fmtNeed(l)}`);
  if (l.fromFridge > 0) sub.push(`冷蔵庫から ${fmtAmount(l.m, l.fromFridge)}`);
  if (l.leftover > 1e-6 && !l.m.pantry) sub.push(`余り ${fmtAmount(l.m, l.leftover)}`);
  const users = [...l.recipeIds].map((id) => getRecipe(id)?.name).filter(Boolean);
  return `
    <li class="shop-line ${checked || enough ? 'got' : ''}">
      <label>
        <input type="checkbox" data-check="${esc(key)}" ${checked || enough ? 'checked' : ''} ${enough ? 'disabled' : ''}>
        <span class="shop-body">
          <span class="shop-name">${esc(l.name)}</span> <b class="shop-buy">${esc(buyText(l))}</b><br>
          ${sub.length ? `<span class="muted">${esc(sub.join('／'))}</span><br>` : ''}
          <span class="muted small">${esc(users.join('・'))}</span>
        </span>
      </label>
    </li>`;
}

function section(title, desc, lines, prefix, checks) {
  if (!lines.length) return '';
  const cats = CAT_ORDER.filter((c) => lines.some((l) => l.m.cat === c));
  return `
    <h2 class="genre-title">${esc(title)}</h2>
    <p class="muted genre-desc">${esc(desc)}</p>
    ${cats.map((c) => `
      <div class="card">
        <div class="section-label">${esc(c)}</div>
        <ul class="items shop-list">${lines.filter((l) => l.m.cat === c).map((l) => lineHtml(l, `${prefix}:${l.name}`, checks)).join('')}</ul>
      </div>`).join('')}`;
}

export function shoppingScreen() {
  const plan = getPlan();
  if (!plan.recipeIds.length && !plan.sides.length) {
    return {
      title: '買い物リスト',
      back: '/weekend',
      html: '<p class="empty">まだ今週の料理が選ばれていません。</p><a class="btn" href="#/plan">おまかせセットへ</a>',
    };
  }
  const { weekend, weekday, pantry } = buildShopping(plan);
  const have = getPantry();
  const checks = plan.shopChecks;
  const pantryNeed = pantry.filter((l) => !have[l.name]);
  const pantryHave = pantry.filter((l) => have[l.name]);

  const html = `
    <div class="card">
      <div class="muted">今週の料理</div>
      <div>${plan.recipeIds.map((id) => esc(getRecipe(id).name)).join('、') || 'なし'}</div>
      ${plan.sides.length ? `<div class="muted" style="margin-top:4px">副菜</div><div>${plan.sides.map((x) => esc(`${getRecipe(x.id).name}（${x.n}回分）`)).join('、')}</div>` : ''}
    </div>
    <button class="btn green" id="send">📤 買い物リストを送る・コピー</button>

    ${section('① 週末の仕込みで使うもの', '冷蔵庫の残り物を差し引いて、売っている単位で出しています。買ったらチェック。', weekend, 'w', checks)}
    ${section('② 平日に使うもの', '当日に足すもの（卵・豆腐・麺など）。日持ちを見て、平日に買い足してもOK。', weekday, 'd', checks)}

    <h2 class="genre-title">③ 調味料・家にあるもの</h2>
    <p class="muted genre-desc">家にあるものは「家にある」を押すと外れます。チェックは次の週も覚えています。</p>
    <div class="card">
      <ul class="items shop-list">
        ${pantryNeed.map((l) => `
          <li class="row-between">
            <span><b>${esc(l.name)}</b> <span class="muted">${esc(fmtNeed(l))}</span></span>
            <button class="small-btn" data-have="${esc(l.name)}">家にある</button>
          </li>`).join('') || '<li class="muted">全部、家にあります</li>'}
      </ul>
    </div>
    ${pantryHave.length ? `
      <details class="card">
        <summary>家にあるので外したもの（${pantryHave.length}）</summary>
        <ul class="items">
          ${pantryHave.map((l) => `<li class="row-between"><span>${esc(l.name)} <span class="muted">${esc(fmtNeed(l))}</span></span><button class="small-btn gray" data-have="${esc(l.name)}">戻す</button></li>`).join('')}
        </ul>
      </details>` : ''}
    <a class="btn sub" href="#/prep" style="margin-top:12px">次へ：仕込みモード ›</a>
  `;

  function shareText() {
    const fresh = buildShopping(getPlan());
    const ch = getPlan().shopChecks;
    const h = getPantry();
    const lineOf = (l) => `・${l.name} ${buyText(l)}`;
    const need = (l, key) => !ch[key] && !(l.need > 0 && l.toBuy <= 1e-6) && !l.optOnly;
    const w = fresh.weekend.filter((l) => need(l, `w:${l.name}`)).map(lineOf);
    const d = fresh.weekday.filter((l) => need(l, `d:${l.name}`)).map(lineOf);
    const p = fresh.pantry.filter((l) => !h[l.name]).map((l) => `・${l.name}`);
    return ['🛒 買い物リスト', '', '【週末の仕込み】', ...w, '', '【平日に使うもの】', ...d, ...(p.length ? ['', '【調味料（家にあるか見てね）】', ...p] : [])].join('\n');
  }

  return {
    title: '買い物リスト',
    back: '/weekend',
    html,
    mount(root, rerender) {
      root.addEventListener('change', (e) => {
        const key = e.target.dataset.check;
        if (!key) return;
        updatePlan((p) => {
          if (e.target.checked) p.shopChecks[key] = true;
          else delete p.shopChecks[key];
        });
        rerender();
      });
      root.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.have) { togglePantry(b.dataset.have); rerender(); }
        if (b.id === 'send') {
          const text = shareText();
          if (navigator.share) {
            try { await navigator.share({ text }); return; } catch (err) { if (err.name === 'AbortError') return; }
          }
          const ok = await copyText(text);
          toast(ok ? '買い物リストをコピーしました' : 'この開き方ではコピーできませんでした');
        }
      });
    },
  };
}
