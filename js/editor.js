// 譜面作り画面。再生中にスペースキーを押した間を、1つのコールとして記録する。
import { saveChart, newId, parseYouTubeId } from './chart.js';
import { createPlayer } from './player.js';
import { PATTERNS, patternNotes } from './patterns.js';
import { h, button, formatTime, pickFile } from './ui.js';

const round = t => Math.max(0, Math.round(t * 100) / 100);

export function editorScreen(root, { chart, file, onExit, onSaved }) {
  const id = chart?.id ?? newId();
  let source = chart?.source ?? null, notes = structuredClone(chart?.notes ?? []), parts = structuredClone(chart?.parts ?? []);
  let player = null, closed = false, dirty = false, holding = null, loading = 0, timer = 0;

  const title = h('input', { id: 'title', type: 'text', maxLength: 100, value: chart?.title ?? '', oninput: () => { dirty = true; } });
  const url = h('input', { id: 'url', type: 'url', placeholder: 'https://www.youtube.com/watch?v=…',
    value: source?.type === 'youtube' ? 'https://www.youtube.com/watch?v=' + source.value : '' });
  const word = h('input', { id: 'word', type: 'text', maxLength: 60, value: 'ハイ' });
  const bpm = h('input', { id: 'bpm', type: 'number', min: 40, max: 400, step: 0.1, value: chart?.bpm ?? '', oninput: () => { dirty = true; } });
  const pattern = h('select', { id: 'pattern' }, ...PATTERNS.map(p => h('option', { value: p.id }, p.name)));
  const where = h('input', { id: 'where', type: 'text', maxLength: 40, placeholder: '例：イントロ' });
  let taps = [];
  const status = h('p', { className: 'status', role: 'status' }, 'まず動画を選んでください。');
  const stage = h('div', { className: 'stage compact' });
  const clock = h('output', { className: 'clock' }, '0:00.00');
  const playBtn = button('再生', () => player.playing() ? player.pause() : player.play());
  const callBtn = h('button', { type: 'button', className: 'primary call' }, 'コール（スペースキー）');
  playBtn.disabled = callBtn.disabled = true;
  const count = h('span'), body = h('tbody');

  root.append(
    h('header', {}, h('h1', {}, chart ? '譜面を直す' : '譜面を作る')),
    h('div', { className: 'field' }, h('label', { htmlFor: 'title' }, 'タイトル'), title),
    h('div', { className: 'field' }, h('label', { htmlFor: 'url' }, 'YouTube の URL'), url, button('YouTube を開く', openUrl), button('動画ファイルを選ぶ', chooseFile)),
    status, stage,
    h('div', { className: 'controls' }, playBtn, button('5秒戻る', () => player?.seek(player.time() - 5)), clock, callBtn),
    h('div', { className: 'field' }, h('label', { htmlFor: 'word' }, '次に記録する言葉'), word),
    h('p', { className: 'small' }, '再生中に、コールの出だしでスペースキーを押し、言い終わりで離します。言葉はあとからまとめて直せます。'),
    h('h2', {}, '型をまとめて入れる'),
    h('div', { className: 'field' }, h('label', { htmlFor: 'bpm' }, '曲の速さ（BPM＝1分の拍の数）'), bpm, button('拍に合わせて4回以上押す', tap)),
    h('div', { className: 'field' }, h('label', { htmlFor: 'pattern' }, '型'), pattern, h('label', { htmlFor: 'where' }, '場所'), where, button('いまの時刻から入れる', insertPattern)),
    h('p', { className: 'small' }, 'MIX は「うりゃおい」の出だしの時刻で入れてください。前の合図から全部の言葉が並びます。'),
    h('h2', {}, 'コール一覧 ', count),
    h('div', { className: 'controls' }, button('全部 0.05秒 早く', () => shiftAll(-0.05)), button('全部 0.05秒 遅く', () => shiftAll(0.05))),
    h('table', { className: 'notes' }, h('thead', {}, h('tr', {}, ...['確認', '出だし（秒）', '長さ（秒）', '言葉', ''].map(x => h('th', {}, x)))), body),
    h('div', { className: 'controls sticky' }, button('保存する', save, 'primary'), button('曲を選ぶ', () => { if (canLeave()) onExit(); })));

  callBtn.addEventListener('pointerdown', e => { callBtn.setPointerCapture(e.pointerId); press(); });
  callBtn.addEventListener('pointerup', release);
  callBtn.addEventListener('pointercancel', release);
  const typing = e => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  const onKeyDown = e => {
    if (e.code !== 'Space' || typing(e) || !player?.playing()) return;
    e.preventDefault();
    if (!e.repeat) press();
  };
  const onKeyUp = e => { if (e.code === 'Space' && holding) { e.preventDefault(); release(); } };
  // 動画をクリックするとキーが動画側に取られるので、こちらに取り戻す
  const onBlur = () => {
    release();
    setTimeout(() => { if (!closed && document.activeElement?.tagName === 'IFRAME') { document.activeElement.blur(); window.focus(); } }, 200);
  };
  const onUnload = e => { if (dirty) e.preventDefault(); };
  addEventListener('keydown', onKeyDown); addEventListener('keyup', onKeyUp);
  addEventListener('blur', onBlur); addEventListener('beforeunload', onUnload);

  render();
  if (source?.type === 'youtube') load(source);
  else if (source?.type === 'file' && file) load(source, file);
  else if (source?.type === 'file') say(`動画ファイル「${source.value}」を選び直してください。`);

  function say(text, error = false) { status.textContent = text; status.classList.toggle('error', error); }

  function openUrl() {
    const value = parseYouTubeId(url.value);
    if (!value) return say('YouTube の動画の URL ではないようです。動画のページの URL をそのまま貼ってください。', true);
    load({ type: 'youtube', value });
  }
  async function chooseFile() {
    const picked = await pickFile('video/*,audio/*');
    if (picked && !closed) load({ type: 'file', value: picked.name }, picked);
  }
  async function load(next, picked) {
    const turn = ++loading; // 読み込み中に別の動画を選んだら、古い方は捨てる
    release();
    clearInterval(timer); player?.destroy(); player = null;
    playBtn.disabled = callBtn.disabled = true;
    say('動画を読み込んでいます。');
    try {
      const p = await createPlayer(next, stage, { file: picked, controls: true });
      if (closed || turn !== loading) return p.destroy();
      player = p;
      if (source?.type !== next.type || source?.value !== next.value) { source = next; dirty = true; }
      file = picked;
      player.onError(m => say(m, true));
      playBtn.disabled = callBtn.disabled = false;
      say('「再生」を押して、コールに合わせてスペースキーを押してください。');
      timer = setInterval(() => {
        clock.textContent = formatTime(player.time());
        playBtn.textContent = player.playing() ? '一時停止' : '再生';
      }, 50);
    } catch (e) { if (!closed && turn === loading) say(e.message, true); }
  }

  function press() {
    if (holding || !player?.playing()) return;
    const t = round(player.time());
    holding = { t, end: t, text: word.value.trim() || 'ハイ' };
    callBtn.classList.add('held');
  }
  function release() {
    if (!holding) return;
    holding.end = Math.max(holding.t, round(player?.time() ?? holding.t));
    notes.push(holding);
    holding = null;
    callBtn.classList.remove('held');
    changed();
  }
  // ボタンを押した間隔から、曲の速さを測る
  function tap() {
    const t = performance.now();
    if (taps.length && t - taps.at(-1) > 2000) taps = []; // 間が空いたら測り直す
    taps.push(t);
    if (taps.length < 4) return say(`あと${4 - taps.length}回押してください。`);
    bpm.value = (60000 * (taps.length - 1) / (t - taps[0])).toFixed(1);
    dirty = true;
    say(`BPM ${bpm.value} です。長く押し続けるほど正確になります。`);
  }
  function insertPattern() {
    if (!player) return say('先に動画を選んでください。', true);
    if (!(bpm.valueAsNumber >= 40 && bpm.valueAsNumber <= 400)) return say('曲の速さ（BPM）を40〜400で入れてください。', true);
    const p = PATTERNS.find(x => x.id === pattern.value);
    const part = parts.push({ name: p.name, where: where.value.trim() }) - 1;
    notes.push(...patternNotes(p.id, round(player.time()), 60 / bpm.valueAsNumber, part));
    changed();
    say(`${p.name}を入れました。ずれていたら、出だしの時刻を直してください。`);
  }
  function changed() { dirty = true; notes.sort((a, b) => a.t - b.t); render(); }
  function shiftAll(d) {
    if (!notes.length) return;
    const move = Math.max(d, -notes[0].t); // 0秒より前には動かさない
    for (const n of notes) { n.t = round(n.t + move); n.end = Math.max(n.t, round(n.end + move)); }
    changed();
  }
  function render() {
    count.textContent = `（${notes.length}個）`;
    body.replaceChildren(...notes.map((n, i) => {
      const name = `${i + 1}番目の`;
      const setStart = v => {
        if (Number.isFinite(v)) { const len = n.end - n.t; n.t = round(v); n.end = round(n.t + len); }
        changed();
      };
      const start = h('input', { type: 'number', min: 0, step: 0.05, value: n.t.toFixed(2), ariaLabel: name + '出だし', onchange: () => setStart(start.valueAsNumber) });
      const len = h('input', { type: 'number', min: 0, step: 0.05, value: (n.end - n.t).toFixed(2), ariaLabel: name + '長さ',
        onchange: () => { if (len.valueAsNumber >= 0) n.end = round(n.t + len.valueAsNumber); changed(); } });
      const text = h('input', { type: 'text', maxLength: 60, value: n.text, ariaLabel: name + '言葉', oninput: () => { n.text = text.value; dirty = true; } });
      return h('tr', {},
        h('td', {}, button('ここから再生', () => { if (player) { player.seek(n.t - 1.5); player.play(); } })),
        h('td', { className: 'nudge' }, h('button', { type: 'button', ariaLabel: name + '出だしを0.05秒早く', onclick: () => setStart(n.t - 0.05) }, '−'), start,
          h('button', { type: 'button', ariaLabel: name + '出だしを0.05秒遅く', onclick: () => setStart(n.t + 0.05) }, '＋')),
        h('td', {}, len), h('td', {}, text),
        h('td', {}, button('削除', () => { notes = notes.filter(x => x !== n); changed(); })));
    }));
  }
  function save() {
    release();
    if (!source) return say('先に YouTube か動画ファイルを選んでください。', true);
    try {
      const saved = saveChart({ version: 1, id, title: title.value, source, parts, notes, ...(bpm.value ? { bpm: bpm.valueAsNumber } : {}) });
      dirty = false;
      onSaved(saved, file);
      say(`「${saved.title}」を保存しました。`);
    } catch (e) { say(e.message, true); }
  }
  function canLeave() { return !dirty || confirm('保存していない変更があります。保存せずに戻りますか？'); }

  return () => {
    closed = true;
    clearInterval(timer); player?.destroy();
    removeEventListener('keydown', onKeyDown); removeEventListener('keyup', onKeyUp);
    removeEventListener('blur', onBlur); removeEventListener('beforeunload', onUnload);
  };
}
