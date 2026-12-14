import * as THREE from 'three';
import { getWeatherProfile } from './gameLogic';
import {
  BATHYMETRY_CENTER_Z,
  BATHYMETRY_MAX_H,
  BATHYMETRY_MIN_H,
  BATHYMETRY_WORLD_SPAN,
  buildBathymetryDataTexture,
} from './oceanMath';
import { isPointUnderRainShelter, type RainShelterVolume } from './rainShelter';
import { groundHeightAt, HOUSE_CENTER } from './terrainMath';
import type { WeatherType } from './types';

export interface AtmosphereController {
  oceanMesh: THREE.Mesh;
  skyMesh: THREE.Mesh;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  bathymetryTexture: THREE.DataTexture;
  update: (params: {
    time: number;
    dt: number;
    timeOfDay: number;
    weather: WeatherType;
    cameraPos: THREE.Vector3;
    shelters?: readonly RainShelterVolume[];
    onThunder?: () => void;
  }) => {
    sunElevation: number;
    windStrength: number;
    lightningFlash: number;
    cloudShadowFactor: number;
    rainWetness: number;
  };
  dispose: () => void;
}

const _sunDir = new THREE.Vector3();
const _skyTop = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _sunColor = new THREE.Color();
const _fogColor = new THREE.Color();
const _waterDeep = new THREE.Color();
const _waterMid = new THREE.Color();
const _waterShallow = new THREE.Color();
const _dayTop = new THREE.Color();
const _stormTop = new THREE.Color();
const _dayHoriz = new THREE.Color();
const _stormHoriz = new THREE.Color();
const _sunsetWarm = new THREE.Color(0xf28749);
const _sunSunset = new THREE.Color(0xff7b34);
const _lightningSky = new THREE.Color(0xdbeafe);
const _lightningHoriz = new THREE.Color(0xeef6ff);
const _dummy = new THREE.Object3D();

export function createAtmosphereAndOcean(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): AtmosphereController {
  // 1. Directional Sun / Moon Key Light (crisp soft shadow frustum around island)
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
  sunLight.position.set(45, 55, 35);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 210;
    const d = 76;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.00045;
    sunLight.shadow.normalBias = 0.022;
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Cool sky / warm coastal sand Hemisphere fill light (warm-cool contrast)
  const hemiLight = new THREE.HemisphereLight(0x8bc8f0, 0x6b5c47, 0.88);
  scene.add(hemiLight);

  // Horizon-matched exponential fog tuned for three-island ocean visibility
  const fog = new THREE.FogExp2(0x9ed3e8, 0.0011);
  scene.fog = fog;
  scene.background = new THREE.Color(0x9ed3e8);

  // 2. Sky Dome Shader (Continuous 24-hour gradient + multi-layer tropical clouds + sun/moon + golden scattering)
  const skyGeo = new THREE.SphereGeometry(1850, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x2876b5) },
      uHorizonColor: { value: new THREE.Color(0x9ed3e8) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() },
      uSunColor: { value: new THREE.Color(0xfff2cc) },
      uCloudCover: { value: 0.15 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uCloudCover;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += noise(p) * a;
          p = p * 2.08 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, 0.0, 1.0);
        float grad = pow(elev, 0.56);
        vec3 col = mix(uHorizonColor, uTopColor, grad);

        vec3 sunDirN = normalize(uSunDir);
        float sunDot = dot(dir, sunDirN);

        // Warm atmospheric horizon Mie scattering near sunrise/sunset
        float lowSun = smoothstep(0.45, -0.05, sunDirN.y) * smoothstep(-0.22, 0.02, sunDirN.y);
        float horizBand = pow(1.0 - elev, 4.0);
        float sunSide = pow(max(sunDot, 0.0), 3.0);
        col += uSunColor * horizBand * (0.14 + 0.34 * sunSide) * lowSun * (1.0 - uCloudCover * 0.5);

        // Layered cumulus tropical clouds with sunlit silver-gold rims
        if (dir.y > 0.025) {
          vec2 cloudUv = dir.xz / (dir.y + 0.24) * 1.35 + vec2(uTime * 0.0085, uTime * 0.0032);
          float c = fbm(cloudUv);
          float cloudMask = smoothstep(0.64 - uCloudCover * 0.34, 0.90 - uCloudCover * 0.20, c);
          cloudMask *= smoothstep(0.025, 0.24, dir.y);
          vec3 cloudLit = mix(uHorizonColor * 1.06, vec3(0.99, 0.97, 0.94), 0.58 - uCloudCover * 0.32);
          vec3 cloudShadow = mix(uTopColor * 0.52, uHorizonColor * 0.65, 0.55);
          float cloudShade = smoothstep(0.45, 0.85, c);
          vec3 cloudCol = mix(cloudShadow, cloudLit, cloudShade);
          cloudCol += uSunColor * pow(max(sunDot, 0.0), 6.0) * 0.38 * (1.0 - uCloudCover * 0.45);
          col = mix(col, cloudCol, cloudMask * (0.48 + uCloudCover * 0.42));
        }

        // Sun glow & crisp disc
        float sunGlow = pow(max(sunDot, 0.0), 10.0) * 0.44;
        float sunDisc = smoothstep(0.9982, 0.9994, sunDot);
        col += uSunColor * (sunGlow * (1.0 - uCloudCover * 0.55) + sunDisc * 1.45 * (1.0 - uCloudCover * 0.6));

        // Moon disc opposite sun at night
        vec3 moonDir = normalize(-sunDirN);
        float moonDot = dot(dir, moonDir);
        if (moonDir.y > -0.05) {
          float moonDisc = smoothstep(0.9988, 0.9995, moonDot);
          float moonHalo = pow(max(moonDot, 0.0), 28.0) * 0.18;
          col += vec3(0.76, 0.85, 0.98) * (moonDisc * 0.98 + moonHalo) * (1.0 - uCloudCover * 0.7);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // 3. Night Starfield
  const starCount = 680;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.12 + Math.random() * 0.88);
    const r = 1650;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xf4f7ff,
    size: 3.4,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  scene.add(starPoints);

  // 4. Bathymetry DataTexture (true 3-island seabed height & slope at every world coordinate!)
  const bathymetryTexture = buildBathymetryDataTexture(512);

  // 5. Realistic Multi-Directional Gerstner Tropical Ocean Shader spanning all 3 islands + horizon
  const oceanSegs = 200;
  const planeOceanGeo = new THREE.PlaneGeometry(2.0, 2.0, oceanSegs, oceanSegs);
  planeOceanGeo.rotateX(-Math.PI / 2);
  const oPos = planeOceanGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < oPos.count; i++) {
    const ux = oPos.getX(i); // -1..1
    const uz = oPos.getZ(i); // -1..1
    // Dense Gerstner swell resolution across the entire 3-island archipelago (0..520m), smoothly stretching to 1500m horizon
    const sx = Math.sign(ux) * (Math.abs(ux) * 540.0 + Math.pow(Math.abs(ux), 3.0) * 960.0);
    const sz =
      BATHYMETRY_CENTER_Z +
      Math.sign(uz) * (Math.abs(uz) * 540.0 + Math.pow(Math.abs(uz), 3.0) * 960.0);
    oPos.setXYZ(i, sx, 0, sz);
  }
  planeOceanGeo.computeBoundingSphere();

  const oceanMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.4 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() },
      uSunColor: { value: new THREE.Color(0xfff0cc) },
      uDeepColor: { value: new THREE.Color(0x062d47) },
      uMidColor: { value: new THREE.Color(0x0c6b7c) },
      uShallowColor: { value: new THREE.Color(0x28b7b4) },
      uSkyTopColor: { value: new THREE.Color(0x2271b3) },
      uHorizonColor: { value: new THREE.Color(0x9ed3e8) },
      uFogDensity: { value: 0.0026 },
      uBathymetryTex: { value: bathymetryTexture },
      uBathySpan: { value: BATHYMETRY_WORLD_SPAN },
      uBathyCenterZ: { value: BATHYMETRY_CENTER_Z },
      uBathyMinH: { value: BATHYMETRY_MIN_H },
      uBathyMaxH: { value: BATHYMETRY_MAX_H },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWind;
      uniform sampler2D uBathymetryTex;
      uniform float uBathySpan;
      uniform float uBathyCenterZ;
      uniform float uBathyMinH;
      uniform float uBathyMaxH;

      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying float vWaveH;
      varying float vCrest;

      float sampleSeabed(vec2 worldXZ) {
        vec2 rel = vec2(worldXZ.x, worldXZ.y - uBathyCenterZ);
        vec2 uv = rel / uBathySpan + 0.5;
        vec2 clamped = clamp(uv, 0.002, 0.998);
        float raw = texture2D(uBathymetryTex, clamped).r;
        float h = mix(uBathyMinH, uBathyMaxH, raw);
        // Outside bathymetry grid -> deep open ocean
        float outside = step(0.5, max(abs(rel.x), abs(rel.y)) / (uBathySpan * 0.5));
        return mix(h, -4.4, outside);
      }

      void addGerstner(
        vec2 dir, float wavelength, float amp, float steepness, float speed,
        vec2 p, float scale,
        inout vec3 disp, inout vec3 tangent, inout vec3 binormal
      ) {
        float k = 6.2831853 / wavelength;
        float a = amp * scale;
        float q = min(0.62, steepness * (0.75 + uWind * 0.35));
        float phase = k * dot(dir, p) + uTime * speed;
        float c = cos(phase);
        float s = sin(phase);

        disp.x += q * a * dir.x * c;
        disp.y += a * s;
        disp.z += q * a * dir.y * c;

        float wa = k * a;
        float qwa = q * wa;
        tangent += vec3(-qwa * dir.x * dir.x * s, wa * dir.x * c, -qwa * dir.x * dir.y * s);
        binormal += vec3(-qwa * dir.x * dir.y * s, wa * dir.y * c, -qwa * dir.y * dir.y * s);
      }

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float seabedY = sampleSeabed(wp.xz);
        float waterDepth = max(0.0, -seabedY);

        // Smoothly damp Gerstner displacement as water shallows onto the beach
        float windScale = 0.65 + clamp(uWind, 0.0, 1.6) * 0.72;
        float depthAtten = smoothstep(0.05, 3.2, waterDepth);
        float distFade = 1.0 - smoothstep(640.0, 1250.0, length(wp.xz - vec2(0.0, uBathyCenterZ)));
        float scale = windScale * depthAtten * (0.28 + 0.72 * distFade);

        vec3 disp = vec3(0.0);
        vec3 tangent = vec3(1.0, 0.0, 0.0);
        vec3 binormal = vec3(0.0, 0.0, 1.0);

        addGerstner(vec2( 0.78, -0.625), 26.0, 0.19, 0.34, 1.15, wp.xz, scale, disp, tangent, binormal);
        addGerstner(vec2(-0.44, -0.898), 17.5, 0.13, 0.30, 1.38, wp.xz, scale, disp, tangent, binormal);
        addGerstner(vec2( 0.94,  0.341), 11.2, 0.085, 0.26, 1.62, wp.xz, scale, disp, tangent, binormal);
        addGerstner(vec2(-0.86,  0.510),  7.4, 0.052, 0.22, 1.95, wp.xz, scale, disp, tangent, binormal);
        addGerstner(vec2( 0.21, -0.978),  4.8, 0.032, 0.18, 2.28, wp.xz, scale, disp, tangent, binormal);

        // Subtle organic shoreline swash rise right along the wet beach edge
        float angle = atan(wp.z, wp.x);
        float irreg = sin(angle * 4.0 + wp.x * 0.055) * 0.55 + cos(angle * 7.0 - wp.z * 0.048) * 0.35;
        float swashWave = sin(uTime * 1.12 + irreg * 1.45) * 0.72 + sin(uTime * 0.67 - irreg * 1.1 + 1.4) * 0.28;
        float shoreZone = smoothstep(2.4, 0.0, waterDepth) * smoothstep(-0.48, 0.02, -seabedY);
        disp.y += (swashWave * 0.065 + 0.045) * shoreZone * (0.85 + uWind * 0.35);

        wp.xyz += disp;
        vWorldPos = wp.xyz;
        vWaveNormal = normalize(cross(binormal, tangent));
        vWaveH = disp.y;
        vCrest = clamp((disp.y / max(0.08, 0.34 * windScale) + 0.15) * depthAtten, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWind;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyTopColor;
      uniform vec3 uHorizonColor;
      uniform float uFogDensity;
      uniform sampler2D uBathymetryTex;
      uniform float uBathySpan;
      uniform float uBathyCenterZ;
      uniform float uBathyMinH;
      uniform float uBathyMaxH;

      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying float vWaveH;
      varying float vCrest;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          s += vnoise(p) * a;
          p = p * 2.13 + vec2(7.3, 11.9);
          a *= 0.5;
        }
        return s;
      }

      float sampleSeabedFrag(vec2 worldXZ) {
        vec2 rel = vec2(worldXZ.x, worldXZ.y - uBathyCenterZ);
        vec2 uv = rel / uBathySpan + 0.5;
        float outside = step(0.5, max(abs(rel.x), abs(rel.y)) / (uBathySpan * 0.5));
        float raw = texture2D(uBathymetryTex, clamp(uv, 0.002, 0.998)).r;
        return mix(mix(uBathyMinH, uBathyMaxH, raw), -4.5, outside);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float seabedY = sampleSeabedFrag(p);

        // Organic swash wave line pulsing gently up & down the real beach contour
        float angle = atan(p.y, p.x);
        float irreg = sin(angle * 4.0 + p.x * 0.055) * 0.55 + cos(angle * 7.0 - p.y * 0.048) * 0.35;
        float swashCycle = sin(uTime * 1.12 + irreg * 1.45) * 0.72 + sin(uTime * 0.67 - irreg * 1.1 + 1.4) * 0.28;
        float swashLift = (swashCycle * 0.5 + 0.5) * 0.24 * (0.85 + uWind * 0.35);

        // True local water depth relative to actual animated surface & swash
        float depth = (vWorldPos.y + swashLift) - seabedY;
        if (depth < -0.06) discard;

        float camDist = length(cameraPosition - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float sunAbove = smoothstep(-0.08, 0.14, L.y);

        // Multi-scale high-frequency wind capillary normal detail (non-repeating rotated octaves)
        float detailFade = 1.0 - smoothstep(45.0, 240.0, camDist);
        vec2 uv1 = p * 0.42 + vec2(uTime * 0.38, -uTime * 0.29);
        vec2 uv2 = vec2(p.x * 0.71 - p.y * 0.53, p.x * 0.53 + p.y * 0.71) * 0.85 + vec2(-uTime * 0.52, uTime * 0.41);
        vec2 uv3 = p * 2.15 + vec2(uTime * 0.85, uTime * 0.62);

        float r1 = vnoise(uv1);
        float r2 = vnoise(uv2);
        float r3 = vnoise(uv3);
        float microScale = (0.14 + uWind * 0.12) * detailFade;
        vec3 microN = vec3(
          (r1 - 0.5) * 1.1 + (r2 - 0.5) * 0.85 + (r3 - 0.5) * 0.55,
          1.0,
          (r2 - 0.5) * 1.1 - (r1 - 0.5) * 0.75 + (r3 - 0.5) * 0.55
        );
        vec3 N = normalize(vWaveNormal + vec3(microN.x, 0.0, microN.z) * microScale);

        // Beer-Lambert depth-based tropical ocean absorption (crystal shallows -> turquoise -> deep sapphire)
        float shallowT = exp(-max(depth, 0.0) * 0.78);
        float midT = exp(-max(depth, 0.0) * 0.26);
        vec3 waterBody = mix(uDeepColor, uMidColor, midT);
        waterBody = mix(waterBody, uShallowColor, shallowT * 0.92);

        // Visible sunlit seabed sand & animated water caustics in clear shallow turquoise zones (< 3.2m)
        float causticZone = smoothstep(3.4, 0.15, depth) * smoothstep(-0.02, 0.22, depth);
        if (causticZone > 0.01) {
          vec2 cUv1 = p * 0.55 + vec2(uTime * 0.22, -uTime * 0.18) + N.xz * 0.35;
          vec2 cUv2 = p * 0.82 - vec2(uTime * 0.17, uTime * 0.25) - N.xz * 0.25;
          float c1 = abs(vnoise(cUv1) - 0.5);
          float c2 = abs(vnoise(cUv2) - 0.5);
          float causticNet = pow(clamp(1.0 - min(c1, c2) * 3.2, 0.0, 1.0), 3.0);
          vec3 sunlitSand = vec3(0.76, 0.67, 0.48) * (0.28 + 0.72 * sunAbove);
          // Blend warm refracted seabed glow + sparkling caustic web
          waterBody = mix(waterBody, sunlitSand * vec3(0.72, 0.96, 0.94), causticZone * 0.42);
          waterBody += uSunColor * causticNet * causticZone * 0.34 * sunAbove;
        }

        // Subsurface turquoise-emerald scattering through sunlit wave crests
        float sss = pow(max(dot(V, -L + N * 0.45), 0.0), 3.5) * (0.35 + vCrest * 0.9);
        waterBody += vec3(0.05, 0.28, 0.27) * (sss * 0.65 + max(vWaveH, 0.0) * 0.48) * sunAbove;

        // Physically grounded Schlick Fresnel sky reflection (reflects zenith overhead, horizon at grazing angles)
        float NdotV = max(dot(N, V), 0.0);
        float fresnel = 0.025 + 0.975 * pow(1.0 - NdotV, 4.2);
        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uHorizonColor, uSkyTopColor, pow(clamp(R.y, 0.0, 1.0), 0.55));
        vec3 col = mix(waterBody, skyRefl * 1.04, clamp(fresnel * 0.88, 0.0, 0.88));

        // Dual-lobe crisp + broad solar sparkle across Gerstner facets
        vec3 H = normalize(L + V);
        float specTight = pow(max(dot(N, H), 0.0), 220.0) * 2.1;
        float specMed = pow(max(dot(N, H), 0.0), 42.0) * 0.38;
        float specBroad = pow(max(dot(N, H), 0.0), 12.0) * 0.14;
        col += uSunColor * (specTight + specMed + specBroad) * sunAbove;

        // Silvery moonlight path at night
        vec3 ML = normalize(-uSunDir);
        vec3 MH = normalize(ML + V);
        float moonSpec = pow(max(dot(N, MH), 0.0), 86.0) * 0.42 * smoothstep(-0.05, 0.2, ML.y);
        col += vec3(0.74, 0.86, 1.0) * moonSpec;

        // Organic Shoreline Breaking Surf & Lacy Retreating Foam (strictly driven by true bathymetry depth!)
        float foamNoise = fbm(p * 0.65 + vec2(uTime * 0.14, -uTime * 0.11));
        float fineLace = vnoise(p * 2.8 - vec2(uTime * 0.24, uTime * 0.19));

        // 1. Swash leading-edge foam ribbon hugging depth 0.0..0.46m
        float swashEdge = smoothstep(0.52, 0.04, depth) * smoothstep(-0.02, 0.12, depth);
        float edgeLace = smoothstep(0.26, 0.68, foamNoise * 0.72 + fineLace * 0.48);
        float leadingFoam = swashEdge * (0.58 + 0.42 * edgeLace);

        // 2. Rolling irregular surf bands curling inward in shallow water (depth 0.25..1.85m)
        float waveBandPhase = depth * 4.4 - uTime * 1.65 + foamNoise * 3.1;
        float surfCurl = smoothstep(0.52, 0.92, sin(waveBandPhase)) * smoothstep(1.95, 0.35, depth) * smoothstep(0.05, 0.32, depth);
        float surfLace = smoothstep(0.32, 0.76, foamNoise * 0.6 + fineLace * 0.55);

        // 3. Subtle wind-blown whitecaps on steep open-ocean crests during wind/storms
        float whitecap = smoothstep(0.58, 0.92, vCrest * (0.55 + uWind * 0.55) + (foamNoise - 0.5) * 0.35) * smoothstep(0.35, 1.1, uWind);

        float totalFoam = clamp(leadingFoam * 0.92 + surfCurl * surfLace * 0.70 + whitecap * 0.44, 0.0, 0.95);
        vec3 foamColor = mix(vec3(0.84, 0.91, 0.94), vec3(0.98, 0.98, 0.97), 0.35 + 0.65 * sunAbove);
        col = mix(col, foamColor, totalFoam);

        // Seamless horizon exponential fog matching scene.fog
        float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
        col = mix(col, uHorizonColor, clamp(fogFactor, 0.0, 1.0));

        // Smooth organic shoreline alpha feathering (ZERO hard polygon seam at beach water edge!)
        float shoreAlpha = smoothstep(-0.04, 0.26, depth);
        float depthOpacity = mix(0.56, 0.98, smoothstep(0.15, 2.8, depth));
        float alpha = clamp(max(depthOpacity, totalFoam * 0.95) * shoreAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const oceanMesh = new THREE.Mesh(planeOceanGeo, oceanMat);
  oceanMesh.position.y = 0.0;
  oceanMesh.renderOrder = 2;
  scene.add(oceanMesh);

  // 6. Night Fireflies (drifting organically around island bushes & trails)
  const fireflyCount = 85;
  const fireflyBase = new Float32Array(fireflyCount * 3);
  const fireflyPos = new Float32Array(fireflyCount * 3);
  for (let i = 0; i < fireflyCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 10 + Math.random() * 44;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = 2.6 + Math.random() * 5.2;
    fireflyBase[i * 3] = x;
    fireflyBase[i * 3 + 1] = y;
    fireflyBase[i * 3 + 2] = z;
    fireflyPos[i * 3] = x;
    fireflyPos[i * 3 + 1] = y;
    fireflyPos[i * 3 + 2] = z;
  }
  const fireflyGeo = new THREE.BufferGeometry();
  fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPos, 3));
  const fireflyMat = new THREE.PointsMaterial({
    color: 0xdcf77c,
    size: 0.24,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  scene.add(fireflies);

  // 7. Tropical Rain Streaks (Instanced thin tilted drops moving around camera with roof shelter exclusion!)
  const rainCount = 340;
  const rainGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.92, 3);
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xd3e6f2,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  const rainOffsets = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainOffsets[i * 3] = (Math.random() - 0.5) * 44;
    rainOffsets[i * 3 + 1] = Math.random() * 24;
    rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  scene.add(rainMesh);

  // 7B. Roof-Eave Rain Drip Streams (falling naturally off cabin & scooter shed eaves during rain!)
  const eaveDripCount = 88;
  const eaveDripGeo = new THREE.CylinderGeometry(0.011, 0.006, 0.34, 4);
  const eaveDripMat = new THREE.MeshBasicMaterial({
    color: 0xdeeff7,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const eaveDripMesh = new THREE.InstancedMesh(eaveDripGeo, eaveDripMat, eaveDripCount);
  eaveDripMesh.frustumCulled = false;
  eaveDripMesh.visible = false;
  const eaveDripPhase = new Float32Array(eaveDripCount);
  const eaveDripParam = new Float32Array(eaveDripCount);
  for (let i = 0; i < eaveDripCount; i++) {
    eaveDripPhase[i] = Math.random();
    eaveDripParam[i] = (i + 0.5) / eaveDripCount;
  }
  scene.add(eaveDripMesh);

  // 7C. Reflective Outdoor Rain Puddles (soft feathered water decals fading in during rain, never indoors!)
  const puddleCanvas = document.createElement('canvas');
  puddleCanvas.width = 128;
  puddleCanvas.height = 128;
  const pCtx = puddleCanvas.getContext('2d')!;
  const pGrad = pCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  pGrad.addColorStop(0, 'rgba(130, 168, 186, 0.72)');
  pGrad.addColorStop(0.62, 'rgba(110, 152, 174, 0.46)');
  pGrad.addColorStop(1, 'rgba(110, 152, 174, 0.0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 128, 128);
  const puddleTex = new THREE.CanvasTexture(puddleCanvas);
  puddleTex.colorSpace = THREE.SRGBColorSpace;
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0xa4c6d6,
    map: puddleTex,
    transparent: true,
    opacity: 0,
    roughness: 0.06,
    metalness: 0.25,
    envMapIntensity: 1.15,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const puddleGeo = new THREE.CircleGeometry(1, 18);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddleSpots: [number, number, number, number][] = [
    [HOUSE_CENTER.x - 1.6, HOUSE_CENTER.z + 8.6, 1.35, 0.92],
    [HOUSE_CENTER.x + 2.4, HOUSE_CENTER.z + 9.8, 1.15, 0.85],
    [HOUSE_CENTER.x + 6.1, HOUSE_CENTER.z + 6.4, 1.45, 0.98],
    [HOUSE_CENTER.x + 10.2, HOUSE_CENTER.z + 3.2, 1.25, 0.9],
    [HOUSE_CENTER.x - 6.8, HOUSE_CENTER.z + 4.4, 1.5, 1.05],
    [HOUSE_CENTER.x - 5.9, HOUSE_CENTER.z - 2.2, 1.1, 0.8],
    [HOUSE_CENTER.x + 1.8, HOUSE_CENTER.z + 14.5, 1.65, 1.1],
    [HOUSE_CENTER.x - 4.2, HOUSE_CENTER.z + 17.0, 1.3, 0.95],
    [HOUSE_CENTER.x + 4.5, HOUSE_CENTER.z - 5.6, 1.4, 0.92],
    [HOUSE_CENTER.x - 10.5, HOUSE_CENTER.z + 11.2, 1.6, 1.08],
  ];
  const puddleGroup = new THREE.Group();
  puddleGroup.visible = false;
  for (let i = 0; i < puddleSpots.length; i++) {
    const [px, pz, sx, sz] = puddleSpots[i];
    const py = groundHeightAt(px, pz) + 0.024;
    const pm = new THREE.Mesh(puddleGeo, puddleMat);
    pm.position.set(px, py, pz);
    pm.scale.set(sx, 1, sz);
    pm.rotation.y = i * 1.17;
    pm.renderOrder = 2;
    puddleGroup.add(pm);
  }
  scene.add(puddleGroup);

  let lightningFlash = 0;
  let thunderCooldown = 4;
  let smoothRainWetness = 0;

  const update: AtmosphereController['update'] = ({
    time,
    dt,
    timeOfDay,
    weather,
    cameraPos,
    shelters = [],
    onThunder,
  }) => {
    const profile = getWeatherProfile(weather);

    // Sun angle from 24-hour clock (6:00 sunrise East +X, 12:00 zenith, 18:00 sunset West -X/+Z over ocean!)
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const sunHoriz = Math.cos(sunAngle);
    _sunDir.set(sunHoriz * 0.92, sunElev, 0.38).normalize();

    // Smooth day / twilight / night blend factors
    const dayFactor = THREE.MathUtils.smoothstep(sunElev, -0.08, 0.28);
    const sunsetFactor =
      Math.exp(-Math.pow((sunElev - 0.06) / 0.18, 2)) * (1 - profile.cloudCover * 0.45);
    const nightFactor = 1 - THREE.MathUtils.smoothstep(sunElev, -0.18, 0.06);

    // Dynamic cloud shadow drift across island when clouds pass overhead
    const cloudDrift =
      0.5 +
      0.5 *
        Math.sin(time * 0.14 + cameraPos.x * 0.012) *
        Math.cos(time * 0.09 - cameraPos.z * 0.011);
    const cloudShadowFactor = 1.0 - profile.cloudCover * 0.32 * cloudDrift;

    // Smooth surface rain wetness (soaks quickly during rain, dries gradually in sun)
    const targetWet = profile.rainIntensity > 0.05 ? Math.min(1, 0.45 + profile.rainIntensity * 0.55) : 0;
    const wetRate = targetWet > smoothRainWetness ? 0.35 : 0.08;
    smoothRainWetness = THREE.MathUtils.damp(smoothRainWetness, targetWet, wetRate, dt);

    // Sky palette blending (zero per-frame allocations!)
    _skyTop.setHex(0x081326);
    _dayTop.setHex(0x1f6fb2);
    _stormTop.setHex(0x3a4a58);
    _dayTop.lerp(_stormTop, profile.cloudCover * 0.72);
    _skyTop.lerp(_dayTop, dayFactor);

    _skyHorizon.setHex(0x102036);
    _dayHoriz.setHex(0x9fd4e6);
    _stormHoriz.setHex(0x6e7d87);
    _dayHoriz.lerp(_stormHoriz, profile.cloudCover * 0.72);
    _skyHorizon.lerp(_dayHoriz, dayFactor);
    _skyHorizon.lerp(_sunsetWarm, sunsetFactor * 0.85);

    _sunColor.setHex(0xfff5dc);
    _sunColor.lerp(_sunSunset, sunsetFactor * 0.92);

    // Lightning flash during thunderstorms
    thunderCooldown -= dt;
    if (profile.lightningChance > 0 && thunderCooldown <= 0 && Math.random() < dt * 0.28) {
      lightningFlash = 1.0;
      thunderCooldown = 7 + Math.random() * 9;
      onThunder?.();
    }
    lightningFlash = Math.max(0, lightningFlash - dt * 4.5);

    if (lightningFlash > 0.01) {
      _skyTop.lerp(_lightningSky, lightningFlash * 0.65);
      _skyHorizon.lerp(_lightningHoriz, lightningFlash * 0.55);
    }

    // Apply key & hemisphere lighting with cloud-shadow drift (tracking active camera XZ across all 3 islands!)
    const shadowAnchorX = Math.round(cameraPos.x * 0.25) * 4;
    const shadowAnchorZ = Math.round(cameraPos.z * 0.25) * 4;
    sunLight.target.position.set(shadowAnchorX, 0, shadowAnchorZ);
    sunLight.target.updateMatrixWorld();

    if (sunElev > -0.05) {
      sunLight.position
        .copy(_sunDir)
        .multiplyScalar(92)
        .add(sunLight.target.position);
      sunLight.color.copy(_sunColor);
      const stormDim = (1 - profile.cloudCover * 0.5) * cloudShadowFactor;
      sunLight.intensity = (0.38 + dayFactor * 2.18) * stormDim + lightningFlash * 2.2;
    } else {
      sunLight.position
        .copy(_sunDir)
        .multiplyScalar(-92)
        .add(sunLight.target.position);
      sunLight.position.y = Math.max(25, sunLight.position.y);
      sunLight.color.setHex(0x88aae0);
      sunLight.intensity = 0.44 * (1 - profile.cloudCover * 0.5) + lightningFlash * 2.4;
    }

    hemiLight.color.copy(_skyHorizon);
    hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x161f28 : 0x73624d);
    hemiLight.intensity = 0.30 + dayFactor * 0.72 - profile.cloudCover * 0.14;

    // Horizon fog tuned for atmospheric distance silhouettes across the 3-island archipelago
    _fogColor.copy(_skyHorizon);
    fog.color.copy(_fogColor);
    fog.density = profile.fogDensity * 0.44 + nightFactor * 0.00055;
    (scene.background as THREE.Color).copy(_fogColor);

    // Update sky dome uniforms
    skyMesh.position.copy(cameraPos);
    skyMat.uniforms.uTopColor.value.copy(_skyTop);
    skyMat.uniforms.uHorizonColor.value.copy(_skyHorizon);
    skyMat.uniforms.uSunDir.value.copy(_sunDir);
    skyMat.uniforms.uSunColor.value.copy(_sunColor);
    skyMat.uniforms.uCloudCover.value = profile.cloudCover;
    skyMat.uniforms.uTime.value = time;

    // Update Gerstner tropical ocean uniforms (3-zone depth palette reacting to daylight & storm overcast)
    const sunVis = dayFactor * (1 - profile.cloudCover * 0.42);
    _waterDeep.setHex(0x051f30).lerp(_dayTop.setHex(0x073b5c), sunVis);
    _waterMid.setHex(0x0a3745).lerp(_stormTop.setHex(0x0d7284), sunVis);
    _waterShallow.setHex(0x104a54).lerp(_dayHoriz.setHex(0x2abeb8), sunVis);

    oceanMat.uniforms.uTime.value = time;
    oceanMat.uniforms.uWind.value = profile.windStrength;
    oceanMat.uniforms.uSunDir.value.copy(_sunDir);
    oceanMat.uniforms.uSunColor.value.copy(_sunColor);
    oceanMat.uniforms.uDeepColor.value.copy(_waterDeep);
    oceanMat.uniforms.uMidColor.value.copy(_waterMid);
    oceanMat.uniforms.uShallowColor.value.copy(_waterShallow);
    oceanMat.uniforms.uSkyTopColor.value.copy(_skyTop);
    oceanMat.uniforms.uHorizonColor.value.copy(_fogColor);
    oceanMat.uniforms.uFogDensity.value = fog.density;

    // Stars at night
    starPoints.position.copy(cameraPos);
    starMat.opacity = nightFactor * (1 - profile.cloudCover * 0.85) * 0.92;
    starPoints.visible = starMat.opacity > 0.02;

    // Fireflies at night
    fireflyMat.opacity = nightFactor * (1 - profile.rainIntensity * 0.8) * 0.85;
    fireflies.visible = fireflyMat.opacity > 0.02;
    if (fireflies.visible) {
      const attr = fireflyGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fireflyCount; i++) {
        attr.setXYZ(
          i,
          fireflyBase[i * 3] + Math.sin(time * 0.9 + i * 1.7) * 1.3,
          fireflyBase[i * 3 + 1] + Math.sin(time * 1.4 + i * 2.3) * 0.55,
          fireflyBase[i * 3 + 2] + Math.cos(time * 0.8 + i * 1.3) * 1.3,
        );
      }
      attr.needsUpdate = true;
    }

    // Tropical Rain Streaks (with Roof/Interior Shelter Collision — ZERO rain indoors, 100% visible outside!)
    if (profile.rainIntensity > 0.05) {
      rainMesh.visible = true;
      rainMat.opacity = 0.24 + profile.rainIntensity * 0.26;
      const fallSpeed = 20 + profile.rainIntensity * 10;
      const windTilt = 0.12 + profile.windStrength * 0.14;
      const streakLen = 0.8 + profile.rainIntensity * 0.5;
      for (let i = 0; i < rainCount; i++) {
        let ry = rainOffsets[i * 3 + 1] - dt * fallSpeed;
        if (ry < -2) ry = 22;
        const wx = cameraPos.x + rainOffsets[i * 3];
        const wz = cameraPos.z + rainOffsets[i * 3 + 2];
        let wy = Math.max(0.35, cameraPos.y - 3 + ry);

        // Roof collision & interior exclusion check against wooden cabin + scooter shed
        const hit = shelters.length > 0 ? isPointUnderRainShelter(wx, wy, wz, shelters, 0.16) : null;
        if (hit && hit.sheltered) {
          // Drop struck the roof — immediately recycle cleanly above the roofline or hide below roof!
          ry = Math.max(ry, hit.roofY - (cameraPos.y - 3) + 1.2 + ((i * 19) % 14));
          rainOffsets[i * 3 + 1] = ry;
          _dummy.position.set(wx, -50, wz);
          _dummy.scale.set(0.0001, 0.0001, 0.0001);
        } else {
          rainOffsets[i * 3 + 1] = ry;
          _dummy.position.set(wx, wy, wz);
          _dummy.rotation.set(windTilt, 0, windTilt * 0.6);
          _dummy.scale.set(1, streakLen, 1);
        }
        _dummy.updateMatrix();
        rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;

      // Roof-Eave Rain Drip Streams falling off cabin & scooter shed eaves!
      if (shelters.length > 0) {
        eaveDripMesh.visible = true;
        eaveDripMat.opacity = 0.25 + profile.rainIntensity * 0.3;
        for (let i = 0; i < eaveDripCount; i++) {
          const s = shelters[i % shelters.length];
          const edge = i % 4;
          const u = eaveDripParam[i];
          let dx = s.minX;
          let dz = s.minZ;
          if (edge === 0) {
            dx = s.minX - 0.04;
            dz = s.minZ + u * (s.maxZ - s.minZ);
          } else if (edge === 1) {
            dx = s.maxX + 0.04;
            dz = s.minZ + u * (s.maxZ - s.minZ);
          } else if (edge === 2) {
            dx = s.minX + u * (s.maxX - s.minX);
            dz = s.maxZ + 0.04;
          } else {
            dx = s.minX + u * (s.maxX - s.minX);
            dz = s.minZ - 0.04;
          }
          eaveDripPhase[i] = (eaveDripPhase[i] + dt * (1.85 + (i % 5) * 0.22)) % 1;
          const t = eaveDripPhase[i];
          const gY = Math.max(0.2, groundHeightAt(dx, dz));
          const dropY = s.eaveY - t * t * Math.max(1.2, s.eaveY - gY);
          _dummy.position.set(dx, dropY, dz);
          _dummy.rotation.set(windTilt * 0.35, 0, 0);
          _dummy.scale.set(1, 0.7 + t * 0.9, 1);
          _dummy.updateMatrix();
          eaveDripMesh.setMatrixAt(i, _dummy.matrix);
        }
        eaveDripMesh.instanceMatrix.needsUpdate = true;
      } else {
        eaveDripMesh.visible = false;
      }
    } else {
      rainMesh.visible = false;
      eaveDripMesh.visible = false;
    }

    // Outdoor Rain Puddles fade smoothly in with rainWetness and slowly evaporate in sunshine
    const puddleVis = THREE.MathUtils.smoothstep(smoothRainWetness, 0.22, 0.85);
    puddleGroup.visible = puddleVis > 0.02;
    if (puddleGroup.visible) {
      puddleMat.opacity = puddleVis * 0.56;
    }

    return {
      sunElevation: sunElev,
      windStrength: profile.windStrength,
      lightningFlash,
      cloudShadowFactor,
      rainWetness: smoothRainWetness,
    };
  };

  return {
    oceanMesh,
    skyMesh,
    sunLight,
    hemiLight,
    bathymetryTexture,
    update,
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      planeOceanGeo.dispose();
      oceanMat.dispose();
      bathymetryTexture.dispose();
      fireflyGeo.dispose();
      fireflyMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      eaveDripGeo.dispose();
      eaveDripMat.dispose();
      puddleGeo.dispose();
      puddleMat.dispose();
      puddleTex.dispose();
    },
  };
}
