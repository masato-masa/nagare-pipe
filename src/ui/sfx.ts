// 効果音は録音（にゃんどくと 同じ ElevenLabs の音。src/assets/sfx/<名前>.wav）を 鳴らし、
// 読み込めて いない 音だけ WebAudio の 合成音で 代わりに 鳴らす。URL に ?mute を付けると鳴らさない。
import { settings } from './storage.ts';
import { isNativeApp } from '../native/platform.ts';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const forceMute = typeof location !== 'undefined' && new URLSearchParams(location.search).has('mute');
let on = !forceMute && settings.sfx();

export const isOn = (): boolean => on;
export function setOn(v: boolean): void {
  on = v && !forceMute;
  settings.setSfx(v);
}

function audio(): AudioContext | null {
  if (!on) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(comp).connect(ctx.destination);
      loadSamples(ctx);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// ---- 録音 ----
type SampleName = 'cross' | 'conflict' | 'win';
const sampleUrls = import.meta.glob('../assets/sfx/*.wav', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const buffers = new Map<SampleName, AudioBuffer>();
/** 録音は ピーク 0.9 に そろえて あるので、役割に あわせて 下げる（にゃんどくと 同じ） */
const SAMPLE_GAIN: Record<SampleName, number> = { cross: 0.22, conflict: 0.3, win: 0.7 };
function loadSamples(ac: AudioContext): void {
  for (const [path, url] of Object.entries(sampleUrls)) {
    const m = /\/(\w+)\.wav$/.exec(path);
    if (!m) continue;
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((d) => ac.decodeAudioData(d))
      .then((buf) => buffers.set(m[1] as SampleName, buf))
      .catch(() => {
        /* 読めなければ 合成音の まま */
      });
  }
}
const lastAt = new Map<SampleName, number>();
/** 録音を 鳴らす。rate は 再生速度（音の 高さ）。鳴らせたら true */
function sample(name: SampleName, rate = 1, gainScale = 1): boolean {
  const ac = audio();
  if (!ac || !master) return false;
  const buf = buffers.get(name);
  if (!buf) return false;
  const nowMs = performance.now();
  if (nowMs - (lastAt.get(name) ?? -1e9) < 45) return true;
  lastAt.set(name, nowMs);
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ac.createGain();
  g.gain.value = SAMPLE_GAIN[name] * gainScale;
  src.connect(g).connect(master);
  src.start();
  return true;
}
const semis = (n: number): number => Math.pow(2, n / 12);

const last: Record<string, number> = {};
const gate = (k: string, ms: number): boolean => {
  const n = performance.now();
  if (n - (last[k] ?? -1e9) < ms) return false;
  last[k] = n;
  return true;
};

function tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number, lp = 0): void {
  const c = audio();
  if (!c || !master) return;
  const t0 = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  if (lp) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    o.connect(f).connect(g);
  } else o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

// ---- BGM（にゃんどくと 同じ Suno 有料プランで作った曲「Lilting Garden Path」（つなぎ目なしのループ加工済み）を <audio> で ループ。効果音の 入切とは 別） ----
/** BGM の音量（にゃんどくと 同じ。効果音の 下で、考えるのを 邪魔しない 小ささ） */
const BGM_GAIN = 0.1;
const bgmUrl = Object.values(
  import.meta.glob('../assets/bgm/main.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>,
)[0];
let bgmOn = !forceMute && settings.bgm();
let bgmEl: HTMLAudioElement | null = null;
let retryArmed = false;
let bgmCtx: AudioContext | null = null;
let bgmBus: GainNode | null = null;
let bgmNode: MediaElementAudioSourceNode | null = null;

function bgmElement(): HTMLAudioElement | null {
  if (!bgmUrl || typeof Audio === 'undefined') return null;
  if (!bgmEl) {
    bgmEl = new Audio(bgmUrl);
    bgmEl.preload = 'auto';
    bgmEl.loop = true;
  }
  return bgmEl;
}

function startBgm(): void {
  if (!bgmOn) return;
  const el = bgmElement();
  if (!el) return;
  // iOS の WebView は <audio> の volume を無視するので、音量は WebAudio のゲインで下げる。
  try {
    if (!bgmCtx) {
      bgmCtx = new AudioContext();
      bgmBus = bgmCtx.createGain();
      bgmBus.connect(bgmCtx.destination);
    }
    if (bgmCtx.state === 'suspended') void bgmCtx.resume();
    if (!bgmNode) {
      bgmNode = bgmCtx.createMediaElementSource(el);
      bgmNode.connect(bgmBus!);
    }
    // すでに鳴っていれば何もしない（二重に始めない・音量の谷を作らない）
    if (!el.paused && bgmCtx.state === 'running') return;
    // 入りは 1.2 秒で ふわっと 上げる
    const g = bgmBus!.gain;
    g.cancelScheduledValues(bgmCtx.currentTime);
    g.setValueAtTime(0.0001, bgmCtx.currentTime);
    startBgmEnvelope();
  } catch {
    el.volume = BGM_GAIN; // WebAudio が使えなければ要素の音量で代用
  }
  if (el.paused) void el.play().catch(() => armRetry());
}

// ---- ループの継ぎ目を目立たせない: 曲の終わり約 2.5 秒で音量を下げ、頭の約 2.5 秒で上げる ----
// <audio loop> の素の折り返しだとプチッと鳴るので、音量を曲の位置から決める（上限は BGM_GAIN）。
const BGM_EDGE_FADE = 2.5;
let bgmEnvTimer = 0;
let bgmPlayStart = 0;
function bgmEnvelope(): void {
  const el = bgmEl;
  if (!el || !bgmCtx || !bgmBus || el.paused) return;
  const d = el.duration;
  // 再生を始めた（再開した）直後は 1.2 秒かけて上げる
  let k = Math.min(1, (performance.now() - bgmPlayStart) / 1200);
  if (Number.isFinite(d) && d > BGM_EDGE_FADE * 2) {
    k = Math.min(k, el.currentTime / BGM_EDGE_FADE, (d - el.currentTime) / BGM_EDGE_FADE);
  }
  k = Math.max(0, Math.min(1, k));
  bgmBus.gain.setTargetAtTime(BGM_GAIN * k * k, bgmCtx.currentTime, 0.03);
}
function startBgmEnvelope(): void {
  if (bgmEnvTimer || !bgmEl) return;
  bgmEl.addEventListener('playing', () => {
    bgmPlayStart = performance.now();
  });
  bgmPlayStart = performance.now();
  bgmEnvTimer = window.setInterval(bgmEnvelope, 50);
}

function armRetry(): void {
  if (retryArmed) return;
  retryArmed = true;
  const events = ['pointerdown', 'keydown'];
  const go = (): void => {
    for (const ev of events) window.removeEventListener(ev, go, true);
    retryArmed = false;
    window.setTimeout(startBgm, 0);
  };
  for (const ev of events) window.addEventListener(ev, go, true);
}

export const isBgmOn = (): boolean => bgmOn;
export function setBgmOn(v: boolean): void {
  bgmOn = v && !forceMute;
  settings.setBgm(v);
  if (bgmOn) startBgm();
  else bgmEl?.pause();
}

if (typeof document !== 'undefined') {
  // 開いた時点から 読み始め、最初の 操作で 流れ始める
  if (bgmOn) {
    bgmElement();
    // アプリ版（Capacitor）は起動直後から流す。iOS の WebView は <audio> の自動再生を許している。
    // それでも AudioContext が止まったままなら、最初のタップで始める（armRetry）。
    // ブラウザ版は自動再生の制限があるので、最初の操作まで待つ。
    armRetry();
    if (isNativeApp && !document.hidden) startBgm();
  }
  // 別の タブに 移ったら 止め、戻ったら 続きから
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) bgmEl?.pause();
    else if (bgmOn && bgmEl && !retryArmed && bgmEl.currentTime > 0) {
      void bgmCtx?.resume().catch(() => undefined);
      void bgmEl.play().catch(() => armRetry());
    }
  });
}

const buzz = (ms: number | number[]): void => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* 無視 */
  }
};

export const sfx = {
  /** 辺を えらんだ（こつ）。録音を 高めに 小さく。つづけて えらんでも 耳に 刺さらない */
  pick(): void {
    if (!gate('pick', 40)) return;
    if (sample('cross', semis(4), 0.7)) {
      buzz(4);
      return;
    }
    tone(620, 0.05, 'triangle', 0.06, 0, 520, 2600);
  },
  /** 選びを はずした / 何も ない ところを タップ（ひくく 小さく） */
  deselect(): void {
    if (!gate('deselect', 40)) return;
    if (sample('cross', semis(-7), 0.6)) return;
    tone(300, 0.05, 'sine', 0.04, 0, 240, 2000);
  },
  /** 道を えらんで いないのに 数字を 押した（やさしい 「まだだよ」。連打しても 一定の 間隔） */
  nope(): void {
    if (!gate('nope', 160)) return;
    if (sample('cross', semis(-9), 0.8)) return;
    tone(260, 0.08, 'sine', 0.05, 0, 200, 1800);
  },
  /** 画面の ボタン（メモ・ホーム・設定・次へ など） */
  tap(): void {
    if (!gate('tap', 60)) return;
    if (sample('cross', semis(2), 0.6)) return;
    tone(700, 0.04, 'triangle', 0.04, 0, 640, 2600);
  },
  /** 数を 入れた（ぽちゃん。大きい 数ほど 低い 水音） */
  drop(v = 1): void {
    if (!gate('drop', 25)) return;
    if (sample('cross', semis(((v - 1) % 6) * 1.5))) {
      buzz(6);
      return;
    }
    const f = 760 * Math.pow(2, -(v % 12) / 18);
    tone(f, 0.12, 'sine', 0.085, 0, f * 0.55, 2600);
    tone(f * 1.5, 0.06, 'sine', 0.04, 0.03, f, 3000);
    buzz(6);
  },
  /** 消した / メモ */
  erase(): void {
    if (!gate('erase', 30)) return;
    if (sample('cross', semis(-3), 0.8)) return;
    tone(420, 0.07, 'sine', 0.045, 0, 300, 2400);
  },
  note(): void {
    if (!gate('note', 30)) return;
    if (sample('cross', semis(-5), 0.9)) return;
    tone(980, 0.04, 'triangle', 0.03, 0, 900, 3000);
  },
  /** 矛盾が ふえた */
  wrong(): void {
    if (!gate('wrong', 250)) return;
    if (sample('conflict')) {
      buzz(14);
      return;
    }
    tone(170, 0.1, 'square', 0.025, 0, 120, 700);
    buzz(14);
  },
  /** もどす / やり直し（ひくい 水音。録音を さげて 鳴らす） */
  back(): void {
    if (!gate('back', 30)) return;
    if (sample('cross', semis(-6), 0.9)) return;
    tone(330, 0.07, 'sine', 0.06, 0, 220, 2400);
  },
  /** ヒント（やわらかい 2 音のベル。ひびきは みじかく） */
  hint(): void {
    if (!gate('hint', 120)) return;
    tone(880, 0.14, 'sine', 0.09, 0, 0, 3000);
    tone(1318.5, 0.22, 'sine', 0.08, 0.1, 0, 3000);
    buzz(10);
  },
  /** 水が 流れる（つぎつぎ 高く） */
  flow(k = 0): void {
    if (!gate('flow', 40)) return;
    const f = 440 * Math.pow(2, (k % 10) / 12);
    tone(f, 0.16, 'sine', 0.05, 0, f * 1.25, 2400);
  },
  /** できあがり */
  clear(): void {
    if (sample('win')) {
      buzz([30, 40, 60]);
      return;
    }
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => {
      const f = 523.25 * Math.pow(2, s / 12);
      tone(f, 0.5, 'triangle', 0.075, 0.05 + i * 0.09, 0, 3400);
      tone(f * 2, 0.3, 'sine', 0.025, 0.07 + i * 0.09);
    });
    buzz([30, 40, 60]);
  },
};
