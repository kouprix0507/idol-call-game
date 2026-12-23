// 「このゲームについて」：非公式の表示、声の扱い、参考にしたもの。
import { h } from './ui.js';

const CREDITS = [
  ['iLiFE! 公式 YouTube チャンネル（公式【コール動画】とMV）', 'https://www.youtube.com/channel/UCt_j71aDlf3CiY6nkXA7Upg'],
  ['ユメクライミング：コール歌詞入り動画（ファンの方の動画）', 'https://www.youtube.com/watch?v=I91PgGMOfK8'],
  ['ユメクライミング：コールMIX講座（ファンの方の動画）', 'https://www.youtube.com/watch?v=PoPtnmbr-8U'],
  ['サイクロンライフ！：コール歌詞入り動画（ファンの方の動画）', 'https://www.youtube.com/watch?v=EzGLFx0xj3c'],
  ['サイクロンライフ！：コールMIX練習用（ファンの方の動画）', 'https://www.youtube.com/watch?v=LLBzzKB57JU'],
  ['iLiFE! のコール一覧（oshikatsu.co.jp）', 'https://oshikatsu.co.jp/ilife/call/'],
  ['ファンの方のコール表（note）', 'https://note.com/_haruka1007/n/n57f916fa025d'],
];
const link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

export const aboutSection = () => h('section', { className: 'about' },
  h('h2', {}, 'このゲームについて'),
  h('p', {}, '個人が作った、非公式のファン作品です。iLiFE! と運営会社、参考にした動画やサイトの作者とは関係ありません。無料で遊べます。作者は広告を入れていませんが、YouTube の動画の前に広告が流れることがあります。その間は採点されません。'),
  h('p', {}, 'パソコンの Chrome 向けです。スマホでの動作は確かめていません。'),
  h('h3', {}, '声とデータの扱い'),
  h('ul', {},
    h('li', {}, '採点に使うマイクの音は、このブラウザの中だけで調べます。録音も送信もしません。'),
    h('li', {}, '設定と作った譜面は、このブラウザの中に保存します。作者には届きません。'),
    h('li', {}, '「聞き取った言葉を表示する」をオンにしたときだけ、声が Google に送られることがあります。'),
    h('li', {}, '動画は YouTube の埋め込みで再生します。使うと ', link('YouTube の利用規約', 'https://www.youtube.com/t/terms'), ' に同意したことになります。情報の扱いは ', link('Google のプライバシーポリシー', 'https://policies.google.com/privacy'), ' を見てください。')),
  h('h3', {}, '参考にしたもの'),
  h('ul', {}, ...CREDITS.map(([text, href]) => h('li', {}, link(text, href)))));
