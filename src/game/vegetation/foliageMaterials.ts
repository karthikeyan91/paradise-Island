import * as THREE from 'three';
import type { VegetationTexturePack } from './foliageTextures';

export interface FoliageSharedUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
}

export interface FoliageMaterialPack {
  uniforms: FoliageSharedUniforms;
  palmBarkMat: THREE.MeshStandardMaterial;
  palmFrondMat: THREE.MeshStandardMaterial;
  coconutMat: THREE.MeshStandardMaterial;
  hardwoodBarkMat: THREE.MeshStandardMaterial;
  broadleafMat: THREE.MeshStandardMaterial;
  fernMat: THREE.MeshStandardMaterial;
  grassMat: THREE.MeshStandardMaterial;
  flowerMat: THREE.MeshStandardMaterial;
  updateUniforms: (params: {
    time: number;
    windStrength: number;
    sunPos?: THREE.Vector3;
    sunColor?: THREE.Color;
  }) => void;
  dispose: () => void;
}

/**
 * Pure wind kinematics helper mapping weather windStrength (0.35 sunny -> 1.35 storm)
 * to shader sway amplitude, gust frequency, and directional drift.
 */
export function computeWindShaderParams(windStrength: number, time: number): {
  amplitude: number;
  windDirX: number;
  windDirZ: number;
} {
  const clamped = Math.max(0.15, Math.min(2.0, windStrength));
  const gust = 1.0 + Math.sin(time * 0.42) * 0.18 + Math.sin(time * 1.13) * 0.1;
  const angle = 0.45 + Math.sin(time * 0.14) * 0.28;
  return {
    amplitude: clamped * gust,
    windDirX: Math.cos(angle),
    windDirZ: Math.sin(angle),
  };
}

interface FoliageShaderOptions {
  /** Primary directional sway scale in meters */
  swayScale: number;
  /** High-frequency leaf/leaflet flutter amplitude */
  flutterScale: number;
  /** Subsurface sunlight transmission strength */
  sssStrength: number;
  /** Warm backlit subsurface tint (linear RGB) */
  sssColor: [number, number, number];
  /** Unique shader program cache key */
  cacheKey: string;
}

/**
 * Extends a standard Three.js PBR MeshStandardMaterial via onBeforeCompile with:
 * 1) Non-synchronized multi-frequency world-space wind animation (driven by aLeafData.x wind weight)
 * 2) Physically-inspired Subsurface Scattering (SSS) sunlight transmission through thin leaves (aLeafData.y)
 * 3) Distinct upper-surface vs lower-surface botanical lighting response
 *
 * Preserves full Three.js PBR lighting, shadows, hemisphere fill, fog, instancing, and vertex-color AO!
 */
function enhanceFoliageMaterial(
  mat: THREE.MeshStandardMaterial,
  shared: FoliageSharedUniforms,
  opts: FoliageShaderOptions,
): THREE.MeshStandardMaterial {
  mat.customProgramCacheKey = () => opts.cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWindStrength = shared.uWindStrength;
    shader.uniforms.uWindDir = shared.uWindDir;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.uSunColor = shared.uSunColor;

    // --- Vertex Shader: World-Phase Non-Synchronized Wind + Pass World Pos & Translucency ---
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aLeafData; // x = wind flexibility [0..1], y = thin-leaf translucency [0..1]
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        varying float vTranslucency;
        varying vec3 vFoliageWorldPos;
        varying vec3 vFoliageWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float windFlex = aLeafData.x;
        vTranslucency = aLeafData.y;

        // Compute world origin per instance (or object) so neighboring plants sway asynchronously!
        vec4 instWorldOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          instWorldOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif

        float phaseSeed = dot(instWorldOrigin.xz, vec2(0.37, 0.53)) + dot(position.xz, vec2(1.4, 1.1));
        float waveMain = sin(uTime * (1.35 + uWindStrength * 0.9) + phaseSeed);
        float waveGust = sin(uTime * 0.68 + dot(instWorldOrigin.xz, uWindDir) * 0.14) * 0.5 + 0.5;
        float waveFlutter = sin(uTime * (4.2 + uWindStrength * 2.6) + phaseSeed * 3.1 + position.y * 4.5);

        float flexCurve = windFlex * windFlex;
        float push = (0.35 + waveMain * 0.65) * (0.65 + waveGust * 0.65) * uWindStrength * ${opts.swayScale.toFixed(4)};
        float flutter = waveFlutter * uWindStrength * ${opts.flutterScale.toFixed(4)} * windFlex;

        transformed.x += (uWindDir.x * push + flutter * 0.7) * flexCurve;
        transformed.z += (uWindDir.y * push - flutter * 0.5) * flexCurve;
        // Natural slight vertical arc droop as a blade or frond bends sideways
        transformed.y -= abs(push) * 0.18 * flexCurve + flutter * 0.35 * windFlex;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 fWorldPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fWorldPos = instanceMatrix * fWorldPos;
        #endif
        fWorldPos = modelMatrix * fWorldPos;
        vFoliageWorldPos = fWorldPos.xyz;

        vec3 fObjNormal = objectNormal;
        #ifdef USE_INSTANCING
          fObjNormal = mat3(instanceMatrix) * fObjNormal;
        #endif
        vFoliageWorldNormal = normalize(mat3(modelMatrix) * fObjNormal);`,
      );

    // --- Fragment Shader: Subsurface Backlit Sunlight Transmission & Upper/Lower Surface Contrast ---
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying float vTranslucency;
        varying vec3 vFoliageWorldPos;
        varying vec3 vFoliageWorldNormal;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 fViewDir = normalize(cameraPosition - vFoliageWorldPos);
        vec3 fSunDir = normalize(uSunDir);
        vec3 fWorldN = normalize(vFoliageWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);

        // Distinct upper cuticle vs lower lamina response (underside slightly cooler & less specular, more transmissive)
        float faceShade = gl_FrontFacing ? 1.04 : 0.88;
        gl_FragColor.rgb *= faceShade;

        // Physically-inspired backlit subsurface scattering when sunlight shines through thin tropical leaves
        vec3 backLightDir = normalize(-fSunDir + fWorldN * 0.32);
        float backScatter = pow(clamp(dot(fViewDir, backLightDir), 0.0, 1.0), 2.8);
        float sunWrap = clamp(dot(fWorldN, fSunDir) * 0.45 + 0.55, 0.0, 1.0);
        float dayElev = smoothstep(-0.05, 0.25, fSunDir.y);

        vec3 sssTint = vec3(${opts.sssColor[0].toFixed(3)}, ${opts.sssColor[1].toFixed(3)}, ${opts.sssColor[2].toFixed(3)});
        float sssPower = vTranslucency * ${opts.sssStrength.toFixed(3)} * dayElev;
        // Underside of backlit leaves transmits extra golden-green light when looking up under canopy!
        float undersideBoost = gl_FrontFacing ? 0.72 : 1.35;
        vec3 sssGlow = diffuseColor.rgb * sssTint * uSunColor * (backScatter * 1.15 + sunWrap * 0.22) * sssPower * undersideBoost;
        gl_FragColor.rgb += sssGlow;

        #include <dithering_fragment>`,
      );
  };
  return mat;
}

const _tmpSunDir = new THREE.Vector3(0.5, 0.7, 0.4);

/**
 * Creates the full suite of realistic PBR vegetation materials with shared GPU wind & SSS uniforms.
 */
export function createFoliageMaterials(textures: VegetationTexturePack): FoliageMaterialPack {
  const uniforms: FoliageSharedUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.45 },
    uWindDir: { value: new THREE.Vector2(0.88, 0.47) },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
  };

  const palmBarkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.palmBarkAlbedo,
    bumpMap: textures.palmBarkBump,
    bumpScale: 0.14,
    roughness: 0.91,
    metalness: 0.02,
    vertexColors: true,
    envMapIntensity: 0.24,
  });

  const hardwoodBarkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hardwoodBarkAlbedo,
    bumpMap: textures.hardwoodBarkBump,
    bumpScale: 0.12,
    roughness: 0.93,
    metalness: 0.01,
    vertexColors: true,
    envMapIntensity: 0.2,
  });

  const coconutMat = new THREE.MeshStandardMaterial({
    color: 0x624424,
    bumpMap: textures.palmBarkBump,
    bumpScale: 0.04,
    roughness: 0.82,
    metalness: 0.02,
    vertexColors: true,
    envMapIntensity: 0.25,
  });

  // Palm Fronds & Individual Pinnate Leaflets (waxy tropical specular + backlit golden-green SSS + swaying tips)
  const palmFrondMat = enhanceFoliageMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.palmLeafletAlbedo,
      bumpMap: textures.palmLeafletBump,
      bumpScale: 0.045,
      roughness: 0.48,
      metalness: 0.02,
      vertexColors: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.34,
    }),
    uniforms,
    {
      swayScale: 0.28,
      flutterScale: 0.045,
      sssStrength: 0.58,
      sssColor: [0.95, 1.12, 0.42],
      cacheKey: 'foliage-palm-frond-v1',
    },
  );

  // Broadleaf Tropical Canopy Leaves & Broadleaf Ground Plants (veined roughness/bump + rich canopy AO + warm SSS)
  const broadleafMat = enhanceFoliageMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.broadleafAlbedo,
      bumpMap: textures.broadleafBump,
      bumpScale: 0.06,
      roughnessMap: textures.broadleafRoughness,
      roughness: 0.62,
      metalness: 0.02,
      vertexColors: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.32,
    }),
    uniforms,
    {
      swayScale: 0.14,
      flutterScale: 0.032,
      sssStrength: 0.52,
      sssColor: [0.88, 1.08, 0.44],
      cacheKey: 'foliage-broadleaf-v1',
    },
  );

  // Tropical Ferns & Coastal Undergrowth Leaflets
  const fernMat = enhanceFoliageMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.palmLeafletAlbedo,
      bumpMap: textures.palmLeafletBump,
      bumpScale: 0.04,
      roughness: 0.56,
      metalness: 0.01,
      vertexColors: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.28,
    }),
    uniforms,
    {
      swayScale: 0.16,
      flutterScale: 0.036,
      sssStrength: 0.62,
      sssColor: [0.94, 1.15, 0.46],
      cacheKey: 'foliage-fern-v1',
    },
  );

  // 3D Grass Blades (responsive directional wind bending + translucent sunlit blade tips)
  const grassMat = enhanceFoliageMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.grassAlbedo,
      roughness: 0.68,
      metalness: 0.01,
      vertexColors: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.24,
    }),
    uniforms,
    {
      swayScale: 0.24,
      flutterScale: 0.042,
      sssStrength: 0.55,
      sssColor: [1.02, 1.12, 0.48],
      cacheKey: 'foliage-grass-v1',
    },
  );

  // 3D Sculpted Tropical Hibiscus / Plumeria Blooms (soft translucent petals)
  const flowerMat = enhanceFoliageMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.44,
      metalness: 0.01,
      vertexColors: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.3,
    }),
    uniforms,
    {
      swayScale: 0.11,
      flutterScale: 0.025,
      sssStrength: 0.48,
      sssColor: [1.15, 0.96, 0.84],
      cacheKey: 'foliage-flower-v1',
    },
  );

  const allMaterials = [
    palmBarkMat,
    palmFrondMat,
    coconutMat,
    hardwoodBarkMat,
    broadleafMat,
    fernMat,
    grassMat,
    flowerMat,
  ];

  const updateUniforms: FoliageMaterialPack['updateUniforms'] = ({
    time,
    windStrength,
    sunPos,
    sunColor,
  }) => {
    const w = computeWindShaderParams(windStrength, time);
    uniforms.uTime.value = time;
    uniforms.uWindStrength.value = w.amplitude;
    uniforms.uWindDir.value.set(w.windDirX, w.windDirZ);
    if (sunPos && sunPos.lengthSq() > 0.001) {
      _tmpSunDir.copy(sunPos).normalize();
      uniforms.uSunDir.value.copy(_tmpSunDir);
    }
    if (sunColor) {
      uniforms.uSunColor.value.copy(sunColor);
    }
  };

  return {
    uniforms,
    palmBarkMat,
    palmFrondMat,
    coconutMat,
    hardwoodBarkMat,
    broadleafMat,
    fernMat,
    grassMat,
    flowerMat,
    updateUniforms,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
    },
  };
}
