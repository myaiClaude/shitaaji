// =============================================================
// レシピの追加・編集
// -------------------------------------------------------------
// #/edit/new … 新しいレシピを追加
// #/edit/m01 … そのレシピを編集（設計書のレシピは「元に戻す」もできる）
// 入力中の内容は draft に入れておき、「保存」を押したときだけ保存します。
// =============================================================
import { esc, parseItem, normStep } from '../lib/format.js';
import { GENRES, FREEZE_TYPES, MAIN_INGREDIENTS } from '../data/recipes.js';
import { INGREDIENTS } from '../data/ingredients.js';
import {
  getRecipe, getOriginalRecipe, isBuiltIn, saveRecipe, resetRecipe, deleteUserRecipe, newRecipeIds,
} from '../lib/recipes.js';
import { addUserIngredient } from '../lib/master.js';
import { toast } from '../lib/ui.js';

const UNITS = ['g', 'ml', '個', '本', '枚', '袋', '大さじ', '小さじ', 'cm', '丁', '束', '玉', '缶', 'かけ', '切れ', '少々', '適量', 'たっぷり'];

let draft = null;
let draftFor = null;

// ---------- 保存しているレシピ ⇔ 入力用のデータ ----------
const toEditItem = (raw) => {
  const it = parseItem(raw);
  return { name: it.name, qty: it.qty, unit: it.unit, note: it.note, opt: it.opt };
};
const toEditStep = (st) => {
  const s = normStep(st);
  // at（仕込みモードでの場所）や secN（副菜の回分で変わる秒）は、画面に出さずにそのまま残す
  const { t, min, sec, ...extra } = s;
  if (typeof sec === 'number') return { t, min: Math.round((sec / 60) * 100) / 100, sec: null, extra };
  return { t, min: min ?? '', sec: Array.isArray(sec) ? [...sec] : null, extra };
};

function toDraft(r) {
  return {
    ...JSON.parse(JSON.stringify(r)),
    bag: (r.bag || []).map((g) => ({ ...g, items: g.items.map(toEditItem), steps: (g.steps || []).map(toEditStep) })),
    sauce: r.sauce ? { title: r.sauce.title, items: r.sauce.items.map(toEditItem) } : null,
    dayOf: (r.dayOf || []).map(toEditItem),
    steps: (r.steps || []).map(toEditStep),
  };
}

const itemToString = (it) => {
  const note = (it.note || '').trim();
  return `${it.opt ? '?' : ''}${it.name.trim()}|${String(it.qty ?? '').trim()}|${(it.unit || '').trim()}${note ? `|${note}` : ''}`;
};
// 比べるときに書き方をそろえる（'油|1|小さじ' と '油|1|小さじ|' を同じとみなす）
const normList = (arr) => JSON.stringify((arr || []).map((x) => itemToString(toEditItem(x))));
const cleanItems = (items) => items.filter((it) => it.name.trim()).map(itemToString);
const cleanSteps = (steps) => steps.filter((s) => s.t.trim()).map((s) => {
  const o = { t: s.t.trim(), ...(s.extra || {}) };
  if (s.sec && (s.sec[0] || s.sec[1])) o.sec = [Number(s.sec[0]) || 0, Number(s.sec[1]) || 0];
  else if (Number(s.min) > 0) o.min = Number(s.min);
  const keys = Object.keys(o);
  if (keys.length === 1) return o.t;
  // データの書き順をそろえる（t → min/sec → そのほか）
  const { t, min, sec, ...rest } = o;
  return { t, ...(min != null ? { min } : {}), ...(sec != null ? { sec } : {}), ...rest };
});

function fromDraft(d, original) {
  const r = { ...d };
  r.name = d.name.trim();
  r.dayMin = Number(d.dayMin) || 10;
  r.yield = Number(d.yield) || undefined;
  if (r.yield === 1) delete r.yield;
  if (!r.mainNote) delete r.mainNote;
  if (r.effort !== '時間がかかる') delete r.effort;
  r.bag = d.bag.map((g, i) => {
    const out = { title: g.title.trim() || '袋に入れるもの', items: cleanItems(g.items) };
    if (g.note?.trim()) out.note = g.note.trim();
    const st = cleanSteps(g.steps || []);
    if (st.length) out.steps = st;
    // 材料を変えていなければ、設計書の書き方（display）をそのまま使う
    const og = original?.bag?.[i];
    if (g.display && og && normList(og.items) === normList(out.items)) out.display = g.display;
    return out;
  }).filter((g) => g.items.length || g.steps);
  r.sauce = d.sauce && cleanItems(d.sauce.items).length ? { title: d.sauce.title.trim() || '当日混ぜるタレ', items: cleanItems(d.sauce.items) } : undefined;
  if (!r.sauce) delete r.sauce;
  r.dayOf = cleanItems(d.dayOf);
  r.steps = cleanSteps(d.steps);
  if (!original || normList(original.dayOf) !== normList(r.dayOf)) delete r.dayOfDisplay;
  if (!original || normList(original.sauce?.items) !== normList(r.sauce?.items)) delete r.sauceDisplay;
  return r;
}

// ---------- 入力欄 ----------
function itemRows(items, path) {
  return `
    <div class="item-rows">
      ${items.map((it, i) => `
        <div class="item-row">
          <input class="input" list="ing-list" placeholder="材料名" data-path="${path}.${i}.name" value="${esc(it.name)}">
          <div class="item-sub">
            <input class="input qty" placeholder="量" data-path="${path}.${i}.qty" value="${esc(it.qty)}">
            <input class="input unit" list="unit-list" placeholder="単位" data-path="${path}.${i}.unit" value="${esc(it.unit)}">
            <input class="input" placeholder="メモ（切り方など）" data-path="${path}.${i}.note" value="${esc(it.note)}">
          </div>
          <div class="row-between">
            <label class="muted"><input type="checkbox" data-path="${path}.${i}.opt" ${it.opt ? 'checked' : ''}> お好みで</label>
            <button type="button" class="small-btn gray" data-del="${path}.${i}">✕ 消す</button>
          </div>
        </div>`).join('')}
      <button type="button" class="small-btn" data-add-item="${path}">＋ 材料を足す</button>
    </div>`;
}

function stepRows(steps, path) {
  return `
    ${steps.map((s, i) => `
      <div class="item-row">
        <div class="row-between"><b>手順${i + 1}</b><button type="button" class="small-btn gray" data-del="${path}.${i}">✕ 消す</button></div>
        <textarea class="input" rows="2" data-path="${path}.${i}.t">${esc(s.t)}</textarea>
        ${s.sec
          ? `<div class="item-sub"><label class="muted">タイマー 600Wの秒<input class="input" type="number" data-path="${path}.${i}.sec.0" value="${esc(s.sec[0])}"></label>
             <label class="muted">1000Wの秒<input class="input" type="number" data-path="${path}.${i}.sec.1" value="${esc(s.sec[1])}"></label></div>`
          : `<label class="muted">タイマー（分）※なければ空のまま<input class="input" type="number" inputmode="decimal" step="any" data-path="${path}.${i}.min" value="${esc(s.min)}"></label>`}
      </div>`).join('')}
    <button type="button" class="small-btn" data-add-step="${path}">＋ 手順を足す</button>`;
}

function select(path, value, options) {
  return `<select class="input" data-path="${path}">${options.map((o) => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
}

function getByPath(obj, path) {
  return path.split('.').reduce((o, k) => o?.[k], obj);
}
function setByPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const parent = keys.reduce((o, k) => o[k], obj);
  parent[last] = value;
}

export function editScreen(id) {
  const isNew = id === 'new';
  if (draftFor !== id || !draft) {
    if (isNew) {
      const ids = newRecipeIds();
      draft = toDraft({
        ...ids, name: '', genre: '定食おかず', freeze: '凍ったまま', main: '豚', dayMin: 15,
        bag: [{ title: '袋に入れるもの', items: ['||'] }], dayOf: ['||'], steps: [''], label: '',
      });
    } else {
      const r = getRecipe(id);
      if (!r) return { title: '編集', html: '<p class="empty">レシピが見つかりません</p>', back: '/recipes' };
      draft = toDraft(r);
    }
    draftFor = id;
  }
  const d = draft;
  const builtIn = !isNew && isBuiltIn(id);
  const original = builtIn ? getOriginalRecipe(id) : null;

  const html = `
    <datalist id="ing-list">${INGREDIENTS.filter((m) => !m.hidden).map((m) => `<option value="${esc(m.name)}">`).join('')}<option value="水"></datalist>
    <datalist id="unit-list">${UNITS.map((u) => `<option value="${esc(u)}">`).join('')}</datalist>

    <div class="card form">
      <label>料理名<input class="input" data-path="name" value="${esc(d.name)}" placeholder="例：豚キムチ"></label>
      <label>ジャンル${d.genre === '副菜' ? select('genre', d.genre, ['副菜']) : select('genre', d.genre, GENRES.map((g) => g.name).filter((g) => g !== '副菜'))}</label>
      <label>冷凍タイプ${select('freeze', d.freeze, FREEZE_TYPES.map((f) => f.name))}</label>
      <div class="grid2">
        <label>メインの食材${select('main', d.main, MAIN_INGREDIENTS)}</label>
        <label>（その他のとき）<input class="input" data-path="mainNote" value="${esc(d.mainNote || '')}" placeholder="例：ラム"></label>
      </div>
      <div class="grid2">
        <label>当日の時間（分）<input class="input" type="number" data-path="dayMin" value="${esc(d.dayMin)}"></label>
        ${d.genre === '副菜' ? '<p class="muted">副菜の分量は1回分（2人分）で入れてください。作る回分に合わせて自動で計算します。</p>' : `<label>1回で何袋<input class="input" type="number" data-path="yield" value="${esc(d.yield || 1)}"></label>`}
      </div>
      <label>週末の手間${select('effort', d.effort || 'ふつう', ['ふつう', '時間がかかる'])}</label>
      <label>説明（元になったレシピなど）<textarea class="input" rows="2" data-path="intro">${esc(d.intro || '')}</textarea></label>
    </div>

    ${d.bag.map((g, gi) => `
      <div class="card form">
        <label>見出し<input class="input" data-path="bag.${gi}.title" value="${esc(g.title)}"></label>
        ${itemRows(g.items, `bag.${gi}.items`)}
        <label style="margin-top:12px">ひとこと（混ぜ方など）<textarea class="input" rows="2" data-path="bag.${gi}.note">${esc(g.note || '')}</textarea></label>
        <details ${g.steps?.length ? 'open' : ''}><summary class="muted">週末の作り方（包む・作り切るものだけ）。台を使う手順を先に書いてください</summary>${stepRows(g.steps || [], `bag.${gi}.steps`)}</details>
        ${d.bag.length > 1 ? `<button type="button" class="small-btn gray" data-del="bag.${gi}" style="margin-top:10px">このまとまりを消す</button>` : ''}
      </div>`).join('')}
    <button type="button" class="btn sub" data-add-group="1" style="margin-bottom:12px">＋ 袋に入れるもののまとまりを足す（例：えのき小袋）</button>

    <div class="card form">
      ${d.sauce
        ? `<label>見出し<input class="input" data-path="sauce.title" value="${esc(d.sauce.title)}"></label>${itemRows(d.sauce.items, 'sauce.items')}
           <button type="button" class="small-btn gray" data-no-sauce="1" style="margin-top:10px">当日混ぜるタレをなくす</button>`
        : '<button type="button" class="small-btn" data-add-sauce="1">＋ 当日混ぜるタレを足す</button>'}
    </div>

    <div class="card form">
      <h3>${esc(d.dayOfTitle || '当日足すもの')}</h3>
      ${itemRows(d.dayOf, 'dayOf')}
    </div>

    <div class="card form">
      <h3>${d.genre === '副菜' ? '食べるとき' : '当日の手順'}</h3>
      <p class="muted">「蓋をして中火で5分」のように時間がある手順は、タイマーの分も入れてください。<br>✂️ 切る・混ぜるなど台を使う手順は、火を使う手順より前に書いてください。</p>
      ${stepRows(d.steps, 'steps')}
    </div>

    <div class="card form">
      <label>袋ラベルに書くこと（当日の水と加熱時間）<input class="input" data-path="label" value="${esc(d.label || '')}" placeholder="例：水大さじ2｜蓋をして中火5分"></label>
    </div>

    <button class="btn" id="save">保存する</button>
    <a class="btn sub" href="${isNew ? '#/recipes' : `#/recipe/${esc(id)}`}" id="cancel" style="margin-top:8px">保存しないで戻る</a>
    ${builtIn && getRecipe(id)?.edited ? '<button class="btn sub" id="reset" style="margin-top:8px">設計書の元のレシピに戻す</button>' : ''}
    ${!isNew && !builtIn ? '<button class="btn sub danger" id="delete" style="margin-top:8px">このレシピを消す</button>' : ''}
    <p class="muted">材料名は、候補から選ぶと買い物リストや残り物の計算に使えます。候補にない材料は「そのほか」として扱います。</p>
  `;

  return {
    title: isNew ? 'レシピを追加' : `編集：${d.name}`,
    back: isNew ? '/recipes' : `/recipe/${id}`,
    html,
    mount(root, rerender) {
      // 入力したら、すぐ draft に入れる（画面は描き直さない）
      root.addEventListener('input', (e) => {
        const path = e.target.dataset.path;
        if (!path) return;
        setByPath(draft, path, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
      });
      root.addEventListener('change', (e) => {
        const path = e.target.dataset.path;
        if (!path) return;
        setByPath(draft, path, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
        if (path === 'genre') rerender();
      });
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button, a');
        if (!b) return;
        if (b.dataset.addItem) { getByPath(draft, b.dataset.addItem).push({ name: '', qty: '', unit: '', note: '', opt: false }); rerender(); }
        if (b.dataset.addStep) {
          const path = b.dataset.addStep;
          const [head, gi] = path.split('.');
          if (head === 'bag' && !draft.bag[gi].steps) draft.bag[gi].steps = [];
          getByPath(draft, path).push({ t: '', min: '', sec: null });
          rerender();
        }
        if (b.dataset.del) {
          const keys = b.dataset.del.split('.');
          const idx = Number(keys.pop());
          getByPath(draft, keys.join('.')).splice(idx, 1);
          rerender();
        }
        if (b.dataset.addGroup) { draft.bag.push({ title: '', items: [{ name: '', qty: '', unit: '', note: '', opt: false }], steps: [] }); rerender(); }
        if (b.dataset.addSauce) { draft.sauce = { title: '当日混ぜるタレ', items: [{ name: '', qty: '', unit: '', note: '', opt: false }] }; rerender(); }
        if (b.dataset.noSauce) { draft.sauce = null; rerender(); }
        if (b.id === 'cancel') { draft = null; draftFor = null; }
        if (b.id === 'save') {
          if (!draft.name.trim()) { toast('料理名を入れてください'); return; }
          const r = fromDraft(draft, isNew ? null : getRecipe(id));
          // 食材マスタにない材料名は「そのほか」として足す
          const all = [...r.bag.flatMap((g) => g.items), ...(r.sauce?.items || []), ...r.dayOf].map(parseItem);
          all.forEach((it) => addUserIngredient(it.name, it.unit));
          saveRecipe(r);
          draft = null;
          draftFor = null;
          toast('保存しました');
          location.hash = `#/recipe/${r.id}`;
        }
        if (b.id === 'reset') {
          if (!confirm('設計書の元のレシピに戻しますか？（直した内容は消えます）')) return;
          resetRecipe(id);
          draft = null; draftFor = null;
          toast('元のレシピに戻しました');
          location.hash = `#/recipe/${id}`;
        }
        if (b.id === 'delete') {
          if (!confirm('このレシピを消しますか？')) return;
          deleteUserRecipe(id);
          draft = null; draftFor = null;
          toast('レシピを消しました');
          location.hash = '#/recipes';
        }
      });
    },
  };
}

// AIで作ったレシピなど、外から渡された内容で「追加」の画面を始める
let pending = null;
export function setPendingDraft(recipe) {
  pending = recipe;
}

export function resetEditDraft() {
  if (pending) {
    draft = toDraft(pending);
    draftFor = 'new';
    pending = null;
    return;
  }
  draft = null;
  draftFor = null;
}

// たしかめ用：編集画面に読み込んで、そのまま保存したときの形（元と同じになるはず）
export const roundTrip = (r) => fromDraft(toDraft(r), r);
