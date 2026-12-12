// =============================================================
// 料理中に画面が暗くならないようにする（Screen Wake Lock）
// -------------------------------------------------------------
// iPhone は iOS 16.4 以降の Safari、ホーム画面に追加したアプリでは iOS 18.4 以降で使えます。
// https のページでしか使えないので、パソコンから同じWi-Fiで開いたとき（http）は効きません。
// =============================================================
let lock = null;
let wanted = false;

async function request() {
  if (!('wakeLock' in navigator) || !wanted || lock) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch {
    lock = null;
  }
}

export function keepAwake(on) {
  wanted = on;
  if (on) request();
  else if (lock) { lock.release(); lock = null; }
}

export function awakeSupported() {
  return 'wakeLock' in navigator;
}

// アプリを切り替えて戻ってきたら、もう一度お願いする
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') request();
});
