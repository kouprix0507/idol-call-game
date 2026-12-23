// 遊ぶ画面と結果画面。
import { createJudge, partScores } from './score.js';
import { createOnsetDetector, openMic, measureLatency } from './mic.js';
import { createPlayer } from './player.js';
import { startSpeech } from './speech.js';
import { PATTERNS } from './patterns.js';
import { oshiColor, withOshi } from './oshi.js';
import { h, button, formatTime } from './ui.js';

// ---------- 設定 ----------
const SPEED = 240;      // 文字が流れる速さ（1秒に進むピクセル数）
const LINE_X = 110;     // 判定枠の位置
const LANE_H = 130;     // レーンの高さ
const LABEL = { good: '良！', ok: '可', miss: '不可', extra: '余分' };
const COLOR = { good: '#f4ff3a', ok: '#6fe7ff', miss: '#9a9a9a', extra: '#ffb0c8' };

export function playScreen(root, { chart, file, settings, onExit, onResult, onBadFile }) {
  const judge = createJudge(chart.notes.map(n => ({ ...n, text: withOshi(n.text, settings.oshi) })));
  const states = judge.summary().results; // 判定が進むと中身が変わる
  const color = oshiColor(settings.oshi);
  const detector = createOnsetDetector(settings);
  let mic = null, player = null, speech = null, closed = false, started = false, frame = 0, timer = 0;
  let flash = null; // 判定の文字の演出

  const scoreEl = h('strong', {}, '0'), comboEl = h('strong', {}, '0');
  const stage = h('div', { className: 'stage' });
  const cueTitle = h('p', { className: 'cue-title' }), cueWords = h('p', { className: 'cue-words' });
  const cue = h('div', { className: 'cue' }, cueTitle, cueWords); // 次の型の予告とカンペ
  let shownPart = null, cueSpans = [];
  const canvas = h('canvas', { className: 'lane' });
  const status = h('p', { className: 'status', role: 'status' }, '準備しています。マイクの確認が出たら「許可」を押してください。');
  const meter = h('div', { className: 'meter-fill' });
  const heard = h('p', { className: 'heard' });
  const startBtn = button('スタート', toggle, 'primary');
  startBtn.disabled = true;
  root.append(
    h('header', { className: 'playbar' },
      h('h1', {}, chart.title),
      h('p', { className: 'tally' }, 'コンボ ', comboEl),
      h('p', { className: 'tally' }, 'スコア ', scoreEl)),
    stage, cue, canvas,
    h('div', { className: 'controls' }, startBtn, button('やめる', onExit),
      h('div', { className: 'meter', title: '声の大きさ' }, meter)),
    status, heard);

  const pauseIfHidden = () => { if (document.hidden && player?.playing()) player.pause(); };
  document.addEventListener('visibilitychange', pauseIfHidden);
  prepare();

  async function prepare() {
    const fail = e => { if (closed) return; cleanup(); status.textContent = e.message; status.classList.add('error'); startBtn.disabled = true; };
    try {
      const m = await openMic({ onLost: () => fail(new Error('マイクが外れました。つなぎ直して、もう一度遊んでください。')) });
      if (closed) return m.close();
      mic = m;
      status.textContent = '動画を読み込んでいます。';
      const p = await createPlayer(chart.source, stage, { file }).catch(e => { if (file) onBadFile(); throw e; });
      if (closed) return p.destroy();
      player = p;
      player.onEnd(finish);
      player.onError(msg => fail(new Error(msg)));
      startBtn.disabled = false;
      status.textContent = 'イヤホンをつけて「スタート」を押してください。'
        + (file && file.name !== chart.source.value ? `（譜面を作った動画「${chart.source.value}」とは名前が違います）` : '');
      timer = setInterval(listen, 10);
      frame = requestAnimationFrame(draw);
    } catch (e) { fail(e); }
  }

  function toggle() {
    if (player.playing()) { player.pause(); return; }
    begin();
    player.play();
  }
  function begin() {
    if (started) return;
    started = true;
    if (settings.speech) speech = startSpeech(text => { heard.textContent = '聞き取った言葉（参考）：' + text; });
  }

  // 0.01秒ごとに声を調べる
  function listen() {
    const level = mic.level(), playing = player.playing();
    const spoke = detector.push(level, performance.now() / 1000);
    meter.style.width = Math.min(100, Math.sqrt(level) * 130) + '%';
    meter.classList.toggle('loud', level >= settings.threshold);
    startBtn.textContent = playing ? '一時停止' : started ? '再開' : 'スタート';
    if (!playing) return;
    begin(); // 動画を直接クリックして始めた場合も、ここで始まったことにする
    if (status.textContent) status.textContent = '';
    const t = player.time(), voiceTime = t - settings.latency;
    if (spoke) show(judge.hit(voiceTime));
    const carried = judge.carry(voiceTime, detector.voiced());
    if (carried) show(carried);
    if (judge.advance(voiceTime).length) show({ kind: 'miss' });
    const last = chart.notes.at(-1);
    if (t > last.end + 2) finish();
  }

  function show(r) {
    if (r.kind === 'ignored') return;
    const timing = r.kind === 'ok' ? (r.diff < 0 ? '（早い）' : '（遅い）') : '';
    flash = { text: LABEL[r.kind] + timing, color: COLOR[r.kind], at: performance.now() };
    const s = judge.summary();
    scoreEl.textContent = s.score; comboEl.textContent = s.combo;
  }

  function draw() {
    frame = requestAnimationFrame(draw);
    const width = canvas.clientWidth, ratio = devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = LANE_H * ratio; }
    const c = canvas.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.fillStyle = '#000'; c.fillRect(0, 0, width, LANE_H);
    const t = player.time(), y = 78;
    updateCue(t);
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (let i = states.length - 1; i >= 0; i--) { // 手前のコールを上に描く
      const { note, kind } = states[i];
      const x = LINE_X + (note.t - t) * SPEED, end = x + (note.end - note.t) * SPEED;
      if (end < -200 || x > width + 50 || kind === 'good' || kind === 'ok') continue;
      c.strokeStyle = kind === 'miss' ? '#666' : color; c.lineWidth = 34; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(Math.max(end - 24, x + 0.1), y); c.stroke();
      c.font = '800 24px "BIZ UDPGothic", "Meiryo", sans-serif';
      c.strokeStyle = '#000'; c.lineWidth = 7; c.strokeText(note.text, x - 10, y);
      c.fillStyle = kind === 'miss' ? '#bbb' : '#fff'; c.fillText(note.text, x - 10, y);
    }
    c.strokeStyle = '#f4ff3a'; c.lineWidth = 4;
    c.beginPath(); c.arc(LINE_X, y, 28, 0, Math.PI * 2); c.stroke();
    if (flash && performance.now() - flash.at < 600) {
      c.font = '800 26px "BIZ UDPGothic", "Meiryo", sans-serif';
      c.fillStyle = flash.color; c.fillText(flash.text, LINE_X - 30, 26);
    }
  }

  // いまの型（または次の型）の名前・残りの拍・全文を出す
  function updateCue(t) {
    const now = states.findIndex(r => r.note.end > t);
    const part = now < 0 ? undefined : states[now].note.part;
    const mine = states.filter(r => part !== undefined && r.note.part === part);
    if (part !== shownPart) {
      shownPart = part;
      cueSpans = mine.map(r => [h('span', {}, r.note.text.replace(/[!！]$/, '') + '！'), r]);
      cueWords.replaceChildren(...cueSpans.map(([el]) => el));
    }
    if (!mine.length) { cueTitle.textContent = now < 0 ? 'おつかれさまでした！' : ''; return; }
    const { name, where } = chart.parts[part], wait = mine[0].note.t - t;
    const left = chart.bpm ? `あと${Math.ceil(wait * chart.bpm / 60)}拍` : `あと${Math.ceil(wait)}秒`;
    const title = wait > 0 ? `次は ${where}：${name}　${left}` : `${where}：${name}`;
    if (cueTitle.textContent !== title) cueTitle.textContent = title;
    cue.classList.toggle('waiting', wait > 0);
    for (const [el, r] of cueSpans) {
      const state = r.kind ?? (wait <= 0 && r === states[now] ? 'now' : '');
      if (el.className !== state) el.className = state;
    }
  }

  function finish() {
    if (closed || !started) return;
    const result = judge.finish();
    cleanup();
    onResult(result);
  }

  function cleanup() {
    if (closed) return;
    closed = true;
    clearInterval(timer); cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', pauseIfHidden);
    speech?.stop(); mic?.close(); player?.destroy();
  }
  return cleanup;
}

export function resultScreen(root, { chart, result, settings, onRetry, onTune, onExit, onPractice }) {
  const { score, good, ok, miss, extra, maxCombo, results, extras } = result;
  const word = score >= 90 ? '最高のコール！' : score >= 70 ? 'ばっちり！' : score >= 40 ? 'あと少し！' : 'ここから！';
  const rows = [];
  for (const { note, kind, diff } of results) {
    if (kind === 'good') continue;
    const why = kind === 'miss' ? '声が出ていない（または、ずれが大きい）'
      : `${Math.abs(diff).toFixed(2)}秒 ${diff < 0 ? '早い' : '遅い'}`;
    rows.push([note.t, note.text, why]);
  }
  for (const t of extras) rows.push([t, '—', 'コールのない場所の声']);
  rows.sort((a, b) => a[0] - b[0]);

  const bias = measureLatency(results.filter(r => r.diff !== null).map(r => r.diff));
  const advice = good + ok >= 4 && Math.abs(bias) >= 0.08
    ? h('div', { className: 'notice' },
        h('p', {}, `全体に約${Math.abs(bias).toFixed(2)}秒 ${bias < 0 ? '早め' : '遅め'}です。コールではなく、マイクの遅れの設定が合っていないのかもしれません。`),
        button('マイクを調整する', onTune))
    : null;

  // 型ごとの成績。一番言えなかった型は、練習をすすめる
  const groups = partScores(chart.parts, results);
  const weakest = groups.filter(g => g.hit < g.total).sort((a, b) => a.hit / a.total - b.hit / b.total)[0];
  const pattern = weakest && PATTERNS.find(p => weakest.name.startsWith(p.name));
  const groupView = groups.length ? [
    h('h2', {}, '型ごとの成績'),
    h('table', {}, h('tbody', {}, ...groups.map(g => h('tr', { className: g === weakest ? 'weak' : '' },
      h('td', {}, g.where), h('td', {}, g.name), h('td', { className: 'num' }, `${g.total}語中${g.hit}語`),
      h('td', {}, h('div', { className: 'bar' }, h('div', { style: `width:${g.hit / g.total * 100}%` }))))))),
    ...(weakest ? [h('div', { className: 'controls' }, h('p', {}, `次に練習するなら「${weakest.name}」です。`),
      ...(pattern ? [button('この型を練習する', () => onPractice(pattern.id))] : []))] : []),
  ] : [];

  root.append(
    h('header', {}, h('h1', {}, chart.title)),
    h('div', { className: 'result' },
      h('div', { className: 'fan' }, h('div', { className: 'fan-face' }, h('strong', {}, String(score)), h('span', {}, '点'), h('p', {}, word))),
      h('dl', { className: 'counts' }, ...[['良', good], ['可', ok], ['不可', miss], ['余分', extra], ['最大コンボ', maxCombo]]
        .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(v)))))),
    h('div', { className: 'controls' }, button('もう一度', onRetry, 'primary'), button('曲を選ぶ', onExit)),
    ...(advice ? [advice] : []),
    ...groupView,
    h('h2', {}, 'ずれたコール'),
    rows.length
      ? h('table', {}, h('thead', {}, h('tr', {}, ...['時間', 'コール', 'どうだったか'].map(x => h('th', {}, x)))),
          h('tbody', {}, ...rows.map(([t, text, why]) => h('tr', {}, h('td', {}, formatTime(t)), h('td', {}, text), h('td', {}, why)))))
      : h('p', {}, '1つもありません。全部ぴったりでした！'));
}
