import type { SfxDefinition } from './types';

interface ToneOptions {
  freq: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  slideTo?: number;
  delay?: number;
}

function tone(
  context: AudioContext,
  destination: AudioNode,
  time: number,
  options: ToneOptions,
): void {
  const start = time + (options.delay ?? 0);
  const duration = Math.max(0.02, options.duration);
  const volume = options.volume ?? 0.12;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = options.type ?? 'square';
  oscillator.frequency.setValueAtTime(Math.max(20, options.freq), start);
  if (options.slideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(20, options.slideTo),
      start + duration,
    );
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function noise(
  context: AudioContext,
  destination: AudioNode,
  time: number,
  duration: number,
  volume: number,
  highpass = false,
): void {
  const length = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  const gain = context.createGain();
  gain.gain.setValueAtTime(volume, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  const filter = context.createBiquadFilter();
  filter.type = highpass ? 'highpass' : 'lowpass';
  filter.frequency.value = highpass ? 1400 : 500;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(time);
  source.stop(time + duration + 0.02);
}

/** 无音频文件依赖的程序化音效库 */
export const SFX_DEFS: Record<string, SfxDefinition> = {
  cursor: (context, destination, time) => {
    tone(context, destination, time, { freq: 880, duration: 0.04, volume: 0.05 });
  },
  confirm: (context, destination, time) => {
    tone(context, destination, time, { freq: 660, duration: 0.05, volume: 0.07 });
    tone(context, destination, time, { freq: 990, duration: 0.07, volume: 0.07, delay: 0.05 });
  },
  cancel: (context, destination, time) => {
    tone(context, destination, time, {
      freq: 520,
      duration: 0.1,
      volume: 0.06,
      slideTo: 260,
    });
  },
  menu: (context, destination, time) => {
    tone(context, destination, time, {
      freq: 440,
      duration: 0.08,
      type: 'triangle',
      volume: 0.07,
      slideTo: 660,
    });
  },
  item: (context, destination, time) => {
    tone(context, destination, time, { freq: 880, duration: 0.05, type: 'sine', volume: 0.07 });
    tone(context, destination, time, {
      freq: 1320,
      duration: 0.08,
      type: 'sine',
      volume: 0.06,
      delay: 0.04,
    });
  },
  coin: (context, destination, time) => {
    tone(context, destination, time, { freq: 1320, duration: 0.04, volume: 0.05 });
    tone(context, destination, time, { freq: 1760, duration: 0.08, volume: 0.05, delay: 0.04 });
  },
  hit: (context, destination, time) => {
    noise(context, destination, time, 0.08, 0.08);
    tone(context, destination, time, { freq: 180, duration: 0.07, type: 'sawtooth', volume: 0.08 });
  },
  crit: (context, destination, time) => {
    noise(context, destination, time, 0.12, 0.11);
    tone(context, destination, time, { freq: 240, duration: 0.12, type: 'sawtooth', volume: 0.1, slideTo: 90 });
  },
  miss: (context, destination, time) => {
    noise(context, destination, time, 0.06, 0.04, true);
  },
  heal: (context, destination, time) => {
    tone(context, destination, time, {
      freq: 660,
      duration: 0.2,
      type: 'sine',
      volume: 0.07,
      slideTo: 990,
    });
  },
  poison: (context, destination, time) => {
    tone(context, destination, time, { freq: 120, duration: 0.18, type: 'sawtooth', volume: 0.05 });
  },
  guard: (context, destination, time) => {
    tone(context, destination, time, { freq: 330, duration: 0.12, type: 'square', volume: 0.05 });
  },
  defeat: (context, destination, time) => {
    tone(context, destination, time, {
      freq: 300,
      duration: 0.3,
      type: 'square',
      volume: 0.08,
      slideTo: 110,
    });
  },
  levelup: (context, destination, time) => {
    [660, 880, 1100].forEach((freq, index) => {
      tone(context, destination, time, {
        freq,
        duration: 0.12,
        type: 'triangle',
        volume: 0.08,
        delay: index * 0.08,
      });
    });
  },
  save: (context, destination, time) => {
    [880, 1320].forEach((freq, index) => {
      tone(context, destination, time, {
        freq,
        duration: 0.12,
        type: 'sine',
        volume: 0.07,
        delay: index * 0.09,
      });
    });
  },
  door: (context, destination, time) => {
    noise(context, destination, time, 0.16, 0.06);
    tone(context, destination, time, { freq: 120, duration: 0.12, type: 'sine', volume: 0.06 });
  },
  victory: (context, destination, time) => {
    [523, 659, 784, 1047].forEach((freq, index) => {
      tone(context, destination, time, {
        freq,
        duration: 0.2,
        type: 'square',
        volume: 0.07,
        delay: index * 0.12,
      });
    });
  },
  flee: (context, destination, time) => {
    noise(context, destination, time, 0.2, 0.05, true);
  },
  start: (context, destination, time) => {
    [440, 660].forEach((freq, index) => {
      tone(context, destination, time, {
        freq,
        duration: 0.15,
        type: 'triangle',
        volume: 0.07,
        delay: index * 0.1,
      });
    });
  },
};
