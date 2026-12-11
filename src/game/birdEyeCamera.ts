import * as THREE from 'three';
import { groundHeightAt, WATER_LEVEL } from './terrainMath';

export interface BirdEyeOrbitState {
  targetX: number;
  targetZ: number;
  yaw: number; // Radians around Y axis
  pitch: number; // Elevation angle from horizontal (0.38 .. 1.38 rad)
  distance: number; // Orbit arm distance (18 .. 145 m)
}

export const BIRD_EYE_LIMITS = {
  minPitch: 0.36,
  maxPitch: 1.42,
  minDistance: 10,
  maxDistance: 148,
  maxPanRadius: 96,
  defaultTargetX: 0,
  defaultTargetZ: 2,
  defaultYaw: 0.28,
  defaultPitch: 0.86,
  defaultDistance: 108,
} as const;

export function createDefaultBirdEyeOrbit(): BirdEyeOrbitState {
  return {
    targetX: BIRD_EYE_LIMITS.defaultTargetX,
    targetZ: BIRD_EYE_LIMITS.defaultTargetZ,
    yaw: BIRD_EYE_LIMITS.defaultYaw,
    pitch: BIRD_EYE_LIMITS.defaultPitch,
    distance: BIRD_EYE_LIMITS.defaultDistance,
  };
}

/**
 * Pure orbital & pan constraint solver for Bird's-Eye Island Exploration mode.
 * Computes exact world camera coordinates while preventing terrain clipping or leaving island airspace.
 */
export function clampBirdEyeOrbit(state: BirdEyeOrbitState): BirdEyeOrbitState {
  const rad = Math.hypot(state.targetX, state.targetZ);
  let tx = state.targetX;
  let tz = state.targetZ;
  if (rad > BIRD_EYE_LIMITS.maxPanRadius) {
    const scale = BIRD_EYE_LIMITS.maxPanRadius / rad;
    tx *= scale;
    tz *= scale;
  }
  return {
    targetX: tx,
    targetZ: tz,
    yaw: state.yaw,
    pitch: THREE.MathUtils.clamp(state.pitch, BIRD_EYE_LIMITS.minPitch, BIRD_EYE_LIMITS.maxPitch),
    distance: THREE.MathUtils.clamp(
      state.distance,
      BIRD_EYE_LIMITS.minDistance,
      BIRD_EYE_LIMITS.maxDistance,
    ),
  };
}

export function computeBirdEyeCameraTransform(
  orbit: BirdEyeOrbitState,
  outPos: THREE.Vector3,
  outTarget: THREE.Vector3,
): void {
  const clamped = clampBirdEyeOrbit(orbit);
  const groundAtTarget = Math.max(WATER_LEVEL, groundHeightAt(clamped.targetX, clamped.targetZ));
  outTarget.set(clamped.targetX, groundAtTarget * 0.45 + 1.2, clamped.targetZ);

  const horiz = Math.cos(clamped.pitch) * clamped.distance;
  const vert = Math.sin(clamped.pitch) * clamped.distance;
  const camX = outTarget.x + Math.sin(clamped.yaw) * horiz;
  const camZ = outTarget.z + Math.cos(clamped.yaw) * horiz;
  const localGround = Math.max(WATER_LEVEL, groundHeightAt(camX, camZ));
  const camY = Math.max(localGround + 4.5, outTarget.y + vert);

  outPos.set(camX, camY, camZ);
}

/**
 * Intersects a 3D world ray with the sculpted island terrain heightfield (and ocean surface).
 * Uses coarse ray-marching followed by binary-search refinement for exact mountain/beach/water hits.
 */
export function intersectRayWithIslandSurface(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  outHit: THREE.Vector3,
): boolean {
  // Ignore rays pointing up into the sky or nearly parallel to the horizon
  if (dir.y >= -0.025) return false;

  const maxDist = 420;
  const step = 2.0;
  let prevT = 0;
  let prevDelta = origin.y - Math.max(WATER_LEVEL, groundHeightAt(origin.x, origin.z));

  for (let t = step; t <= maxDist; t += step) {
    const x = origin.x + dir.x * t;
    const y = origin.y + dir.y * t;
    const z = origin.z + dir.z * t;
    const surfY = Math.max(WATER_LEVEL, groundHeightAt(x, z));
    const delta = y - surfY;

    if (delta <= 0 && prevDelta >= 0) {
      // Binary search refinement between prevT and t for sub-centimeter accuracy
      let lo = prevT;
      let hi = t;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) * 0.5;
        const mx = origin.x + dir.x * mid;
        const my = origin.y + dir.y * mid;
        const mz = origin.z + dir.z * mid;
        const mSurf = Math.max(WATER_LEVEL, groundHeightAt(mx, mz));
        if (my - mSurf <= 0) hi = mid;
        else lo = mid;
      }
      const hitT = (lo + hi) * 0.5;
      const hx = origin.x + dir.x * hitT;
      const hz = origin.z + dir.z * hitT;
      outHit.set(hx, Math.max(WATER_LEVEL, groundHeightAt(hx, hz)), hz);
      return true;
    }

    prevT = t;
    prevDelta = delta;
  }

  // Fallback to flat ocean plane if ray exits beyond terrain radius
  const tWater = (WATER_LEVEL - origin.y) / dir.y;
  if (tWater > 0 && tWater < 600) {
    outHit.set(origin.x + dir.x * tWater, WATER_LEVEL, origin.z + dir.z * tWater);
    return true;
  }
  return false;
}

/**
 * Pure cursor-anchored zoom solver: scales orbit distance and shifts the orbit target so the
 * world point `(anchorX, anchorZ)` under the mouse pointer stays anchored beneath the cursor
 * during both zooming in and zooming out.
 */
export function applyCursorAnchoredZoom(
  orbit: BirdEyeOrbitState,
  deltaY: number,
  anchor?: { x: number; z: number } | null,
): BirdEyeOrbitState {
  if (Math.abs(deltaY) < 1e-4) return orbit;
  const factor = 1 + Math.sign(deltaY) * Math.min(0.18, Math.abs(deltaY) * 0.0014);
  const prevDist = orbit.distance;
  const nextDist = THREE.MathUtils.clamp(
    prevDist * factor,
    BIRD_EYE_LIMITS.minDistance,
    BIRD_EYE_LIMITS.maxDistance,
  );

  if (!anchor || Math.abs(nextDist - prevDist) < 1e-5) {
    return clampBirdEyeOrbit({ ...orbit, distance: nextDist });
  }

  // Clamp anchor within island exploration airspace so far ocean clicks stay graceful
  let ax = anchor.x;
  let az = anchor.z;
  const aRad = Math.hypot(ax, az);
  if (aRad > BIRD_EYE_LIMITS.maxPanRadius) {
    const s = BIRD_EYE_LIMITS.maxPanRadius / aRad;
    ax *= s;
    az *= s;
  }

  const ratio = nextDist / prevDist;
  const nextTargetX = ax + (orbit.targetX - ax) * ratio;
  const nextTargetZ = az + (orbit.targetZ - az) * ratio;

  return clampBirdEyeOrbit({
    ...orbit,
    targetX: nextTargetX,
    targetZ: nextTargetZ,
    distance: nextDist,
  });
}

export interface BirdEyeCameraController {
  isActive: () => boolean;
  isTransitioning: () => boolean;
  getBlendAlpha: () => number;
  enter: (instant?: boolean) => void;
  exit: () => void;
  resetView: () => void;
  rotateBy: (deltaX: number, deltaY: number) => void;
  zoomBy: (deltaY: number, cursorNdcX?: number, cursorNdcY?: number, camera?: THREE.PerspectiveCamera) => void;
  panByInput: (forward: number, right: number, dt: number) => void;
  update: (params: {
    dt: number;
    time: number;
    fpCamPos: THREE.Vector3;
    fpCamQuat: THREE.Quaternion;
    playerPos: THREE.Vector3;
    playerYaw: number;
    camera: THREE.PerspectiveCamera;
  }) => boolean;
  dispose: () => void;
}

/**
 * Dedicated Free-Roaming 3D Bird's-Eye Island Exploration Camera Controller.
 * Reuses the existing Three.js scene and camera without duplicating geometry,
 * smoothly interpolates in/out of First-Person View, and renders a subtle
 * directional player-location marker strictly while aerial mode is active.
 */
export function createBirdEyeCameraController(scene: THREE.Scene): BirdEyeCameraController {
  let active = false;
  let blendAlpha = 0; // 0 = pure first-person, 1 = full aerial bird's-eye

  let desiredOrbit = createDefaultBirdEyeOrbit();
  let currentOrbit = createDefaultBirdEyeOrbit();

  // Subtle 3D Player Location Marker (small crisp chevron + ring visible ONLY in Bird's-Eye View!)
  const markerGroup = new THREE.Group();
  markerGroup.name = 'BirdEyePlayerMarker';
  markerGroup.visible = false;
  scene.add(markerGroup);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const ringGeo = track(new THREE.RingGeometry(0.55, 0.82, 24));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf4c372,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthTest: false,
    }),
  );
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.renderOrder = 20;
  markerGroup.add(ringMesh);

  // Small crisp directional chevron indicating player facing direction (-Z when yaw=0, +Z when yaw=PI)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 1.38);
  arrowShape.lineTo(0.54, 0.35);
  arrowShape.lineTo(0, 0.62);
  arrowShape.lineTo(-0.54, 0.35);
  arrowShape.closePath();
  const arrowGeo = track(new THREE.ShapeGeometry(arrowShape));
  arrowGeo.rotateX(Math.PI / 2); // Maps +Y shape tip -> +Z; wait: rotateX(-PI/2) maps +Y -> -Z (player forward when yaw=0!)
  arrowGeo.rotateX(-Math.PI); // Net rotateX(-PI/2): +Y tip now points along -Z!
  const arrowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe4b3,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthTest: false,
    }),
  );
  const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
  arrowMesh.position.y = 0.08;
  arrowMesh.renderOrder = 21;
  markerGroup.add(arrowMesh);

  // Subtle vertical beacon pin connecting ground to marker ring
  const pinGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8));
  const pinMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf4c372,
      transparent: true,
      opacity: 0.55,
      depthTest: false,
    }),
  );
  const pinMesh = new THREE.Mesh(pinGeo, pinMat);
  pinMesh.position.y = -1.1;
  pinMesh.renderOrder = 19;
  markerGroup.add(pinMesh);

  // Scratch math objects (zero allocations in tick!)
  const _aerialPos = new THREE.Vector3();
  const _aerialTarget = new THREE.Vector3();
  const _fpLookDir = new THREE.Vector3();
  const _fpLookTarget = new THREE.Vector3();
  const _blendedTarget = new THREE.Vector3();
  const _raycaster = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _zoomHit = new THREE.Vector3();

  const enter: BirdEyeCameraController['enter'] = (instant = false) => {
    active = true;
    // Start cleanly centered on the full island overview so player sees house, mountain, beach, shed & shipwreck
    desiredOrbit = createDefaultBirdEyeOrbit();
    currentOrbit = { ...desiredOrbit };
    if (instant) {
      blendAlpha = 1;
    }
  };

  const exit: BirdEyeCameraController['exit'] = () => {
    active = false;
  };

  const resetView: BirdEyeCameraController['resetView'] = () => {
    desiredOrbit = createDefaultBirdEyeOrbit();
  };

  const rotateBy: BirdEyeCameraController['rotateBy'] = (deltaX, deltaY) => {
    desiredOrbit.yaw -= deltaX * 0.0055;
    desiredOrbit.pitch = THREE.MathUtils.clamp(
      desiredOrbit.pitch + deltaY * 0.0048,
      BIRD_EYE_LIMITS.minPitch,
      BIRD_EYE_LIMITS.maxPitch,
    );
  };

  const zoomBy: BirdEyeCameraController['zoomBy'] = (deltaY, cursorNdcX, cursorNdcY, camera) => {
    let anchor: { x: number; z: number } | null = null;
    if (
      camera &&
      typeof cursorNdcX === 'number' &&
      typeof cursorNdcY === 'number' &&
      Number.isFinite(cursorNdcX) &&
      Number.isFinite(cursorNdcY)
    ) {
      _ndc.set(cursorNdcX, cursorNdcY);
      _raycaster.setFromCamera(_ndc, camera);
      if (intersectRayWithIslandSurface(_raycaster.ray.origin, _raycaster.ray.direction, _zoomHit)) {
        anchor = { x: _zoomHit.x, z: _zoomHit.z };
      }
    }
    desiredOrbit = applyCursorAnchoredZoom(desiredOrbit, deltaY, anchor);
  };

  const panByInput: BirdEyeCameraController['panByInput'] = (forward, right, dt) => {
    if (Math.abs(forward) < 0.01 && Math.abs(right) < 0.01) return;
    // Pan speed scales naturally with zoom distance so close inspection feels precise & wide overview feels brisk
    const speed = THREE.MathUtils.lerp(18, 62, (currentOrbit.distance - 16) / 132);
    const fwdX = -Math.sin(currentOrbit.yaw);
    const fwdZ = -Math.cos(currentOrbit.yaw);
    const rightX = Math.cos(currentOrbit.yaw);
    const rightZ = -Math.sin(currentOrbit.yaw);
    desiredOrbit.targetX += (fwdX * forward + rightX * right) * speed * dt;
    desiredOrbit.targetZ += (fwdZ * forward + rightZ * right) * speed * dt;
    desiredOrbit = clampBirdEyeOrbit(desiredOrbit);
  };

  const update: BirdEyeCameraController['update'] = ({
    dt,
    time,
    fpCamPos,
    fpCamQuat,
    playerPos,
    playerYaw,
    camera,
  }) => {
    const targetAlpha = active ? 1 : 0;
    blendAlpha = THREE.MathUtils.damp(blendAlpha, targetAlpha, active ? 6.2 : 7.5, dt);
    if (!active && blendAlpha < 0.004) {
      blendAlpha = 0;
      markerGroup.visible = false;
      return false;
    }

    // Smoothly damp aerial orbit parameters
    currentOrbit.targetX = THREE.MathUtils.damp(currentOrbit.targetX, desiredOrbit.targetX, 7.5, dt);
    currentOrbit.targetZ = THREE.MathUtils.damp(currentOrbit.targetZ, desiredOrbit.targetZ, 7.5, dt);
    currentOrbit.yaw = THREE.MathUtils.damp(currentOrbit.yaw, desiredOrbit.yaw, 9.5, dt);
    currentOrbit.pitch = THREE.MathUtils.damp(currentOrbit.pitch, desiredOrbit.pitch, 9.5, dt);
    currentOrbit.distance = THREE.MathUtils.damp(currentOrbit.distance, desiredOrbit.distance, 8.5, dt);

    computeBirdEyeCameraTransform(currentOrbit, _aerialPos, _aerialTarget);

    // Zero-roll target interpolation keeps the horizon 100% level throughout takeoff & landing!
    const t = blendAlpha * blendAlpha * (3 - 2 * blendAlpha);
    _fpLookDir.set(0, 0, -1).applyQuaternion(fpCamQuat);
    _fpLookTarget.copy(fpCamPos).addScaledVector(_fpLookDir, 22);
    _blendedTarget.lerpVectors(_fpLookTarget, _aerialTarget, t);

    camera.position.lerpVectors(fpCamPos, _aerialPos, t);
    camera.up.set(0, 1, 0);
    camera.lookAt(_blendedTarget);
    camera.updateMatrixWorld(true);

    // Update subtle Player Location Marker (scaled gently with camera altitude so it stays small & readable)
    markerGroup.visible = blendAlpha > 0.14;
    if (markerGroup.visible) {
      const markerScale = THREE.MathUtils.clamp(currentOrbit.distance / 52, 0.72, 2.2);
      markerGroup.position.set(
        playerPos.x,
        playerPos.y + 2.4 + Math.sin(time * 2.2) * 0.08,
        playerPos.z,
      );
      markerGroup.rotation.y = playerYaw;
      markerGroup.scale.setScalar(markerScale);
      const fade = Math.min(1, (blendAlpha - 0.14) / 0.35);
      ringMat.opacity = 0.85 * fade;
      arrowMat.opacity = 0.94 * fade;
      pinMat.opacity = 0.45 * fade;
    }

    return true;
  };

  return {
    isActive: () => active,
    isTransitioning: () => blendAlpha > 0.004 && blendAlpha < 0.996,
    getBlendAlpha: () => blendAlpha,
    enter,
    exit,
    resetView,
    rotateBy,
    zoomBy,
    panByInput,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(markerGroup);
    },
  };
}
