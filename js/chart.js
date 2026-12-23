// 譜面（いつ何を叫ぶかのデータ）の確認・保存・読み込み。

const PREFIX = 'call-game:chart:';
let storage = null;
const store = () => storage ?? localStorage;
export function useStorage(s) { storage = s; } // テストのときだけ保存先を差し替える

export const newId = () => crypto.randomUUID();

export function parseYouTubeId(url) {
  let u;
  try { u = new URL(String(url).trim()); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com')
    id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
  return /^[\w-]{11}$/.test(id ?? '') ? id : null;
}

// 正しい形かを確かめ、必要な項目だけにした譜面を返す。だめなら日本語のエラー
export function validateChart(d) {
  const fail = why => { throw new Error(why); };
  if (!d || typeof d !== 'object' || Array.isArray(d)) fail('譜面のデータではありません。');
  if (d.version !== 1) fail('対応していない形式です。');
  if (typeof d.id !== 'string' || !d.id) fail('譜面の番号がありません。');
  if (typeof d.title !== 'string' || !d.title.trim()) fail('タイトルを入れてください。');
  const { type, value } = d.source ?? {};
  if (!['youtube', 'file', 'demo'].includes(type) || typeof value !== 'string') fail('動画の指定が正しくありません。');
  if (type === 'youtube' && !/^[\w-]{11}$/.test(value)) fail('YouTube の動画の番号が正しくありません。');
  if (type === 'demo' && !(Number(value) >= 0.2 && Number(value) <= 5)) fail('拍の速さが正しくありません。');
  if (!Array.isArray(d.notes)) fail('コールの一覧がありません。');
  if (d.bpm !== undefined && !(d.bpm >= 40 && d.bpm <= 400)) fail('曲の速さ（BPM）は40〜400で入れてください。');
  // parts は型の一覧。前の版の譜面にはないので、なければ空にする
  const allParts = d.parts ?? [];
  if (!Array.isArray(allParts) || !allParts.every(p => typeof p?.name === 'string' && typeof p.where === 'string')) fail('型の一覧が正しくありません。');
  const notes = d.notes.map((n, i) => {
    if (!n || !Number.isFinite(n.t) || !Number.isFinite(n.end) || n.t < 0 || n.end < n.t || typeof n.text !== 'string')
      fail(`${i + 1}番目のコールの時間か言葉が正しくありません。`);
    if (n.part !== undefined && !allParts[n.part]) fail(`${i + 1}番目のコールの型が正しくありません。`);
    return { t: n.t, end: n.end, text: n.text.slice(0, 60), ...(n.part !== undefined ? { part: n.part } : {}), ...(n.run === true ? { run: true } : {}) };
  }).sort((a, b) => a.t - b.t);
  // コールが1つも残っていない型は消し、番号を詰める
  const used = allParts.map((_, i) => i).filter(i => notes.some(n => n.part === i));
  for (const n of notes) if (n.part !== undefined) n.part = used.indexOf(n.part);
  const parts = used.map(i => ({ name: allParts[i].name.slice(0, 40), where: allParts[i].where.slice(0, 40) }));
  return { version: 1, id: d.id, title: d.title.trim().slice(0, 100), source: { type, value }, ...(d.bpm ? { bpm: d.bpm } : {}), parts, notes };
}

export function listCharts() {
  const s = store(), charts = [];
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try { charts.push(validateChart(JSON.parse(s.getItem(key)))); }
    catch { /* 壊れたデータは一覧に出さない。消しもしない */ }
  }
  return charts.sort((a, b) => a.title.localeCompare(b.title, 'ja'));
}

export function saveChart(chart) {
  const c = validateChart(chart);
  try { store().setItem(PREFIX + c.id, JSON.stringify(c)); }
  catch { throw new Error('ブラウザに保存できませんでした。使っていない譜面を消してから、もう一度試してください。'); }
  return c;
}

export const deleteChart = id => store().removeItem(PREFIX + id);
export const exportChart = chart => JSON.stringify(validateChart(chart), null, 2);

// 読み込んだ譜面には新しい番号をつけるので、元の譜面を上書きしない
export function importChart(text) {
  let data, chart;
  try { data = JSON.parse(text); }
  catch { throw new Error('譜面を読み取れません：ファイルが壊れているか、譜面のファイルではありません。'); }
  try { chart = validateChart(data); }
  catch (e) { throw new Error('譜面を読み取れません：' + e.message); }
  return saveChart({ ...chart, id: newId() });
}
