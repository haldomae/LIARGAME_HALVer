// 効果音（参加者画面）。初期状態はミュート。参加者が［音声］ボタンで有効にしたときだけ鳴らす
//
// ■ 音源の差し替え方
//   1. 音声ファイルを public/sounds/ に置く（例：public/sounds/reveal.mp3）
//   2. 下の SOUND_SOURCES の該当する行にパスを書く（例：reveal: "/sounds/reveal.mp3"）
//   null の間は、ブラウザで合成した仮の音を鳴らす。ファイルを読み込めなかったときも仮の音になる
import { useCallback, useState } from "react";
import { load, save } from "../lib/storage";

export type SoundName =
  /** 画面（ゲーム）が切り替わった */
  | "transition"
  /** 投票が始まった */
  | "voteOpen"
  /** 投票を送った */
  | "submit"
  /** 結果が発表された */
  | "reveal"
  /** 密輸成功などの告知 */
  | "alert";

export const SOUND_SOURCES: Record<SoundName, string | null> = {
  transition: null,
  voteOpen: null,
  submit: null,
  reveal: null,
  alert: null,
};

/** 仮の合成音：[周波数(Hz), 開始(秒), 長さ(秒)] の並び */
const SYNTH: Record<SoundName, [number, number, number][]> = {
  transition: [
    [392, 0, 0.5],
    [587, 0.12, 0.6],
  ],
  voteOpen: [
    [523, 0, 0.18],
    [784, 0.14, 0.4],
  ],
  submit: [[880, 0, 0.12]],
  reveal: [
    [392, 0, 0.35],
    [494, 0.16, 0.35],
    [659, 0.32, 0.8],
  ],
  alert: [
    [330, 0, 0.16],
    [330, 0.22, 0.16],
    [494, 0.44, 0.5],
  ],
};

const STORAGE_KEY = "liargame.sound";
const VOLUME = 0.18;

let enabled = load(STORAGE_KEY) === "on";
let ctx: AudioContext | null = null;
const buffers = new Map<SoundName, AudioBuffer | "failed">();

function audio(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function playSynth(ac: AudioContext, name: SoundName): void {
  const now = ac.currentTime;
  for (const [freq, start, len] of SYNTH[name]) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, now + start);
    gain.gain.linearRampToValueAtTime(VOLUME, now + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + len);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + start);
    osc.stop(now + start + len + 0.05);
  }
}

async function playFile(ac: AudioContext, name: SoundName, src: string): Promise<void> {
  let buf = buffers.get(name);
  if (!buf) {
    try {
      const res = await fetch(src);
      buf = await ac.decodeAudioData(await res.arrayBuffer());
    } catch {
      buf = "failed";
    }
    buffers.set(name, buf);
  }
  if (buf === "failed") return playSynth(ac, name);
  const node = ac.createBufferSource();
  const gain = ac.createGain();
  gain.gain.value = VOLUME * 4;
  node.buffer = buf;
  node.connect(gain).connect(ac.destination);
  node.start();
}

/** 効果音を鳴らす（ミュート中は何もしない） */
export function playSound(name: SoundName): void {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  const src = SOUND_SOURCES[name];
  if (src) void playFile(ac, name, src);
  else playSynth(ac, name);
}

/** 音声のオン・オフ。ブラウザの制限で、音はボタンを押したときに初めて鳴らせるようになる */
export function useSoundSetting(): [boolean, () => void] {
  const [on, setOn] = useState(enabled);
  const toggle = useCallback(() => {
    enabled = !enabled;
    save(STORAGE_KEY, enabled ? "on" : null);
    setOn(enabled);
    if (enabled) playSound("submit");
  }, []);
  return [on, toggle];
}
