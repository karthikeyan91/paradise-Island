import * as THREE from 'three';
import {
  animateFish3DModel,
  createFish3DModel,
  type Fish3DModelRig,
} from './fishModels3D';
import type { FishSpeciesId } from './fishingCatalog';
import type { FishingStateData } from './types';

export interface FishingVisualRig {
  triggerSplash: (x: number, y: number, z: number, intensity?: number) => void;
  triggerReleaseSwimAway: (
    speciesId: FishSpeciesId,
    waterPos: THREE.Vector3,
    swimDir: THREE.Vector3,
  ) => void;
  update: (params: {
    fishing: FishingStateData;
    rodEquipped: boolean;
    rodTipPos: THREE.Vector3;
    camera: THREE.PerspectiveCamera;
    birdEyeActive: boolean;
    time: number;
    dt: number;
  }) => void;
  dispose: () => void;
}

interface SplashParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export function createFishingVisuals(scene: THREE.Scene): FishingVisualRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- 1. WATER CAST TARGET RETICLE (shown while charging or aiming at valid water) ---
  const targetGroup = new THREE.Group();
  const outerReticleGeo = track(new THREE.RingGeometry(0.42, 0.52, 32));
  outerReticleGeo.rotateX(-Math.PI / 2);
  const outerReticleMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x76e0ea,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const outerReticle = new THREE.Mesh(outerReticleGeo, outerReticleMat);
  const innerReticleGeo = track(new THREE.RingGeometry(0.12, 0.19, 24));
  innerReticleGeo.rotateX(-Math.PI / 2);
  const innerReticleMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const innerReticle = new THREE.Mesh(innerReticleGeo, innerReticleMat);
  targetGroup.add(outerReticle, innerReticle);
  targetGroup.renderOrder = 4;
  targetGroup.visible = false;
  scene.add(targetGroup);

  // --- 2. DETAILED MULTI-PART BOBBER, SINKER & SUBMERGED LEADER ---
  const bobberGroup = new THREE.Group();
  const topHalf = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.088, 14, 12, 0, Math.PI * 2, 0, Math.PI / 2)),
    track(new THREE.MeshStandardMaterial({ color: 0xde3b28, roughness: 0.28, metalness: 0.05 })),
  );
  const botHalf = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.088, 14, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
    track(new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.36 })),
  );
  const collar = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.089, 0.008, 6, 16)),
    track(new THREE.MeshStandardMaterial({ color: 0x242628, roughness: 0.5 })),
  );
  collar.rotation.x = Math.PI / 2;
  const stem = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.011, 0.012, 0.22, 8)),
    track(new THREE.MeshStandardMaterial({ color: 0xf0c94d, roughness: 0.32 })),
  );
  stem.position.y = 0.09;
  const tipGlow = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.018, 8, 8)),
    track(new THREE.MeshBasicMaterial({ color: 0xffe484 })),
  );
  tipGlow.position.y = 0.2;
  // Subtle underwater split-shot sinker below bobber
  const sinker = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.022, 8, 8)),
    track(new THREE.MeshStandardMaterial({ color: 0x454e56, roughness: 0.4, metalness: 0.7 })),
  );
  sinker.position.y = -0.32;
  bobberGroup.add(topHalf, botHalf, collar, stem, tipGlow, sinker);
  bobberGroup.visible = false;
  scene.add(bobberGroup);

  // --- 3. MULTI-RING CONCENTRIC WATER RIPPLES ---
  const rippleMeshes: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; offset: number }[] = [];
  const baseRingGeo = track(new THREE.RingGeometry(0.14, 0.22, 28));
  baseRingGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const rMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xe6f8fc,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const rMesh = new THREE.Mesh(baseRingGeo, rMat);
    rMesh.visible = false;
    rMesh.renderOrder = 3;
    scene.add(rMesh);
    rippleMeshes.push({ mesh: rMesh, mat: rMat, offset: i / 3 });
  }

  // --- 4. UNDERWATER APPROACHING FISH SHADOW & RISING BUBBLES ---
  const shadowGroup = new THREE.Group();
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0a2530,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  const shadowBody = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 10, 8)), shadowMat);
  shadowBody.scale.set(0.55, 0.4, 2.3);
  const shadowTail = new THREE.Mesh(track(new THREE.ConeGeometry(0.1, 0.22, 4)), shadowMat);
  shadowTail.rotation.x = -Math.PI / 2;
  shadowTail.scale.set(0.32, 1, 1);
  shadowTail.position.z = 0.34;
  shadowGroup.add(shadowBody, shadowTail);
  shadowGroup.visible = false;
  scene.add(shadowGroup);

  const bubbleGeo = track(new THREE.SphereGeometry(0.025, 8, 6));
  const bubbleMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xe8fbff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  const bubbles: { mesh: THREE.Mesh; phase: number; ox: number; oz: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const bm = new THREE.Mesh(bubbleGeo, bubbleMat);
    bm.visible = false;
    scene.add(bm);
    bubbles.push({
      mesh: bm,
      phase: i / 6,
      ox: (Math.cos(i * 1.9) * 0.28),
      oz: (Math.sin(i * 2.1) * 0.28),
    });
  }

  // --- 5. 3D WATER SPLASH DROPLETS ---
  const splashGeo = track(new THREE.SphereGeometry(0.036, 6, 6));
  const splashMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xecf9fc,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  const splashParticles: SplashParticle[] = [];
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(splashGeo, splashMat);
    m.visible = false;
    scene.add(m);
    splashParticles.push({
      mesh: m,
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.5,
    });
  }

  const triggerSplash: FishingVisualRig['triggerSplash'] = (x, y, z, intensity = 1.0) => {
    const count = Math.min(splashParticles.length, Math.round(9 + intensity * 9));
    let spawned = 0;
    for (const p of splashParticles) {
      if (p.life > 0) continue;
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.75 + Math.random() * 1.85) * intensity;
      p.mesh.position.set(x + Math.cos(ang) * 0.12, y + 0.04, z + Math.sin(ang) * 0.12);
      p.vel.set(Math.cos(ang) * spd, (1.9 + Math.random() * 2.3) * intensity, Math.sin(ang) * spd);
      p.maxLife = 0.38 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.mesh.scale.setScalar(0.75 + Math.random() * 0.85);
      p.mesh.visible = true;
      spawned += 1;
      if (spawned >= count) break;
    }
  };

  // --- 6. 24-POINT DYNAMIC CATENARY-TO-TAUT 3D FISHING LINE ---
  const linePoints = 24;
  const linePositions = new Float32Array(linePoints * 3);
  const lineGeo = track(new THREE.BufferGeometry());
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = track(
    new THREE.LineBasicMaterial({
      color: 0xeeeae0,
      transparent: true,
      opacity: 0.82,
    }),
  );
  const fishingLine = new THREE.Line(lineGeo, lineMat);
  fishingLine.frustumCulled = false;
  fishingLine.visible = false;
  scene.add(fishingLine);

  // --- 7. 3D CAUGHT FISH SHOWCASE & RELEASE SWIM-AWAY RIGS ---
  const showcaseModels = new Map<FishSpeciesId, Fish3DModelRig>();
  const getOrCreateShowcaseModel = (speciesId: FishSpeciesId): Fish3DModelRig => {
    const existing = showcaseModels.get(speciesId);
    if (existing) return existing;
    const rig = createFish3DModel(speciesId, 1.0);
    rig.root.visible = false;
    scene.add(rig.root);
    showcaseModels.set(speciesId, rig);
    return rig;
  };

  let activeShowcaseSpecies: FishSpeciesId | null = null;
  let showcaseAge = 0;
  let lastPhase = 'idle';

  // Release swim-away state
  let releaseRig: Fish3DModelRig | null = null;
  let releaseTimer = 0;
  const releasePos = new THREE.Vector3();
  const releaseDir = new THREE.Vector3();
  let releaseWaterY = 0;

  const triggerReleaseSwimAway: FishingVisualRig['triggerReleaseSwimAway'] = (
    speciesId,
    waterPos,
    swimDir,
  ) => {
    if (releaseRig) {
      scene.remove(releaseRig.root);
      releaseRig.dispose();
      releaseRig = null;
    }
    releaseRig = createFish3DModel(speciesId, 1.0);
    scene.add(releaseRig.root);
    releasePos.copy(waterPos);
    releaseWaterY = waterPos.y;
    releaseDir.copy(swimDir).setY(0).normalize();
    if (releaseDir.lengthSq() < 0.01) releaseDir.set(0, 0, 1);
    releaseTimer = 2.6;
    triggerSplash(waterPos.x, waterPos.y, waterPos.z, 1.15);
  };

  let ripplePhase = 0;
  let struggleSplashTimer = 0;
  const _camForward = new THREE.Vector3();
  const _camRight = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _showcasePos = new THREE.Vector3();
  const _lineColorCalm = new THREE.Color(0xeeeae0);
  const _lineColorTense = new THREE.Color(0xffb86c);
  const _lineColorDanger = new THREE.Color(0xff5e4d);

  const hideAllShowcase = () => {
    for (const rig of showcaseModels.values()) {
      rig.root.visible = false;
    }
    activeShowcaseSpecies = null;
  };

  const update: FishingVisualRig['update'] = ({
    fishing,
    rodEquipped,
    rodTipPos,
    camera,
    birdEyeActive,
    time,
    dt,
  }) => {
    // 1. Update 3D water splash particles
    for (const p of splashParticles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 9.2 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const frac = p.life / p.maxLife;
      p.mesh.scale.setScalar(0.35 + frac * 0.9);
    }

    // 2. Update release swim-away fish animation
    if (releaseRig && releaseTimer > 0) {
      releaseTimer -= dt;
      const elapsed = 2.6 - releaseTimer;
      if (elapsed < 0.42) {
        // Graceful plop down into the water
        const t = elapsed / 0.42;
        releaseRig.root.position.set(
          releasePos.x + releaseDir.x * t * 0.7,
          releaseWaterY + (1 - t) * 0.55 - t * 0.38,
          releasePos.z + releaseDir.z * t * 0.7,
        );
      } else {
        // Swim steadily away beneath the surface!
        const swimT = elapsed - 0.42;
        releaseRig.root.position.set(
          releasePos.x + releaseDir.x * (0.7 + swimT * 2.8),
          releaseWaterY - 0.38 - Math.min(0.9, swimT * 0.35),
          releasePos.z + releaseDir.z * (0.7 + swimT * 2.8),
        );
      }
      const yaw = Math.atan2(-releaseDir.x, -releaseDir.z);
      releaseRig.root.rotation.set(0, yaw, 0);
      animateFish3DModel(releaseRig, time, 1.8, 0.3);
      if (releaseTimer <= 0) {
        scene.remove(releaseRig.root);
        releaseRig.dispose();
        releaseRig = null;
      }
    }

    // 3. Cast Aim Target Reticle (visible during charging, or subtle guide when aiming at water idle!)
    const showReticle =
      rodEquipped &&
      !birdEyeActive &&
      (fishing.phase === 'charging' || (fishing.phase === 'idle' && fishing.castTargetValid));
    targetGroup.visible = showReticle;
    if (showReticle) {
      targetGroup.position.set(fishing.castTargetX, fishing.castTargetY + 0.07, fishing.castTargetZ);
      const pulse = 1 + Math.sin(time * 5.2) * 0.08 + (fishing.phase === 'charging' ? fishing.castPower * 0.35 : 0);
      targetGroup.scale.set(pulse, 1, pulse);
      outerReticleMat.color.setHex(fishing.castTargetValid ? 0x76e0ea : 0xe07b5a);
      outerReticleMat.opacity = fishing.phase === 'charging' ? 0.85 : 0.38;
      innerReticleMat.opacity = fishing.phase === 'charging' ? 0.9 : 0.42;
    }

    // 4. Caught 3D Fish Showcase right in front of the camera (not flat 2D icon!)
    if (fishing.phase === 'caught' && fishing.hookedSpecimen) {
      const sid = fishing.hookedSpecimen.speciesId;
      if (lastPhase !== 'caught' || activeShowcaseSpecies !== sid) {
        hideAllShowcase();
        activeShowcaseSpecies = sid;
        showcaseAge = 0;
        triggerSplash(fishing.bobberX, fishing.bobberY, fishing.bobberZ, 1.4);
      }
      showcaseAge += dt;
      const rig = getOrCreateShowcaseModel(sid);
      rig.root.visible = !birdEyeActive;

      camera.getWorldDirection(_camForward);
      _camRight.crossVectors(_camForward, camera.up).normalize();
      _camUp.crossVectors(_camRight, _camForward).normalize();

      // Scale realistically relative to specimen size while framing comfortably in view
      const sizeScale = THREE.MathUtils.clamp(0.68 + (fishing.hookedSpecimen.lengthCm / 150) * 0.55, 0.72, 1.24);
      rig.root.scale.setScalar(sizeScale);

      // Smooth arc leap from water up into showcase position in front of the player
      const leapT = Math.min(1, showcaseAge / 0.58);
      const easeOut = 1 - Math.pow(1 - leapT, 3);
      const targetPos = _showcasePos
        .copy(camera.position)
        .addScaledVector(_camForward, 1.18)
        .addScaledVector(_camUp, 0.08 + Math.sin(time * 2.4) * 0.025);

      const startX = fishing.bobberX;
      const startY = fishing.bobberY + 0.25;
      const startZ = fishing.bobberZ;
      const arcBoost = Math.sin(leapT * Math.PI) * 0.65;

      rig.root.position.set(
        THREE.MathUtils.lerp(startX, targetPos.x, easeOut),
        THREE.MathUtils.lerp(startY, targetPos.y, easeOut) + arcBoost,
        THREE.MathUtils.lerp(startZ, targetPos.z, easeOut),
      );

      // Orient fish broadside to the player so stripes, fins & tail shine cleanly in sunlight!
      const baseYaw = Math.atan2(_camRight.x, _camRight.z) + Math.sin(time * 1.15) * 0.28;
      rig.root.rotation.set(Math.sin(time * 2.1) * 0.08, baseYaw, Math.cos(time * 1.6) * 0.06);
      animateFish3DModel(rig, time, 0.9, Math.max(0.15, 0.75 - showcaseAge * 0.35));
    } else if (activeShowcaseSpecies !== null) {
      hideAllShowcase();
    }

    // 5. Active Line, Bobber, Ripples & Underwater Approaching Fish
    const lineActive =
      fishing.phase === 'casting' ||
      fishing.phase === 'waiting' ||
      fishing.phase === 'biting' ||
      fishing.phase === 'reeling';

    bobberGroup.visible = lineActive;
    fishingLine.visible = lineActive;
    const inWater = lineActive && fishing.phase !== 'casting';
    for (const r of rippleMeshes) {
      r.mesh.visible = inWater;
    }

    if (!lineActive) {
      shadowGroup.visible = false;
      for (const b of bubbles) b.mesh.visible = false;
      lastPhase = fishing.phase;
      return;
    }

    const waveY = inWater ? Math.sin(fishing.bobberX * 0.2 + time * 1.9) * 0.065 : 0;
    const biteDip =
      fishing.phase === 'biting'
        ? -0.15 + Math.sin(time * 27) * 0.065
        : fishing.phase === 'reeling'
          ? -0.08 - fishing.lineTension * 0.08 + Math.sin(time * 18) * 0.04
          : 0;

    const bx = fishing.bobberX;
    const by = fishing.bobberY + waveY + biteDip;
    const bz = fishing.bobberZ;

    bobberGroup.position.set(bx, by, bz);
    bobberGroup.rotation.z =
      fishing.phase === 'biting'
        ? Math.sin(time * 25) * 0.5
        : fishing.phase === 'reeling'
          ? fishing.fishDartDir * 0.35
          : Math.sin(time * 2.1) * 0.14;
    sinker.visible = inWater;

    // Rhythmic splashes during bite and vigorous darting fight!
    if (fishing.phase === 'biting' || (fishing.phase === 'reeling' && fishing.fishBehavior !== 'resting')) {
      struggleSplashTimer -= dt;
      if (struggleSplashTimer <= 0) {
        struggleSplashTimer = fishing.phase === 'biting' ? 0.34 : 0.42;
        triggerSplash(bx, fishing.bobberY, bz, fishing.phase === 'biting' ? 0.95 : 0.8 + fishing.lineTension * 0.55);
      }
    }

    // Concentric ripples around bobber
    if (inWater) {
      const rippleSpeed =
        fishing.phase === 'biting'
          ? 2.8
          : fishing.phase === 'reeling'
            ? 2.2
            : 0.65;
      ripplePhase = (ripplePhase + dt * rippleSpeed) % 1;
      const maxScale = fishing.phase === 'biting' ? 5.6 : fishing.phase === 'reeling' ? 4.4 : 2.9;
      for (const r of rippleMeshes) {
        const p = (ripplePhase + r.offset) % 1;
        r.mesh.position.set(bx, fishing.bobberY + 0.055, bz);
        const sc = 0.85 + p * maxScale;
        r.mesh.scale.set(sc, 1, sc);
        r.mat.opacity = (1 - p) * (fishing.phase === 'biting' ? 0.72 : fishing.phase === 'reeling' ? 0.55 : 0.32);
      }

      // Approaching underwater fish shadow circling closer as bite timer drops!
      const showShadow = fishing.phase === 'waiting' || fishing.phase === 'biting' || fishing.phase === 'reeling';
      shadowGroup.visible = showShadow;
      if (showShadow) {
        const urgency =
          fishing.phase === 'waiting' ? THREE.MathUtils.clamp(1 - fishing.biteTimer / 4.5, 0, 1) : 1;
        const orbitR =
          fishing.phase === 'waiting'
            ? THREE.MathUtils.lerp(1.9, 0.32, urgency)
            : fishing.phase === 'biting'
              ? 0.22
              : 0.36;
        const orbitSpeed = fishing.phase === 'waiting' ? 1.15 + urgency * 1.4 : 4.2;
        const ang = time * orbitSpeed;
        const sx = bx + Math.cos(ang) * orbitR;
        const sz = bz + Math.sin(ang) * orbitR;
        shadowGroup.position.set(sx, fishing.bobberY - 0.38, sz);
        shadowGroup.rotation.y = Math.atan2(-(-Math.sin(ang)), -(Math.cos(ang)));
        shadowTail.rotation.y = Math.sin(time * (8 + urgency * 10)) * 0.45;
        shadowMat.opacity = 0.22 + urgency * 0.34;
      }

      // Occasional rising bubbles around the bait
      for (const b of bubbles) {
        b.phase = (b.phase + dt * (fishing.phase === 'biting' ? 1.4 : 0.42)) % 1;
        b.mesh.visible = true;
        b.mesh.position.set(
          bx + b.ox * (1 + b.phase * 0.5) + Math.sin(time * 3 + b.phase * 6) * 0.04,
          fishing.bobberY - 0.52 + b.phase * 0.52,
          bz + b.oz * (1 + b.phase * 0.5),
        );
        b.mesh.scale.setScalar(0.45 + b.phase * 0.85);
      }
    } else {
      shadowGroup.visible = false;
      for (const b of bubbles) b.mesh.visible = false;
    }

    // Dynamic catenary-to-taut 3D fishing line from rod tip -> bobber (with subtle tension tint!)
    if (fishing.phase === 'reeling') {
      if (fishing.lineTension > 0.72) {
        lineMat.color.copy(_lineColorTense).lerp(_lineColorDanger, (fishing.lineTension - 0.72) / 0.28);
      } else {
        lineMat.color.copy(_lineColorCalm).lerp(_lineColorTense, fishing.lineTension / 0.72);
      }
    } else {
      lineMat.color.copy(_lineColorCalm);
    }

    const posAttr = lineGeo.attributes.position as THREE.BufferAttribute;
    const dist = Math.hypot(bx - rodTipPos.x, bz - rodTipPos.z);
    const sag =
      fishing.phase === 'reeling'
        ? Math.max(0.03, (1 - fishing.lineTension) * 0.24)
        : fishing.phase === 'biting'
          ? 0.09
          : fishing.phase === 'casting'
            ? 0.35
            : Math.min(1.15, 0.36 + dist * 0.035);
    const windSway = fishing.phase === 'waiting' ? Math.sin(time * 1.4) * 0.09 : 0;

    for (let i = 0; i < linePoints; i++) {
      const t = i / (linePoints - 1);
      const arch = Math.sin(t * Math.PI);
      const x = THREE.MathUtils.lerp(rodTipPos.x, bx, t) + arch * windSway;
      const z = THREE.MathUtils.lerp(rodTipPos.z, bz, t);
      const linearY = THREE.MathUtils.lerp(rodTipPos.y, by + 0.16, t);
      posAttr.setXYZ(i, x, linearY - arch * sag, z);
    }
    posAttr.needsUpdate = true;

    lastPhase = fishing.phase;
  };

  return {
    triggerSplash,
    triggerReleaseSwimAway,
    update,
    dispose: () => {
      scene.remove(targetGroup, bobberGroup, fishingLine, shadowGroup);
      rippleMeshes.forEach((r) => scene.remove(r.mesh));
      bubbles.forEach((b) => scene.remove(b.mesh));
      splashParticles.forEach((p) => scene.remove(p.mesh));
      for (const rig of showcaseModels.values()) {
        scene.remove(rig.root);
        rig.dispose();
      }
      showcaseModels.clear();
      if (releaseRig) {
        scene.remove(releaseRig.root);
        releaseRig.dispose();
        releaseRig = null;
      }
      disposables.forEach((d) => d.dispose());
    },
  };
}
