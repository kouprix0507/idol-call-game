// YouTube・動画ファイル・お試し（拍の音）を、同じ使い方にそろえる。

const now = () => performance.now() / 1000;

// YouTube の時刻は飛び飛びに届くので、間を時計で補う。
export function createClock() {
  let raw0 = 0, est = 0, last = 0, changed = 0, correction = 0, running = false;
  return {
    update(raw, t, isRunning, rate = 1) {
      if (!isRunning || !running) {
        running = isRunning;
        raw0 = est = raw; last = changed = t; correction = 0;
        return { time: raw, moving: isRunning };
      }
      const dt = Math.max(0, t - last);
      last = t;
      est += dt * rate;
      if (raw !== raw0) {
        raw0 = raw; changed = t;
        const err = raw - est;
        if (Math.abs(err) > 0.25) { est = raw; correction = 0; } // 頭出しなど、大きなずれはすぐ合わせる
        else correction = err;                                   // 小さなずれは、少しずつ直す
      }
      if (t - changed > 0.6) { // 再生中のはずなのに進まない（広告や読み込み）
        est = raw; correction = 0;
        return { time: raw, moving: false };
      }
      const step = Math.max(-0.3 * dt, Math.min(0.3 * dt, correction));
      est += step; correction -= step;
      return { time: est, moving: true };
    },
  };
}

// 出来事を知らせる係。登録する前に起きたエラーも、あとから伝える
function signals() {
  let end = null, error = null, pending = null;
  return {
    onEnd: fn => { end = fn; },
    onError: fn => { error = fn; if (pending) fn(pending); },
    end: () => end?.(),
    error: msg => { pending = msg; error?.(msg); },
  };
}

export function createPlayer(source, element, { file, controls = false } = {}) {
  element.replaceChildren();
  if (source.type === 'youtube') return createYouTube(source.value, element, controls);
  if (source.type === 'file') return createFile(file, element, controls);
  return Promise.resolve(createDemo(Number(source.value), element));
}

function createDemo(beat, element) {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const sig = signals();
  const label = document.createElement('div');
  label.className = 'demo-beat';
  label.textContent = '♪';
  element.append(label);
  let offset = 0, startedAt = 0, on = false, nextBeat = 0, out = null;

  // 音が耳に届くまでの遅れを引いて、「いま聞こえている位置」を返す
  const time = () => on ? Math.max(offset, offset + ctx.currentTime - startedAt - (ctx.outputLatency || 0)) : offset;
  const timer = setInterval(() => {
    if (!on) return;
    const pos = offset + ctx.currentTime - startedAt;
    while (nextBeat * beat < pos + 0.2) { // 少し先の拍まで予約しておく
      const at = startedAt + nextBeat * beat - offset;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = nextBeat % 4 === 0 ? 1320 : 880;
      gain.gain.setValueAtTime(0.25, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
      osc.connect(gain).connect(out);
      osc.start(at); osc.stop(at + 0.07);
      nextBeat++;
    }
    label.textContent = String(Math.floor(time() / beat + 1e-3) % 4 + 1);
  }, 25);
  const stop = () => { offset = time(); on = false; out?.disconnect(); out = null; };
  return {
    async play() {
      if (on) return;
      await ctx.resume();
      if (on || ctx.state !== 'running') return; // 待つ間に二度押しや片付けがあった場合
      out = ctx.createGain(); out.connect(ctx.destination);
      startedAt = ctx.currentTime + 0.05;
      nextBeat = Math.ceil(offset / beat - 1e-6);
      on = true;
    },
    pause() { if (on) stop(); },
    seek(t) { const was = on; if (on) stop(); offset = Math.max(0, t); if (was) this.play(); },
    time, playing: () => on, onEnd: sig.onEnd, onError: sig.onError,
    destroy() { clearInterval(timer); on = false; if (ctx.state !== 'closed') ctx.close(); label.remove(); },
  };
}

function createFile(file, element, controls) {
  if (!file) return Promise.reject(new Error('動画ファイルを選んでください。'));
  const sig = signals();
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  video.playsInline = true;
  video.controls = controls;
  video.src = url;
  element.append(video);
  const message = 'この動画ファイルは再生できません。MP4（H.264）か WebM の動画を選んでください。';
  const destroy = () => { video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); video.remove(); };
  const api = {
    play: () => video.play().catch(e => { if (e.name !== 'AbortError') sig.error('動画を再生できませんでした。もう一度押してください。'); }),
    pause: () => video.pause(),
    seek: t => { video.currentTime = Math.max(0, t); },
    time: () => video.currentTime,
    playing: () => !video.paused && !video.ended && !video.seeking && video.readyState > 2,
    onEnd: sig.onEnd, onError: sig.onError, destroy,
  };
  return new Promise((resolve, reject) => {
    video.addEventListener('ended', sig.end);
    video.addEventListener('loadedmetadata', () => resolve(api), { once: true });
    video.addEventListener('error', () => {
      if (!video.getAttribute('src')) return; // 片付けたあとの知らせは無視
      sig.error(message); reject(new Error(message));
    });
  });
}

let apiPromise = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve();
  return apiPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      apiPromise = null; script.remove();
      reject(new Error('YouTube につながりません。インターネットの接続を確認して、もう一度試してください。'));
    };
    const timer = setTimeout(fail, 15000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => { clearTimeout(timer); fail(); };
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.append(script);
  });
}

function youTubeError(code) {
  if (code === 2) return 'YouTube の動画の番号が正しくありません。URL を確認してください。';
  if (code === 100) return 'この YouTube 動画は見つかりません。削除されたか、非公開になっています。';
  if (code === 101 || code === 150) return 'この YouTube 動画は、YouTube の外での再生が禁止されています。別の動画を使ってください。';
  if (code === 153) return 'YouTube がこのページを確認できませんでした。ページを読み込み直してください。パソコンに保存したものは、start.bat から開いてください。';
  return `この YouTube 動画を再生できませんでした（番号 ${code}）。別の動画を試してください。`;
}

async function createYouTube(videoId, element, controls) {
  await loadYouTubeApi();
  const sig = signals(), clock = createClock();
  // YouTube は holder を動画の枠に置きかえるので、外側の箱ごと片付ける
  const holder = document.createElement('div'), box = document.createElement('div');
  box.className = 'youtube';
  box.append(holder);
  element.append(box);
  let yt, dead = false;
  const sample = () => clock.update(yt.getCurrentTime?.() ?? 0, now(), yt.getPlayerState?.() === 1, yt.getPlaybackRate?.() ?? 1);
  const destroy = () => { if (dead) return; dead = true; try { yt?.destroy?.(); } finally { box.remove(); } };
  const api = {
    play: () => yt.playVideo(),
    pause: () => yt.pauseVideo(),
    seek: t => yt.seekTo(Math.max(0, t), true),
    time: () => sample().time,
    playing: () => sample().moving,
    onEnd: sig.onEnd, onError: sig.onError, destroy,
  };
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { destroy(); reject(new Error('YouTube の動画を読み込めませんでした。通信を確認して、もう一度試してください。')); }, 20000);
    yt = new YT.Player(holder, {
      width: '100%', height: '100%', videoId,
      playerVars: { playsinline: 1, rel: 0, controls: controls ? 1 : 0, disablekb: 1, origin: location.origin },
      events: {
        onReady: () => { clearTimeout(timer); resolve(api); },
        onStateChange: e => { if (e.data === 0) sig.end(); },
        onError: e => { clearTimeout(timer); const m = youTubeError(e.data); sig.error(m); reject(new Error(m)); },
      },
    });
  });
}
