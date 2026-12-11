import type { SurfaceType, TimePeriod } from './types';

export interface IslandAudioEngine {
  unlock: () => void;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
  updateAmbience: (params: {
    dt: number;
    distToOcean: number;
    windStrength: number;
    rainIntensity: number;
    nearestFireDist: number;
    isCookingNearFire: boolean;
    period: TimePeriod;
    paused: boolean;
  }) => void;
  playFootstep: (surface: SurfaceType) => void;
  playDogFootstep: (dist: number) => void;
  playDogBark: (dist: number) => void;
  playChopWood: () => void;
  playStoneClink: () => void;
  playSparkFire: () => void;
  playFishingCast: () => void;
  playWaterSplash: (heavy?: boolean) => void;
  playReelClick: () => void;
  playCatchChime: () => void;
  playEatCrunch: () => void;
  playDoorToggle: () => void;
  playPickup: () => void;
  playThunder: () => void;
  dispose: () => void;
}

export function createIslandAudioEngine(): IslandAudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let oceanGain: GainNode | null = null;
  let windGain: GainNode | null = null;
  let rainGain: GainNode | null = null;
  let fireGain: GainNode | null = null;
  let sizzleGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  let muted = false;
  let initialized = false;
  let ambienceTime = 0;
  let birdTimer = 3.5;
  let cricketTimer = 1.2;
  let crackleTimer = 0.2;

  const initContext = () => {
    if (initialized) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.72;
      masterGain.connect(ctx.destination);

      // Generate 3-second seamless pink/brownish noise buffer
      const sr = ctx.sampleRate;
      const len = sr * 3;
      noiseBuffer = ctx.createBuffer(1, len, sr);
      const data = noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.05) * 1.4));
      }

      const makeLoopChannel = (filterType: BiquadFilterType, freq: number, q = 0.8) => {
        const src = ctx!.createBufferSource();
        src.buffer = noiseBuffer!;
        src.loop = true;
        const filter = ctx!.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.value = freq;
        filter.Q.value = q;
        const gain = ctx!.createGain();
        gain.gain.value = 0;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain!);
        src.start();
        return gain;
      };

      oceanGain = makeLoopChannel('lowpass', 380, 0.7);
      windGain = makeLoopChannel('bandpass', 520, 1.3);
      rainGain = makeLoopChannel('highpass', 1800, 0.6);
      fireGain = makeLoopChannel('bandpass', 950, 0.9);
      sizzleGain = makeLoopChannel('highpass', 3600, 0.7);

      initialized = true;
    } catch {
      // Headless or restricted audio context fallback
    }
  };

  const unlock = () => {
    if (!initialized) initContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  };

  const setMuted = (m: boolean) => {
    muted = m;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, ctx.currentTime, 0.06);
    }
  };

  const playBurstNoise = (
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    volume: number,
    q = 1.0,
  ) => {
    if (!ctx || !masterGain || !noiseBuffer || muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(f);
    f.connect(g);
    g.connect(masterGain);
    src.start(now, Math.random() * 1.8);
    src.stop(now + duration + 0.02);
  };

  const playTone = (
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    type: OscillatorType = 'sine',
  ) => {
    if (!ctx || !masterGain || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  };

  const updateAmbience: IslandAudioEngine['updateAmbience'] = ({
    dt,
    distToOcean,
    windStrength,
    rainIntensity,
    nearestFireDist,
    isCookingNearFire,
    period,
    paused,
  }) => {
    if (!ctx || !initialized || muted) return;
    const now = ctx.currentTime;
    if (paused) {
      oceanGain?.gain.setTargetAtTime(0, now, 0.1);
      windGain?.gain.setTargetAtTime(0, now, 0.1);
      rainGain?.gain.setTargetAtTime(0, now, 0.1);
      fireGain?.gain.setTargetAtTime(0, now, 0.1);
      sizzleGain?.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    ambienceTime += dt;
    // Rolling ocean surf swell
    const waveLfo = 0.65 + Math.sin(ambienceTime * 0.72) * 0.35;
    const oceanProx = Math.max(0.18, 1 - Math.min(1, distToOcean / 52));
    oceanGain?.gain.setTargetAtTime(0.24 * oceanProx * waveLfo, now, 0.18);

    // Wind breeze through palm fronds
    const windGust = 0.8 + Math.sin(ambienceTime * 0.45 + 1.2) * 0.2;
    windGain?.gain.setTargetAtTime(0.045 * windStrength * windGust, now, 0.25);

    // Tropical rain patter
    rainGain?.gain.setTargetAtTime(rainIntensity * 0.16, now, 0.25);

    // Positional campfire crackle
    const fireProx = nearestFireDist < 16 ? Math.pow(1 - nearestFireDist / 16, 1.8) : 0;
    fireGain?.gain.setTargetAtTime(fireProx * 0.12, now, 0.12);
    sizzleGain?.gain.setTargetAtTime(isCookingNearFire ? fireProx * 0.14 : 0, now, 0.12);

    if (fireProx > 0.08) {
      crackleTimer -= dt;
      if (crackleTimer <= 0) {
        crackleTimer = 0.09 + Math.random() * 0.28;
        playBurstNoise(0.04, 'bandpass', 2200 + Math.random() * 2400, fireProx * 0.16, 3.0);
      }
    }

    // Morning & Afternoon tropical birdsong
    if ((period === 'Morning' || period === 'Afternoon') && rainIntensity < 0.4) {
      birdTimer -= dt;
      if (birdTimer <= 0) {
        birdTimer = (period === 'Morning' ? 3.0 : 6.0) + Math.random() * 5.0;
        const baseF = 1850 + Math.random() * 900;
        playTone(baseF, baseF * 1.28, 0.11, 0.032, 'sine');
        window.setTimeout(() => {
          playTone(baseF * 1.22, baseF * 0.94, 0.14, 0.028, 'sine');
        }, 125);
      }
    }

    // Night crickets
    if (period === 'Night' && rainIntensity < 0.4) {
      cricketTimer -= dt;
      if (cricketTimer <= 0) {
        cricketTimer = 1.1 + Math.random() * 2.2;
        for (let c = 0; c < 3; c++) {
          window.setTimeout(() => {
            playTone(4200, 4050, 0.045, 0.014, 'triangle');
          }, c * 68);
        }
      }
    }
  };

  const playFootstep = (surface: SurfaceType) => {
    const pitchVar = 0.92 + Math.random() * 0.16;
    if (surface === 'wood') {
      playTone(135 * pitchVar, 68 * pitchVar, 0.08, 0.13, 'triangle');
      playBurstNoise(0.05, 'lowpass', 520 * pitchVar, 0.08);
    } else if (surface === 'beach') {
      playBurstNoise(0.11, 'bandpass', 1450 * pitchVar, 0.09, 0.9);
    } else if (surface === 'ocean' || surface === 'freshwater') {
      playBurstNoise(0.16, 'bandpass', 1100 * pitchVar, 0.14, 0.7);
    } else {
      playBurstNoise(0.08, 'lowpass', 720 * pitchVar, 0.08);
    }
  };

  const playDogFootstep = (dist: number) => {
    if (dist > 14) return;
    const atten = Math.max(0, 1 - dist / 14);
    playBurstNoise(0.045, 'bandpass', 950 + Math.random() * 240, 0.045 * atten);
  };

  const playDogBark = (dist: number) => {
    if (dist > 30) return;
    const atten = Math.max(0.1, 1 - dist / 30);
    const pitch = 0.94 + Math.random() * 0.12;
    playTone(340 * pitch, 195 * pitch, 0.14, 0.16 * atten, 'sawtooth');
    playBurstNoise(0.09, 'bandpass', 780 * pitch, 0.11 * atten, 1.5);
    window.setTimeout(() => {
      playTone(390 * pitch, 215 * pitch, 0.12, 0.13 * atten, 'sawtooth');
    }, 175);
  };

  const playChopWood = () => {
    playTone(165, 58, 0.11, 0.24, 'triangle');
    playBurstNoise(0.09, 'bandpass', 880, 0.22, 1.2);
  };

  const playStoneClink = () => {
    playTone(1120 + Math.random() * 180, 740, 0.07, 0.14, 'triangle');
    playBurstNoise(0.04, 'highpass', 2400, 0.09);
  };

  const playSparkFire = () => {
    playBurstNoise(0.14, 'highpass', 3200, 0.18, 1.5);
    playTone(2600, 1400, 0.06, 0.09, 'sawtooth');
  };

  const playFishingCast = () => {
    playBurstNoise(0.24, 'bandpass', 1200, 0.14, 1.8);
    playTone(540, 210, 0.22, 0.06, 'sine');
  };

  const playWaterSplash = (heavy = false) => {
    playBurstNoise(heavy ? 0.34 : 0.2, 'bandpass', heavy ? 780 : 1200, heavy ? 0.24 : 0.14, 0.8);
    playTone(heavy ? 240 : 380, 95, heavy ? 0.18 : 0.1, heavy ? 0.16 : 0.09, 'sine');
  };

  const playReelClick = () => {
    playTone(1650 + Math.random() * 200, 900, 0.025, 0.055, 'square');
  };

  const playCatchChime = () => {
    playTone(523.25, 523.25, 0.22, 0.12, 'sine');
    window.setTimeout(() => playTone(659.25, 659.25, 0.25, 0.12, 'sine'), 110);
    window.setTimeout(() => playTone(783.99, 783.99, 0.36, 0.14, 'sine'), 220);
  };

  const playEatCrunch = () => {
    playBurstNoise(0.09, 'bandpass', 1650, 0.14, 1.4);
    window.setTimeout(() => playBurstNoise(0.08, 'bandpass', 1850, 0.12, 1.4), 160);
  };

  const playDoorToggle = () => {
    playTone(190, 130, 0.22, 0.11, 'triangle');
    playBurstNoise(0.12, 'lowpass', 480, 0.07);
  };

  const playPickup = () => {
    playTone(440, 620, 0.09, 0.09, 'sine');
  };

  const playThunder = () => {
    playBurstNoise(2.4, 'lowpass', 155, 0.38, 0.7);
    playTone(68, 32, 1.8, 0.22, 'sawtooth');
  };

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    updateAmbience,
    playFootstep,
    playDogFootstep,
    playDogBark,
    playChopWood,
    playStoneClink,
    playSparkFire,
    playFishingCast,
    playWaterSplash,
    playReelClick,
    playCatchChime,
    playEatCrunch,
    playDoorToggle,
    playPickup,
    playThunder,
    dispose: () => {
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
      initialized = false;
    },
  };
}
