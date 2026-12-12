// =============================================================
// AI（Claude などのチャット）にレシピを下味冷凍に作り変えてもらうための道具
// -------------------------------------------------------------
// 1. buildPrompt() … AIへのお願い文。下味冷凍のルールと、答え方（JSON）の決まりが入っている
// 2. parseAiAnswer() … AIの答えを貼り付けたものから、アプリのレシピの形にする
// アプリからAIを直接呼ぶのではなく、コピー＆貼り付けで行き来します（鍵やサーバーがいらない）。
// =============================================================
import { GENRES, FREEZE_TYPES, MAIN_INGREDIENTS, COMMON_RULES } from '../data/recipes.js';
import { INGREDIENTS } from '../data/ingredients.js';
import { newRecipeIds } from './recipes.js';

const UNITS = 'g, ml, 個, 本, 枚, 袋, 大さじ, 小さじ, cm（チューブ）, 丁, 束, 玉, 缶, かけ, 切れ, 少々, 適量';

export function buildPrompt() {
  const genres = GENRES.filter((g) => g.name !== '副菜').map((g) => `- ${g.name}：${g.desc}`).join('\n');
  const freezes = FREEZE_TYPES.filter((f) => f.name !== '小分け冷凍').map((f) => `- ${f.name}：週末は${f.weekend}／当日は${f.day}`).join('\n');
  const rules = COMMON_RULES.map((r) => `【${r.title}】\n${r.lines.map((l) => `- ${l}`).join('\n')}${r.after ? `\n- ${r.after}` : ''}`).join('\n');
  const names = INGREDIENTS.filter((m) => !m.hidden).map((m) => m.name).join('、');

  return `あなたは、平日の夕食を「下味冷凍」でラクにするアプリのレシピ係です。
このメッセージの最後に貼るレシピ（URLか文章）を、下のルールで「下味冷凍のレシピ」に作り変えて、決まった形（JSON）で答えてください。

## 下味冷凍のルール
- 量は2人分（＝1袋）。週末に袋に下味をつけて冷凍し、平日は凍ったままフライパンに出して、蓋をして加熱するのが基本
- 袋に入れるもの：調味料・肉・野菜。野菜は肉と混ぜずに上にのせる
- 当日足すもの：冷凍に向かないもの（卵・豆腐・じゃがいも・ご飯・麺・春雨）や、当日に入れる水
- 仕上げにかけるタレは週末には作らず「当日混ぜるタレ」にする
- 平日の手順は短く（15分前後）。時間がある手順には、タイマーの分（min）を入れる。「2〜3分」のような幅は長いほうの数にする
- 電子レンジの時間は「{{600Wで2分|1000Wで1分10秒}}」のように両方書く（1000Wは600Wのおよそ0.6倍）
- 台所が狭く、コンロの上に台（まな板）を置いて作業するので、切る・混ぜるなど台を使う手順は、火を使う手順より必ず前にする
${rules}

## ジャンル（どれか1つ）
${genres}

## 冷凍タイプ（どれか1つ）
${freezes}

## メインの食材（どれか1つ）
${MAIN_INGREDIENTS.join('、')}

## 材料の名前
できるだけ次の名前に合わせてください（買い物リストの計算に使います）。ないものは、ふつうの名前でOK。
${names}

## 単位
${UNITS}

## 答え方
説明は短くして、最後に次の形のJSONを \`\`\`json と \`\`\` で囲んで出してください。

\`\`\`json
{
  "name": "料理名",
  "genre": "ジャンル",
  "freeze": "冷凍タイプ",
  "main": "メインの食材",
  "mainNote": "メインの食材が『その他』のときの中身（なければ空）",
  "dayMin": 15,
  "effort": "ふつう か 時間がかかる",
  "intro": "元にしたレシピと、変えたところをひとこと",
  "bag": [
    {
      "title": "袋に入れるもの",
      "items": [{ "name": "豚こま切れ肉", "qty": "200", "unit": "g", "note": "", "optional": false }],
      "note": "混ぜ方などのひとこと",
      "steps": [{ "t": "週末に包む・焼くなどがあるときだけ書く", "min": 0 }]
    }
  ],
  "sauce": { "title": "当日混ぜるタレ", "items": [] },
  "dayOf": [{ "name": "水", "qty": "2", "unit": "大さじ", "note": "", "optional": false }],
  "steps": [{ "t": "フライパンに凍ったまま中身を出し、水を入れて蓋をして中火で5分", "min": 5 }],
  "label": "水大さじ2｜蓋をして中火5分"
}
\`\`\`
- qty は「1/2」「1と1/2」のように書く。量がないもの（少々・適量）は qty を空にして unit に「少々」
- タレがないときは "sauce": null
- label は袋に書く「当日の水と加熱時間」

## 元のレシピ
（ここにレシピのURLか、材料と作り方の文章を貼ってください）
`;
}

const asStr = (v) => (v == null ? '' : String(v).trim());

function toItem(it) {
  if (typeof it === 'string') return it;
  const name = asStr(it.name);
  if (!name) return null;
  const note = asStr(it.note);
  return `${it.optional ? '?' : ''}${name}|${asStr(it.qty)}|${asStr(it.unit)}${note ? `|${note}` : ''}`;
}
const toItems = (list) => (Array.isArray(list) ? list.map(toItem).filter(Boolean) : []);

function toStep(st) {
  if (typeof st === 'string') return st.trim();
  const t = asStr(st?.t || st?.text);
  if (!t) return null;
  const min = Number(st.min);
  return min > 0 ? { t, min } : t;
}
const toSteps = (list) => (Array.isArray(list) ? list.map(toStep).filter(Boolean) : []);

const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);

// 貼り付けた答えから、JSONの部分を取り出してレシピにする
// うまくいかないときは、わかりやすい言葉の Error を投げる
export function parseAiAnswer(text) {
  const src = String(text || '');
  const fenced = src.match(/```(?:json)?\s*([\s\S]*?)```/);
  let body = fenced ? fenced[1] : src;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('答えの中に、レシピのデータ（{ } で囲まれた部分）が見つかりません。AIの答えを最後まで全部コピーしてください');
  body = body.slice(a, b + 1);
  let o;
  try {
    o = JSON.parse(body);
  } catch {
    throw new Error('レシピのデータの形がくずれています。AIに「JSONだけをもう一度出して」と頼んでみてください');
  }
  const name = asStr(o.name);
  if (!name) throw new Error('料理名がありません');

  const genres = GENRES.map((g) => g.name).filter((g) => g !== '副菜');
  const freezes = FREEZE_TYPES.map((f) => f.name).filter((f) => f !== '小分け冷凍');
  const bag = (Array.isArray(o.bag) ? o.bag : []).map((g) => {
    const out = { title: asStr(g.title) || '袋に入れるもの', items: toItems(g.items) };
    if (asStr(g.note)) out.note = asStr(g.note);
    const steps = toSteps(g.steps);
    if (steps.length) out.steps = steps;
    return out;
  }).filter((g) => g.items.length || g.steps);

  const recipe = {
    ...newRecipeIds(),
    name,
    genre: pick(asStr(o.genre), genres, '定食おかず'),
    freeze: pick(asStr(o.freeze), freezes, '凍ったまま'),
    main: pick(asStr(o.main), MAIN_INGREDIENTS, 'その他'),
    dayMin: Number(o.dayMin) || 15,
    intro: asStr(o.intro),
    bag: bag.length ? bag : [{ title: '袋に入れるもの', items: [] }],
    dayOf: toItems(o.dayOf),
    steps: toSteps(o.steps),
    label: asStr(o.label),
  };
  if (asStr(o.mainNote)) recipe.mainNote = asStr(o.mainNote);
  if (asStr(o.effort) === '時間がかかる') recipe.effort = '時間がかかる';
  const sauceItems = toItems(o.sauce?.items);
  if (sauceItems.length) recipe.sauce = { title: asStr(o.sauce.title) || '当日混ぜるタレ', items: sauceItems };
  if (!recipe.steps.length) throw new Error('当日の手順がありません');
  return recipe;
}
