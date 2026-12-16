// =============================================================
// 焼き方ガイド＋タイマー
// -------------------------------------------------------------
// 1ページに1つずつ、大きく表示します。
//   （買い足すものがあるとき）この料理で買い足すもの
//   → （流水解凍の料理だけ）袋ごと流水解凍 → 準備（当日足すもの・タレ）
//   → 手順1、2、3… → できあがり（定食セット・在庫を減らす）
// 料理中は画面が暗くならないようにします。
// =============================================================
import { esc, applyWatt, groupLines, normStep, stepSeconds, formatSeconds, parseItem, formatItem } from '../lib/format.js';
import { getRecipe, needsThaw, countsAsBag } from '../lib/recipes.js';
import { getSettings } from '../lib/store.js';
import { startTimer, getTimers } from '../lib/timer.js';
import { keepAwake, awakeSupported } from '../lib/awake.js';
import { bagsByRecipe, eatRecipe, restoreBag, unlogEaten, eatSide, restoreSide } from '../lib/stock.js';
import { suggestSides } from '../lib/teishoku.js';
import { toast } from '../lib/ui.js';
import { PASTA_RULE } from '../data/recipes.js';
import { ratingHtml, mountRating } from './rating.js';
import { dayAllFor, mountShopChecks } from './shopping.js';
import { getPlan } from '../lib/plan.js';

// 料理ごとの「いま何ページ目か」と「タイマーの±調整（分）」を覚えておく
const pageOf = {};
const adjust = {};
// この料理の画面で、もう在庫を減らしたか
const ateNow = {};

function buildPages(r) {
  const pages = [];
  // 最初に、この料理で買い足すもの（なければ出さない）
  if (r.genre !== '副菜' && dayAllFor(r.id).length) pages.push({ type: 'shop' });
  let steps = r.steps.map(normStep);
  if (needsThaw(r)) {
    pages.push({ type: 'thaw' });
    // 手順1の流水解凍は、最初のページと同じなので飛ばす
    if (steps[0]?.t.includes('流水')) steps = steps.slice(1).map((s) => ({ ...s, offset: 1 }));
  }
  const hasPrep = (r.dayOf && r.dayOf.length) || r.sauce;
  if (hasPrep) pages.push({ type: 'prep' });
  steps.forEach((s, i) => pages.push({ type: 'step', step: s, no: i + 1 + (s.offset || 0) }));
  pages.push({ type: 'done' });
  return pages;
}

function timerBlock(key, label, baseSec, watt) {
  const adj = adjust[key] || 0;
  const sec = Math.max(30, baseSec + adj * 60);
  return `
    <div class="timer-box">
      <div class="timer-adjust">
        <button data-adj="-1" data-key="${esc(key)}">−1分</button>
        <div class="timer-sec">${formatSeconds(sec)}</div>
        <button data-adj="1" data-key="${esc(key)}">＋1分</button>
      </div>
      <button class="btn huge" data-start="${sec}" data-label="${esc(label)}">⏱ タイマー開始</button>
    </div>`;
}

// 手順の文に、当日足すもの・タレの分量を書き足す（「水を入れる」→「水（大さじ2）を入れる」）
//   ・材料の名前が文に出てきたら、最初の1回だけ（すぐ後ろに量が書いてあるときは足さない）
//   ・「流水」「水分」「水溶き」のように、ほかの言葉の一部になっているときは足さない
const KANJI_KATA = /[\u4E00-\u9FFF\u30A1-\u30FAー]/;
// 量を足さないとき：「油を切る」「水を捨てる」「水に沈める」のように使う量ではないとき、
// 「卵を2個落とす」のように、すぐ後ろに数があるとき、「残った油」「余分な油」のとき
const NOT_USE_AFTER = /^(を(切|吸|捨|拭|細く|かけ)|に沈|で洗|が|の[0-9０-９])/;
const NOT_USE_BEFORE = /(残|余分な|残しておいた)$/;
const HAS_AMOUNT = /^[（(]?\s*(大さじ|小さじ|[0-9０-９]|少々|適量|ひとつまみ)/;
function amountMap(r) {
  const map = new Map();
  for (const raw of [...(r.dayOf || []), ...(r.sauce?.items || [])]) {
    const it = parseItem(raw);
    if (!it.name || map.has(it.name)) continue;
    const amt = formatItem({ ...it, note: '', opt: false }).slice(it.name.length);
    if (amt) map.set(it.name, amt);
  }
  return map;
}
export function withAmounts(text, r) {
  let out = text;
  const map = amountMap(r);
  // 長い名前から先に（「ピザ用チーズ」と「チーズ」など）
  const names = [...map.keys()].sort((a, b) => b.length - a.length);
  const done = [];
  for (const name of names) {
    const shorts = [name, name.replace(/^(冷凍|カット|ハーフ)/, '')];
    for (const w of [...new Set(shorts)]) {
      let from = 0;
      let hit = -1;
      while ((hit = out.indexOf(w, from)) >= 0) {
        const before = out[hit - 1] || '';
        const after = out.slice(hit + w.length);
        // ほかの言葉の一部か、もう書き足した名前の中か
        const inside = done.some((d) => hit >= d.start && hit < d.end);
        const near = /[0-9０-９]/.test(after.slice(0, 4));
        const ok = !inside && !KANJI_KATA.test(before) && !KANJI_KATA.test(after[0] || '') && !HAS_AMOUNT.test(after)
          && !NOT_USE_AFTER.test(after) && !NOT_USE_BEFORE.test(out.slice(Math.max(0, hit - 6), hit)) && !near;
        if (ok) break;
        from = hit + w.length;
        hit = -1;
      }
      if (hit < 0) continue;
      const add = `（${map.get(name)}）`;
      out = out.slice(0, hit + w.length) + add + out.slice(hit + w.length);
      for (const d of done) if (d.start > hit) { d.start += add.length; d.end += add.length; }
      done.push({ start: hit, end: hit + w.length + add.length });
      break;
    }
  }
  return out;
}

// 当日足すもののうち、台の上で下ごしらえが必要なもの（切る・溶く・水溶き など）と、タレを混ぜる作業
const BOARD_NOTE = /切り|切る|刻|溶き|ほぐ|おろし|ちぎ/;
function boardTasks(r) {
  const out = [];
  const seen = new Set();
  for (const raw of r.dayOf || []) {
    const it = parseItem(raw);
    if (it.opt || !it.note || !BOARD_NOTE.test(it.note)) continue;
    if (it.note === '水溶き片栗粉') {
      if (!seen.has('mizutoki')) out.push('水溶き片栗粉を作っておく');
      seen.add('mizutoki');
      continue;
    }
    if (it.note === '溶き卵') { out.push(`卵${it.qty}個を溶いておく`); continue; }
    out.push(`${formatItem({ ...it, note: '' })}を${it.note.split('。')[0]}にしておく`);
  }
  if (r.sauce) out.push(`${r.sauce.title}の材料を混ぜておく`);
  return out;
}

function pageHtml(r, page, watt) {
  switch (page.type) {
    case 'shop': {
      const list = dayAllFor(r.id);
      const toBuy = list.filter((x) => !x.checked).length;
      return `
        <div class="cook-card">
          <div class="cook-step-no">まず最初に</div>
          <div class="cook-text">🛒 この料理で使うもの</div>
          <p class="muted" style="margin-top:0">冷蔵庫にあるもの・家にあるものは、最初からチェックが入っています。<b>チェックが入っていないものを買ってください。</b>冷蔵庫に本当はなかったら、チェックを外してください。</p>
          <ul class="items shop-list">${list.map((x) => `
            <li class="shop-line ${x.checked ? 'got' : ''}">
              <label>
                <input type="checkbox" data-check="${esc(x.key)}" data-keep="1" ${x.checked ? 'checked' : ''}>
                <span class="shop-body">
                  <span class="shop-head"><span class="shop-name">${esc(x.name)}　${esc(x.use)}</span><b class="shop-buy">${esc(x.checked || x.buy ? x.status : '買う（なかった）')}</b></span>
                </span>
              </label>
            </li>`).join('')}</ul>
          ${toBuy ? `<p class="note">買うもの：${toBuy}品</p>` : '<p class="done-msg">✅ 全部そろっています</p>'}
        </div>`;
    }
    case 'thaw':
      return `
        <div class="cook-card thaw-card">
          <div class="cook-step-no">まず最初に</div>
          <div class="cook-text">💧 袋ごと流水解凍</div>
          <ul class="items big-items">
            <li>袋の口をしっかり閉じたまま、ボウルの水に沈める</li>
            <li>水道の水を細く流しっぱなしにする（20〜30分）</li>
            <li>お湯やぬるま湯は使わない。解凍したらすぐ調理する</li>
          </ul>
          ${timerBlock(`${r.id}-thaw`, `流水解凍・${r.name}`, 30 * 60, watt)}
          <p class="muted">解凍のあいだに、着替えや副菜の準備をどうぞ</p>
        </div>`;
    case 'prep': {
      const day = groupLines(r.dayOf, r.dayOfDisplay);
      const sauce = r.sauce ? groupLines(r.sauce.items, r.sauceDisplay) : [];
      // 台（まな板）を使う作業：切る・溶く・混ぜる。火を使う前に全部すませる
      const board = boardTasks(r);
      return `
        <div class="cook-card">
          <div class="cook-step-no">火を使う前に（台の上でやること）</div>
          <p class="muted" style="margin-top:0">ここで全部すませてから、台をどかしてコンロを使います。</p>
          ${board.length ? `<h3>✂️ 先にやっておくこと</h3><ul class="items big-items check-list">${board.map((l) => `<li><label><input type="checkbox"> ${esc(l)}</label></li>`).join('')}</ul>` : ''}
          ${day.length ? `<h3${board.length ? ' style="margin-top:16px"' : ''}>${esc(r.dayOfTitle || '当日足すもの')}</h3><ul class="items big-items check-list">${day.map((l) => `<li><label><input type="checkbox"> ${esc(l)}</label></li>`).join('')}</ul>` : ''}
          ${sauce.length ? `<h3 style="margin-top:16px">${esc(r.sauce.title)}</h3><ul class="items big-items check-list">${sauce.map((l) => `<li><label><input type="checkbox"> ${esc(l)}</label></li>`).join('')}</ul>` : ''}
          ${r.pastaRule ? `<h3 style="margin-top:16px">レンジパスタの共通ルール</h3><ul class="items">${PASTA_RULE.map((l) => `<li>${esc(applyWatt(l, watt))}</li>`).join('')}</ul>` : ''}
        </div>`;
    }
    case 'step': {
      const sec = stepSeconds(page.step, watt);
      return `
        <div class="cook-card">
          <div class="cook-step-no">手順 ${page.no} / ${r.steps.length}</div>
          <div class="cook-text">${esc(withAmounts(applyWatt(page.step.t, watt), r))}</div>
          ${sec ? timerBlock(`${r.id}-${page.no}`, `手順${page.no}・${r.name}`, sec, watt) : ''}
        </div>`;
    }
    case 'done':
      return doneHtml(r);
    default:
      return '';
  }
}

function doneHtml(r) {
  const parts = ['<div class="cook-card"><div class="cook-text" style="text-align:center">🎉 できあがり！</div>'];

  // お盆の定食セット
  if (r.genre !== '副菜') {
    const { inStock, missing } = suggestSides(r);
    const isDon = r.genre === '丼';
    parts.push(`
      <h3>お盆の定食セット</h3>
      <ul class="items big-items">
        <li>🍚 ${esc(r.name)}${isDon ? '' : ' ＋ ご飯'}</li>
        ${inStock.map((s) => `
          <li class="row-between">
            <span>🥬 ${esc(s.recipe.name)}<br><span class="muted">残り${s.servings}回分</span></span>
            <button class="small-btn" data-eat-side="${esc(s.recipe.id)}">食べた −1</button>
          </li>`).join('')}
        ${!inStock.length ? `<li class="muted">合う副菜の在庫がありません${missing.length ? `（合うのは：${missing.map((m) => esc(m.name)).join('、')}）` : ''}</li>` : ''}
        <li>🥣 味噌玉</li>
      </ul>
      ${inStock.length ? '<p class="muted">温め：耐熱皿に出して、ふんわりラップでレンジ</p>' : ''}`);
  }

  // 在庫を減らす
  const inStock = bagsByRecipe().find((g) => g.recipe.id === r.id);
  if (countsAsBag(r)) {
    if (ateNow[r.id]) {
      parts.push('<p class="done-msg">✅ 冷凍庫から1袋減らしました</p>');
    } else if (inStock) {
      parts.push(`<button class="btn huge" id="eat-bag">冷凍庫から1袋減らす<br><small>（残り${inStock.bags.length}袋）</small></button>`);
    } else {
      parts.push('<p class="muted">この料理は冷凍庫の在庫にありません</p>');
    }
  }
  parts.push(`<div style="margin-top:16px">${ratingHtml(r.id)}</div>`);
  parts.push('<a class="btn sub" href="#/weekday" style="margin-top:10px">平日の画面にもどる</a></div>');
  return parts.join('');
}

export function cookScreen(id) {
  const r = getRecipe(id);
  if (!r) return { title: '焼き方ガイド', html: '<p class="empty">レシピが見つかりません</p>', back: '/weekday' };
  const watt = Number(getSettings().watt);
  const pages = buildPages(r);
  const idx = Math.min(pageOf[id] || 0, pages.length - 1);
  const page = pages[idx];

  const dots = pages.map((_, i) => `<span class="dot ${i === idx ? 'on' : i < idx ? 'past' : ''}"></span>`).join('');

  const html = `
    <div class="cook-head">
      <div class="dots">${dots}</div>
      <a class="muted" href="#/recipe/${esc(r.id)}">レシピ全体を見る ›</a>
    </div>
    ${pageHtml(r, page, watt)}
    <div class="cook-nav">
      <button class="btn sub" id="prev" ${idx === 0 ? 'disabled' : ''}>‹ 前へ</button>
      <button class="btn" id="nextp" ${idx === pages.length - 1 ? 'disabled' : ''}>次へ ›</button>
    </div>
    ${awakeSupported() ? '' : '<p class="muted" style="text-align:center">※ この開き方では画面が暗くなるのを止められません（公開後のアプリでは止まります）</p>'}
  `;

  return {
    title: r.name,
    back: '/weekday',
    html,
    mount(root, rerender) {
      keepAwake(true);
      mountRating(root, rerender);
      mountShopChecks(root, rerender);
      const go = (n) => {
        pageOf[id] = Math.max(0, Math.min(pages.length - 1, idx + n));
        rerender();
        window.scrollTo(0, 0);
      };
      root.querySelector('#prev').addEventListener('click', () => go(-1));
      root.querySelector('#nextp').addEventListener('click', () => go(1));

      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.adj) {
          adjust[b.dataset.key] = (adjust[b.dataset.key] || 0) + Number(b.dataset.adj);
          rerender();
        }
        if (b.dataset.start) {
          startTimer(b.dataset.label, Number(b.dataset.start));
          toast('タイマーを始めました（画面の上に出ています）');
        }
        if (b.id === 'eat-bag') {
          const bag = eatRecipe(r.id);
          if (!bag) return;
          ateNow[r.id] = true;
          rerender();
          toast(`${r.name}を1袋減らしました`, () => {
            restoreBag(bag); unlogEaten(r.id); ateNow[r.id] = false; rerender();
          });
        }
        if (b.dataset.eatSide) {
          const sideId = b.dataset.eatSide;
          const entry = eatSide(sideId);
          if (!entry) return;
          rerender();
          toast(`${getRecipe(sideId).name}を1回分減らしました`, () => { restoreSide(entry); rerender(); });
        }
      });
    },
    leave() {
      // タイマーが動いているあいだは、画面を暗くしないままにする
      keepAwake(getTimers().length > 0);
    },
  };
}

// 別の料理を開くときに、ページを最初に戻す
export function resetCook(id) {
  pageOf[id] = 0;
  ateNow[id] = false;
}
