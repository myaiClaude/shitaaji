// =============================================================
// AIでレシピを追加する
// -------------------------------------------------------------
// ① お願い文をコピー → ② Claude などのアプリに、お願い文とレシピを貼って送る
// → ③ 返ってきた答えをここに貼る → ④ 編集画面で中身をたしかめて保存
// =============================================================
import { esc } from '../lib/format.js';
import { buildPrompt, parseAiAnswer } from '../lib/ai.js';
import { setPendingDraft } from './edit.js';
import { toast, copyText } from '../lib/ui.js';

let pasted = ''; // 貼り付けた答え（画面を描き直しても消えないように）

export function aiAddScreen() {
  const prompt = buildPrompt();
  const html = `
    <div class="card">
      <h3>使い方</h3>
      <ol class="howto">
        <li>下の「お願い文をコピー」を押す</li>
        <li>Claude のアプリを開いて、お願い文を貼り付ける。いちばん下の「元のレシピ」のところに、作りたいレシピのURLか、材料と作り方の文章を貼って送る</li>
        <li>返ってきた答えを全部コピーして、このページの③に貼る</li>
        <li>「読み込む」を押すと編集画面が開くので、中身をたしかめて保存する</li>
      </ol>
      <p class="muted">URLが読めないと言われたら、レシピのページの材料と作り方をコピーして貼ってください。</p>
    </div>

    <div class="card">
      <h3>① お願い文</h3>
      <textarea class="input" id="prompt" rows="4" readonly>${esc(prompt)}</textarea>
      <button class="btn" id="copy" style="margin-top:8px">📋 お願い文をコピー</button>
      <a class="btn sub" href="https://claude.ai/new" target="_blank" rel="noopener" style="margin-top:8px">② Claude を開く</a>
    </div>

    <div class="card">
      <h3>③ AIの答えを貼り付ける</h3>
      <textarea class="input" id="answer" rows="8" placeholder="ここにAIの答えを貼り付け">${esc(pasted)}</textarea>
      <button class="btn green" id="load" style="margin-top:8px">読み込んで、中身をたしかめる</button>
      <div id="error"></div>
    </div>
  `;

  return {
    title: 'AIでレシピを追加',
    back: '/recipes',
    html,
    mount(root) {
      root.querySelector('#copy').addEventListener('click', async () => {
        const ok = await copyText(prompt, root.querySelector('#prompt'));
        toast(ok ? 'お願い文をコピーしました' : 'コピーできませんでした。上の文章を長押しして全部選んでコピーしてください');
      });
      const answer = root.querySelector('#answer');
      answer.addEventListener('input', () => { pasted = answer.value; });
      root.querySelector('#load').addEventListener('click', () => {
        try {
          const recipe = parseAiAnswer(answer.value);
          setPendingDraft(recipe);
          pasted = '';
          toast('読み込みました。中身をたしかめて「保存する」を押してください');
          location.hash = '#/edit/new';
        } catch (err) {
          root.querySelector('#error').innerHTML = `<p style="color:var(--warn)">${esc(err.message)}</p>`;
        }
      });
    },
  };
}
