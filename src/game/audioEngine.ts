import type { SurfaceType, TimePeriod } from './types';
import type { DogVocalType } from './wildlifeDetection';

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

export interface IslandAudioEngine {
  unlock: () => void;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
  updateListener: (
    pos: WorldPoint,
    forward: WorldPoint,
    up?: WorldPoint,
  ) => void;
  updateAmbience: (params: {
    dt: number;
    distToOcean: number;
    windStrength: number;
    rainIntensity: number;
    nearestFireDist: number;
    isCookingNearFire: boolean;
    period: TimePeriod;
    paused: boolean;
    isIndoors?: boolean;
    doorOpen?: boolean;
    shipwreckDist?: number;
    shipwreckPos?: WorldPoint;
    isInsideShipwreck?: boolean;
    islandId?: 'home' | 'rainforest' | 'grassland' | 'ocean';
    waterfallDist?: number;
    boatSpeed?: number;
    ebikeSpeed?: number;
  }) => void;
  playFootstep: (surface: SurfaceType, isWetSand?: boolean) => void;
  playDogFootstep: (dist: number) => void;
  playDogBark: (dist: number) => void;
  playDogVocalisation: (
    type: DogVocalType,
    worldPos: WorldPoint,
    dist: number,
    isOutdoors?: boolean,
  ) => void;
  playChopWood: () => void;
  playStoneClink: () => void;
  playSparkFire: () => void;
  playFishingCast: () => void;
  playWaterSplash: (heavy?: boolean, worldPos?: WorldPoint) => void;
  playFishBite: (worldPos?: WorldPoint) => void;
  playReelClick: () => void;
  playLineTensionCreak: (tension: number) => void;
  playFishStruggleSplash: (worldPos?: WorldPoint) => void;
  playFishReleaseSplash: (worldPos?: WorldPoint) => void;
  playLineSnap: () => void;
  playCatchChime: () => void;
  playEatCrunch: () => void;
  playDoorToggle: () => void;
  playPickup: () => void;
  playBallContact: () => void;
  playBallBounce: (impactSpeed: number, surface: SurfaceType) => void;
  playBallRoll: (speed: number, surface: SurfaceType) => void;
  playHarvest: () => void;
  playChickenCluck: (distance: number, isRooster?: boolean) => void;
  playGoatBleat: (distance: number) => void;
  playMonkeyCall: (distance: number) => void;
  playLemurCall: (distance: number) => void;
  playHippoGrunt: (distance: number) => void;
  playTigerGrowl: (distance: number) => void;
  playZebraSnort: (distance: number) => void;
  playThunder: () => void;
  dispose: () => void;
}

export function createIslandAudioEngine(): IslandAudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let outdoorFilter: BiquadFilterNode | null = null;
  let oceanGain: GainNode | null = null;
  let windGain: GainNode | null = null;
  let rainGain: GainNode | null = null;
  let roofRainGain: GainNode | null = null;
  let fireGain: GainNode | null = null;
  let sizzleGain: GainNode | null = null;
  let wreckWindGain: GainNode | null = null;
  let waterfallGain: GainNode | null = null;
  let motorWakeGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  let muted = false;
  let initialized = false;
  let ambienceTime = 0;
  let birdTimer = 3.5;
  let cricketTimer = 1.2;
  let crackleTimer = 0.2;
  let wreckCreakTimer = 2.4;
  let wreckDripTimer = 1.8;
  let wreckLapTimer = 1.4;
  let playerIsIndoors = false;

  const initContext = () => {
    if (initialized) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      let b0 = 0,
        b1 = 0,
        b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.05) * 1.4));
      }

      outdoorFilter = ctx.createBiquadFilter();
      outdoorFilter.type = 'lowpass';
      outdoorFilter.frequency.value = 18000;
      outdoorFilter.Q.value = 0.6;
      outdoorFilter.connect(masterGain);

      const makeLoopChannel = (
        filterType: BiquadFilterType,
        freq: number,
        q = 0.8,
        outdoorBus = true,
      ) => {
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
        gain.connect(outdoorBus ? outdoorFilter! : masterGain!);
        src.start();
        return gain;
      };

      oceanGain = makeLoopChannel('lowpass', 380, 0.7, true);
      windGain = makeLoopChannel('bandpass', 520, 1.3, true);
      rainGain = makeLoopChannel('highpass', 1800, 0.6, true);
      // Warm wooden-roof rain patter heard softly inside the cabin & under the shed
      roofRainGain = makeLoopChannel('bandpass', 720, 0.95, false);
      fireGain = makeLoopChannel('bandpass', 950, 0.9, false);
      sizzleGain = makeLoopChannel('highpass', 3600, 0.7, false);
      // Hollow wind whistling gently through broken shipwreck ribs
      wreckWindGain = makeLoopChannel('bandpass', 340, 3.6, false);
      // Rainforest waterfall cascade & electric boat wake water rush
      waterfallGain = makeLoopChannel('bandpass', 1150, 0.75, true);
      motorWakeGain = makeLoopChannel('bandpass', 640, 1.1, false);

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

  const updateListener: IslandAudioEngine['updateListener'] = (pos, forward, up = { x: 0, y: 1, z: 0 }) => {
    if (!ctx || !initialized) return;
    const listener = ctx.listener;
    const now = ctx.currentTime;
    try {
      if (listener.positionX) {
        listener.positionX.setValueAtTime(pos.x, now);
        listener.positionY.setValueAtTime(pos.y, now);
        listener.positionZ.setValueAtTime(pos.z, now);
        listener.forwardX.setValueAtTime(forward.x, now);
        listener.forwardY.setValueAtTime(forward.y, now);
        listener.forwardZ.setValueAtTime(forward.z, now);
        listener.upX.setValueAtTime(up.x, now);
        listener.upY.setValueAtTime(up.y, now);
        listener.upZ.setValueAtTime(up.z, now);
      } else {
        listener.setPosition(pos.x, pos.y, pos.z);
        listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    } catch {
      // Ignore browser listener API quirks
    }
  };

  const createSpatialSink = (
    worldPos?: WorldPoint,
    refDist = 2.4,
    maxDist = 38,
    useOutdoorFilter = false,
  ): AudioNode | null => {
    if (!ctx || !masterGain) return null;
    const dest = useOutdoorFilter && outdoorFilter ? outdoorFilter : masterGain;
    if (!worldPos) return dest;

    try {
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = refDist;
      panner.maxDistance = maxDist;
      panner.rolloffFactor = 1.15;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(worldPos.x, ctx.currentTime);
        panner.positionY.setValueAtTime(worldPos.y, ctx.currentTime);
        panner.positionZ.setValueAtTime(worldPos.z, ctx.currentTime);
      } else {
        panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
      }
      panner.connect(dest);
      return panner;
    } catch {
      return dest;
    }
  };

  const playBurstNoise = (
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    volume: number,
    q = 1.0,
    sink?: AudioNode | null,
    delaySec = 0,
  ) => {
    if (!ctx || !masterGain || !noiseBuffer || muted) return;
    const startAt = ctx.currentTime + delaySec;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, startAt);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), startAt + Math.min(0.02, duration * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    src.connect(f);
    f.connect(g);
    g.connect(sink ?? masterGain);
    src.start(startAt, Math.random() * 1.8);
    src.stop(startAt + duration + 0.03);
  };

  const playTone = (
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    type: OscillatorType = 'sine',
    sink?: AudioNode | null,
    delaySec = 0,
    filterFreq?: number,
  ) => {
    if (!ctx || !masterGain || muted) return;
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startAt);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startAt + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), startAt + Math.min(0.016, duration * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    if (filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(filterFreq, startAt);
      f.Q.value = 1.6;
      osc.connect(f);
      f.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(sink ?? masterGain);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.03);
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
    isIndoors = false,
    doorOpen = false,
    shipwreckDist = 999,
    shipwreckPos,
    isInsideShipwreck = false,
    islandId = 'home',
    waterfallDist = 999,
    boatSpeed = 0,
    ebikeSpeed = 0,
  }) => {
    playerIsIndoors = isIndoors;
    if (!ctx || !initialized || muted) return;
    const now = ctx.currentTime;
    if (paused) {
      oceanGain?.gain.setTargetAtTime(0, now, 0.1);
      windGain?.gain.setTargetAtTime(0, now, 0.1);
      rainGain?.gain.setTargetAtTime(0, now, 0.1);
      roofRainGain?.gain.setTargetAtTime(0, now, 0.1);
      fireGain?.gain.setTargetAtTime(0, now, 0.1);
      sizzleGain?.gain.setTargetAtTime(0, now, 0.1);
      wreckWindGain?.gain.setTargetAtTime(0, now, 0.1);
      waterfallGain?.gain.setTargetAtTime(0, now, 0.1);
      motorWakeGain?.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    ambienceTime += dt;
    // Acoustic cabin enclosure muffling: wooden walls softly muffle ocean/wind/rain when inside
    const indoorAtten = isIndoors ? (doorOpen ? 0.62 : 0.34) : 1.0;
    const targetCutoff = isIndoors ? (doorOpen ? 2600 : 920) : 18000;
    outdoorFilter?.frequency.setTargetAtTime(targetCutoff, now, 0.18);

    // Rolling ocean surf swell
    const waveLfo = 0.65 + Math.sin(ambienceTime * 0.72) * 0.35;
    const oceanProx = Math.max(0.18, 1 - Math.min(1, distToOcean / 52));
    oceanGain?.gain.setTargetAtTime(0.24 * oceanProx * waveLfo * indoorAtten, now, 0.18);

    // Wind breeze through palm fronds (stronger open breeze on Grassland savannah!)
    const windGust = 0.8 + Math.sin(ambienceTime * 0.45 + 1.2) * 0.2;
    const biomeWindMul = islandId === 'grassland' ? 1.45 : islandId === 'ocean' ? 1.3 : 1.0;
    windGain?.gain.setTargetAtTime(0.048 * windStrength * windGust * biomeWindMul * indoorAtten, now, 0.25);

    // Rainforest waterfall rushing cascade
    const wfProx = waterfallDist < 42 ? Math.pow(1 - waterfallDist / 42, 1.5) : 0;
    waterfallGain?.gain.setTargetAtTime(wfProx * 0.22 * indoorAtten, now, 0.22);

    // Electric boat hull wake water rush & quiet e-bike drivetrain whir
    const boatNorm = Math.min(1, Math.abs(boatSpeed) / 15);
    const bikeNorm = Math.min(1, Math.abs(ebikeSpeed) / 11);
    motorWakeGain?.gain.setTargetAtTime(boatNorm * 0.18 + bikeNorm * 0.045, now, 0.14);

    // Tropical rain patter + dedicated cozy roof-rain patter when sheltered inside cabin
    const rainOutdoor = isIndoors ? (doorOpen ? 0.52 : 0.28) : 1.0;
    rainGain?.gain.setTargetAtTime(rainIntensity * 0.16 * rainOutdoor, now, 0.25);
    roofRainGain?.gain.setTargetAtTime(
      isIndoors && rainIntensity > 0.05 ? rainIntensity * 0.11 : 0,
      now,
      0.25,
    );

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

    // Positional Shipwreck Atmosphere (creaking timber, hollow wind, waves lapping hull, interior drips!)
    const wreckProx = shipwreckDist < 26 ? Math.pow(1 - shipwreckDist / 26, 1.55) : 0;
    wreckWindGain?.gain.setTargetAtTime(
      wreckProx * (0.045 + windStrength * 0.055) * (isInsideShipwreck ? 1.45 : 0.85),
      now,
      0.25,
    );
    if (wreckProx > 0.06 && shipwreckPos) {
      wreckCreakTimer -= dt;
      if (wreckCreakTimer <= 0) {
        wreckCreakTimer = 2.8 + Math.random() * 4.2;
        const sink = createSpatialSink(shipwreckPos, 3.5, 28, false);
        const f0 = 115 + Math.random() * 55;
        playTone(f0, f0 * (0.72 + Math.random() * 0.45), 0.55 + Math.random() * 0.45, 0.065 * wreckProx, 'sawtooth', sink, 0, 290);
        playBurstNoise(0.28, 'bandpass', 420 + Math.random() * 180, 0.04 * wreckProx, 4.5, sink, 0.06);
      }

      wreckLapTimer -= dt;
      if (wreckLapTimer <= 0) {
        wreckLapTimer = 1.6 + Math.random() * 2.4;
        const sink = createSpatialSink(shipwreckPos, 3.0, 24, false);
        playBurstNoise(0.45, 'bandpass', 680 + Math.random() * 260, 0.07 * wreckProx, 1.4, sink, 0);
      }

      if (isInsideShipwreck || shipwreckDist < 12) {
        wreckDripTimer -= dt;
        if (wreckDripTimer <= 0) {
          wreckDripTimer = 1.4 + Math.random() * 2.8;
          const sink = createSpatialSink(shipwreckPos, 2.0, 14, false);
          const fDrip = 1050 + Math.random() * 620;
          playTone(fDrip, fDrip * 1.48, 0.055, 0.045 * wreckProx, 'sine', sink, 0);
        }
      }
    }

    // Morning & Afternoon tropical birdsong
    if ((period === 'Morning' || period === 'Afternoon') && rainIntensity < 0.4) {
      birdTimer -= dt;
      if (birdTimer <= 0) {
        birdTimer = (period === 'Morning' ? 3.0 : 6.0) + Math.random() * 5.0;
        const baseF = 1850 + Math.random() * 900;
        playTone(baseF, baseF * 1.28, 0.11, 0.032 * indoorAtten, 'sine');
        window.setTimeout(() => {
          playTone(baseF * 1.22, baseF * 0.94, 0.14, 0.028 * indoorAtten, 'sine');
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
            playTone(4200, 4050, 0.045, 0.014 * indoorAtten, 'triangle');
          }, c * 68);
        }
      }
    }
  };

  const playFootstep = (surface: SurfaceType, isWetSand = false) => {
    const pitchVar = 0.92 + Math.random() * 0.16;
    if (surface === 'wood') {
      playTone(135 * pitchVar, 68 * pitchVar, 0.08, 0.13, 'triangle');
      playBurstNoise(0.05, 'lowpass', 520 * pitchVar, 0.08);
    } else if (surface === 'beach') {
      if (isWetSand) {
        playBurstNoise(0.12, 'bandpass', 1020 * pitchVar, 0.105, 1.15);
        playTone(190 * pitchVar, 115 * pitchVar, 0.055, 0.035, 'sine');
      } else {
        playBurstNoise(0.11, 'bandpass', 1480 * pitchVar, 0.09, 0.9);
      }
    } else if (surface === 'ocean' || surface === 'freshwater') {
      playBurstNoise(0.17, 'bandpass', 1080 * pitchVar, 0.15, 0.7);
      playTone(280 * pitchVar, 145 * pitchVar, 0.08, 0.05, 'sine');
    } else {
      playBurstNoise(0.08, 'lowpass', 720 * pitchVar, 0.08);
    }
  };

  const playDogFootstep = (dist: number) => {
    if (dist > 14) return;
    const atten = Math.max(0, 1 - dist / 14);
    playBurstNoise(0.045, 'bandpass', 950 + Math.random() * 240, 0.045 * atten);
  };

  /**
   * Synthesizes a single organic canine bark syllable with formant-shaped glottal sweep & breath noise.
   */
  const scheduleBarkSyllable = (
    sink: AudioNode | null,
    delaySec: number,
    fStart: number,
    fEnd: number,
    dur: number,
    vol: number,
    formantHz: number,
  ) => {
    // Primary vocal fold formant body
    playTone(fStart, fEnd, dur, vol, 'sawtooth', sink, delaySec, formantHz);
    // Warm chest sub-harmonic
    playTone(fStart * 0.52, fEnd * 0.5, dur * 0.9, vol * 0.58, 'triangle', sink, delaySec);
    // Airy snout burst
    playBurstNoise(dur * 0.72, 'bandpass', formantHz * 1.15, vol * 0.55, 1.8, sink, delaySec);
  };

  const playDogVocalisation: IslandAudioEngine['playDogVocalisation'] = (
    type,
    worldPos,
    dist,
    isOutdoors = true,
  ) => {
    if (!ctx || !initialized || muted || dist > 42) return;
    const pitchVar = 0.92 + Math.random() * 0.16;
    // Apply subtle indoor muffling when dog is outside and player is inside the cabin
    const muffle = isOutdoors && playerIsIndoors;
    const sink = createSpatialSink(worldPos, 3.2, 42, muffle);
    const baseGain = Math.max(0.12, 1 - dist / 42);

    switch (type) {
      case 'acknowledge': {
        // Warm 1-2 short responsive "arf! arf!"
        scheduleBarkSyllable(sink, 0, 360 * pitchVar, 225 * pitchVar, 0.12, 0.18 * baseGain, 760 * pitchVar);
        if (Math.random() > 0.3) {
          scheduleBarkSyllable(sink, 0.18 + Math.random() * 0.05, 410 * pitchVar, 255 * pitchVar, 0.11, 0.15 * baseGain, 840 * pitchVar);
        }
        break;
      }
      case 'happy': {
        // Bright playful rising greeting bark
        scheduleBarkSyllable(sink, 0, 395 * pitchVar, 285 * pitchVar, 0.11, 0.17 * baseGain, 880 * pitchVar);
        scheduleBarkSyllable(sink, 0.16, 465 * pitchVar, 310 * pitchVar, 0.13, 0.16 * baseGain, 960 * pitchVar);
        break;
      }
      case 'curious_crab': {
        // Short inquisitive mid-high "ruff?" followed by light sniff
        scheduleBarkSyllable(sink, 0, 440 * pitchVar, 330 * pitchVar, 0.095, 0.14 * baseGain, 920 * pitchVar);
        playBurstNoise(0.075, 'bandpass', 1850 * pitchVar, 0.055 * baseGain, 2.2, sink, 0.16);
        break;
      }
      case 'warning_crocodile': {
        // Urgent repeated deep sharp warning barks + protective low growl!
        scheduleBarkSyllable(sink, 0, 290 * pitchVar, 165 * pitchVar, 0.13, 0.24 * baseGain, 610 * pitchVar);
        scheduleBarkSyllable(sink, 0.19, 315 * pitchVar, 170 * pitchVar, 0.14, 0.23 * baseGain, 630 * pitchVar);
        scheduleBarkSyllable(sink, 0.39, 280 * pitchVar, 155 * pitchVar, 0.15, 0.22 * baseGain, 580 * pitchVar);
        // Low chest growl rumble underneath
        playTone(118 * pitchVar, 96 * pitchVar, 0.42, 0.11 * baseGain, 'sawtooth', sink, 0.56, 260);
        break;
      }
      case 'excited_dolphin': {
        // Bouncy bright playful ocean-watching double yip!
        scheduleBarkSyllable(sink, 0, 470 * pitchVar, 320 * pitchVar, 0.1, 0.17 * baseGain, 1020 * pitchVar);
        scheduleBarkSyllable(sink, 0.15, 530 * pitchVar, 345 * pitchVar, 0.12, 0.16 * baseGain, 1080 * pitchVar);
        break;
      }
      case 'alert_sound': {
        // Single attentive mid-register bark
        scheduleBarkSyllable(sink, 0, 340 * pitchVar, 200 * pitchVar, 0.13, 0.17 * baseGain, 740 * pitchVar);
        break;
      }
      case 'startled': {
        // Quick surprised high yip
        scheduleBarkSyllable(sink, 0, 560 * pitchVar, 380 * pitchVar, 0.085, 0.15 * baseGain, 1140 * pitchVar);
        break;
      }
      case 'growl': {
        playTone(124 * pitchVar, 98 * pitchVar, 0.48, 0.12 * baseGain, 'sawtooth', sink, 0, 270);
        playBurstNoise(0.42, 'lowpass', 360, 0.055 * baseGain, 1.2, sink, 0);
        break;
      }
      case 'whine': {
        playTone(640 * pitchVar, 460 * pitchVar, 0.34, 0.075 * baseGain, 'sine', sink, 0);
        break;
      }
      case 'sniff': {
        playBurstNoise(0.065, 'bandpass', 2100 * pitchVar, 0.055 * baseGain, 2.4, sink, 0);
        playBurstNoise(0.06, 'bandpass', 2350 * pitchVar, 0.05 * baseGain, 2.4, sink, 0.11);
        break;
      }
      case 'pant': {
        playBurstNoise(0.08, 'bandpass', 1450 * pitchVar, 0.032 * baseGain, 1.6, sink, 0);
        playBurstNoise(0.08, 'bandpass', 1280 * pitchVar, 0.028 * baseGain, 1.6, sink, 0.16);
        break;
      }
    }
  };

  const playDogBark = (dist: number) => {
    if (dist > 34) return;
    const atten = Math.max(0.1, 1 - dist / 34);
    const pitch = 0.94 + Math.random() * 0.12;
    scheduleBarkSyllable(null, 0, 355 * pitch, 210 * pitch, 0.13, 0.16 * atten, 780 * pitch);
    scheduleBarkSyllable(null, 0.18, 405 * pitch, 235 * pitch, 0.11, 0.13 * atten, 840 * pitch);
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
    playBurstNoise(0.26, 'bandpass', 1320, 0.14, 1.9);
    playTone(580, 215, 0.24, 0.06, 'sine');
    // Subtle braided line zing off the spool
    playTone(2200, 1450, 0.18, 0.025, 'triangle', null, 0.05);
  };

  const playWaterSplash = (heavy = false, worldPos?: WorldPoint) => {
    const sink = worldPos ? createSpatialSink(worldPos, 4.0, 58, true) : null;
    playBurstNoise(heavy ? 0.34 : 0.2, 'bandpass', heavy ? 780 : 1200, heavy ? 0.24 : 0.14, 0.8, sink);
    playTone(heavy ? 240 : 380, 95, heavy ? 0.18 : 0.1, heavy ? 0.16 : 0.09, 'sine', sink);
  };

  const playFishBite = (worldPos?: WorldPoint) => {
    const sink = worldPos ? createSpatialSink(worldPos, 4.0, 58, true) : null;
    // Noticeable bobber plunge & water tug
    playBurstNoise(0.28, 'bandpass', 920, 0.22, 0.9, sink);
    playTone(320, 118, 0.15, 0.14, 'sine', sink);
    // Warm crisp harmonic alert chime so the player knows immediately
    playTone(740, 880, 0.14, 0.08, 'sine', null, 0.04);
    playTone(1110, 1180, 0.16, 0.055, 'triangle', null, 0.12);
  };

  const playReelClick = () => {
    playTone(1680 + Math.random() * 210, 920, 0.022, 0.05, 'square');
  };

  const playLineTensionCreak = (tension: number) => {
    const t = Math.max(0, Math.min(1, tension));
    const freq = 420 + t * 540;
    playTone(freq, freq * 1.12, 0.075, 0.028 + t * 0.04, 'sawtooth', null, 0, 1200);
  };

  const playFishStruggleSplash = (worldPos?: WorldPoint) => {
    const sink = worldPos ? createSpatialSink(worldPos, 4.0, 58, true) : null;
    playBurstNoise(0.26, 'bandpass', 980 + Math.random() * 260, 0.19, 0.85, sink);
    playTone(260, 110, 0.12, 0.1, 'sine', sink);
  };

  const playFishReleaseSplash = (worldPos?: WorldPoint) => {
    const sink = worldPos ? createSpatialSink(worldPos, 4.0, 58, true) : null;
    playBurstNoise(0.22, 'bandpass', 1150, 0.15, 0.9, sink);
    playTone(410, 180, 0.14, 0.09, 'sine', sink);
    playTone(587.33, 659.25, 0.22, 0.06, 'sine', null, 0.12);
  };

  const playLineSnap = () => {
    playTone(1450, 280, 0.11, 0.14, 'sawtooth');
    playBurstNoise(0.08, 'highpass', 2100, 0.13, 1.5);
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

  const playBallContact = () => {
    // Soft hollow stitched-leather fabric pat when picking up or cradling the volleyball
    playTone(165, 118, 0.085, 0.09, 'sine');
    playBurstNoise(0.06, 'bandpass', 620, 0.06, 1.4);
  };

  const playBallBounce = (impactSpeed: number, surface: SurfaceType) => {
    const norm = Math.min(1, Math.max(0.15, (impactSpeed - 0.5) / 6.5));
    const baseFreq = surface === 'wood' ? 185 : surface === 'beach' ? 128 : 152;
    playTone(baseFreq, baseFreq * 0.62, 0.11, 0.16 * norm, 'sine');
    playBurstNoise(0.055, 'bandpass', surface === 'wood' ? 920 : 520, 0.075 * norm, 1.3);
  };

  const playBallRoll = (speed: number, surface: SurfaceType) => {
    const norm = Math.min(1, speed / 3.8);
    const freq = surface === 'wood' ? 320 : 680;
    playBurstNoise(0.12, 'bandpass', freq, 0.032 * norm, 1.6);
  };

  const playHarvest = () => {
    playBurstNoise(0.11, 'bandpass', 2100, 0.10, 1.2);
    playTone(390, 580, 0.11, 0.085, 'sine');
  };

  const playChickenCluck = (distance: number, isRooster = false) => {
    const atten = Math.max(0.06, Math.min(1, 1 - distance / 26));
    if (isRooster) {
      playTone(620, 960, 0.18, 0.09 * atten, 'triangle');
      window.setTimeout(() => playTone(980, 760, 0.34, 0.10 * atten, 'sawtooth'), 170);
    } else {
      playTone(540, 390, 0.065, 0.08 * atten, 'triangle');
      window.setTimeout(() => playTone(580, 420, 0.06, 0.07 * atten, 'triangle'), 90);
    }
  };

  const playGoatBleat = (distance: number) => {
    const atten = Math.max(0.06, Math.min(1, 1 - distance / 28));
    // Warm soft vibrato goat bleat
    playTone(255, 295, 0.16, 0.095 * atten, 'sawtooth');
    window.setTimeout(() => playTone(285, 225, 0.24, 0.09 * atten, 'triangle'), 110);
  };

  const playMonkeyCall = (distance: number) => {
    const atten = Math.max(0.05, Math.min(1, 1 - distance / 34));
    playTone(760, 1180, 0.09, 0.09 * atten, 'triangle');
    window.setTimeout(() => playTone(1120, 680, 0.11, 0.08 * atten, 'triangle'), 105);
    window.setTimeout(() => playTone(840, 1260, 0.08, 0.075 * atten, 'sine'), 220);
  };

  const playLemurCall = (distance: number) => {
    const atten = Math.max(0.05, Math.min(1, 1 - distance / 34));
    playTone(980, 740, 0.16, 0.075 * atten, 'sine');
    window.setTimeout(() => playTone(790, 620, 0.22, 0.065 * atten, 'sine'), 175);
  };

  const playHippoGrunt = (distance: number) => {
    const atten = Math.max(0.08, Math.min(1, 1 - distance / 42));
    playTone(92, 58, 0.32, 0.18 * atten, 'sawtooth', null, 0, 220);
    window.setTimeout(() => playTone(84, 52, 0.28, 0.15 * atten, 'sawtooth', null, 0, 190), 280);
    playBurstNoise(0.32, 'lowpass', 240, 0.12 * atten, 1.2);
  };

  const playTigerGrowl = (distance: number) => {
    const atten = Math.max(0.08, Math.min(1, 1 - distance / 36));
    playTone(118, 66, 0.55, 0.17 * atten, 'sawtooth', null, 0, 260);
    playBurstNoise(0.5, 'bandpass', 220, 0.11 * atten, 1.6);
  };

  const playZebraSnort = (distance: number) => {
    const atten = Math.max(0.06, Math.min(1, 1 - distance / 34));
    playTone(460, 720, 0.12, 0.085 * atten, 'sawtooth', null, 0, 920);
    playBurstNoise(0.16, 'bandpass', 1100, 0.08 * atten, 1.4);
  };

  const playThunder = () => {
    playBurstNoise(2.4, 'lowpass', 155, 0.38, 0.7);
    playTone(68, 32, 1.8, 0.22, 'sawtooth');
  };

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    updateListener,
    updateAmbience,
    playFootstep,
    playDogFootstep,
    playDogBark,
    playDogVocalisation,
    playChopWood,
    playStoneClink,
    playSparkFire,
    playFishingCast,
    playWaterSplash,
    playFishBite,
    playReelClick,
    playLineTensionCreak,
    playFishStruggleSplash,
    playFishReleaseSplash,
    playLineSnap,
    playCatchChime,
    playEatCrunch,
    playDoorToggle,
    playPickup,
    playBallContact,
    playBallBounce,
    playBallRoll,
    playHarvest,
    playChickenCluck,
    playGoatBleat,
    playMonkeyCall,
    playLemurCall,
    playHippoGrunt,
    playTigerGrowl,
    playZebraSnort,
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
