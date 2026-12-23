// 音声認識（声を文字に変える機能）。聞き取った言葉を表示するだけで、点数には使わない。
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
export const speechSupported = Boolean(Recognition);

export function startSpeech(onText) {
  if (!Recognition) return { stop() {} };
  const r = new Recognition();
  let active = true;
  r.lang = 'ja-JP'; r.continuous = true; r.interimResults = true;
  r.onresult = e => onText(e.results[e.results.length - 1][0].transcript);
  r.onerror = e => {
    if (['no-speech', 'aborted'].includes(e.error)) return;
    active = false;
    onText('（音声認識を使えませんでした。採点はそのまま続きます）');
  };
  r.onend = () => { if (active) setTimeout(() => { if (active) try { r.start(); } catch { /* すでに動いている */ } }, 300); };
  try { r.start(); } catch { active = false; }
  return { stop() { active = false; r.abort(); } };
}
