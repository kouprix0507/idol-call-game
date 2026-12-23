// 採点の計算だけをするファイル。画面やマイクのことは何も知らない。

// ---------- 設定（ここを変えると判定の厳しさが変わる） ----------
export const GOOD = 0.15;          // 良になるずれ（秒）
export const OK = 0.35;            // 可になるずれ（秒）
export const EXTRA_PENALTY = 0.25; // 余分なコール1回で引く点
const EPS = 1e-6;                  // 小数の計算で出る、ごく小さな誤差を許す幅

const isHit = r => r.kind === 'good' || r.kind === 'ok';

export function createJudge(notes) {
  const results = notes.map(note => ({ note, kind: null, diff: null }));
  const extras = [];

  // 声が出た時刻を渡すと、どのコールに合ったかを返す
  function hit(time) {
    const gap = r => Math.abs(time - r.note.t);
    const isGood = r => gap(r) <= GOOD + EPS;
    const nearest = test => results.reduce((best, r, i) =>
      test(r) && (best < 0 || gap(r) < gap(results[best])) ? i : best, -1);
    // 速い連続コールを取り違えないよう、この順番で相手を探す
    let best = results.findIndex(r => r.kind === null && isGood(r));          // 1. 良になる、一番早いコール
    if (best < 0) best = nearest(r => r.kind === 'ok' && isGood(r));          // 2. 可だったのが、良に上がるコール
    if (best < 0) best = nearest(r => r.kind === null && gap(r) <= OK + EPS); // 3. 可になる、一番近いコール
    if (best >= 0) {
      const r = results[best];
      r.diff = time - r.note.t;
      r.kind = isGood(r) ? 'good' : 'ok';
      return { kind: r.kind, index: best, diff: r.diff };
    }
    // コールの途中や、言い終わりまでの声は「余分」にしない
    const during = results.some(r =>
      (time >= r.note.t && time <= r.note.end) ||
      (isHit(r) && time >= r.note.t - OK && time <= r.note.end + OK));
    if (during) return { kind: 'ignored', index: -1, diff: null };
    extras.push(time);
    return { kind: 'extra', index: -1, diff: null };
  }

  // 息継ぎなしで続けて言うコール（run）は、出だしが聞き分けられない。
  // 前のコールを言えていて、声がそのまま続いていれば良にする
  function carry(time, voiced) {
    const i = results.findIndex(r => r.kind === null && time <= r.note.t + OK + EPS);
    const r = results[i];
    if (!voiced || !r?.note.run || time <= r.note.t + GOOD + EPS || !results[i - 1] || !isHit(results[i - 1])) return null;
    r.kind = 'good'; r.diff = 0;
    return { kind: 'good', index: i, diff: 0 };
  }

  // 時刻を進める。間に合わなかったコールを不可にして、その番号を返す
  function advance(time) {
    const missed = [];
    results.forEach((r, i) => {
      if (r.kind === null && time > r.note.t + OK + EPS) { r.kind = 'miss'; missed.push(i); }
    });
    return missed;
  }

  function summary() {
    const count = kind => results.filter(r => r.kind === kind).length;
    const good = count('good'), ok = count('ok'), miss = count('miss');
    let combo = 0, maxCombo = 0;
    for (const r of results) {
      if (isHit(r)) maxCombo = Math.max(maxCombo, ++combo);
      else if (r.kind === 'miss') combo = 0;
    }
    const points = good + ok * 0.5 - extras.length * EXTRA_PENALTY;
    const score = results.length ? Math.max(0, Math.round(points / results.length * 100)) : 0;
    return { score, good, ok, miss, extra: extras.length, combo, maxCombo, results, extras };
  }

  function finish() {
    advance(Infinity);
    return summary();
  }

  return { hit, carry, advance, summary, finish };
}

// 型（MIX や口上）ごとに、何語言えたかを数える
export function partScores(parts, results) {
  return parts.map(({ name, where }, i) => {
    const mine = results.filter(r => r.note.part === i);
    return { name, where, total: mine.length, hit: mine.filter(isHit).length, good: mine.filter(r => r.kind === 'good').length };
  });
}
