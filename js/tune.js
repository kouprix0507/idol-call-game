// マイク調整画面。感度を合わせ、声がゲームに届くまでの遅れを測る。
import { createOnsetDetector, openMic, measureLatency } from './mic.js';
import { createPlayer } from './player.js';
import { saveSettings } from './settings.js';
import { h, button } from './ui.js';

const BEAT = 0.8, SKIP = 4, COUNT = 8; // 最初の4拍は聞くだけ、次の8拍で測る

export function tuneScreen(root, { settings, onExit }) {
  let { latency, threshold } = settings;
  let mic = null, player = null, closed = false, measuring = false, diffs = [], timer = 0;
  let detector = createOnsetDetector({ threshold });

  const fill = h('div', { className: 'meter-fill' }), mark = h('div', { className: 'meter-mark' });
  const status = h('p', { className: 'status', role: 'status' }, 'マイクの確認が出たら「許可」を押してください。');
  const stage = h('div', { className: 'beat-stage' });
  const measureBtn = button('遅れを測る', measure, 'primary');
  measureBtn.disabled = true;
  const sens = h('input', { id: 'sens', type: 'range', min: 0.07, max: 0.63, step: 0.01, value: Math.sqrt(threshold), oninput: () => {
    threshold = sens.value ** 2;
    saveSettings({ threshold });
    detector = createOnsetDetector({ threshold });
    placeMark();
  } });
  const lat = h('input', { id: 'lat', type: 'number', min: -0.1, max: 0.5, step: 0.01, value: latency.toFixed(2), onchange: () => {
    latency = saveSettings({ latency: lat.valueAsNumber }).latency;
    lat.value = latency.toFixed(2);
  } });
  const scale = level => Math.min(100, Math.sqrt(level) * 130) + '%';
  const placeMark = () => { mark.style.left = scale(threshold); };
  placeMark();

  root.append(
    h('header', {}, h('h1', {}, 'マイク調整')),
    status,
    h('section', {}, h('h2', {}, '1. 声の大きさを合わせる'),
      h('p', {}, '「ハイ！」と言ったときだけ、バーが黄色い線を越えるようにします。静かなときに越えるなら、線を右へ動かしてください。'),
      h('div', { className: 'meter big' }, fill, mark),
      h('label', { htmlFor: 'sens' }, '線の位置'), sens),
    h('section', {}, h('h2', {}, '2. マイクの遅れを測る'),
      h('p', {}, 'イヤホンをつけて始めます。最初の4拍は聞くだけ、そのあとの8拍は、音に合わせて毎回「ハイ！」と言ってください。'),
      stage, measureBtn,
      h('p', {}, h('label', { htmlFor: 'lat' }, 'マイクの遅れ（秒）'), ' ', lat),
      h('p', { className: 'small' }, 'いつも「遅い」と出るなら数字を大きく、「早い」と出るなら小さくします。')),
    h('div', { className: 'controls' }, button('曲を選ぶ', onExit)));

  openMic({ onLost: () => say('マイクが外れました。つなぎ直して、この画面を開き直してください。', true) }).then(m => {
    if (closed) return m.close();
    mic = m;
    measureBtn.disabled = false;
    say('マイクが使えます。声を出してみてください。');
    timer = setInterval(listen, 10);
  }, e => { if (!closed) say(e.message, true); });

  function say(text, error = false) { status.textContent = text; status.classList.toggle('error', error); }

  function listen() {
    const level = mic.level();
    fill.style.width = scale(level);
    fill.classList.toggle('loud', level >= threshold);
    const spoke = detector.push(level, performance.now() / 1000);
    if (!measuring || !player?.playing()) return;
    const t = player.time();
    if (spoke) {
      // 遅れは -0.25〜0.55秒の間とみなして、どの拍への声かを決める
      const beat = Math.floor((t + 0.25) / BEAT);
      if (beat >= SKIP && beat < SKIP + COUNT) diffs.push(t - beat * BEAT);
    }
    if (t > (SKIP + COUNT - 1) * BEAT + 0.6) done();
  }

  async function measure() {
    measureBtn.disabled = true;
    diffs = [];
    say('最初の4拍は聞くだけです。次の8拍で「ハイ！」と言ってください。');
    const p = await createPlayer({ type: 'demo', value: String(BEAT) }, stage);
    if (closed) return p.destroy();
    player = p; measuring = true;
    player.play();
  }

  function done() {
    measuring = false;
    player.destroy(); player = null;
    measureBtn.disabled = false;
    if (diffs.length < 4) return say(`声が${diffs.length}回しか聞こえませんでした。線の位置を左へ動かして、もう一度測ってください。`, true);
    latency = saveSettings({ latency: measureLatency(diffs), tuned: true }).latency;
    lat.value = latency.toFixed(2);
    say(`測定できました。マイクの遅れは ${latency.toFixed(2)}秒です。保存しました。`);
  }

  return () => { closed = true; clearInterval(timer); mic?.close(); player?.destroy(); };
}
