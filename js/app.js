// =============================================================
// アプリの入り口：画面の切り替え（ルーター）
// -------------------------------------------------------------
// アドレスの # のあと（例：#/recipe/m01）を見て、どの画面を出すか決めます。
// 画面を追加するときは、下の ROUTES に1行足します。
// 各画面は { title, html, mount, back, leave } を返す関数です。
//   title : 上に出す見出し
//   html  : 画面の中身（文字）
//   mount : 画面を出したあとに、ボタンの動きをつける関数（なくてもOK）
//   back  : 「戻る」ボタンの行き先（なければ戻るボタンは出ない）
//   leave : ほかの画面に移るときに呼ばれる関数（なくてもOK）
// =============================================================
import { recipeListScreen, recipeDetailScreen, rulesScreen } from './screens/recipes.js';
import { settingsScreen } from './screens/settings.js';
import { weekendScreen, fridgeScreen } from './screens/weekend.js';
import { planScreen, sidesScreen } from './screens/omakase.js';
import { shoppingScreen, weekdayShopScreen } from './screens/shopping.js';
import { prepScreen, labelsScreen } from './screens/prep.js';
import { weekdayScreen, stockAddScreen } from './screens/weekday.js';
import { todayScreen } from './screens/today.js';
import { cookScreen, resetCook } from './screens/cook.js';
import { lineScreen } from './screens/line.js';
import { editScreen, resetEditDraft } from './screens/edit.js';
import { aiAddScreen } from './screens/aiAdd.js';
import { sellScreen } from './screens/sell.js';
import { initTimers } from './lib/timer.js';
import { applyMasterChanges } from './lib/master.js';

const ROUTES = [
  // 平日
  { path: /^\/weekday$/, tab: 'weekday', screen: () => weekdayScreen() },
  { path: /^\/stock-add$/, tab: 'weekday', screen: () => stockAddScreen() },
  { path: /^\/today$/, tab: 'weekday', screen: () => todayScreen() },
  { path: /^\/line$/, tab: 'weekday', screen: () => lineScreen() },
  { path: /^\/weekday-shop$/, tab: 'weekday', screen: () => weekdayShopScreen() },
  {
    path: /^\/cook\/([\w-]+)$/, tab: 'weekday', screen: (id) => cookScreen(id),
    // ほかの画面から来たときは、ガイドを最初のページから始める（レシピ全体を見て戻ったときはそのまま）
    enter: (id, prev) => { if (prev !== `/recipe/${id}`) resetCook(id); },
  },
  // 週末
  { path: /^\/weekend$/, tab: 'weekend', screen: () => weekendScreen() },
  { path: /^\/fridge$/, tab: 'weekend', screen: () => fridgeScreen() },
  { path: /^\/plan$/, tab: 'weekend', screen: () => planScreen() },
  { path: /^\/sides$/, tab: 'weekend', screen: () => sidesScreen() },
  { path: /^\/shopping$/, tab: 'weekend', screen: () => shoppingScreen() },
  { path: /^\/prep$/, tab: 'weekend', screen: () => prepScreen() },
  { path: /^\/labels$/, tab: 'weekend', screen: () => labelsScreen() },
  // レシピ
  { path: /^\/recipes$/, tab: 'recipes', screen: () => recipeListScreen() },
  { path: /^\/recipe\/([\w-]+)$/, tab: 'recipes', screen: (id) => recipeDetailScreen(id) },
  { path: /^\/rules$/, tab: 'recipes', screen: () => rulesScreen() },
  { path: /^\/ai-add$/, tab: 'recipes', screen: () => aiAddScreen() },
  { path: /^\/sell$/, tab: 'settings', screen: () => sellScreen() },
  {
    path: /^\/edit\/([\w-]+)$/, tab: 'recipes', screen: (id) => editScreen(id),
    // ほかの画面から来たときは、入力途中の内容を消して最初から
    enter: () => resetEditDraft(),
  },
  // 設定
  { path: /^\/settings$/, tab: 'settings', screen: () => settingsScreen() },
];

const DEFAULT_PATH = '/weekday';

// 画面ごとの「スクロール位置」を覚えておく（戻ったときに元の位置に戻すため）
const scrollMemory = {};
let currentPath = null;
let lastPath = null;
let currentView = null;

function render(isRerender = false) {
  const path = location.hash.replace(/^#/, '') || DEFAULT_PATH;
  if (currentPath) scrollMemory[currentPath] = window.scrollY;

  let route = null;
  let params = [];
  for (const r of ROUTES) {
    const m = path.match(r.path);
    if (m) { route = r; params = m.slice(1); break; }
  }
  if (!route) { location.hash = '#' + DEFAULT_PATH; return; }

  if (!isRerender) {
    if (currentView?.leave) currentView.leave();
    if (route.enter) route.enter(...params, lastPath);
  }

  const view = route.screen(...params);
  currentView = view;
  // 画面を描くたびに、中身の入れ物（main）を新しく作り直す。
  // こうしないと、前の画面でつけた「ボタンを押したときの動き」が残って積み重なり、
  // 1回押しただけでタイマーが何個も始まるなどの不具合になる。
  const oldMain = document.getElementById('main');
  const main = oldMain.cloneNode(false);
  oldMain.replaceWith(main);
  main.innerHTML = view.html;
  document.getElementById('title').textContent = view.title;
  document.title = `${view.title}｜下味冷凍`;

  const back = document.getElementById('back');
  back.hidden = !view.back;
  back.onclick = () => { location.hash = '#' + view.back; };

  document.querySelectorAll('.tabbar a').forEach((a) => {
    a.classList.toggle('active', a.dataset.tab === route.tab);
  });

  if (view.mount) view.mount(main, rerender);
  currentPath = path;
  if (!isRerender) {
    lastPath = path;
    window.scrollTo(0, scrollMemory[path] || 0);
  }
}

// 同じ画面のまま中身だけ描き直す（スクロール位置はそのまま）
function rerender() {
  const y = window.scrollY;
  currentPath = null;
  render(true);
  window.scrollTo(0, y);
}

window.addEventListener('hashchange', () => {
  // lastPath は「ひとつ前の画面」として enter に渡すので、ここではまだ更新しない
  render(false);
});
applyMasterChanges(); // 自分で直した食材の売り単位などを反映
initTimers();
render(false);

// ホーム画面に追加したときに、電波がなくても開けるようにする（https か localhost のときだけ動く）
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
