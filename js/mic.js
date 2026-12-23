// マイクの音の大きさを調べ、「声の出だし」を見つける。録音や送信はしない。

const MIN_GAP = 0.12;  // 出だしと出だしの最短の間隔（秒）
const DIP = 0.35;      // 一番大きいときのこの割合より小さくなったら、声が切れたとみなす
const RISE = 2.2;      // 切れたあと、この倍だけ大きくなったら次の声とみなす

export function createOnsetDetector({ threshold }) {
  let voiced = false, peak = 0, valley = 0, last = -Infinity;
  return {
    voiced: () => voiced, // いま声が続いているか
    push(level, time) {
      if (voiced) {
        peak = Math.max(peak, level);
        if (level < peak * DIP || level < threshold * 0.8) { voiced = false; valley = level; }
        return false;
      }
      valley = Math.min(valley, level);
      if (level < threshold || level < valley * RISE || time - last < MIN_GAP) return false;
      voiced = true; peak = level; last = time;
      return true;
    },
  };
}

export function measureLatency(diffs) {
  if (!diffs.length) return null;
  const s = [...diffs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function micErrorMessage(e) {
  if (e?.name === 'NotAllowedError')
    return 'マイクが許可されていません。アドレス欄の左のマークを押してマイクを「許可」にし、もう一度試してください。直らなければ Windows の設定「プライバシーとセキュリティ → マイク」も確認してください。';
  if (e?.name === 'NotFoundError')
    return 'マイクが見つかりません。マイクかマイクつきイヤホンをつないで、もう一度試してください。';
  if (e?.name === 'NotReadableError')
    return 'マイクを使えません。Zoom や Discord など、マイクを使っているアプリを閉じて、もう一度試してください。';
  return 'マイクを開けませんでした。Chrome で start.bat から開き直して、もう一度試してください。';
}

export async function openMic({ onLost } = {}) {
  let stream, ctx;
  try {
    // 自動補正は叫び声を小さくしたり遅らせたりするので切る
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
  } catch (e) {
    stream?.getTracks().forEach(t => t.stop());
    ctx?.close();
    throw new Error(micErrorMessage(e));
  }
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  stream.getTracks().forEach(t => t.addEventListener('ended', () => onLost?.()));
  return {
    level() {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      return Math.sqrt(sum / buf.length);
    },
    close() {
      stream.getTracks().forEach(t => t.stop());
      if (ctx.state !== 'closed') ctx.close();
    },
  };
}
