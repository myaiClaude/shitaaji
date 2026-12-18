// =============================================================
// 食材マスタ
// -------------------------------------------------------------
// レシピの材料名は、必ずここにある name と同じにしてください。
//
//   name  : 食材の名前
//   cat   : 買い物リストで分けるグループ
//   base  : 計算に使う単位（量を合算するときは、全部この単位に直してから足します）
//   units : レシピに出てくる単位を base に直すときの数
//           例）鶏もも肉 { 枚: 300 } → 「1枚」は 300g として計算
//   sell  : お店で売っている単位。{ unit: 'パック', size: 300 } は「1パック＝300g」
//   pantry: true のものは「家にある調味料など」。買い物リストでチェックして外せます
//   stock : true のものは、冷蔵庫の残り物ボタンに出す「よく使う食材」
//   keeps : true のものは日持ちする（冷凍・乾物・卵など）。余っても「ムダ」には数えない
//
// ※ 売り単位の量（size）は一般的な目安です。設定画面からも直せるようにします。
// =============================================================

export const INGREDIENTS = [
  // ---------- 肉・魚 ----------
  { name: '豚こま切れ肉', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 300 }, stock: true },
  { name: '豚ひき肉', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 250 }, stock: true },
  { name: '豚ロース（とんかつ用）', cat: '肉・魚', base: '枚', sell: { unit: 'パック', size: 2 } },
  { name: '豚バラ薄切り肉', cat: '肉・魚', base: '枚', sell: { unit: 'パック', size: 12 } },
  { name: '鶏もも肉', cat: '肉・魚', base: 'g', units: { 枚: 300 }, sell: { unit: '枚', size: 300 }, stock: true },
  { name: '鶏ひき肉', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 250 }, stock: true },
  { name: '鶏むねひき肉', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 250 } },
  { name: '鶏ももひき肉', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 250 } },
  { name: '合いびき肉', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 250 }, stock: true },
  { name: '牛こま切れ肉', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 300 }, stock: true },
  { name: '牛肩ロース（薄切り）', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 200 } },
  { name: '牛もつ（下ゆで済み）', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 300 } },
  { name: '味付けジンギスカン（冷凍）', cat: '肉・魚', base: '袋', sell: { unit: '袋', size: 1 } , keeps: true },
  { name: '生鮭', cat: '肉・魚', base: '切れ', sell: { unit: 'パック', size: 2 } },
  { name: 'ベーコン', cat: '肉・魚', base: '枚', sell: { unit: 'パック', size: 4 }, stock: true },
  { name: 'ハーフベーコン', cat: '肉・魚', base: '枚', sell: { unit: 'パック', size: 8 } },
  { name: 'ウインナー', cat: '肉・魚', base: '本', sell: { unit: '袋', size: 8 } },
  { name: 'ハンバーグのタネ（市販）', cat: '肉・魚', base: 'g', sell: { unit: 'パック', size: 400 } },

  // ---------- 野菜 ----------
  { name: '玉ねぎ', cat: '野菜', base: '個', sell: { unit: '個', size: 1 }, stock: true },
  { name: 'にんじん', cat: '野菜', base: '本', sell: { unit: '本', size: 1 }, stock: true },
  { name: 'えのき', cat: '野菜', base: 'g', units: { 袋: 200, 株: 200 }, sell: { unit: '袋', size: 200 }, stock: true },
  { name: 'キャベツ', cat: '野菜', base: '個', units: { 玉: 1, 枚: 1 / 12 }, sell: { unit: '玉', size: 1 }, stock: true },
  { name: '千切りキャベツ', cat: '野菜', base: 'g', units: { 袋: 150 }, sell: { unit: '袋', size: 150 } },
  { name: 'カットネギ', cat: '野菜', base: '大さじ', units: { 袋: 12 }, sell: { unit: '袋', size: 12 }, stock: true },
  { name: 'もやし', cat: '野菜', base: '袋', sell: { unit: '袋', size: 1 }, stock: true },
  { name: 'ニラ', cat: '野菜', base: '束', sell: { unit: '束', size: 1 }, stock: true },
  { name: 'ごぼう', cat: '野菜', base: '本', sell: { unit: '本', size: 1 }, stock: true },
  { name: 'じゃがいも', cat: '野菜', base: '個', sell: { unit: '個', size: 1 }, stock: true },
  { name: 'パセリ', cat: '野菜', base: '', pantry: true },

  // ---------- 冷凍野菜 ----------
  { name: '冷凍ほうれん草', cat: '冷凍野菜', base: 'g', sell: { unit: '袋', size: 250 }, stock: true , keeps: true },
  { name: '冷凍みじん切り玉ねぎ', cat: '冷凍野菜', base: 'g', sell: { unit: '袋', size: 500 }, stock: true , keeps: true },
  { name: 'コーン', cat: '冷凍野菜', base: 'g', sell: { unit: '袋', size: 200 } , keeps: true },

  // ---------- 卵・豆腐・乳製品 ----------
  { name: '卵', cat: '卵・豆腐・乳製品', base: '個', sell: { unit: 'パック', size: 10 }, stock: true , keeps: true },
  { name: '豆腐', cat: '卵・豆腐・乳製品', base: 'g', units: { 丁: 300 }, sell: { unit: '丁', size: 300 }, stock: true },
  { name: '焼き豆腐', cat: '卵・豆腐・乳製品', base: 'g', sell: { unit: '丁', size: 300 } },
  { name: '牛乳', cat: '卵・豆腐・乳製品', base: 'ml', units: { 大さじ: 15, 小さじ: 5 }, sell: { unit: '本', size: 1000 }, stock: true , keeps: true },
  { name: 'バター', cat: '卵・豆腐・乳製品', base: 'g', sell: { unit: '箱', size: 200 }, pantry: true },
  { name: 'プレーンヨーグルト', cat: '卵・豆腐・乳製品', base: '大さじ', sell: { unit: 'パック', size: 26 } },
  { name: 'ピザ用チーズ', cat: '卵・豆腐・乳製品', base: '', sell: { unit: '袋', size: 1 } , keeps: true },
  { name: '粉チーズ', cat: '卵・豆腐・乳製品', base: '大さじ', units: { 小さじ: 1 / 3 }, pantry: true },
  { name: 'スライスチーズ', cat: '卵・豆腐・乳製品', base: '枚', sell: { unit: 'パック', size: 7 } , keeps: true },

  // ---------- 主食・麺・皮 ----------
  { name: 'ご飯', cat: '主食・麺・皮', base: 'g', pantry: true },
  { name: 'パックご飯', cat: '主食・麺・皮', base: '個', sell: { unit: '個', size: 1 } , keeps: true },
  { name: 'パスタ', cat: '主食・麺・皮', base: 'g', sell: { unit: '袋', size: 500 }, pantry: true },
  { name: 'うどん', cat: '主食・麺・皮', base: '袋', sell: { unit: '袋', size: 1 } },
  { name: '生ラーメン（スープ付き）', cat: '主食・麺・皮', base: '人分', sell: { unit: '袋（2人分）', size: 2 } },
  { name: '中華麺', cat: '主食・麺・皮', base: '玉', sell: { unit: '玉', size: 1 } },
  { name: '担々麺のスープの素', cat: '主食・麺・皮', base: '人分', sell: { unit: '袋（2人分）', size: 2 } },
  { name: 'サツマイモの春雨', cat: '主食・麺・皮', base: 'g', sell: { unit: '袋', size: 100 } , keeps: true },
  { name: '早ゆでマカロニ', cat: '主食・麺・皮', base: 'g', sell: { unit: '袋', size: 150 } , keeps: true },
  { name: '春巻きの皮', cat: '主食・麺・皮', base: '枚', sell: { unit: '袋', size: 10 } },
  { name: '餃子の皮', cat: '主食・麺・皮', base: '枚', sell: { unit: '袋', size: 24 } },
  { name: 'つきこん', cat: '主食・麺・皮', base: '袋', sell: { unit: '袋', size: 1 } },
  { name: 'しらたき', cat: '主食・麺・皮', base: 'g', sell: { unit: '袋', size: 200 } },

  // ---------- 缶詰・乾物・市販ソース ----------
  { name: 'トマト缶', cat: '缶詰・乾物', base: '缶', units: { g: 1 / 400 }, sell: { unit: '缶', size: 1 } , keeps: true },
  { name: 'ひじきの水煮', cat: '缶詰・乾物', base: 'g', sell: { unit: '袋', size: 100 } },
  { name: '大豆の水煮', cat: '缶詰・乾物', base: 'g', sell: { unit: '袋', size: 120 } },
  { name: 'デミグラスソース', cat: '缶詰・乾物', base: 'g', sell: { unit: '缶', size: 290 } },
  { name: 'カレールウ', cat: '缶詰・乾物', base: 'かけ', units: { 皿分: 1 }, sell: { unit: '箱', size: 8 }, pantry: true },
  { name: '鷹の爪', cat: '缶詰・乾物', base: '本', pantry: true },
  { name: '白いりごま', cat: '缶詰・乾物', base: '大さじ', pantry: true },
  { name: '白すりごま', cat: '缶詰・乾物', base: 'g', sell: { unit: '袋', size: 80 }, pantry: true },
  { name: 'パン粉', cat: '缶詰・乾物', base: '大さじ', pantry: true },
  { name: '韓国のり', cat: '缶詰・乾物', base: '', pantry: true },
  { name: 'のり', cat: '缶詰・乾物', base: '', pantry: true },
  { name: '刻みのり', cat: '缶詰・乾物', base: '', pantry: true },
  { name: 'かつお節', cat: '缶詰・乾物', base: '', pantry: true },
  { name: '青のり', cat: '缶詰・乾物', base: '', pantry: true },

  // ---------- 調味料（家にあるもの。チェックで外せる） ----------
  ...[
    '醤油', 'みりん', '酒', '砂糖', '塩', 'こしょう', '塩こしょう', '黒こしょう',
    '生姜チューブ', 'にんにくチューブ', '片栗粉', '小麦粉', '油', 'ごま油', 'オリーブオイル', '酢',
    'ケチャップ', 'マヨネーズ', 'ウスターソース', 'お好みソース', '創味のつゆ', '白だし',
    '鶏ガラスープの素', 'コンソメ', '顆粒和風だし', 'ダシダ（牛肉だしの素）', '味噌', 'コチュジャン',
    '豆板醤', 'はちみつ', 'カレー粉', '焼肉のタレ', 'すき焼きのタレ', 'ジンギスカンのタレ',
  ].map((name) => ({ name, cat: '調味料', base: '', pantry: true })),

  // 水は買い物リストに出しません
  { name: '水', cat: '水', base: 'ml', units: { 大さじ: 15, 小さじ: 5 }, pantry: true, hidden: true },
];

export const INGREDIENT_BY_NAME = Object.fromEntries(INGREDIENTS.map((x) => [x.name, x]));
