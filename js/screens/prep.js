// =============================================================
// 仕込みモード ＋ 袋ラベル
// -------------------------------------------------------------
// コンロの上に台（まな板）を置いて作業するので、仕込み全体を3つに分けます：
//   ① 台の上でやること（コンロを使う前に全部）
//        ・まとめて作る袋（凍ったまま・流水解凍）：野菜を切る → 調味料 → 肉 → 野菜をのせる → 平らにして冷凍
//        ・1品ずつ作るもの・副菜の、切る・包むなどの下ごしらえ
//   ② コンロでやること（台をどかしてから）：焼く・炒める・煮る
//   ③ 冷めてからやること（ダイニングテーブルでOK）：包む・小分けにする・重ねる・袋に書く
// 手順がどこに入るかは、データの at（台／火／冷）か、なければ文章から自動で決めます。
// 最後に在庫へ追加し（主菜は袋、副菜は回分）、余った食材を冷蔵庫の残り物に引き継げます。
// =============================================================
import { esc, formatItem, groupLines, applyWatt, normStep, parseItem } from '../lib/format.js';
import { getRecipe } from '../lib/recipes.js';
import { getPlan, updatePlan, allCalc, getFridge, setFridge } from '../lib/plan.js';
import { masterOf, leftoverList, fmtAmount } from '../lib/calc.js';
import { addBags, addSide } from '../lib/stock.js';
import { scaledItemText, scaledStep, planServings } from '../lib/sides.js';
import { today, shortDate } from '../lib/dates.js';
import { getSettings } from '../lib/store.js';
import { toast } from '../lib/ui.js';
import { SIDE_RULES, SIDE_BIG_NOTE } from '../data/recipes.js';
import { wattToggle, mountWattToggle } from './recipes.js';

const BATCH_TYPES = ['凍ったまま', '当日流水解凍'];

// コンロを使う手順か（レンジ・オーブンは台をどかさなくていいので入れない）
const STOVE = /火|焼|炒め|煮|茹で|ゆで|フライパン|鍋|揚げ|沸騰/;
// 切る下ごしらえが必要な材料のメモ
const CUT_NOTE = /切|刻|ひと口大|角|ほぐ|ちぎ|みじん|ささがき/;

// 手順を「台」「火」「冷」に分ける
//   最初にコンロを使う手順より前 → 台、最後にコンロを使う手順より後 → 冷、その間 → 火
export function stepPlaces(steps) {
  const list = steps.map(normStep);
  const auto = list.map((s) => STOVE.test(s.t));
  const first = auto.indexOf(true);
  const last = auto.lastIndexOf(true);
  return list.map((s, i) => {
    if (s.at) return s.at;
    if (first < 0) return '台';
    if (i < first) return '台';
    if (i > last) return '冷';
    return '火';
  });
}

// 材料を「肉」「野菜」「調味料など」に分ける
function kindOf(it) {
  const m = masterOf(it.name);
  if (!m) return 'seasoning';
  if (m.cat === '肉・魚') return 'meat';
  if (m.cat === '野菜' || m.cat === '冷凍野菜' || it.name === 'トマト缶') return 'veg';
  if (m.hidden) return 'none';
  return 'seasoning';
}

function itemsOf(r, kind) {
  const out = [];
  for (const g of r.bag || []) {
    for (const raw of g.items) {
      const it = parseItem(raw);
      if (kindOf(it) !== kind) continue;
      let text = formatItem(it);
      if (g.title.startsWith('肉（')) text += '　※パッケージは開けずに、野菜の袋とまとめる';
      out.push(text);
    }
  }
  return out;
}

function check(key, checks, label, sub = '') {
  return `
    <li class="prep-line ${checks[key] ? 'got' : ''}">
      <label><input type="checkbox" data-check="${esc(key)}" ${checks[key] ? 'checked' : ''}>
        <span><b>${label}</b>${sub ? `<br><span class="muted">${sub}</span>` : ''}</span>
      </label>
    </li>`;
}

// 1品ずつ作るもの・副菜を、同じ形にそろえる
//   { key, r, n（副菜は回分、主菜は1）, isSide, title, groups: [{ title, lines, note }], steps: [{ t, sec, place }] }
function workOf(r, key, n, isSide) {
  const groups = (r.bag || []).map((g) => ({
    title: g.title,
    lines: isSide ? g.items.map((it) => scaledItemText(it, n)) : groupLines(g.items, g.display),
    note: g.note,
  }));
  const raw = (r.bag || []).flatMap((g) => g.steps || []);
  const places = stepPlaces(raw);
  const steps = raw.map((st, i) => ({ ...scaledStep(st, n), place: places[i] }));
  // 「切る」手順が書かれていない料理は、材料のメモ（ひと口大・薄切り など）から切る作業を作る
  const hasCutStep = steps.some((st) => st.place === '台' && /切|ささがき|ほぐ/.test(st.t));
  const cuts = hasCutStep ? [] : (r.bag || []).flatMap((g) => g.items.map(parseItem))
    .filter((it) => it.note && CUT_NOTE.test(it.note))
    .map((it) => (isSide ? scaledItemText(it, n) : formatItem(it)));
  return { key, r, n, isSide, title: isSide ? `${r.name}（${n}回分）` : r.name, groups, steps, cuts };
}

export function prepScreen() {
  const plan = getPlan();
  const watt = Number(getSettings().watt);
  if (!plan.recipeIds.length && !plan.sides.length) {
    return { title: '仕込みモード', back: '/weekend', html: '<p class="empty">まだ今週の料理が選ばれていません。</p><a class="btn" href="#/plan">おまかせセットへ</a>' };
  }
  const checks = plan.prepChecks;
  const entries = plan.recipeIds.map((id, i) => ({ r: getRecipe(id), i }));
  const batch = entries.filter((e) => BATCH_TYPES.includes(e.r.freeze));
  const works = [
    ...entries.filter((e) => !BATCH_TYPES.includes(e.r.freeze)).map(({ r, i }) => workOf(r, `m${i}`, 1, false)),
    ...plan.sides.map((x) => workOf(getRecipe(x.id), `s:${x.id}`, x.n, true)),
  ];

  const sub = (title, desc, body) => body ? `
    <div class="card">
      <h3>${title}</h3>
      ${desc ? `<p class="muted">${esc(desc)}</p>` : ''}
      <ul class="items">${body}</ul>
    </div>` : '';

  const perRecipe = (kind, prefix, withNote) => batch.map(({ r, i }) => {
    const items = itemsOf(r, kind);
    if (!items.length) return '';
    const note = withNote ? (r.bag || []).map((g) => g.note).filter(Boolean).join(' ') : '';
    return check(`${prefix}:${i}`, checks, esc(r.name), esc(items.join('、')) + (note ? `<br>💡 ${esc(note)}` : ''));
  }).join('');

  // ---------- ① 台の上 ----------
  const cutLines = batch.flatMap(({ r, i }) => (r.bag || []).flatMap((g) => g.items.map(parseItem))
    .filter((it) => kindOf(it) === 'veg')
    .map((it) => check(`cut:${i}:${it.name}`, checks, esc(formatItem(it)), esc(r.name)))).join('');

  const batchHtml = batch.length ? `
    <h3 class="sub-title">まとめて作る袋（${batch.length}袋）</h3>
    <p class="muted">冷凍用の保存袋（Mサイズ）を${batch.length}枚用意して、全部の袋で同じ作業を順番にします。肉は2cm角くらいの小さめに切ると、凍ったままでも火が通りやすくなります。</p>
    ${sub('1. 野菜を切る', '先に全部切っておくと、あとがラクです', cutLines)}
    ${sub('2. 全部の袋に調味料を入れて混ぜる', '', perRecipe('seasoning', 'sea', false))}
    ${sub('3. 肉を入れて、袋の上からもむ', '', perRecipe('meat', 'meat', true))}
    ${sub('4. 野菜を上にのせる（混ぜない）', '混ぜると野菜から水が出ます', perRecipe('veg', 'veg', false))}
    ${sub('5. 空気を抜いて、平らにして冷凍', '', batch.map(({ r, i }) => check(`flat:${i}`, checks, esc(r.name), '厚さ1〜2cmに平らに')).join(''))}` : '';

  const stepChecks = (w, place) => w.steps
    .map((st, j) => ({ st, j }))
    .filter(({ st }) => st.place === place)
    .map(({ st, j }) => check(`st:${w.key}:${j}`, checks, esc(applyWatt(st.t, watt))))
    .join('');

  const boardWorks = works.map((w) => {
    const cuts = w.cuts.map((c, j) => check(`cut:${w.key}:${j}`, checks, `✂️ ${esc(c)}`)).join('');
    const steps = stepChecks(w, '台');
    const mats = w.groups.map((g) => `
      <div class="section-label" style="margin-top:8px">${esc(g.title)}</div>
      <ul class="items">${g.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      ${g.note ? `<p class="note">${esc(g.note)}</p>` : ''}`).join('');
    return `
      <div class="card">
        <h3>${esc(w.title)}${w.isSide ? ' <span class="tag">副菜</span>' : ` <span class="tag">${esc(w.r.freeze)}</span>`}</h3>
        <details><summary class="muted">材料を見る</summary>${mats}</details>
        ${cuts || steps ? `<ul class="items">${cuts}${steps}</ul>` : '<p class="muted">台の上でやることはありません</p>'}
        ${w.isSide && w.n >= 4 ? `<p class="note">${esc(SIDE_BIG_NOTE)}</p>` : ''}
      </div>`;
  }).join('');

  // ---------- ② コンロ ----------
  const stoveWorks = works.map((w) => {
    const steps = stepChecks(w, '火');
    return steps ? `<div class="card"><h3>${esc(w.title)}</h3><ul class="items">${steps}</ul></div>` : '';
  }).join('');

  // ---------- ③ 冷めてから ----------
  const coolWorks = works.map((w) => {
    const steps = stepChecks(w, '冷');
    if (!steps) return '';
    return `
      <div class="card">
        <h3>${esc(w.title)}</h3>
        <ul class="items">${steps}</ul>
        ${w.isSide ? `<p class="note">${SIDE_RULES.slice(0, 2).map((l) => esc(l)).join('<br>')}</p>` : ''}
      </div>`;
  }).join('');
  const labelHtml = sub('袋に書く', '料理名・仕込み日・当日の水と加熱時間（袋ラベルの画面にまとめてあります）',
    batch.map(({ r, i }) => check(`label:${i}`, checks, esc(r.name), esc(applyWatt(r.label, watt)))).join(''));

  // 在庫に追加したあと：余った食材を冷蔵庫に引き継ぐ
  // （平日に使う分も引いた、来週の週末に残っていそうな量）
  const { lines, fridgeLeft } = allCalc(plan, getFridge());
  const leftovers = leftoverList(lines, fridgeLeft);

  const bagTotal = plan.recipeIds.reduce((n, id) => n + (getRecipe(id).yield || 1), 0);
  const sideTotal = planServings(plan.sides);
  const what = [bagTotal ? `${bagTotal}袋` : '', sideTotal ? `副菜${sideTotal}回分` : ''].filter(Boolean).join('＋');

  const finish = plan.stocked ? `
    <div class="card">
      <p class="done-msg">✅ 冷凍庫に追加しました</p>
      ${leftovers.length ? `
        <h3>来週まで残りそうな食材</h3>
        <p class="muted">平日に使う分を引いた量です。</p>
        <ul class="items">${leftovers.map((x) => `<li>${esc(x.name)}：${esc(fmtAmount(masterOf(x.name), x.amount))}</li>`).join('')}</ul>
        <button class="btn" id="carry">余った食材を、来週の「冷蔵庫の残り物」にする</button>
        <p class="muted">実際の量とちがうときは、あとで「冷蔵庫の残り物」で直せます。</p>` : '<p>余った食材はなさそうです。</p>'}
      <a class="btn sub" href="#/labels" style="margin-top:8px">袋ラベルを見る</a>
    </div>` : `
    <button class="btn huge" id="stock">全部できた！冷凍庫に追加する<br><small>（${esc(what)}・仕込み日 ${esc(shortDate(today()))}）</small></button>`;

  const part = (no, title, desc, inner) => inner.trim() ? `
    <h2 class="genre-title">${no} ${esc(title)}</h2>
    <p class="muted genre-desc">${esc(desc)}</p>
    ${inner}` : '';

  const body = `
    <div class="row-between" style="margin-bottom:8px"><span class="muted">電子レンジ</span>${wattToggle(watt)}</div>
    ${part('①', '台の上でやること', 'コンロを使う前に、切る・袋に詰める・包むなどを全部すませます。', batchHtml + (boardWorks ? `<h3 class="sub-title">1品ずつ作るもの・副菜の下ごしらえ</h3>${boardWorks}` : ''))}
    ${part('②', 'コンロでやること', '台をどかしてから。焼く・炒める・煮る。', stoveWorks)}
    ${part('③', '冷めてからやること', 'ダイニングテーブルでOK。包む・小分けにする・袋に書く。', coolWorks + labelHtml)}
    ${finish}
  `;

  // チェックの数（画面にあるチェック欄を数える）
  const keys = [...body.matchAll(/data-check="([^"]+)"/g)].map((m) => m[1]);
  const total = keys.length;
  const doneCount = keys.filter((k) => checks[k]).length;
  const html = `
    <div class="card">
      <div class="row-between"><span class="muted">チェック</span><b>${doneCount} / ${total}</b></div>
      <div class="meter"><div style="width:${total ? Math.round((doneCount / total) * 100) : 0}%"></div></div>
    </div>
    ${body}`;

  return {
    title: '仕込みモード',
    back: '/weekend',
    html,
    mount(root, rerender) {
      mountWattToggle(root, rerender);
      root.addEventListener('change', (e) => {
        const key = e.target.dataset.check;
        if (!key) return;
        updatePlan((p) => {
          if (e.target.checked) p.prepChecks[key] = true;
          else delete p.prepChecks[key];
        });
        rerender();
      });
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.id === 'stock') {
          const p = getPlan();
          for (const id of p.recipeIds) addBags(id, today(), getRecipe(id).yield || 1);
          for (const x of p.sides) addSide(x.id, today(), x.n);
          updatePlan((pl) => { pl.stocked = true; });
          toast('冷凍庫に追加しました');
          rerender();
        }
        if (b.id === 'carry') {
          const next = {};
          for (const x of leftovers) next[x.name] = (next[x.name] || 0) + x.amount;
          setFridge(next);
          toast('余った食材を、冷蔵庫の残り物にしました');
          location.hash = '#/fridge';
        }
      });
    },
  };
}

// =============================================================
// 袋ラベル
// =============================================================
export function labelsScreen() {
  const plan = getPlan();
  const watt = Number(getSettings().watt);
  const bags = plan.recipeIds.flatMap((id) => {
    const r = getRecipe(id);
    return Array.from({ length: r.yield || 1 }, () => r);
  });
  const html = bags.length ? `
    <div class="row-between" style="margin-bottom:10px">
      <span class="muted">仕込み日 ${esc(shortDate(today()))}・${bags.length}袋</span>${wattToggle(watt)}
    </div>
    ${bags.map((r) => `
      <div class="card box-label label-card">
        <div class="label-name">${esc(r.name)}</div>
        <div>仕込み ${esc(shortDate(today()))}　<span class="muted">期限 2週間</span></div>
        <div class="label-how">${esc(applyWatt(r.label || '', watt))}</div>
      </div>`).join('')}` : '<p class="empty">まだ今週の料理が選ばれていません。</p><a class="btn" href="#/plan">おまかせセットへ</a>';
  return {
    title: '袋ラベル',
    back: '/weekend',
    html,
    mount(root, rerender) { mountWattToggle(root, rerender); },
  };
}
