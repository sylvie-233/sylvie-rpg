import type { BgmDefinition } from './types';

export function midiToFrequency(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

export const BGM_DEFS: Record<string, BgmDefinition> = {
  title: {
    id: 'title',
    bpm: 92,
    tracks: [
      {
        wave: 'square',
        volume: 0.035,
        notes: [
          72, null, 76, null, 79, null, 76, null,
          74, null, 77, null, 81, null, 77, null,
          72, null, 76, null, 79, null, 84, null,
          81, null, 79, null, 76, null, 72, null,
        ],
      },
      {
        wave: 'triangle',
        volume: 0.05,
        notes: [48, null, null, null, 55, null, null, null, 53, null, null, null, 48, null, null, null],
      },
      {
        wave: 'sine',
        volume: 0.025,
        notes: [60, null, 64, null, 67, null, 64, null, 62, null, 65, null, 69, null, 65, null],
      },
    ],
  },
  field: {
    id: 'field',
    bpm: 120,
    tracks: [
      {
        wave: 'square',
        volume: 0.03,
        notes: [
          72, 76, 79, 76, 74, 77, 81, 77,
          76, 79, 83, 79, 74, 77, 81, 77,
          72, 76, 79, 76, 71, 74, 78, 74,
          69, 72, 76, 72, 71, 74, 79, 74,
        ],
      },
      {
        wave: 'triangle',
        volume: 0.05,
        notes: [48, null, 55, null, 53, null, 60, null, 48, null, 55, null, 53, null, 60, null],
      },
    ],
  },
  battle: {
    id: 'battle',
    bpm: 150,
    tracks: [
      {
        wave: 'square',
        volume: 0.03,
        notes: [
          57, 60, 64, 60, 57, 60, 64, 67,
          56, 59, 63, 59, 56, 59, 63, 66,
          57, 60, 64, 60, 57, 60, 64, 67,
          55, 58, 62, 58, 55, 58, 62, 65,
        ],
      },
      {
        wave: 'sawtooth',
        volume: 0.025,
        notes: [45, null, 45, null, 52, null, 45, null, 44, null, 44, null, 51, null, 44, null],
      },
    ],
  },
  boss: {
    id: 'boss',
    bpm: 160,
    tracks: [
      {
        wave: 'sawtooth',
        volume: 0.03,
        notes: [45, 45, 48, 45, 43, 43, 46, 43, 41, 41, 44, 41, 40, 40, 43, 40],
      },
      {
        wave: 'square',
        volume: 0.025,
        notes: [57, null, 56, null, 55, null, 54, null, 53, null, 52, null, 51, null, 50, null],
      },
    ],
  },
  gameover: {
    id: 'gameover',
    bpm: 80,
    tracks: [
      {
        wave: 'triangle',
        volume: 0.045,
        notes: [72, null, 69, null, 65, null, 60, null, 57, null, 53, null, 48, null, null, null],
      },
    ],
  },
  ending: {
    id: 'ending',
    bpm: 96,
    tracks: [
      {
        wave: 'sine',
        volume: 0.035,
        notes: [
          72, 76, 79, 84, 83, 79, 76, 72,
          74, 77, 81, 86, 84, 81, 77, 74,
        ],
      },
      {
        wave: 'triangle',
        volume: 0.04,
        notes: [48, null, 55, null, 53, null, 60, null, 50, null, 57, null, 55, null, 62, null],
      },
    ],
  },
};

/** 用 WebAudio 现场合成循环 BGM，不依赖音频文件 */
export class SynthMusicPlayer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private def: BgmDefinition | null = null;
  private gain: GainNode | null = null;
  private nextStepTime = 0;
  private step = 0;

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
  ) {}

  get playing(): boolean {
    return this.def !== null;
  }

  get currentId(): string | null {
    return this.def?.id ?? null;
  }

  start(def: BgmDefinition): void {
    this.stop(0);
    this.def = def;
    this.step = 0;
    this.nextStepTime = this.context.currentTime + 0.08;
    const gain = this.context.createGain();
    gain.gain.value = 1;
    gain.connect(this.destination);
    this.gain = gain;
    this.timer = setInterval(() => this.tick(), 50);
  }

  stop(fadeMs = 300): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const gain = this.gain;
    this.gain = null;
    this.def = null;
    if (!gain) {
      return;
    }
    if (fadeMs <= 0) {
      gain.disconnect();
      return;
    }
    const now = this.context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeMs / 1000);
    setTimeout(() => gain.disconnect(), fadeMs + 100);
  }

  private tick(): void {
    const def = this.def;
    const gain = this.gain;
    if (!def || !gain) {
      return;
    }
    const horizon = this.context.currentTime + 0.2;
    while (this.nextStepTime < horizon) {
      this.scheduleStep(def, gain, this.step, this.nextStepTime);
      this.step += 1;
      this.nextStepTime += 60 / def.bpm / 2;
    }
  }

  private scheduleStep(
    def: BgmDefinition,
    destination: AudioNode,
    step: number,
    time: number,
  ): void {
    const duration = (60 / def.bpm / 2) * 0.9;
    for (const track of def.tracks) {
      if (track.notes.length === 0) {
        continue;
      }
      const note = track.notes[step % track.notes.length];
      if (note === null || note === undefined) {
        continue;
      }
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = track.wave;
      oscillator.frequency.setValueAtTime(midiToFrequency(note), time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(track.volume, time + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      oscillator.connect(gain);
      gain.connect(destination);
      oscillator.start(time);
      oscillator.stop(time + duration + 0.02);
    }
  }
}
