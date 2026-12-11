import type { RadioStation, RadioStateSnapshot } from './types';

const RADIO_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
];

const RADIO_PREF_KEY = 'island_life_radio_prefs_v1';

interface RawRadioBrowserStation {
  stationuuid: string;
  name: string;
  url_resolved?: string;
  url?: string;
  favicon?: string;
  tags?: string;
  country?: string;
  language?: string;
  bitrate?: number;
  codec?: string;
  lastcheckok?: number;
}

// Curated verified real-world HTTPS Tamil & Coastal stations as instant starter presets while Radio Browser fetches full live list
const CURATED_TAMIL_PRESETS: RadioStation[] = [
  {
    id: 'preset_hello_fm_tamil',
    name: 'Hello FM 106.4 Chennai',
    url: 'https://strw3.openstream.co/1487',
    tags: 'tamil, chennai, hits, kollywood',
    country: 'India',
    language: 'tamil',
    bitrate: 128,
  },
  {
    id: 'preset_ilayaraja_tamil',
    name: 'Ilayaraja Radio Tamil',
    url: 'https://stream.zeno.fm/v5935609198uv',
    tags: 'tamil, ilayaraja, melody, classics',
    country: 'India',
    language: 'tamil',
    bitrate: 128,
  },
  {
    id: 'preset_arr_tamil',
    name: 'A.R. Rahman Tamil Hits',
    url: 'https://stream.zeno.fm/8k524599198uv',
    tags: 'tamil, ar rahman, melody, hits',
    country: 'India',
    language: 'tamil',
    bitrate: 128,
  },
  {
    id: 'preset_radio_city_tamil',
    name: 'Radio City Tamil',
    url: 'https://prclive4.listenon.in/Tamil',
    tags: 'tamil, kollywood, film songs',
    country: 'India',
    language: 'tamil',
    bitrate: 128,
  },
  {
    id: 'preset_lankasri_tamil',
    name: 'Lankasri FM Tamil',
    url: 'https://stream.lankasri.fm/lankasri',
    tags: 'tamil, hits, entertainment',
    country: 'Sri Lanka',
    language: 'tamil',
    bitrate: 128,
  },
  {
    id: 'preset_tamil_melody',
    name: 'Tamil Melody FM',
    url: 'https://stream.zeno.fm/4977723778uv',
    tags: 'tamil, melody, romantic, peaceful',
    country: 'India',
    language: 'tamil',
    bitrate: 128,
  },
];

export interface PatioRadioPlayer {
  getSnapshot: () => RadioStateSnapshot;
  loadStations: (query?: string, language?: string) => Promise<void>;
  playStation: (station: RadioStation) => void;
  togglePlay: () => void;
  nextStation: () => void;
  prevStation: () => void;
  setVolume: (vol: number) => void;
  setMuted: (muted: boolean) => void;
  updateSpatialDistance: (distMeters: number) => void;
  dispose: () => void;
}

export function createPatioRadioPlayer(
  onChange: (snapshot: RadioStateSnapshot) => void,
): PatioRadioPlayer {
  const audioEl = new Audio();
  audioEl.preload = 'none';
  audioEl.crossOrigin = 'anonymous';

  let stations: RadioStation[] = [...CURATED_TAMIL_PRESETS];
  let currentStation: RadioStation | null = stations[0];
  let isPlaying = false;
  let isLoadingStream = false;
  let isFetchingList = false;
  let errorText: string | null = null;
  let userVolume = 0.72;
  let spatialFactor = 1.0;
  let muted = false;
  let activeCategory = 'tamil';
  let consecutiveFailures = 0;

  // Restore saved volume if present
  try {
    const raw = window.localStorage.getItem(RADIO_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { volume?: number };
      if (typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1) {
        userVolume = parsed.volume;
      }
    }
  } catch {
    // ignore storage errors
  }

  const syncAudioVolume = () => {
    const eff = muted ? 0 : Math.max(0, Math.min(1, userVolume * spatialFactor));
    audioEl.volume = eff;
  };

  const getSnapshot = (): RadioStateSnapshot => ({
    isPlaying,
    isLoadingStream,
    isFetchingList,
    currentStation,
    stations,
    volume: userVolume,
    activeCategory,
    error: errorText,
  });

  const emit = () => {
    onChange(getSnapshot());
  };

  audioEl.addEventListener('playing', () => {
    isPlaying = true;
    isLoadingStream = false;
    errorText = null;
    consecutiveFailures = 0;
    syncAudioVolume();
    emit();
  });

  audioEl.addEventListener('waiting', () => {
    if (isPlaying) {
      isLoadingStream = true;
      emit();
    }
  });

  audioEl.addEventListener('pause', () => {
    if (!isLoadingStream) {
      isPlaying = false;
      emit();
    }
  });

  audioEl.addEventListener('error', () => {
    if (!isPlaying && !isLoadingStream) return;
    isLoadingStream = false;
    consecutiveFailures++;
    // Automatically skip to next live Tamil stream if a station is temporarily offline (up to 3 hops)
    if (consecutiveFailures <= 3 && stations.length > 1) {
      errorText = 'Station busy — tuning next Tamil channel...';
      emit();
      nextStation();
    } else {
      isPlaying = false;
      errorText = 'Stream unavailable — pick another live station below.';
      emit();
    }
  });

  const normalizeStations = (rawList: RawRadioBrowserStation[]): RadioStation[] => {
    const seen = new Set<string>();
    const out: RadioStation[] = [];
    for (const s of rawList) {
      const streamUrl = (s.url_resolved || s.url || '').trim();
      const name = (s.name || '').trim().replace(/\s+/g, ' ');
      if (!name || !streamUrl.startsWith('https://')) continue;
      // Skip playlist files that HTMLAudioElement cannot decode directly
      if (/\.(m3u8?|pls|asx)(\?|$)/i.test(streamUrl)) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: s.stationuuid || `rb_${out.length}`,
        name,
        url: streamUrl,
        tags: (s.tags || '').slice(0, 60),
        country: s.country || '',
        language: s.language || 'tamil',
        bitrate: s.bitrate || 0,
      });
    }
    return out;
  };

  const fetchFromMirrors = async (path: string): Promise<RawRadioBrowserStation[] | null> => {
    for (const base of RADIO_MIRRORS) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 6500);
        const res = await fetch(`${base}${path}`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        window.clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as RawRadioBrowserStation[];
          if (Array.isArray(data) && data.length > 0) return data;
        }
      } catch {
        // try next Radio Browser mirror
      }
    }
    return null;
  };

  const loadStations = async (query = '', category = 'tamil') => {
    activeCategory = category;
    isFetchingList = true;
    errorText = null;
    emit();

    const q = query.trim();
    let path = '';
    if (q) {
      path = `/json/stations/search?name=${encodeURIComponent(q)}&order=clickcount&reverse=true&limit=35&hidebroken=true`;
    } else if (category === 'tamil_melody') {
      path = '/json/stations/search?language=tamil&tag=melody&order=clickcount&reverse=true&limit=30&hidebroken=true';
    } else if (category === 'tamil_classics') {
      path = '/json/stations/search?name=ilayaraja&order=clickcount&reverse=true&limit=25&hidebroken=true';
    } else if (category === 'world_chill') {
      path = '/json/stations/search?tag=tropical&order=clickcount&reverse=true&limit=30&hidebroken=true';
    } else {
      // Default: Most popular live Tamil radio stations worldwide!
      path = '/json/stations/search?language=tamil&order=clickcount&reverse=true&limit=40&hidebroken=true';
    }

    const raw = await fetchFromMirrors(path);
    isFetchingList = false;

    if (raw) {
      const liveList = normalizeStations(raw);
      if (liveList.length > 0) {
        stations = liveList;
        if (!currentStation || !isPlaying) {
          currentStation = stations[0];
        }
        emit();
        return;
      }
    }

    // If search returned empty, try tag search for Tamil music or fall back cleanly
    if (q) {
      const tagRaw = await fetchFromMirrors(
        `/json/stations/search?tag=${encodeURIComponent(q)}&order=clickcount&reverse=true&limit=30&hidebroken=true`,
      );
      if (tagRaw) {
        const list = normalizeStations(tagRaw);
        if (list.length > 0) {
          stations = list;
          emit();
          return;
        }
      }
      errorText = `No live HTTPS streams found for "${q}". Try "Tamil", "Rahman", or "Melody".`;
    } else if (category.startsWith('tamil')) {
      stations = [...CURATED_TAMIL_PRESETS];
    }
    emit();
  };

  const playStation = (station: RadioStation) => {
    currentStation = station;
    isLoadingStream = true;
    isPlaying = true;
    errorText = null;
    syncAudioVolume();
    audioEl.src = station.url;
    audioEl.load();
    const p = audioEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        isLoadingStream = false;
        errorText = 'Tap Play again or select another live Tamil channel.';
        isPlaying = false;
        emit();
      });
    }
    emit();
  };

  const togglePlay = () => {
    if (isPlaying || isLoadingStream) {
      isPlaying = false;
      isLoadingStream = false;
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
      emit();
    } else {
      const target = currentStation || stations[0];
      if (target) {
        consecutiveFailures = 0;
        playStation(target);
      }
    }
  };

  const nextStation = () => {
    if (stations.length === 0) return;
    const idx = currentStation ? stations.findIndex((s) => s.id === currentStation!.id) : -1;
    const next = stations[(idx + 1) % stations.length];
    playStation(next);
  };

  const prevStation = () => {
    if (stations.length === 0) return;
    const idx = currentStation ? stations.findIndex((s) => s.id === currentStation!.id) : 0;
    const prev = stations[(idx - 1 + stations.length) % stations.length];
    playStation(prev);
  };

  const setVolume = (vol: number) => {
    userVolume = Math.max(0, Math.min(1, vol));
    syncAudioVolume();
    try {
      window.localStorage.setItem(RADIO_PREF_KEY, JSON.stringify({ volume: userVolume }));
    } catch {
      // ignore
    }
    emit();
  };

  const setMuted = (m: boolean) => {
    muted = m;
    syncAudioVolume();
  };

  const updateSpatialDistance = (distMeters: number) => {
    // Full warm volume on patio & inside house (<= 11m), gently fades across beach & trails, quiet far up the mountain (> 52m)
    const factor =
      distMeters <= 11 ? 1.0 : Math.max(0.14, 1.0 - ((distMeters - 11) / 42) * 0.86);
    if (Math.abs(factor - spatialFactor) > 0.02) {
      spatialFactor = factor;
      syncAudioVolume();
    }
  };

  return {
    getSnapshot,
    loadStations,
    playStation,
    togglePlay,
    nextStation,
    prevStation,
    setVolume,
    setMuted,
    updateSpatialDistance,
    dispose: () => {
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
    },
  };
}
