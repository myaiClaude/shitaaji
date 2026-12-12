// =============================================================
// 設定の画面
// ・電子レンジのW数  ・バックアップ  ・食材の売り単位  ・データのチェック  ・ホーム画面に追加する方法
// =============================================================
import { getSettings } from '../lib/store.js';
import { checkRecipes } from '../lib/check.js';
import { esc } from '../lib/format.js';
import { wattToggle, mountWattToggle } from './recipes.js';
import { exportBackup, parseBackup, restoreBackup, lastBackupDate } from '../lib/backup.js';
import { INGREDIENTS } from '../data/ingredients.js';
import { setSellSize, originalSellSize } from '../lib/master.js';
import { getAllRecipes } from '../lib/recipes.js';
import { shortDate, daysBetween, today } from '../lib/dates.js';
import { toast } from '../lib/ui.js';

let showSell = false;

export function settingsScreen() {
  const watt = Number(getSettings().watt);
  const last = lastBackupDate();
  const ago = last ? daysBetween(last, today()) : null;
  const sellItems = INGREDIENTS.filter((m) => m.sell && !m.hidden && m.sell.unit !== m.base);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  const html = `
    <div class="card">
      <div class="row-between">
        <div><h3 style="margin:0">電子レンジ</h3><span class="muted">選んだほうの時間を表示します</span></div>
        ${wattToggle(watt)}
      </div>
    </div>

    <div class="card">
      <h3>バックアップ</h3>
      <p class="muted">データはこのスマホの中だけに保存しています。機種変更やデータが消えたときのために、ときどき書き出しておいてください。</p>
      <p>${last ? `前回：${esc(shortDate(last))}${ago >= 14 ? '　<b class="exp-over">2週間以上たっています</b>' : ''}` : '<b class="exp-near">まだ一度も書き出していません</b>'}</p>
      <button class="btn" id="export">📤 バックアップを書き出す</button>
      <p class="muted">iPhoneでは共有画面が開くので、「"ファイル"に保存」を選んでください。</p>
      <label class="btn sub" for="import-file" style="margin-top:8px">📥 バックアップを読み込む</label>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <p class="muted">読み込むと、今のデータは全部ファイルの中身に置きかわります。</p>
    </div>

    <div class="card">
      <h3>ホーム画面に追加（アプリのように使う）</h3>
      ${standalone ? '<p>✅ ホーム画面から開いています</p>' : `
        <ol class="howto">
          <li>Safari でこのページを開く</li>
          <li>画面下の <b>共有ボタン</b>（□に↑のマーク）を押す</li>
          <li><b>「ホーム画面に追加」</b>を押す</li>
          <li>右上の<b>「追加」</b>を押す</li>
        </ol>`}
    </div>

    <div class="card">
      <div class="row-between">
        <div><h3 style="margin:0">食材の売り単位</h3><span class="muted">買い物リストのパック数の計算に使います</span></div>
        <button class="small-btn" id="toggle-sell">${showSell ? '閉じる' : '開く'}</button>
      </div>
      ${showSell ? `
        <ul class="items">
          ${sellItems.map((m) => `
            <li class="row-between">
              <span>${esc(m.name)}<br><span class="muted small">${m.sell.size !== originalSellSize(m.name) ? `元は ${originalSellSize(m.name)}${esc(m.base)}` : ''}</span></span>
              <span class="sell-edit">1${esc(m.sell.unit)}＝<input class="input" type="number" inputmode="decimal" step="any" data-sell="${esc(m.name)}" value="${m.sell.size}">${esc(m.base)}</span>
            </li>`).join('')}
        </ul>` : ''}
    </div>

    <div class="card">
      <h3>レシピデータのチェック</h3>
      <p class="muted">品数や、材料名が食材マスタにそろっているかを調べます。</p>
      <button class="btn sub" id="check">チェックする</button>
      <div id="result"></div>
    </div>
  `;

  return {
    title: '設定',
    html,
    mount(root, rerender) {
      mountWattToggle(root, rerender);
      root.querySelector('#export').addEventListener('click', async () => {
        const r = await exportBackup();
        if (r !== 'cancel') toast('バックアップを書き出しました');
        rerender();
      });
      root.querySelector('#import-file').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const obj = parseBackup(await file.text());
          const when = obj.exportedAt ? new Date(obj.exportedAt).toLocaleString('ja-JP') : '不明';
          if (!confirm(`${when} のバックアップを読み込みます。\n今のデータは置きかわります。よろしいですか？`)) return;
          restoreBackup(obj);
          alert('読み込みました。アプリを開き直します。');
          location.hash = '#/weekday';
          location.reload();
        } catch (err) {
          toast(`読み込めませんでした：${err.message}`);
        } finally {
          e.target.value = '';
        }
      });
      root.querySelector('#toggle-sell').addEventListener('click', () => { showSell = !showSell; rerender(); });
      root.querySelectorAll('[data-sell]').forEach((inp) => inp.addEventListener('change', () => {
        setSellSize(inp.dataset.sell, Number(inp.value));
        toast(`${inp.dataset.sell}の売り単位を直しました`);
        rerender();
      }));
      root.querySelector('#check').addEventListener('click', () => {
        const r = checkRecipes(getAllRecipes());
        root.querySelector('#result').innerHTML = `
          <p><b>主菜${r.mainCount}品・副菜${r.sideCount}品</b>（タイマーつきの手順 ${r.timerSteps}か所）</p>
          ${r.problems.length
            ? `<ul class="items">${r.problems.map((p) => `<li style="color:var(--warn)">${esc(p)}</li>`).join('')}</ul>`
            : '<p>✅ 問題は見つかりませんでした</p>'}`;
      });
    },
  };
}
