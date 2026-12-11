import * as THREE from 'three';
import { getWeatherProfile } from './gameLogic';
import type { WeatherType } from './types';

export interface AtmosphereController {
  oceanMesh: THREE.Mesh;
  skyMesh: THREE.Mesh;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  update: (params: {
    time: number;
    dt: number;
    timeOfDay: number;
    weather: WeatherType;
    cameraPos: THREE.Vector3;
    onThunder?: () => void;
  }) => { sunElevation: number; windStrength: number; lightningFlash: number };
  dispose: () => void;
}

const _sunDir = new THREE.Vector3();
const _skyTop = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _sunColor = new THREE.Color();
const _fogColor = new THREE.Color();
const _waterDeep = new THREE.Color();
const _waterShallow = new THREE.Color();
const _dummy = new THREE.Object3D();

export function createAtmosphereAndOcean(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): AtmosphereController {
  // 1. Directional Sun / Moon Key Light (tight shadow frustum around island)
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sunLight.position.set(45, 55, 35);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 190;
    const d = 58;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
  }
  scene.add(sunLight);

  // Cool sky / warm sand Hemisphere fill light (warm-cool contrast)
  const hemiLight = new THREE.HemisphereLight(0x8bc8f0, 0x6b5c47, 0.85);
  scene.add(hemiLight);

  // Horizon-matched exponential fog
  const fog = new THREE.FogExp2(0x9ed3e8, 0.0028);
  scene.fog = fog;
  scene.background = new THREE.Color(0x9ed3e8);

  // 2. Sky Dome Shader (Continuous 24-hour gradient + sun disc + moon disc + sunset scatter)
  const skyGeo = new THREE.SphereGeometry(760, 32, 20);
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

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, 0.0, 1.0);
        float grad = pow(elev, 0.58);
        vec3 col = mix(uHorizonColor, uTopColor, grad);

        // Soft cloud layer in upper sky
        if (dir.y > 0.03) {
          vec2 cloudUv = dir.xz / (dir.y + 0.25) * 1.4 + vec2(uTime * 0.008, uTime * 0.003);
          float c = noise(cloudUv) * 0.6 + noise(cloudUv * 2.2 + 3.1) * 0.4;
          float cloudMask = smoothstep(0.68 - uCloudCover * 0.35, 0.92 - uCloudCover * 0.22, c);
          cloudMask *= smoothstep(0.03, 0.25, dir.y);
          vec3 cloudCol = mix(uHorizonColor * 1.08, vec3(0.98, 0.96, 0.93), 0.55 - uCloudCover * 0.3);
          col = mix(col, cloudCol, cloudMask * (0.45 + uCloudCover * 0.4));
        }

        // Sun glow & crisp disc
        float sunDot = dot(dir, normalize(uSunDir));
        float sunGlow = pow(max(sunDot, 0.0), 10.0) * 0.42;
        float sunDisc = smoothstep(0.9982, 0.9994, sunDot);
        col += uSunColor * (sunGlow * (1.0 - uCloudCover * 0.55) + sunDisc * 1.35 * (1.0 - uCloudCover * 0.6));

        // Moon disc opposite sun at night
        vec3 moonDir = normalize(-uSunDir);
        float moonDot = dot(dir, moonDir);
        if (moonDir.y > -0.05) {
          float moonDisc = smoothstep(0.9988, 0.9995, moonDot);
          float moonHalo = pow(max(moonDot, 0.0), 28.0) * 0.16;
          col += vec3(0.76, 0.85, 0.98) * (moonDisc * 0.95 + moonHalo) * (1.0 - uCloudCover * 0.7);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // 3. Night Starfield
  const starCount = 650;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.12 + Math.random() * 0.88);
    const r = 680;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xf4f7ff,
    size: 2.3,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  scene.add(starPoints);

  // 4. Endless Tropical Ocean Shader (extends to 690m horizon in all 360 degrees)
  const oceanGeo = new THREE.CircleGeometry(690, 96);
  oceanGeo.rotateX(-Math.PI / 2);
  // Subdivide inner ocean area using PlaneGeometry overlaid or RingGeometry — actually let's use a 120x120 PlaneGeometry scaled to 1350m with radial wave detail!
  oceanGeo.dispose();
  const planeOceanGeo = new THREE.PlaneGeometry(1400, 1400, 110, 110);
  planeOceanGeo.rotateX(-Math.PI / 2);

  const oceanMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.4 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() },
      uSunColor: { value: new THREE.Color(0xfff0cc) },
      uDeepColor: { value: new THREE.Color(0x093c57) },
      uShallowColor: { value: new THREE.Color(0x1f8fa0) },
      uHorizonColor: { value: new THREE.Color(0x9ed3e8) },
      uFogDensity: { value: 0.0028 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWind;
      varying vec3 vWorldPos;
      varying float vWaveH;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float dist = length(wp.xz);
        float waveAmp = (0.14 + uWind * 0.22) * smoothstep(35.0, 95.0, dist);
        float w1 = sin(wp.x * 0.16 + uTime * 1.35) * cos(wp.z * 0.14 + uTime * 1.05);
        float w2 = sin((wp.x * 0.09 - wp.z * 0.13) + uTime * 1.85) * 0.5;
        float w3 = sin(dist * 0.26 - uTime * 1.9) * 0.22;
        float h = (w1 + w2 + w3) * waveAmp;
        wp.y += h;
        vWaveH = h;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWind;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uHorizonColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying float vWaveH;

      void main() {
        vec2 p = vWorldPos.xz;
        float distFromCenter = length(p);

        // Analytical perturbed water normal from layered wave derivatives
        float nx = cos(p.x * 0.34 + uTime * 1.6) * 0.16 + cos(p.x * 0.78 - p.y * 0.52 + uTime * 2.3) * 0.09;
        float nz = sin(p.y * 0.31 + uTime * 1.45) * 0.16 + sin(p.x * 0.48 + p.y * 0.82 - uTime * 2.1) * 0.09;
        vec3 N = normalize(vec3(nx * (0.7 + uWind * 0.6), 1.0, nz * (0.7 + uWind * 0.6)));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Fresnel sky reflection
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        float shallowMask = 1.0 - smoothstep(48.0, 120.0, distFromCenter);
        vec3 baseCol = mix(uDeepColor, uShallowColor, shallowMask);

        // Specular sun shimmer across ocean waves
        vec3 H = normalize(L + V);
        float specTight = pow(max(dot(N, H), 0.0), 140.0) * 1.6;
        float specBroad = pow(max(dot(N, H), 0.0), 18.0) * 0.28;
        float sunAbove = smoothstep(-0.08, 0.12, L.y);

        // Gentle moonlight reflection at night
        vec3 ML = normalize(-uSunDir);
        vec3 MH = normalize(ML + V);
        float moonSpec = pow(max(dot(N, MH), 0.0), 64.0) * 0.35 * smoothstep(-0.05, 0.2, ML.y);

        vec3 col = mix(baseCol, uHorizonColor * 1.05, clamp(fresnel * 0.78, 0.0, 0.82));
        col += uSunColor * (specTight + specBroad) * sunAbove;
        col += vec3(0.72, 0.84, 1.0) * moonSpec;

        // Subtle sunlit turquoise subsurface glow on wave crests
        col += vec3(0.06, 0.22, 0.24) * max(vWaveH, 0.0) * sunAbove;

        // Shoreline gentle lapping foam ring around the island coast
        float shoreBand = exp(-pow((distFromCenter - 66.0) / 14.0, 2.0));
        float foamWave = sin(distFromCenter * 0.7 - uTime * 2.2 + sin(p.x * 0.18) * 2.5);
        float foam = smoothstep(0.65, 0.96, foamWave) * shoreBand * 0.36;
        col = mix(col, vec3(0.92, 0.96, 0.98), foam);

        // Horizon exponential fog blend (matches scene.fog seamlessly!)
        float camDist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
        col = mix(col, uHorizonColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = mix(0.86, 0.99, smoothstep(45.0, 95.0, distFromCenter));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const oceanMesh = new THREE.Mesh(planeOceanGeo, oceanMat);
  oceanMesh.position.y = 0.0;
  oceanMesh.renderOrder = 2;
  scene.add(oceanMesh);

  // 5. Night Fireflies (Instanced / Points drifting around island bushes & trails)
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

  // 6. Tropical Rain Streaks (Instanced thin tilted drops moving around camera)
  const rainCount = 320;
  const rainGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.85, 3);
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

  let lightningFlash = 0;
  let thunderCooldown = 4;

  const update: AtmosphereController['update'] = ({
    time,
    dt,
    timeOfDay,
    weather,
    cameraPos,
    onThunder,
  }) => {
    const profile = getWeatherProfile(weather);

    // Sun angle from 24-hour clock (6:00 sunrise East +X, 12:00 zenith, 18:00 sunset West -X/+Z over ocean!)
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const sunHoriz = Math.cos(sunAngle);
    // Tilt sun path slightly southward so sunset glows right over the ocean in front of the house!
    _sunDir.set(sunHoriz * 0.92, sunElev, 0.38).normalize();

    // Smooth day / twilight / night blend factors
    const dayFactor = THREE.MathUtils.smoothstep(sunElev, -0.08, 0.28);
    const sunsetFactor =
      Math.exp(-Math.pow((sunElev - 0.06) / 0.17, 2)) * (1 - profile.cloudCover * 0.45);
    const nightFactor = 1 - THREE.MathUtils.smoothstep(sunElev, -0.18, 0.06);

    // Sky palette blending
    _skyTop.setHex(0x081326); // Night zenith
    const dayTop = new THREE.Color(0x2271b3);
    const stormTop = new THREE.Color(0x3a4a58);
    dayTop.lerp(stormTop, profile.cloudCover * 0.72);
    _skyTop.lerp(dayTop, dayFactor);

    _skyHorizon.setHex(0x102036); // Night horizon
    const dayHoriz = new THREE.Color(0xa2d6e8);
    const stormHoriz = new THREE.Color(0x6e7d87);
    dayHoriz.lerp(stormHoriz, profile.cloudCover * 0.72);
    _skyHorizon.lerp(dayHoriz, dayFactor);
    // Warm orange-apricot sunrise & sunset horizon glow
    _skyHorizon.lerp(new THREE.Color(0xf28d4b), sunsetFactor * 0.85);

    // Sun color
    _sunColor.setHex(0xfff4da);
    _sunColor.lerp(new THREE.Color(0xff7e38), sunsetFactor * 0.92);

    // Lightning flash during thunderstorms
    thunderCooldown -= dt;
    if (profile.lightningChance > 0 && thunderCooldown <= 0 && Math.random() < dt * 0.28) {
      lightningFlash = 1.0;
      thunderCooldown = 7 + Math.random() * 9;
      onThunder?.();
    }
    lightningFlash = Math.max(0, lightningFlash - dt * 4.5);

    if (lightningFlash > 0.01) {
      _skyTop.lerp(new THREE.Color(0xdbeafe), lightningFlash * 0.65);
      _skyHorizon.lerp(new THREE.Color(0xeef6ff), lightningFlash * 0.55);
    }

    // Apply lighting
    if (sunElev > -0.05) {
      sunLight.position.copy(_sunDir).multiplyScalar(90);
      sunLight.color.copy(_sunColor);
      const stormDim = 1 - profile.cloudCover * 0.55;
      sunLight.intensity = (0.35 + dayFactor * 2.15) * stormDim + lightningFlash * 2.2;
    } else {
      // Moonlight from opposite arc
      sunLight.position.copy(_sunDir).multiplyScalar(-90);
      sunLight.position.y = Math.max(25, sunLight.position.y);
      sunLight.color.setHex(0x88aae0);
      sunLight.intensity = 0.42 * (1 - profile.cloudCover * 0.5) + lightningFlash * 2.4;
    }

    hemiLight.color.copy(_skyHorizon);
    hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x161f28 : 0x73624d);
    hemiLight.intensity = 0.28 + dayFactor * 0.72 - profile.cloudCover * 0.16;

    // Fog matches horizon seamlessly
    _fogColor.copy(_skyHorizon);
    fog.color.copy(_fogColor);
    fog.density = profile.fogDensity + nightFactor * 0.0012;
    (scene.background as THREE.Color).copy(_fogColor);

    // Update sky dome uniforms
    skyMesh.position.copy(cameraPos);
    skyMat.uniforms.uTopColor.value.copy(_skyTop);
    skyMat.uniforms.uHorizonColor.value.copy(_skyHorizon);
    skyMat.uniforms.uSunDir.value.copy(_sunDir);
    skyMat.uniforms.uSunColor.value.copy(_sunColor);
    skyMat.uniforms.uCloudCover.value = profile.cloudCover;
    skyMat.uniforms.uTime.value = time;

    // Update ocean shader
    _waterDeep.setHex(0x062538).lerp(new THREE.Color(0x0a4969), dayFactor * (1 - profile.cloudCover * 0.4));
    _waterShallow.setHex(0x0d3d4a).lerp(new THREE.Color(0x1f9ba8), dayFactor * (1 - profile.cloudCover * 0.45));
    oceanMat.uniforms.uTime.value = time;
    oceanMat.uniforms.uWind.value = profile.windStrength;
    oceanMat.uniforms.uSunDir.value.copy(_sunDir);
    oceanMat.uniforms.uSunColor.value.copy(_sunColor);
    oceanMat.uniforms.uDeepColor.value.copy(_waterDeep);
    oceanMat.uniforms.uShallowColor.value.copy(_waterShallow);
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

    // Tropical Rain Streaks
    if (profile.rainIntensity > 0.05) {
      rainMesh.visible = true;
      rainMat.opacity = 0.22 + profile.rainIntensity * 0.25;
      const fallSpeed = 20 + profile.rainIntensity * 10;
      const windTilt = 0.12 + profile.windStrength * 0.14;
      for (let i = 0; i < rainCount; i++) {
        let ry = rainOffsets[i * 3 + 1] - dt * fallSpeed;
        if (ry < -2) ry = 22;
        rainOffsets[i * 3 + 1] = ry;
        _dummy.position.set(
          cameraPos.x + rainOffsets[i * 3],
          Math.max(0.5, cameraPos.y - 3 + ry),
          cameraPos.z + rainOffsets[i * 3 + 2],
        );
        _dummy.rotation.set(windTilt, 0, windTilt * 0.6);
        _dummy.scale.set(1, 0.8 + profile.rainIntensity * 0.5, 1);
        _dummy.updateMatrix();
        rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    } else {
      rainMesh.visible = false;
    }

    return { sunElevation: sunElev, windStrength: profile.windStrength, lightningFlash };
  };

  return {
    oceanMesh,
    skyMesh,
    sunLight,
    hemiLight,
    update,
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      planeOceanGeo.dispose();
      oceanMat.dispose();
      fireflyGeo.dispose();
      fireflyMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
    },
  };
}
