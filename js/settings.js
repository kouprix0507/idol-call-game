// マイクの遅れや感度などの設定を、ブラウザの中に保存する。
const KEY = 'call-game:settings';
const clamp = (v, min, max, fallback) => Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

function clean(s) {
  return {
    latency: clamp(s?.latency, -0.1, 0.5, 0.05),      // マイクの遅れ（秒）
    threshold: clamp(s?.threshold, 0.005, 0.4, 0.06), // これより大きい音を声とみなす
    speech: s?.speech === true,                       // 音声認識（最初はオフ）
    oshi: typeof s?.oshi === 'string' ? s.oshi.trim().slice(0, 20) : '', // 推しの呼び方
    speed: [0.6, 0.8, 1].includes(s?.speed) ? s.speed : 0.6,             // 型の練習の速さ
    tuned: s?.tuned === true,                         // マイク調整をしたことがあるか
  };
}
export function loadSettings() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return clean(null); }
}
export function saveSettings(changes) {
  const s = clean({ ...loadSettings(), ...changes });
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できなくても遊べる */ }
  return s;
}
