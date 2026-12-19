// =============================================================
// レシピ一覧・レシピ詳細・共通ルールの画面
// =============================================================
import { GENRES, COMMON_RULES, PASTA_RULE, SIDE_RULES, FREEZE_TYPES, SIDE_MAX_PER_DISH, SIDE_BIG_NOTE } from '../data/recipes.js';
import { scaledItemText, scaledStep } from '../lib/sides.js';
import { getPlan } from '../lib/plan.js';
import { getAllRecipes, getRecipe, genreDesc, freezeShort, needsThaw } from '../lib/recipes.js';
import { esc, applyWatt, groupLines, normStep, stepSeconds, formatSeconds, parseItem } from '../lib/format.js';
import { getSettings, setSetting } from '../lib/store.js';
import { getRating } from '../lib/ratings.js';
import { ratingHtml, mountRating } from './rating.js';
import { recipeKcal, kcalText } from '../lib/kcal.js';
import { sideRecoLine, sideRecoCard } from './sidereco.js';

// 一覧で選んでいるジャンル（画面を行き来しても覚えておく）
let selectedGenre = 'すべて';
let selectedFreeze = 'すべて'; // 冷凍のしかた（凍ったまま・流水解凍 など）
let searchText = '';

// ---------- カロリー（1人分の目安） ----------
function kcalBox(r) {
  const k = recipeKcal(r);
  if (!k || k.kcal <= 0) return '';
  const what = r.genre === '副菜' ? '1人分（1回分の半分）' : r.perPerson ? '1人分' : '1人分（1袋の半分）';
  return `
    <div class="kcal-box">
      <div><b>🔥 ${esc(what)} ${esc(kcalText(k.kcal))}</b></div>
      ${k.rice ? `<div class="muted small">ご飯（茶わん1杯150g）を足すと ${esc(kcalText(k.kcal + k.rice))}</div>` : ''}
      ${k.missing.length ? `<div class="muted small">※ ${esc(k.missing.join('・'))} は計算に入っていません</div>` : ''}
      <div class="muted small">材料からの目安です。「お好みで」の材料は入れていません。揚げ焼きの油は1/3だけ数えています。</div>
    </div>`;
}

// ---------- 料理につける小さな札 ----------
export function recipeTags(r) {
  const tags = [];
  const cls = needsThaw(r) ? 'thaw' : r.freeze.startsWith('冷凍なし') ? 'nofreeze' : '';
  tags.push(`<span class="tag ${cls}">${esc(freezeShort(r.freeze))}</span>`);
  if (r.genre !== '副菜') tags.push(`<span class="tag">${esc(r.main)}${r.mainNote ? `（${esc(r.mainNote)}）` : ''}</span>`);
  if (r.genre !== '副菜') tags.push(`<span class="tag">当日${r.dayMin}分</span>`);
  const k = recipeKcal(r);
  if (k && k.kcal > 0) tags.push(`<span class="tag kcal">🔥 1人${esc(kcalText(k.kcal))}</span>`);
  if (r.batch) tags.push(`<span class="tag">${esc(r.batch)}</span>`);
  const rt = getRating(r.id);
  if (rt?.stars) tags.push(`<span class="tag stars">${'★'.repeat(rt.stars)}</span>`);
  if (r.userMade) tags.push('<span class="tag">自分で追加</span>');
  else if (r.edited) tags.push('<span class="tag">編集済み</span>');
  if (r.yield > 1 && r.genre !== '副菜') tags.push(`<span class="tag">1回で${r.yield}袋</span>`);
  if (r.effort === '時間がかかる') tags.push('<span class="tag heavy">週末：時間がかかる</span>');
  return tags.join('');
}

function recipeRow(r) {
  // 検索に使う文字：料理名・ジャンル・メインの食材・冷凍タイプ・材料名
  const itemNames = [...(r.bag || []).flatMap((g) => g.items), ...(r.sauce?.items || []), ...(r.dayOf || [])]
    .map((x) => parseItem(x).name).join(' ');
  const search = `${r.no} ${r.name} ${r.genre} ${r.main} ${r.mainNote || ''} ${r.freeze} ${itemNames}`;
  return `
    <a class="recipe-row" href="#/recipe/${esc(r.id)}" data-genre="${esc(r.genre)}" data-freeze="${esc(r.freeze)}" data-search="${esc(search)}">
      <span class="no">${esc(r.no)}</span>
      <span class="body">
        <span class="name">${esc(r.name)}</span><br>
        ${recipeTags(r)}
        ${r.genre !== '副菜' ? `<br>${sideRecoLine(r)}` : ''}
      </span>
      <span class="arrow">›</span>
    </a>`;
}

// =============================================================
// レシピ一覧
// =============================================================
export function recipeListScreen() {
  const recipes = getAllRecipes();
  const genres = ['すべて', ...GENRES.map((g) => g.name)];
  // 冷凍のしかた：レシピがあるものだけ、件数つきで
  const freezes = FREEZE_TYPES.map((f) => f.name).filter((f) => recipes.some((r) => r.freeze === f));
  if (selectedFreeze !== 'すべて' && !freezes.includes(selectedFreeze)) selectedFreeze = 'すべて';

  const sections = GENRES.map((g) => {
    const list = recipes.filter((r) => r.genre === g.name);
    if (!list.length) return '';
    return `
      <section class="genre-block" data-genre="${esc(g.name)}">
        <h2 class="genre-title">${esc(g.name)}（${list.length}品）</h2>
        <p class="muted genre-desc">${esc(g.desc)}</p>
        ${list.map(recipeRow).join('')}
      </section>`;
  }).join('');

  const html = `
    <input class="search" id="q" type="search" placeholder="料理名・食材でさがす（例：鶏、丼）" value="${esc(searchText)}">
    <div class="chips" id="genres">
      ${genres.map((g) => `<button class="chip ${g === selectedGenre ? 'on' : ''}" data-genre="${esc(g)}">${esc(g)}</button>`).join('')}
    </div>
    <div class="section-label">冷凍のしかた</div>
    <div class="chips" id="freezes">
      <button class="chip ${selectedFreeze === 'すべて' ? 'on' : ''}" data-freeze="すべて">すべて</button>
      ${freezes.map((f) => `<button class="chip ${f === selectedFreeze ? 'on' : ''}" data-freeze="${esc(f)}">${esc(freezeShort(f))}（${recipes.filter((r) => r.freeze === f).length}）</button>`).join('')}
    </div>
    <p class="muted" id="freeze-desc"></p>
    <div class="grid2" style="margin-bottom:10px">
      <a class="btn sub" href="#/ai-add">🤖 AIで追加</a>
      <a class="btn sub" href="#/edit/new">＋ 自分で追加</a>
    </div>
    <a class="recipe-row" href="#/rules">
      <span class="no">📋</span>
      <span class="body"><span class="name">下味冷凍の共通ルール</span><br><span class="muted">袋づくり・当日の基本・流水解凍・安全のために</span></span>
      <span class="arrow">›</span>
    </a>
    <p class="muted" id="count"></p>
    ${sections}
    <p class="empty" id="none" hidden>見つかりませんでした</p>
  `;

  function applyFilter(root) {
    const q = searchText.trim();
    let shown = 0;
    root.querySelectorAll('.genre-block').forEach((block) => {
      const genreOk = selectedGenre === 'すべて' || block.dataset.genre === selectedGenre;
      let any = false;
      block.querySelectorAll('.recipe-row').forEach((row) => {
        const freezeOk = selectedFreeze === 'すべて' || row.dataset.freeze === selectedFreeze;
        const ok = genreOk && freezeOk && (!q || row.dataset.search.includes(q));
        row.hidden = !ok;
        if (ok) { any = true; shown++; }
      });
      block.hidden = !any;
      // 検索中はジャンルの説明を隠してすっきりさせる
      block.querySelector('.genre-desc').hidden = !!q;
    });
    root.querySelector('#none').hidden = shown > 0;
    // 選んだ冷凍のしかたの説明（週末にやること・当日にやること）
    const ft = FREEZE_TYPES.find((f) => f.name === selectedFreeze);
    const desc = root.querySelector('#freeze-desc');
    desc.hidden = !ft;
    if (ft) desc.textContent = `週末：${ft.weekend}　／　当日：${ft.day}`;
    const mains = [...root.querySelectorAll('.recipe-row[data-genre]:not([hidden])')].filter((x) => x.dataset.genre !== '副菜').length;
    const sides = shown - mains;
    root.querySelector('#count').textContent = `主菜${mains}品・副菜${sides}品`;
  }

  return {
    title: 'レシピ',
    html,
    mount(root) {
      root.querySelector('#q').addEventListener('input', (e) => {
        searchText = e.target.value;
        applyFilter(root);
      });
      root.querySelector('#genres').addEventListener('click', (e) => {
        const b = e.target.closest('.chip');
        if (!b) return;
        selectedGenre = b.dataset.genre;
        root.querySelectorAll('#genres .chip').forEach((c) => c.classList.toggle('on', c === b));
        applyFilter(root);
      });
      root.querySelector('#freezes').addEventListener('click', (e) => {
        const b = e.target.closest('.chip');
        if (!b) return;
        selectedFreeze = b.dataset.freeze;
        root.querySelectorAll('#freezes .chip').forEach((c) => c.classList.toggle('on', c === b));
        applyFilter(root);
      });
      applyFilter(root);
    },
  };
}

// =============================================================
// レシピ詳細
// =============================================================
function listCard(title, lines, extra = '') {
  return `
    <div class="card">
      <h3>${esc(title)}</h3>
      <ul class="items">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      ${extra}
    </div>`;
}

function stepsHtml(steps, watt, cls = '', n = 1) {
  return `<ol class="steps ${cls}">${steps.map((st) => {
    const s = scaledStep(st, n);
    const sec = stepSeconds(s, watt);
    const timer = sec ? `<span class="timer-tag">⏱ ${formatSeconds(sec)}</span>` : '';
    return `<li>${esc(applyWatt(s.t, watt))}${timer}</li>`;
  }).join('')}</ol>`;
}

export function wattToggle(watt) {
  return `
    <div class="seg" id="watt">
      <button data-w="600" class="${watt === 600 ? 'on' : ''}">600W</button>
      <button data-w="1000" class="${watt === 1000 ? 'on' : ''}">1000W</button>
    </div>`;
}

export function mountWattToggle(root, rerender) {
  root.querySelector('#watt')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-w]');
    if (!b) return;
    setSetting('watt', Number(b.dataset.w));
    rerender();
  });
}

// 副菜の作り方を何回分で見ているか（選んでいなければ、今週の計画の回分か1回分）
const sideN = {};
function sideNFor(id) {
  if (sideN[id]) return sideN[id];
  return getPlan().sides.find((x) => x.id === id)?.n || 1;
}

export function recipeDetailScreen(id) {
  const r = getRecipe(id);
  if (!r) return { title: 'レシピ', html: '<p class="empty">レシピが見つかりません</p>', back: '/recipes' };
  const watt = Number(getSettings().watt);
  const parts = [];

  // 見出し
  parts.push(`
    <div class="card detail-head">
      <div class="muted">${esc(r.no)}．${esc(r.genre)}</div>
      <div class="name">${esc(r.name)}</div>
      <div>${recipeTags(r)}</div>
      ${kcalBox(r)}
      ${r.intro ? `<p class="note intro">${esc(r.intro)}</p>` : ''}
      <div class="row-between" style="margin-top:10px">
        <span class="muted">電子レンジ</span>${wattToggle(watt)}
      </div>
    </div>`);
  parts.push(sideRecoCard(r));

  // 流水解凍のお知らせ
  if (needsThaw(r)) {
    parts.push(`
      <div class="card box-thaw">
        <h3>💧 当日は最初に流水解凍（30分）</h3>
        <div>袋の口を閉じたままボウルの水に沈め、水を細く流しながら20〜30分。お湯は使わない。</div>
      </div>`);
  }

  // 副菜は「元のレシピ（1回分）× 作る回分」で表示する
  const isSide = r.genre === '副菜';
  const n = isSide ? sideNFor(r.id) : 1;
  if (isSide) {
    parts.push(`
      <div class="card">
        <div class="row-between">
          <div><h3 style="margin:0">何回分つくる？</h3><span class="muted">1回分＝2人分。分量を自動で計算します</span></div>
        </div>
        <div class="stepper" style="margin-top:8px">
          <button data-n="-1" ${n <= 1 ? 'disabled' : ''}>−</button>
          <div class="input" style="display:flex;align-items:center;justify-content:center"><b>${n}</b>&nbsp;回分</div>
          <button data-n="1" ${n >= SIDE_MAX_PER_DISH ? 'disabled' : ''}>＋</button>
        </div>
        ${n >= 4 ? `<p class="note">${esc(SIDE_BIG_NOTE)}</p>` : ''}
      </div>`);
  }

  // 袋に入れるもの・週末に作るもの
  for (const g of r.bag || []) {
    const extra = [
      g.note ? `<p class="note">${esc(g.note)}</p>` : '',
      g.steps ? `<div class="section-label" style="margin-top:12px">${isSide ? '作り方' : '週末の作り方'}</div>${stepsHtml(g.steps, watt, 'weekend', n)}` : '',
    ].join('');
    const lines = isSide ? g.items.map((it) => scaledItemText(it, n)) : groupLines(g.items, g.display);
    parts.push(listCard(isSide ? `${g.title}（${n}回分）` : g.title, lines, extra));
  }

  // 当日混ぜるタレ
  if (r.sauce) parts.push(listCard(r.sauce.title, groupLines(r.sauce.items, r.sauceDisplay)));

  // 当日足すもの
  const dayLines = groupLines(r.dayOf, r.dayOfDisplay);
  if (r.genre !== '副菜') {
    parts.push(listCard(r.dayOfTitle || '当日足すもの', dayLines.length ? dayLines : ['なし']));
  }

  // レンジパスタの共通ルール
  if (r.pastaRule) {
    parts.push(listCard('レンジパスタの共通ルール（2人分）', PASTA_RULE.map((l) => applyWatt(l, watt))));
  }

  // 手順
  parts.push(`
    <div class="card">
      <h3>${r.genre === '副菜' ? '食べるとき' : '当日の手順'}</h3>
      ${stepsHtml(r.steps, watt)}
    </div>`);

  // 副菜の小分けのルール
  if (r.genre === '副菜') {
    parts.push(listCard('小分けのルール', SIDE_RULES.map((l) => applyWatt(l, watt))));
  }

  // 当日のかんたんメモ（袋には書かなくてOK。調理モードにも出る）
  if (r.label) {
    parts.push(`
      <div class="card box-label">
        <div class="section-label">当日のかんたんメモ</div>
        <div>${esc(applyWatt(r.label, watt))}</div>
      </div>`);
  }

  // 評価と編集
  parts.push(`<div class="card">${ratingHtml(r.id)}</div>`);
  parts.push(`
    <div class="grid2">
      <a class="btn" href="#/cook/${esc(r.id)}">🍳 焼き方ガイド</a>
      <a class="btn sub" href="#/edit/${esc(r.id)}">✏️ 編集する</a>
    </div>`);

  return {
    title: r.name,
    html: parts.join(''),
    back: '/recipes',
    mount(root, rerender) {
      mountWattToggle(root, rerender);
      mountRating(root, rerender);
      root.querySelectorAll('button[data-n]').forEach((b) => b.addEventListener('click', () => {
        sideN[r.id] = Math.min(SIDE_MAX_PER_DISH, Math.max(1, n + Number(b.dataset.n)));
        rerender();
      }));
    },
    // ほかの画面に移ったら、今週の計画の回分にもどす
    leave() { delete sideN[r.id]; },
  };
}

// =============================================================
// 共通ルール
// =============================================================
export function rulesScreen() {
  const watt = Number(getSettings().watt);
  const rules = COMMON_RULES.map((rule) => {
    const tag = rule.ordered ? 'ol' : 'ul';
    const list = rule.ordered
      ? stepsHtml(rule.lines, watt)
      : `<ul class="items">${rule.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    return `
      <div class="card">
        <h3>${esc(rule.title)}</h3>
        ${tag === 'ol' ? list : list}
        ${rule.after ? `<p class="note">${esc(rule.after)}</p>` : ''}
      </div>`;
  }).join('');

  const types = `
    <div class="card">
      <h3>冷凍タイプ</h3>
      <ul class="items">
        ${FREEZE_TYPES.map((f) => `<li><b>${esc(f.name)}</b><br><span class="muted">週末：</span>${esc(f.weekend)}<br><span class="muted">当日：</span>${esc(f.day)}</li>`).join('')}
      </ul>
    </div>`;

  return {
    title: '共通ルール',
    html: `<p class="muted">どのレシピも、袋に入れて平らに凍らせ、当日は凍ったままフライパンに出して蓋をして加熱する、が基本です。</p>${rules}${types}
      ${listCard('レンジパスタの共通ルール（2人分）', PASTA_RULE.map((l) => applyWatt(l, watt)))}`,
    back: '/recipes',
  };
}

export { genreDesc };
