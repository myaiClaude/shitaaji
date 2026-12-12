// =============================================================
// キッチンタイマー
// -------------------------------------------------------------
// ・いくつでも同時に動かせます（流水解凍30分と、ほかの手順のタイマーなど）
// ・動いているタイマーは、画面の上の帯にいつも表示されます
// ・時間になったら、音を鳴らして大きくお知らせします（バイブが使える機種はバイブも）
// ・終わる時刻を保存しているので、画面を消したりアプリを切り替えたりしても、
//   戻ってきたときに正しい残り時間になります
// =============================================================
import { load, save } from './store.js';
import { esc, formatSeconds } from './format.js';
import { keepAwake } from './awake.js';

let audioCtx = null;
let beepLoop = null;
let listeners = [];

const newId = () => Math.random().toString(36).slice(2, 10);

export function getTimers() {
  return load('timers', []);
}

function setTimers(list) {
  save('timers', list);
  updateBar();
  listeners.forEach((fn) => fn());
}

// タイマーが変わったときに知らせてほしい画面が登録する
export function onTimersChange(fn) {
  listeners = [fn];
}

// 音を鳴らす準備（iPhone では、ボタンを押したときにしか音の準備ができないため）
function unlockAudio() {
  try {
    // マナーモードでも鳴るようにする（対応している iPhone のみ）
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    // 無音を一瞬鳴らして、音を出せる状態にしておく
    const buf = audioCtx.createBuffer(1, 1, 22050);
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(audioCtx.destination);
    src.start(0);
  } catch { /* 音が出せない環境 */ }
}

function beep() {
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const t = audioCtx.currentTime;
  [0, 0.25, 0.5].forEach((d) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t + d);
    g.gain.exponentialRampToValueAtTime(0.6, t + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t + d);
    o.stop(t + d + 0.2);
  });
  if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
}

// タイマーを始める
export function startTimer(label, seconds) {
  unlockAudio();
  const list = getTimers();
  list.push({ id: newId(), label, total: seconds, endAt: Date.now() + seconds * 1000 });
  setTimers(list);
  keepAwake(true);
}

export function stopTimer(id) {
  setTimers(getTimers().filter((t) => t.id !== id));
  if (!getTimers().some((t) => t.endAt <= Date.now())) stopAlarm();
}

export function stopAllTimers() {
  setTimers([]);
  stopAlarm();
}

export function addMinute(id) {
  unlockAudio();
  setTimers(getTimers().map((t) => (t.id === id ? { ...t, endAt: Math.max(t.endAt, Date.now()) + 60000, rang: false } : t)));
  if (!getTimers().some((t) => t.endAt <= Date.now())) stopAlarm();
}

export function remainingSec(t) {
  return Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
}

function clock(sec) {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

// ---------- 画面の上の帯 ----------
// ボタンを押しそこねないように、タイマーの数や状態が変わったときだけ作り直し、
// ふだんは残り時間の文字だけを書きかえます。
let barKey = '';
function updateBar() {
  const bar = document.getElementById('timerbar');
  if (!bar) return;
  const list = getTimers();
  bar.hidden = list.length === 0;
  const key = list.map((t) => `${t.id}:${remainingSec(t) === 0}`).join(',');
  if (key !== barKey) {
    barKey = key;
    bar.innerHTML = list.map((t) => `
      <div class="timer-chip" data-id="${t.id}">
        <span class="t-time"></span>
        <span class="t-label">${esc(t.label)}</span>
        <button data-plus="${t.id}">＋1分</button>
        <button data-stop="${t.id}">${remainingSec(t) === 0 ? 'OK' : '止める'}</button>
      </div>`).join('') + (list.length >= 2 ? '<button class="stop-all" data-stop-all="1">タイマーを全部止める</button>' : '');
  }
  for (const t of list) {
    const chip = bar.querySelector(`[data-id="${t.id}"]`);
    if (!chip) continue;
    const sec = remainingSec(t);
    chip.classList.toggle('ringing', sec === 0);
    chip.querySelector('.t-time').textContent = sec === 0 ? '⏰ 時間です' : clock(sec);
  }
}

// ---------- 時間になったときの大きなお知らせ ----------
let alarmKey = '';
function showAlarm(list) {
  let el = document.getElementById('alarm');
  const key = list.map((t) => t.id).join(',');
  if (el && !el.hidden && key === alarmKey) return; // 同じ内容なら作り直さない
  alarmKey = key;
  if (!el) {
    el = document.createElement('div');
    el.id = 'alarm';
    el.className = 'alarm';
    document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.plus) addMinute(b.dataset.plus);
      if (b.dataset.stop) stopTimer(b.dataset.stop);
      if (b.dataset.stopAll) stopAllTimers();
    });
  }
  el.innerHTML = `
    <div class="alarm-box">
      <div class="alarm-icon">⏰</div>
      <div class="alarm-title">時間です！</div>
      ${list.map((t) => `
        <div class="alarm-label">${esc(t.label)}</div>
        <div class="alarm-buttons">
          <button class="btn sub" data-plus="${t.id}">あと1分</button>
          <button class="btn" data-stop="${t.id}">OK（止める）</button>
        </div>`).join('')}
      ${list.length >= 2 ? '<button class="btn sub" data-stop-all="1" style="margin-top:12px">全部止める</button>' : ''}
    </div>`;
  el.hidden = false;
}

function stopAlarm() {
  clearInterval(beepLoop);
  beepLoop = null;
  alarmKey = '';
  const el = document.getElementById('alarm');
  if (el) el.hidden = true;
  if (!getTimers().length) keepAwake(false);
}

function tick() {
  const list = getTimers();
  const ringing = list.filter((t) => t.endAt <= Date.now());
  updateBar();
  if (ringing.length) {
    showAlarm(ringing);
    if (!beepLoop) {
      beep();
      beepLoop = setInterval(beep, 1500);
    }
  } else if (beepLoop) {
    stopAlarm();
  }
}

// アプリが開いたときに1回だけ呼ぶ
export function initTimers() {
  const bar = document.getElementById('timerbar');
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.plus) addMinute(b.dataset.plus);
    if (b.dataset.stop) stopTimer(b.dataset.stop);
    if (b.dataset.stopAll) stopAllTimers();
  });
  // 画面のどこかを最初に触ったときに、音の準備をしておく
  document.addEventListener('pointerdown', () => { if (getTimers().length) unlockAudio(); }, { once: true });
  if (getTimers().length) keepAwake(true);
  tick();
  setInterval(tick, 500);
}

export { formatSeconds };
