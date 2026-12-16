// =============================================================
// 買い物リスト
// -------------------------------------------------------------
// 週末タブ（#/shopping）
//   ① 週末の仕込みで使うもの（主菜の袋＋副菜）… 冷蔵庫の残り物を差し引き、パック・袋の数で
//   ② 調味料・家にあるもの … 「家にある」にチェックすると外れる（次の週も覚えておく）
// 平日タブ（#/weekday-shop）と、調理モードの最初のページ
//   平日に、料理ごとに買うもの（当日足すもの・タレ）… その料理を作る日に買えるように、料理ごとに分ける
//   冷蔵庫の残り物は、週末に使ったあと残る分を、料理の順に当てる
// 1つの食材は「使う量 ｜ 冷蔵庫にある ｜ 買う量」の3つのマスで見せる。
// =============================================================
import { esc } from '../lib/format.js';
import { getRecipe } from '../lib/recipes.js';
import { getPlan, updatePlan, getFridge, getPantry, togglePantry, allItems } from '../lib/plan.js';
import { computeLines, fmtNeed, fmtAmount, fmtPacks, weekendItems, weekdayItems, isByWeight } from '../lib/calc.js';
import { toast, copyText } from '../lib/ui.js';

const CAT_ORDER = ['肉・魚', '野菜', '冷凍野菜', '卵・豆腐・乳製品', '主食・麺・皮', '缶詰・乾物', '調味料', 'そのほか'];
const EPS = 1e-6;
const byCat = (a, b) => CAT_ORDER.indexOf(a.m.cat) - CAT_ORDER.indexOf(b.m.cat);

// 冷蔵庫の量（have）を、行に書きこむ
function withHave(lines, fridge) {
  for (const l of lines) l.have = fridge[l.name] || 0;
  return lines;
}

// 買い物リストのデータを作る（画面と「送る」の両方で使う）
//   weekend : ① の行
//   days    : ② [{ recipe, index, lines }] 料理ごと
//   pantry  : ③ 調味料（週末と平日を合わせた量）
export function buildShopping(plan = getPlan()) {
  const fridge = getFridge();
  // ① 週末：主菜の袋＋副菜（回分をかける）
  const wItems = [
    ...plan.recipeIds.flatMap((id) => weekendItems(getRecipe(id))),
    ...plan.sides.flatMap((x) => weekendItems(getRecipe(x.id), x.n)),
  ];
  const w = computeLines(wItems, fridge);
  const weekend = withHave(w.lines, fridge).filter((l) => !l.m.pantry).sort(byCat);

  // ② 平日：料理ごと。冷蔵庫には「週末に使った残り」と「買ったパックの余り」が入っているとして、
  //    料理ごとに別々に計算する（どの料理を先に作っても、その料理に必要な分がちゃんと出るように。
  //    ほかの平日の料理で買ったものは、あてにしない）
  const addLeftovers = (fridgeLeft, lines) => {
    const next = { ...fridgeLeft };
    for (const l of lines) if (l.leftover > EPS && l.m.sell && !l.m.pantry) next[l.name] = (next[l.name] || 0) + l.leftover;
    return next;
  };
  const base = addLeftovers(w.fridgeLeft, w.lines);
  const days = plan.recipeIds.map((id, index) => {
    const r = getRecipe(id);
    const items = weekdayItems(r);
    const c = computeLines(items, { ...base });
    const lines = withHave(c.lines, base).filter((l) => !l.m.pantry).sort(byCat);
    return { recipe: r, index, lines };
  }).filter((d) => d.lines.length);

  // ③ 調味料：全部合わせて
  const { wItems: aw, dItems: ad } = allItems(plan);
  const pantry = computeLines([...aw, ...ad], {}).lines.filter((l) => l.m.pantry);
  return { weekend, days, pantry };
}

// 1つの料理の、平日に買い足すもの
//   今週の料理なら「平日の買い足しリスト」と同じ行・同じチェック
//   今週の料理でなければ（前の週の袋など）、いまの冷蔵庫の残り物を差し引いて計算する
export function dayShopFor(recipeId, plan = getPlan()) {
  const d = buildShopping(plan).days.find((x) => x.recipe.id === recipeId);
  if (d) return d.lines.map((l) => ({ l, key: `d:${d.index}:${l.name}` }));
  const fridge = getFridge();
  const c = computeLines(weekdayItems(getRecipe(recipeId)), fridge);
  return withHave(c.lines, fridge).filter((l) => !l.m.pantry).sort(byCat)
    .map((l) => ({ l, key: `c:${recipeId}:${l.name}` }));
}

// 1つの料理で当日使うものを全部（調理モードの最初のページ用）
//   冷蔵庫にある・家にあるもの → 最初からチェック済み、買わないといけないもの → チェックなし
//   チェックは自分で付け外しできる（冷蔵庫の残り物の量がちがうこともあるので）
export function dayAllFor(recipeId, plan = getPlan()) {
  const have = getPantry();
  const checks = plan.shopChecks;
  const stateOf = (key, def) => (key in checks ? !!checks[key] : def);
  const shop = dayShopFor(recipeId, plan).map(({ l, key }) => {
    const def = l.optOnly || enoughOf(l);
    return {
      key, name: l.name, use: l.optOnly ? 'お好みで' : fmtNeed(l) || '少し',
      status: l.optOnly ? 'お好みで' : enoughOf(l) ? '冷蔵庫にある' : `買う：${buyText(l)}`,
      buy: !def, checked: stateOf(key, def),
    };
  });
  const pantry = computeLines(weekdayItems(getRecipe(recipeId)), {}).lines.filter((l) => l.m.pantry).map((l) => {
    const key = `p:${recipeId}:${l.name}`;
    const def = !!have[l.name] || l.optOnly;
    return {
      key, name: l.name, use: l.optOnly ? 'お好みで' : fmtNeed(l) || '少し',
      status: def ? '家にある' : '家にあるか確認', buy: !def, checked: stateOf(key, def),
    };
  });
  return [...shop, ...pantry];
}

// 買わないといけないものがあるか（冷蔵庫で足りるもの・お好みのものだけなら false）
export function anyToBuy(list) {
  return list.some(({ l }) => !l.optOnly && !enoughOf(l));
}

// 週末の買い物（①）を全部買ったか（週末タブの「買い物リスト」に ✓ をつける）
export function weekendShopDone(plan = getPlan()) {
  if (!plan.recipeIds.length && !plan.sides.length) return false;
  const { weekend } = buildShopping(plan);
  return weekend.every((l) => l.optOnly || isGot(l, `w:${l.name}`, plan.shopChecks));
}

// そろったか（チェックを付けた／外したらそのとおり。さわっていなければ、冷蔵庫で足りるものはそろっている）
const isGot = (l, key, checks) => (key in checks ? !!checks[key] : enoughOf(l));

// 冷蔵庫の分で足りるか（「少し」だけ使うものは、冷蔵庫に少しでもあれば足りるとする）
const enoughOf = (l) => !l.optOnly && (
  (l.need > EPS && l.toBuy <= EPS && !Object.keys(l.other).length)
  || (l.need <= EPS && !Object.keys(l.other).length && (l.have || 0) > EPS)
);

// 「買う量」のマスの文字
function buyText(l) {
  if (l.optOnly) return 'お好みで';
  if (enoughOf(l)) return '買わなくてOK';
  if (l.packs) return fmtPacks(l);
  // 肉など、パックで計算しないものは「足りない分」をそのまま
  if (l.toBuy > EPS && !Object.keys(l.other).length) return fmtAmount(l.m, l.toBuy);
  if (l.m.sell && !l.need && !isByWeight(l.m)) return `1${l.m.sell.unit}くらい`;
  return fmtNeed(l);
}

export function lineHtml(l, key, checks, showUsers) {
  const enough = enoughOf(l);
  // 冷蔵庫で足りるものは最初からチェック済み。外すこともできる（冷蔵庫の量がちがうとき）
  const checked = key in checks ? !!checks[key] : enough;
  const use = l.optOnly ? 'お好みで' : fmtNeed(l) || '少し';
  const have = l.have > EPS ? fmtAmount(l.m, l.have) : 'なし';
  // 売っている単位で買うと、足りない量より多くなるとき
  // 冷蔵庫に少しあるときだけ「足りないのは〇〇」を出す（使う量 − 冷蔵庫）
  // （パックで買うときだけ。肉のように足りない分をそのまま買うものは「買う量」と同じなので出さない）
  const short = l.packs && l.have > EPS && l.toBuy > EPS && !enough ? `足りないのは ${fmtAmount(l.m, l.toBuy)}` : '';
  const notes = [];
  if (short) notes.push(short);
  if (l.leftover > EPS) notes.push(`買ったあと余る ${fmtAmount(l.m, l.leftover)}`);
  if (l.have > l.need + EPS && l.need > EPS) notes.push(`冷蔵庫に ${fmtAmount(l.m, l.have - l.need)} 残る`);
  const users = showUsers ? [...l.recipeIds].map((id) => getRecipe(id)?.name).filter(Boolean).join('・') : '';
  return `
    <li class="shop-line ${checked ? 'got' : ''}">
      <label>
        <input type="checkbox" data-check="${esc(key)}" data-keep="1" ${checked ? 'checked' : ''}>
        <span class="shop-body">
          <span class="shop-head"><span class="shop-name">${esc(l.name)}</span><b class="shop-buy">${esc(buyText(l))}</b></span>
          <span class="shop-grid">
            <span><small>使う量</small>${esc(use)}</span>
            <span><small>冷蔵庫にある</small>${esc(have)}</span>
            <span class="buy"><small>買う量</small>${esc(enough ? 'なし' : buyText(l))}</span>
          </span>
          ${notes.length ? `<span class="muted small">${esc(notes.join('／'))}</span><br>` : ''}
          ${users ? `<span class="muted small">${esc(users)}</span>` : ''}
        </span>
      </label>
    </li>`;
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
  const { weekend, pantry } = buildShopping(plan);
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

    <p class="muted">肉・魚は、必要なグラム（または枚）で出しています。そのほかのパックや袋の量がお店とちがうときは、<a href="#/sell">食材の売り単位</a>で直せます。</p>

    ${weekend.length ? `
      <h2 class="genre-title">① 週末の仕込みで買うもの</h2>
      <p class="muted genre-desc">「使う量」から「冷蔵庫にある」分を引いた分が「買う量」です。肉・魚はグラム（または枚）、そのほかは売っている単位（パック・袋など）で出しています。買ったらチェック。</p>
      <div class="card"><ul class="items shop-list">${weekend.map((l) => lineHtml(l, `w:${l.name}`, checks, true)).join('')}</ul></div>` : ''}

    <p class="muted">平日に料理ごとに買い足すもの（卵・豆腐など）は、<a href="#/weekday-shop">平日タブの「買い足しリスト」</a>に分けました。</p>

    <h2 class="genre-title">② 調味料・家にあるもの</h2>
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
    const need = (l, key) => !isGot(l, key, ch) && !l.optOnly;
    const w = fresh.weekend.filter((l) => need(l, `w:${l.name}`)).map(lineOf);
    const p = fresh.pantry.filter((l) => !h[l.name]).map((l) => `・${l.name}`);
    return ['🛒 買い物リスト', '', '【週末の仕込み】', ...w, ...(p.length ? ['', '【調味料（家にあるか見てね）】', ...p] : [])].join('\n');
  }

  return {
    title: '買い物リスト',
    back: '/weekend',
    html,
    mount(root, rerender) {
      mountShopChecks(root, rerender);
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

// =============================================================
// 平日の買い足しリスト（平日タブ）
// =============================================================
export function weekdayShopScreen() {
  const plan = getPlan();
  const { days } = buildShopping(plan);
  const checks = plan.shopChecks;
  const html = !plan.recipeIds.length
    ? '<p class="empty">今週の料理がまだ選ばれていません。<br>週末タブの「おまかせセット」で選ぶと、ここに出ます。</p>'
    : `
    <p class="muted">その料理を作る日に足すもの（卵・豆腐・麺など）です。食べたい日に、その料理の分だけ買えばOK。「冷蔵庫にある」は、週末の仕込みのあとに残る量です。料理ごとに別々に計算しているので、どの料理を先に作っても大丈夫。同じ食材をほかの料理で買ったら、冷蔵庫にあるかを見てからチェックしてください。</p>
    <button class="btn green" id="send">📤 買い足しリストを送る・コピー</button>
    ${days.length ? days.map((d) => `
      <div class="card">
        <h3 style="margin-top:0"><a href="#/cook/${esc(d.recipe.id)}">🍳 ${esc(d.recipe.name)} ›</a></h3>
        <ul class="items shop-list">${d.lines.map((l) => lineHtml(l, `d:${d.index}:${l.name}`, checks, false)).join('')}</ul>
      </div>`).join('') : '<p class="done-msg">✅ 平日に買い足すものはありません</p>'}
  `;

  function shareText() {
    const fresh = buildShopping(getPlan());
    const ch = getPlan().shopChecks;
    const out = fresh.days.flatMap((day) => {
      const list = day.lines.filter((l) => !isGot(l, `d:${day.index}:${l.name}`, ch) && !l.optOnly).map((l) => `・${l.name} ${buyText(l)}`);
      return list.length ? ['', `【${day.recipe.name}】`, ...list] : [];
    });
    return ['🛒 平日の買い足しリスト', ...out].join('\n');
  }

  return {
    title: '平日の買い足しリスト',
    back: '/weekday',
    html,
    mount(root, rerender) {
      mountShopChecks(root, rerender);
      root.querySelector('#send')?.addEventListener('click', async () => {
        const text = shareText();
        if (navigator.share) {
          try { await navigator.share({ text }); return; } catch (err) { if (err.name === 'AbortError') return; }
        }
        const ok = await copyText(text);
        toast(ok ? '買い足しリストをコピーしました' : 'この開き方ではコピーできませんでした');
      });
    },
  };
}

// 買い物のチェックを保存する（買い物リスト・買い足しリスト・調理モードで共通）
export function mountShopChecks(root, rerender) {
  root.addEventListener('change', (e) => {
    const key = e.target.dataset.check;
    if (!key) return;
    updatePlan((p) => {
      if (e.target.dataset.keep) p.shopChecks[key] = e.target.checked;
      else if (e.target.checked) p.shopChecks[key] = true;
      else delete p.shopChecks[key];
    });
    rerender();
  });
}
