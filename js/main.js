// 画面の切り替えと、曲を選ぶ画面。
import { listCharts, deleteChart, exportChart, importChart, newId } from './chart.js';
import { SONGS } from './songs.js';
import { PATTERNS, practiceChart } from './patterns.js';
import { MEMBERS, applyOshiColor, withOshi } from './oshi.js';
import { loadSettings, saveSettings } from './settings.js';
import { speechSupported } from './speech.js';
import { playScreen, resultScreen } from './play.js';
import { tuneScreen } from './tune.js';
import { editorScreen } from './editor.js';
import { aboutSection } from './about.js';
import { h, button, pickFile } from './ui.js';

const app = document.getElementById('app');
const files = new Map(); // 選んだ動画ファイル。ページを閉じるまで覚えておく
let cleanup = null;

function show(screen, options) {
  cleanup?.();
  app.replaceChildren();
  scrollTo(0, 0);
  cleanup = screen(app, options) ?? null;
}
const home = message => show(homeScreen, { message });

async function play(chart) {
  let file = files.get(chart.id);
  if (chart.source.type === 'file' && !file) {
    file = await pickFile('video/*,audio/*');
    if (!file) return;
    files.set(chart.id, file);
  }
  const settings = loadSettings();
  show(playScreen, {
    chart, file, settings, onExit: () => home(), onBadFile: () => files.delete(chart.id),
    onResult: result => show(resultScreen, { chart, result, settings, onRetry: () => play(chart), onTune: tune, onPractice: practice, onExit: () => home() }),
  });
}
async function repick(chart) {
  const file = await pickFile('video/*,audio/*');
  if (file) { files.set(chart.id, file); play(chart); }
}
const practice = id => play(practiceChart(id, loadSettings().speed));
const tune = () => show(tuneScreen, { settings: loadSettings(), onExit: () => home() });
const edit = chart => show(editorScreen, {
  chart, file: chart && files.get(chart.id), onExit: () => home(),
  onSaved: (saved, file) => { if (file) files.set(saved.id, file); else files.delete(saved.id); },
});

function download(chart) {
  const url = URL.createObjectURL(new Blob([exportChart(chart)], { type: 'application/json' }));
  h('a', { href: url, download: chart.title.replace(/[\\/:*?"<>|]/g, '_') + '.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function homeScreen(root, { message }) {
  const settings = loadSettings(), charts = listCharts();
  const status = h('p', { className: 'status', role: 'status' }, message ?? '');
  const kind = { youtube: 'YouTube', file: '動画ファイル', demo: '動画なし' };
  const card = (chart, ...extra) => {
    const start = button('遊ぶ', () => play(chart), 'primary');
    start.disabled = !chart.notes.length;
    return h('li', {}, h('div', {}, h('h3', {}, chart.title), h('p', { className: 'small' }, `${kind[chart.source.type]}・コール${chart.notes.length}個`)),
      h('div', { className: 'controls' }, start, ...extra));
  };
  const load = async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try { home(`「${importChart(await file.text()).title}」を読み込みました。`); }
    catch (e) { status.textContent = e.message; status.classList.add('error'); }
  };
  const remove = chart => {
    if (!confirm(`「${chart.title}」の譜面を削除しますか？元に戻せません。`)) return;
    deleteChart(chart.id); files.delete(chart.id); home(`「${chart.title}」を削除しました。`);
  };
  const copy = chart => edit({ ...structuredClone(chart), id: newId(), title: chart.title + '（自分用）' });

  // 推し選び
  const custom = h('input', { id: 'oshi', type: 'text', maxLength: 20, value: settings.oshi, placeholder: '例：あいす', oninput: () => setOshi(custom.value) });
  const members = MEMBERS.map(m => {
    const b = h('button', { type: 'button', className: 'member', title: m.name, onclick: () => { custom.value = m.call; setOshi(m.call); } }, m.call);
    b.style.setProperty('--member', m.color);
    return [b, m];
  });
  const markMember = call => members.forEach(([b, m]) => b.setAttribute('aria-pressed', String(m.call === call)));
  const setOshi = call => { const { oshi } = saveSettings({ oshi: call }); applyOshiColor(oshi); markMember(oshi); showLines(oshi); };
  markMember(settings.oshi);

  // 型の練習
  const speed = h('select', { id: 'speed', onchange: () => saveSettings({ speed: Number(speed.value) }) },
    ...[[0.6, 'ゆっくり'], [0.8, '少しゆっくり'], [1, '本番の速さ']].map(([v, label]) => h('option', { value: v }, label)));
  speed.value = String(settings.speed);
  const lines = PATTERNS.map(p => p.words.filter(([b]) => b >= 16 || !p.words.some(w => w[1] === 'うりゃおい')).map(w => w[1]).join('　'));
  const lineEls = lines.map(() => h('p', { className: 'words' }));
  const showLines = call => lines.forEach((text, i) => { lineEls[i].textContent = withOshi(text, call); });
  showLines(settings.oshi);
  const patterns = PATTERNS.map((p, i) => h('li', {},
    h('div', {}, h('h3', {}, p.name), h('p', { className: 'small' }, p.about),
      lineEls[i]),
    h('div', { className: 'controls' }, button('練習する', () => practice(p.id)))));

  root.append(
    h('header', { className: 'hero' }, h('h1', {}, 'コール採点ゲーム'),
      h('p', {}, '型を覚えて、推しと一緒に曲を完成させよう。')),
    h('p', { className: 'notice' }, 'イヤホンをつけて遊んでください。曲の音をマイクが拾うと、正しく採点できません。'),
    status,
    h('section', {}, h('h2', {}, '推し'),
      h('div', { className: 'controls' }, ...members.map(([b]) => b)),
      h('div', { className: 'field' }, h('label', { htmlFor: 'oshi' }, '口上で呼ぶ名前'), custom)),
    h('section', {}, h('h2', {}, '曲を選ぶ'),
      h('ul', { className: 'charts' }, ...SONGS.map(c => card(c, button('コピーして直す', () => copy(c)))),
        ...charts.map(c => card(c, ...(files.has(c.id) ? [button('動画を選び直す', () => repick(c))] : []), button('直す', () => edit(c)), button('書き出す', () => download(c)), button('削除', () => remove(c))))),
      h('div', { className: 'controls' }, button('譜面を作る', () => edit(null)), button('譜面ファイルを読み込む', load))),
    h('section', {}, h('h2', {}, '型を練習する'),
      h('div', { className: 'field' }, h('label', { htmlFor: 'speed' }, '速さ'), speed),
      h('ul', { className: 'charts' }, ...patterns)),
    h('section', {}, h('h2', {}, 'マイク'),
      h('p', {}, settings.tuned ? `調整済み（遅れ ${settings.latency.toFixed(2)}秒）` : 'まだ調整していません。最初に一度調整すると、正しく採点できます。'),
      button('マイクを調整する', tune),
      ...(speechSupported ? [h('label', { className: 'check' },
        h('input', { type: 'checkbox', checked: settings.speech, onchange: e => saveSettings({ speech: e.target.checked }) }),
        h('span', {}, '聞き取った言葉を表示する（点数には入りません。オンにすると、声が Google に送られることがあります）'))] : [])),
    aboutSection());
}

applyOshiColor(loadSettings().oshi);
home();
