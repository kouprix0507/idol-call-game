// 推しの名前と色。呼び方と担当カラーは https://oshikatsu.co.jp/ilife/call/ を参考にした（2026年12月）。
export const MEMBERS = [
  { name: '心花りり', call: 'りりちゃん', color: '#ff4b4b' },
  { name: 'あいす', call: 'あいす', color: '#f5f5f5' },
  { name: '福丸うさ', call: 'うさちゃん', color: '#ffd92e' },
  { name: '若葉のあ', call: 'のあちゃん', color: '#3ddc6f' },
  { name: '空詩かれん', call: 'かれん', color: '#5b8cff' },
  { name: '虹羽みに', call: 'みにちゃん', color: '#5fd8ff' },
  { name: '純嶺みき', call: 'みきちゃん', color: '#b983ff' },
  { name: '小熊まむ', call: 'まむちゃん', color: '#ff9838' },
  { name: '真守みゅう', call: 'みゅうちゃん', color: '#ff6fae' },
];
export const DEFAULT_COLOR = '#ff5b8f';

export const oshiColor = call => MEMBERS.find(m => m.call === call)?.color ?? DEFAULT_COLOR;

export function applyOshiColor(call) {
  const color = oshiColor(call);
  document.documentElement.style.setProperty('--oshi', color);
  // 白の推しは、白いふちだと文字が見えないので、ふちを黒にする
  document.documentElement.style.setProperty('--edge', color === '#f5f5f5' ? '#000' : '#fff');
}

// 口上の○○に推しの名前を入れる。決めていないときは公式動画と同じ「お前」
export const withOshi = (text, call) => text.replaceAll('○○', call || 'お前');
