// =============================================================
// LINEで今日のご飯を相談
// -------------------------------------------------------------
// 在庫の袋を全部、期限が近い順に番号つきのメッセージにします。
// 流水解凍が必要なものには「＋30分」と書き添えます。
// 送る前に文章を直せます。送信ボタンでスマホの共有画面を開きます。
// 送ったときの番号と料理の対応は保存しておくので、返事が来てから
// 番号をタップすると、その料理の焼き方ガイドが開きます。
// =============================================================
import { esc } from '../lib/format.js';
import { bagsByRecipe } from '../lib/stock.js';
import { getRecipe, needsThaw } from '../lib/recipes.js';
import { load, save } from '../lib/store.js';
import { toast, copyText } from '../lib/ui.js';
import { today } from '../lib/dates.js';

const HEADER = '今日の夜ご飯、どれがいい？番号で教えてね🍳';

function makeList() {
  return bagsByRecipe().map((g) => g.recipe.id);
}

function makeMessage(ids) {
  const counts = Object.fromEntries(bagsByRecipe().map((g) => [g.recipe.id, g.bags.length]));
  const lines = ids.map((id, i) => {
    const r = getRecipe(id);
    let line = `${i + 1}. ${r.name}`;
    if (needsThaw(r)) line += '（＋30分）';
    if (counts[id] > 1) line += ` ×${counts[id]}`;
    return line;
  });
  return [HEADER, '', ...lines].join('\n');
}

export function lineScreen() {
  // 前回作ったメッセージ（番号の対応）がなければ、新しく作る
  // （日付が変わっていたら、その日の在庫で作り直す）
  let saved = load('line', null);
  if (!saved || !saved.ids?.length || saved.date !== today()) {
    const ids = makeList();
    saved = { ids, text: makeMessage(ids), date: today() };
  }
  const ids = saved.ids.filter((id) => getRecipe(id));

  const html = ids.length ? `
    <div class="card">
      <h3>送るメッセージ</h3>
      <p class="muted">期限が近い順です。送る前に自由に直せます。</p>
      <textarea id="msg" class="input msg" rows="${Math.min(16, ids.length + 4)}">${esc(saved.text)}</textarea>
      <button class="btn green" id="share" style="margin-top:10px">📤 送る（共有画面を開く）</button>
      <div class="grid2" style="margin-top:8px">
        <a class="btn sub" id="line-link" href="#" target="_blank" rel="noopener">LINEで送る</a>
        <button class="btn sub" id="copy">コピー</button>
      </div>
      <button class="btn sub" id="remake" style="margin-top:8px">↻ いまの在庫で作り直す</button>
    </div>

    <div class="card">
      <h3>返事の番号をタップ</h3>
      <p class="muted">彼から番号で返事が来たら、その番号を押すと焼き方ガイドが開きます。</p>
      ${ids.map((id, i) => {
        const r = getRecipe(id);
        return `<a class="num-row" href="#/cook/${esc(id)}"><span class="num">${i + 1}</span><span class="name">${esc(r.name)}</span>${needsThaw(r) ? '<span class="tag thaw">＋30分</span>' : ''}<span class="arrow">›</span></a>`;
      }).join('')}
    </div>` : `
    <p class="empty">冷凍庫に袋がないので、相談するメッセージが作れません。</p>
    <a class="btn sub" href="#/stock-add">＋ 在庫を手で追加する</a>`;

  return {
    title: 'LINEで相談',
    back: '/weekday',
    html,
    mount(root, rerender) {
      const msg = root.querySelector('#msg');
      if (!msg) return;
      const linkEl = root.querySelector('#line-link');
      const updateLink = () => {
        linkEl.href = `https://line.me/R/share?text=${encodeURIComponent(msg.value)}`;
      };
      updateLink();
      // 直した文章も覚えておく
      msg.addEventListener('input', () => {
        save('line', { ids, text: msg.value, date: today() });
        updateLink();
      });
      save('line', { ids, text: msg.value, date: today() });

      root.querySelector('#share').addEventListener('click', async () => {
        const text = msg.value;
        if (navigator.share) {
          try {
            await navigator.share({ text });
            return;
          } catch (e) {
            if (e.name === 'AbortError') return; // 自分でキャンセルしたとき
          }
        }
        // 共有画面が使えないときは、LINEの共有リンクを開く
        window.open(linkEl.href, '_blank');
      });
      root.querySelector('#copy').addEventListener('click', async () => {
        const ok = await copyText(msg.value, msg);
        toast(ok ? 'コピーしました。LINEに貼り付けてください' : 'コピーできませんでした。文章を長押ししてコピーしてください');
      });
      root.querySelector('#remake').addEventListener('click', () => {
        const fresh = makeList();
        save('line', { ids: fresh, text: makeMessage(fresh), date: today() });
        rerender();
        toast('いまの在庫でメッセージを作り直しました');
      });
    },
  };
}
