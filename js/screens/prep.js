// =============================================================
// 仕込みモード ＋ 袋ラベル
// -------------------------------------------------------------
// コンロの上に台（まな板）を置いて作業するので、仕込み全体を3つに分けます：
//   ① 台の上でやること（コンロを使う前に全部）
//        ・まとめて作る袋（凍ったまま・流水解凍）：野菜を切る → 肉を料理ごとに分ける
//          → 調味料を入れてもむ → 野菜をのせる → 平らにして袋に書いて冷凍
//        ・副菜の「切る」作業も、袋の野菜と一緒に「野菜を切る」でまとめてやる
//        ・1品ずつ作るものの、切る・包むなどの下ごしらえ（コンロを使わない副菜もここ）
//   ② コンロでやること（台をどかしてから）：焼く・炒める・煮る（副菜は最後にまとめて）
//   ③ 冷めてからやること（ダイニングテーブルでOK）：包む・小分けにする・重ねる
//   袋に書くのは、週末タブの「6. 袋ラベル」（labelsScreen）でチェックする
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
// 「切る」手順か
const CUT_WORD = /切|刻|ささがき|ほぐ|みじん|ちぎ/;
const isCutStep = (t) => CUT_WORD.test(t.replace(/切らな(くて|い)/g, ''));

// 「野菜を切る」にまとめる手順か
//   「にんじんは皮をむき、細切りにする」のように、材料の名前で始まる切る手順だけ
//   副菜：材料ならなんでも（ベーコンなど少しの肉もいっしょに）
//   主菜：野菜だけ（肉を切るのは料理のところに残す。「袋の先をハサミで切る」なども残す）
const shortName = (name) => name.replace(/^(ハーフ|カット|冷凍)/, '');
function cutTarget(st, w) {
  if (st.place !== '台' || !isCutStep(st.t)) return null;
  for (const g of w.r.bag || []) {
    for (const raw of g.items) {
      const it = parseItem(raw);
      if (!w.isSide && kindOf(it) !== 'veg') continue;
      if (st.t.startsWith(shortName(it.name))) return it.name;
    }
  }
  return null;
}
const isVegCutStep = (st, w) => !!cutTarget(st, w);

// 手順に出てくる材料の量（例：「にんじんは細切り」→「にんじん 1/2本」）
function amountsIn(text, w) {
  const out = [];
  for (const g of w.r.bag || []) {
    for (const raw of g.items) {
      const it = parseItem(raw);
      const short = shortName(it.name);
      if (it.name === '水' || !text.includes(short)) continue;
      out.push(w.isSide ? scaledItemText(raw, w.n) : formatItem(it));
    }
  }
  return out;
}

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
  const cuts = hasCutStep ? [] : (r.bag || []).flatMap((g) => g.items.map((raw) => ({ raw, it: parseItem(raw) })))
    .filter(({ it }) => it.note && CUT_NOTE.test(it.note))
    .map(({ raw, it }) => ({ name: it.name, text: isSide ? scaledItemText(raw, n) : formatItem(it), veg: kindOf(it) !== 'meat' }));
  // この料理に出てくる野菜を全部（「野菜を切る」に出すため）
  const veg = [];
  for (const g of r.bag || []) {
    for (const raw of g.items) {
      const it = parseItem(raw);
      if (kindOf(it) === 'veg') veg.push({ name: it.name, text: isSide ? scaledItemText(raw, n) : formatItem(it) });
    }
  }
  for (const u of r.uses || []) {
    const src = getRecipe(u.id);
    for (const raw of (src?.bag || []).flatMap((g) => g.items)) {
      const it = parseItem(raw);
      if (kindOf(it) !== 'veg' || (u.without || []).includes(it.name)) continue;
      veg.push({ name: it.name, text: scaledItemText(raw, u.ratio), from: `${src.name}の分` });
    }
  }
  return { key, r, n, isSide, title: isSide ? `${r.name}（${n}回分）` : r.name, groups, steps, cuts, veg };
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


  // ---------- ① 台の上 ----------
  const cutLines = batch.flatMap(({ r, i }) => (r.bag || []).flatMap((g) => g.items.map(parseItem))
    .filter((it) => kindOf(it) === 'veg')
    .map((it) => check(`cut:${i}:${it.name}`, checks, esc(formatItem(it)), esc(r.name)))).join('');

  // 1品ずつ作るもの・副菜の、野菜を切る作業も、袋の野菜と一緒にここでまとめて切る
  // （肉を切る作業は、それぞれの料理のところに残す）
  const sides = works.filter((w) => w.isSide);
  const sideCutLines = works.flatMap((w) => [
    ...w.cuts.map((c, j) => ({ c, j })).filter(({ c }) => w.isSide || c.veg)
      .map(({ c, j }) => check(`cut:${w.key}:${j}`, checks, `✂️ ${esc(c.text)}`, esc(w.title))),
    ...w.steps.map((st, j) => ({ st, j }))
      .filter(({ st }) => isVegCutStep(st, w))
      .map(({ st, j }) => {
        const amt = amountsIn(st.t, w);
        return check(`st:${w.key}:${j}`, checks, esc(applyWatt(st.t, watt)), esc(w.title) + (amt.length ? `・${esc(amt.join('、'))}` : ''));
      }),
    // 上の2つに出てこない野菜も、全部ここに出す（切らずに使うものも、ここで出しておく）
    ...(() => {
      const covered = new Set([
        ...w.cuts.filter((c) => w.isSide || c.veg).map((c) => c.name),
        ...w.steps.map((st) => cutTarget(st, w)).filter(Boolean),
      ]);
      return w.veg.filter((v) => !covered.has(v.name))
        .map((v, k) => check(`veg:${w.key}:${v.name}:${k}`, checks, esc(v.text), esc(w.title) + (v.from ? `（${esc(v.from)}）` : '')));
    })(),
  ]).join('');
  const allCuts = cutLines + sideCutLines;
  const cutCard = sub(batch.length ? '1. 野菜を切る' : '野菜を切る',
    sideCutLines && cutLines ? '袋の分も、1品ずつ作るもの・副菜の分も、先に全部切っておくと、あとがラクです' : '先に全部切っておくと、あとがラクです', allCuts);

  const batchHtml = batch.length ? `
    <h3 class="sub-title">まとめて作る袋（${batch.length}袋）</h3>
    <p class="muted">冷凍用の保存袋（Mサイズ）を${batch.length}枚用意して、全部の袋で同じ作業を順番にします。肉は2cm角くらいの小さめに切ると、凍ったままでも火が通りやすくなります。</p>
    ${cutCard}` : cutCard;
  // 2. 肉を料理ごとに分ける（袋の料理も、1品ずつ作る料理も）
  const meatOf = (r) => {
    const out = itemsOf(r, 'meat');
    for (const u of r.uses || []) {
      const src = getRecipe(u.id);
      for (const raw of (src?.bag || []).flatMap((g) => g.items)) {
        const it = parseItem(raw);
        if (kindOf(it) === 'meat' && !(u.without || []).includes(it.name)) out.push(`${scaledItemText(raw, u.ratio)}（${src.name}の分）`);
      }
    }
    return out;
  };
  const meatLines = [
    ...batch.map(({ r, i }) => ({ r, key: `meat:${i}`, bag: true })),
    ...works.filter((w) => !w.isSide).map((w) => ({ r: w.r, key: `meat:${w.key}`, bag: false })),
  ].map(({ r, key, bag }) => {
    const items = meatOf(r);
    if (!items.length) return '';
    return check(key, checks, esc(r.name), esc(items.join('、')) + (bag ? '<br>→ 冷凍用の保存袋に入れる' : ''));
  }).join('');
  const meatCard = sub(batch.length ? '2. 肉を料理ごとに分ける' : '肉を料理ごとに分ける',
    '買ってきた肉を、料理ごとの量に分けます。袋の料理は、そのまま保存袋へ。', meatLines);

  // 3. 調味料を入れてもむ → 野菜を上にのせる（1つの料理で続けてやる）
  const mixLines = batch.map(({ r, i }) => {
    const sea = itemsOf(r, 'seasoning');
    const veg = itemsOf(r, 'veg');
    const note = (r.bag || []).map((g) => g.note).filter(Boolean).join(' ');
    const lines = [
      sea.length ? `調味料：${sea.join('、')} を入れて、袋の上からもむ` : '',
      veg.length ? `→ 野菜：${veg.join('、')} を上にのせる（混ぜない）` : '',
    ].filter(Boolean).map((l) => esc(l)).join('<br>');
    return check(`mix:${i}`, checks, esc(r.name), lines + (note ? `<br>💡 ${esc(note)}` : ''));
  }).join('');

  // 4. 空気を抜いて平らにして冷凍（袋に書くのは、週末タブの「6. 袋ラベル」にまとめた）
  const flatLines = batch.map(({ r, i }) => check(`flat:${i}`, checks, esc(r.name), '厚さ1〜2cmに平らに')).join('');

  const batchRest = batch.length ? `
    ${meatCard}
    ${sub('3. 調味料を入れてもむ → 野菜を上にのせる', '1つの料理ずつ、続けてやります。野菜は混ぜると水が出るので、のせるだけ。', mixLines)}
    ${sub('4. 空気を抜いて、平らにして冷凍', '袋に書くのは、週末タブの「6. 袋ラベル」でまとめてチェックできます', flatLines)}` : meatCard;

  const stepChecks = (w, place) => w.steps
    .map((st, j) => ({ st, j }))
    .filter(({ st }) => st.place === place)
    .map(({ st, j }) => check(`st:${w.key}:${j}`, checks, esc(applyWatt(st.t, watt))))
    .join('');

  // 副菜がコンロを使うか（使わない副菜＝レンジで作るものは、①で全部やる）
  const usesStove = (w) => w.steps.some((st) => st.place === '火');
  // 副菜の「台」の手順のうち、切る作業以外（「野菜を切る」に入れなかったもの）
  const sideOtherBoard = (w) => w.steps.map((st, j) => ({ st, j }))
    .filter(({ st }) => st.place === '台' && !isVegCutStep(st, w))
    .map(({ st, j }) => check(`st:${w.key}:${j}`, checks, esc(applyWatt(st.t, watt))))
    .join('');

  const matsOf = (w) => w.groups.map((g) => `
      <div class="section-label" style="margin-top:8px">${esc(g.title)}</div>
      <ul class="items">${g.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      ${g.note ? `<p class="note">${esc(g.note)}</p>` : ''}`).join('');

  const boardWorks = works.filter((w) => !w.isSide || !usesStove(w)).map((w) => {
    // 野菜を切る作業は上の「野菜を切る」に入れたので、ここは肉を切る作業と、それ以外の下ごしらえだけ
    const cuts = w.isSide ? '' : w.cuts.map((c, j) => ({ c, j })).filter(({ c }) => !c.veg)
      .map(({ c, j }) => check(`cut:${w.key}:${j}`, checks, `✂️ ${esc(c.text)}`)).join('');
    let steps = sideOtherBoard(w);
    // 手順のない料理（タネを混ぜて包むだけなど）は、材料のメモを作業として出す
    if (!w.isSide && !steps && !w.steps.some((st) => st.place === '台')) {
      steps = w.groups.map((g, k) => ({ g, k })).filter(({ g }) => g.note)
        .map(({ g, k }) => check(`note:${w.key}:${k}`, checks, esc(g.title), esc(g.note))).join('');
    }
    const mats = matsOf(w);
    return `
      <div class="card">
        <h3>${esc(w.title)}${w.isSide ? ' <span class="tag">副菜</span>' : ` <span class="tag">${esc(w.r.freeze)}</span>`}</h3>
        <details open><summary class="muted">材料を見る</summary>${mats}</details>
        ${cuts || steps ? `<ul class="items">${cuts}${steps}</ul>` : '<p class="muted">台の上でやることはありません</p>'}
        ${w.isSide && w.n >= 4 ? `<p class="note">${esc(SIDE_BIG_NOTE)}</p>` : ''}
      </div>`;
  }).join('');

  // ---------- ② コンロ ----------
  const stoveMains = works.filter((w) => !w.isSide).map((w) => {
    const steps = stepChecks(w, '火');
    return steps ? `<div class="card"><h3>${esc(w.title)}</h3><ul class="items">${steps}</ul></div>` : '';
  }).join('');
  // 副菜は、主菜が終わってから最後にまとめて（切る作業は①で済んでいる）
  const stoveSides = sides.filter(usesStove).map((w) => `
      <div class="card">
        <h3>${esc(w.title)} <span class="tag">副菜</span></h3>
        <details open><summary class="muted">材料を見る</summary>${matsOf(w)}</details>
        <ul class="items">${sideOtherBoard(w)}${stepChecks(w, '火')}</ul>
        ${w.n >= 4 ? `<p class="note">${esc(SIDE_BIG_NOTE)}</p>` : ''}
      </div>`).join('');
  const stoveWorks = stoveMains + (stoveSides
    ? `<h3 class="sub-title">最後に副菜を炒める・煮る</h3><p class="muted">切る作業は①で済んでいます。</p>${stoveSides}`
    : '');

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
  // 袋に書くのは、週末タブの「6. 袋ラベル」にまとめた（ここには出さない）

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
    ${part('①', '台の上でやること', 'コンロを使う前に、切る・袋に詰める・包むなどを全部すませます。', batchHtml + batchRest + (boardWorks ? `<h3 class="sub-title">${works.some((w) => w.isSide && !usesStove(w)) ? '1品ずつ作るもの・レンジで作る副菜' : '1品ずつ作るものの下ごしらえ'}</h3>${boardWorks}` : ''))}
    ${part('②', 'コンロでやること', '台をどかしてから。焼く・炒める・煮る。副菜は最後にまとめて。', stoveWorks)}
    ${part('③', '冷めてからやること', 'ダイニングテーブルでOK。包む・小分けにする。', coolWorks)}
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
// 袋1つずつのラベル（料理名・仕込み日）。チェックは plan.prepChecks の lab:◯ に保存
export function labelBags(plan = getPlan()) {
  return plan.recipeIds.flatMap((id, i) => {
    const r = getRecipe(id);
    return Array.from({ length: r.yield || 1 }, (_, k) => ({ r, key: `lab:${i}:${k}` }));
  });
}

// 袋ラベルを全部書いたか（週末タブの「6. 袋ラベル」に ✓ をつける）
export function labelsDone(plan = getPlan()) {
  const bags = labelBags(plan);
  return bags.length > 0 && bags.every((b) => plan.prepChecks[b.key]);
}

export function labelsScreen() {
  const plan = getPlan();
  const bags = labelBags(plan);
  const checks = plan.prepChecks;
  const done = bags.filter((b) => checks[b.key]).length;
  const html = bags.length ? `
    <div class="card">
      <div class="row-between"><span class="muted">仕込み日 ${esc(shortDate(today()))}・${bags.length}袋</span><b>${done} / ${bags.length}</b></div>
      <div class="meter"><div style="width:${Math.round((done / bags.length) * 100)}%"></div></div>
    </div>
    <p class="muted">袋には料理名と仕込み日だけ書けばOKです。水の量・流水解凍・加熱時間は、当日の調理モードに出ます。書いたらチェック。</p>
    <ul class="items">
      ${bags.map((b) => `
        <li class="prep-line ${checks[b.key] ? 'got' : ''}">
          <label><input type="checkbox" data-check="${esc(b.key)}" ${checks[b.key] ? 'checked' : ''}>
            <span><b>${esc(b.r.name)}</b>　${esc(shortDate(today()))}</span>
          </label>
        </li>`).join('')}
    </ul>
    ${done === bags.length ? '<p class="done-msg">✅ 全部の袋に書きました</p>' : ''}` : '<p class="empty">まだ今週の料理が選ばれていません。</p><a class="btn" href="#/plan">おまかせセットへ</a>';
  return {
    title: '袋ラベル',
    back: '/weekend',
    html,
    mount(root, rerender) {
      root.addEventListener('change', (e) => {
        const key = e.target.dataset.check;
        if (!key) return;
        updatePlan((p) => {
          if (e.target.checked) p.prepChecks[key] = true;
          else delete p.prepChecks[key];
        });
        rerender();
      });
    },
  };
}
