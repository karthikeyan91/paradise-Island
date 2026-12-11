import * as THREE from 'three';
import type { FishingStateData } from './types';

export interface FishingVisualRig {
  update: (params: {
    fishing: FishingStateData;
    rodTipPos: THREE.Vector3;
    time: number;
    dt: number;
  }) => void;
  dispose: () => void;
}

export function createFishingVisuals(scene: THREE.Scene): FishingVisualRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Sculpted Red & White Cork Bobber
  const bobberGroup = new THREE.Group();
  const topHalf = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.09, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2)),
    track(new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.35 })),
  );
  const botHalf = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.09, 12, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
    track(new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.42 })),
  );
  const stem = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6)),
    track(new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.5 })),
  );
  stem.position.y = 0.09;
  bobberGroup.add(topHalf, botHalf, stem);
  bobberGroup.visible = false;
  scene.add(bobberGroup);

  // Concentric Water Ripple Rings around bobber (pulses strongly on bite!)
  const ringGeo = track(new THREE.RingGeometry(0.14, 0.22, 24));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xe6f7fa,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const rippleMesh = new THREE.Mesh(ringGeo, ringMat);
  rippleMesh.visible = false;
  rippleMesh.renderOrder = 3;
  scene.add(rippleMesh);

  // Catenary 3D Fishing Line from Rod Tip to Bobber
  const linePoints = 16;
  const linePositions = new Float32Array(linePoints * 3);
  const lineGeo = track(new THREE.BufferGeometry());
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = track(
    new THREE.LineBasicMaterial({
      color: 0xeae6dc,
      transparent: true,
      opacity: 0.78,
    }),
  );
  const fishingLine = new THREE.Line(lineGeo, lineMat);
  fishingLine.frustumCulled = false;
  fishingLine.visible = false;
  scene.add(fishingLine);

  let ripplePhase = 0;

  const update: FishingVisualRig['update'] = ({ fishing, rodTipPos, time, dt }) => {
    const active =
      fishing.phase === 'casting' ||
      fishing.phase === 'waiting' ||
      fishing.phase === 'biting' ||
      fishing.phase === 'reeling';

    bobberGroup.visible = active;
    fishingLine.visible = active;
    rippleMesh.visible = active && fishing.phase !== 'casting';

    if (!active) return;

    const waveY = Math.sin(fishing.bobberX * 0.2 + time * 1.9) * 0.07;
    const biteDip =
      fishing.phase === 'biting'
        ? -0.14 + Math.sin(time * 28) * 0.06
        : fishing.phase === 'reeling'
          ? -0.05 + Math.sin(time * 16) * 0.04
          : 0;

    const bx = fishing.bobberX;
    const by = fishing.bobberY + waveY + biteDip;
    const bz = fishing.bobberZ;

    bobberGroup.position.set(bx, by, bz);
    bobberGroup.rotation.z =
      fishing.phase === 'biting' ? Math.sin(time * 24) * 0.45 : Math.sin(time * 2.2) * 0.14;

    // Update expanding ripple ring
    const rippleSpeed = fishing.phase === 'biting' ? 3.2 : fishing.phase === 'reeling' ? 2.4 : 0.7;
    ripplePhase = (ripplePhase + dt * rippleSpeed) % 1;
    rippleMesh.position.set(bx, 0.06, bz);
    const maxScale = fishing.phase === 'biting' ? 5.2 : 2.8;
    const sc = 1 + ripplePhase * maxScale;
    rippleMesh.scale.set(sc, 1, sc);
    ringMat.opacity = (1 - ripplePhase) * (fishing.phase === 'biting' ? 0.8 : 0.35);

    // Update curved fishing line from rod tip -> bobber
    const posAttr = lineGeo.attributes.position as THREE.BufferAttribute;
    const sag = fishing.phase === 'reeling' || fishing.phase === 'biting' ? 0.12 : 0.68;
    for (let i = 0; i < linePoints; i++) {
      const t = i / (linePoints - 1);
      const x = THREE.MathUtils.lerp(rodTipPos.x, bx, t);
      const z = THREE.MathUtils.lerp(rodTipPos.z, bz, t);
      const linearY = THREE.MathUtils.lerp(rodTipPos.y, by + 0.14, t);
      const droop = Math.sin(t * Math.PI) * sag;
      posAttr.setXYZ(i, x, linearY - droop, z);
    }
    posAttr.needsUpdate = true;
  };

  return {
    update,
    dispose: () => {
      scene.remove(bobberGroup, rippleMesh, fishingLine);
      disposables.forEach((d) => d.dispose());
    },
  };
}
