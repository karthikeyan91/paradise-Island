import * as THREE from 'three';
import { ITEM_CATALOG } from './gameLogic';
import type { TextureBundle } from './textures';
import type { CampfireData } from './types';

interface CampfireVisualNode {
  id: string;
  group: THREE.Group;
  kindlingGroup: THREE.Group;
  fireGroup: THREE.Group;
  grillGroup: THREE.Group;
  cookFishGroup: THREE.Group;
  cookFishMat: THREE.MeshStandardMaterial;
  cookCrabGroup: THREE.Group;
  cookCrabMat: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
  flames: THREE.Sprite[];
  smokes: { sprite: THREE.Sprite; age: number; driftX: number; driftZ: number }[];
  embers: { mesh: THREE.Mesh; age: number; vx: number; vz: number }[];
  seatPos: THREE.Vector3;
}

export interface CampfireVisualSystem {
  sync: (campfires: CampfireData[]) => void;
  update: (time: number, dt: number, isNight: boolean) => void;
  getSeatPos: (campfireId: string) => THREE.Vector3 | null;
  dispose: () => void;
}

export function createCampfireVisualSystem(
  scene: THREE.Scene,
  textures: TextureBundle,
): CampfireVisualSystem {
  const nodes = new Map<string, CampfireVisualNode>();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared geometries & materials
  const stoneGeo = track(new THREE.DodecahedronGeometry(0.19, 1));
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6c7276,
      bumpMap: textures.rockBump,
      bumpScale: 0.04,
      roughness: 0.88,
    }),
  );
  const logGeo = track(new THREE.CylinderGeometry(0.055, 0.07, 0.82, 7));
  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6b4628,
      map: textures.woodAlbedo,
      roughness: 0.88,
    }),
  );
  const leafMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb88b3d,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  const emberBedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b1808,
      emissive: 0xff5a14,
      emissiveIntensity: 1.6,
      roughness: 0.95,
    }),
  );
  const ironMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x383e42,
      roughness: 0.4,
      metalness: 0.82,
    }),
  );
  const emberParticleGeo = track(new THREE.SphereGeometry(0.022, 5, 5));
  const emberParticleMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffb340,
    }),
  );
  const flameSpriteMat = track(
    new THREE.SpriteMaterial({
      map: textures.softGlow,
      color: 0xff9a34,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const smokeSpriteMat = track(
    new THREE.SpriteMaterial({
      map: textures.smokePuff,
      color: 0xc8c5be,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  const benchGeo = track(new THREE.CylinderGeometry(0.18, 0.21, 1.45, 9));

  const cookedColor = new THREE.Color(0xb26528);
  const cookedCrabColor = new THREE.Color(0xe0481e);
  const rawColor = new THREE.Color();

  const buildCampfireNode = (cf: CampfireData): CampfireVisualNode => {
    const group = new THREE.Group();
    group.position.set(cf.x, cf.y, cf.z);
    scene.add(group);

    // 1. Circular Stone Ring (10 natural coastal stones)
    const ringCount = 10;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, stoneMat);
      st.position.set(Math.cos(a) * 0.68, 0.1, Math.sin(a) * 0.68);
      st.scale.set(1.15, 0.65 + (i % 3) * 0.08, 0.95);
      st.rotation.y = a + i * 0.5;
      st.castShadow = true;
      st.receiveShadow = true;
      group.add(st);
    }

    // Cozy driftwood sitting log beside the campfire (facing the fire & ocean!)
    const bench = new THREE.Mesh(benchGeo, woodMat);
    bench.rotation.z = Math.PI / 2;
    bench.position.set(0, 0.18, -1.75);
    bench.castShadow = true;
    bench.receiveShadow = true;
    group.add(bench);

    // 2. Kindling (Dry leaves + tepee wooden branches)
    const kindlingGroup = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const lg = new THREE.Mesh(logGeo, woodMat);
      lg.position.set(Math.cos(a) * 0.22, 0.26, Math.sin(a) * 0.22);
      lg.rotation.z = Math.cos(a) * 0.58;
      lg.rotation.x = -Math.sin(a) * 0.58;
      lg.castShadow = true;
      kindlingGroup.add(lg);
    }
    const leaves = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.48, 0.08, 10)), leafMat);
    leaves.position.y = 0.06;
    kindlingGroup.add(leaves);
    group.add(kindlingGroup);

    // 3. Lit Fire Effects (Ember bed, layered flames, smoke, sparks, warm PointLight)
    const fireGroup = new THREE.Group();
    const emberBed = new THREE.Mesh(track(new THREE.CircleGeometry(0.46, 12)), emberBedMat);
    emberBed.rotation.x = -Math.PI / 2;
    emberBed.position.y = 0.04;
    fireGroup.add(emberBed);

    const flames: THREE.Sprite[] = [];
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(flameSpriteMat.clone());
      sp.position.set((Math.random() - 0.5) * 0.24, 0.35 + i * 0.11, (Math.random() - 0.5) * 0.24);
      const s = 0.65 - i * 0.07;
      sp.scale.set(s, s * 1.35, 1);
      fireGroup.add(sp);
      flames.push(sp);
    }

    const smokes: CampfireVisualNode['smokes'] = [];
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(smokeSpriteMat.clone());
      fireGroup.add(sp);
      smokes.push({
        sprite: sp,
        age: (i / 6) * 3.0,
        driftX: (Math.random() - 0.5) * 0.22,
        driftZ: (Math.random() - 0.5) * 0.22,
      });
    }

    const embers: CampfireVisualNode['embers'] = [];
    for (let i = 0; i < 8; i++) {
      const em = new THREE.Mesh(emberParticleGeo, emberParticleMat);
      fireGroup.add(em);
      embers.push({
        mesh: em,
        age: Math.random() * 2,
        vx: (Math.random() - 0.5) * 0.3,
        vz: (Math.random() - 0.5) * 0.3,
      });
    }

    const light = new THREE.PointLight(0xff8c2b, 5.5, 18, 1.5);
    light.position.set(0, 0.95, 0);
    fireGroup.add(light);
    group.add(fireGroup);

    // 4. Optional Simple Cooking Grill Rack (Wood tripod + grate)
    const grillGroup = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.035, 1.15, 6)), woodMat);
      post.position.set(Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55);
      post.rotation.z = Math.cos(a) * 0.36;
      post.rotation.x = -Math.sin(a) * 0.36;
      grillGroup.add(post);
    }
    const grateRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.018, 6, 16)), ironMat);
    grateRing.rotation.x = Math.PI / 2;
    grateRing.position.y = 0.62;
    grillGroup.add(grateRing);
    for (let b = -3; b <= 3; b++) {
      const len = Math.sqrt(Math.max(0.04, 0.42 * 0.42 - (b * 0.1) ** 2)) * 2;
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, len, 5)), ironMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 0.62, b * 0.1);
      grillGroup.add(bar);
    }
    grillGroup.visible = false;
    group.add(grillGroup);

    // 5. Cooking Fish Visual over the fire / grill
    const cookFishGroup = new THREE.Group();
    const cookFishMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd95d4a,
        roughness: 0.35,
        metalness: 0.12,
      }),
    );
    const fBody = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 12, 10)), cookFishMat);
    fBody.scale.set(0.45, 0.85, 2.3);
    cookFishGroup.add(fBody);
    const fTail = new THREE.Mesh(track(new THREE.ConeGeometry(0.065, 0.12, 4)), cookFishMat);
    fTail.rotation.x = -Math.PI / 2;
    fTail.scale.set(0.3, 1, 1);
    fTail.position.z = 0.2;
    cookFishGroup.add(fTail);
    // Horizontal roasting skewer spit if cooking directly without grill
    const spit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 6)), woodMat);
    spit.rotation.z = Math.PI / 2;
    cookFishGroup.add(spit);
    cookFishGroup.position.set(0, 0.66, 0);
    cookFishGroup.rotation.x = Math.PI / 2;
    cookFishGroup.visible = false;
    group.add(cookFishGroup);

    // 5B. Cooking Beach Crab Visual over the fire / grill
    const cookCrabGroup = new THREE.Group();
    const cookCrabMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xc84b2c,
        roughness: 0.42,
        metalness: 0.06,
      }),
    );
    const cShell = new THREE.Mesh(track(new THREE.SphereGeometry(0.13, 12, 8)), cookCrabMat);
    cShell.scale.set(1.22, 0.44, 0.92);
    cookCrabGroup.add(cShell);
    const cLegGeo = track(new THREE.BoxGeometry(0.14, 0.02, 0.022));
    for (let li = 0; li < 3; li++) {
      const lz = 0.04 - li * 0.06;
      const legL = new THREE.Mesh(cLegGeo, cookCrabMat);
      legL.position.set(-0.16, -0.02, lz);
      legL.rotation.z = 0.28;
      const legR = new THREE.Mesh(cLegGeo, cookCrabMat);
      legR.position.set(0.16, -0.02, lz);
      legR.rotation.z = -0.28;
      cookCrabGroup.add(legL, legR);
    }
    const cClawGeo = track(new THREE.ConeGeometry(0.032, 0.088, 6));
    for (const side of [-1, 1]) {
      const claw = new THREE.Mesh(cClawGeo, cookCrabMat);
      claw.rotation.x = Math.PI * 0.5;
      claw.rotation.z = side * 0.35;
      claw.position.set(side * 0.14, 0.01, 0.13);
      cookCrabGroup.add(claw);
    }
    const crabSpit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 6)), woodMat);
    crabSpit.rotation.z = Math.PI / 2;
    cookCrabGroup.add(crabSpit);
    cookCrabGroup.position.set(0, 0.66, 0);
    cookCrabGroup.visible = false;
    group.add(cookCrabGroup);

    return {
      id: cf.id,
      group,
      kindlingGroup,
      fireGroup,
      grillGroup,
      cookFishGroup,
      cookFishMat,
      cookCrabGroup,
      cookCrabMat,
      light,
      flames,
      smokes,
      embers,
      seatPos: new THREE.Vector3(cf.x, cf.y + 1.08, cf.z - 1.75),
    };
  };

  let cachedList: CampfireData[] = [];

  const sync: CampfireVisualSystem['sync'] = (campfires) => {
    cachedList = campfires;
    const validIds = new Set(campfires.map((c) => c.id));
    for (const [id, node] of nodes.entries()) {
      if (!validIds.has(id)) {
        scene.remove(node.group);
        nodes.delete(id);
      }
    }
    for (const cf of campfires) {
      let node = nodes.get(cf.id);
      if (!node) {
        node = buildCampfireNode(cf);
        nodes.set(cf.id, node);
      }
      node.kindlingGroup.visible = cf.stage === 'kindling' || cf.stage === 'lit';
      node.fireGroup.visible = cf.stage === 'lit';
      node.grillGroup.visible = cf.hasGrill;

      if (cf.cooking) {
        const isCrab = cf.cooking.fishId === 'raw_crab';
        node.cookFishGroup.visible = !isCrab;
        node.cookCrabGroup.visible = isCrab;
        const def = ITEM_CATALOG[cf.cooking.fishId];
        rawColor.setHex(def?.fishColor ?? 0xd95d4a);
        if (isCrab) {
          node.cookCrabGroup.position.y = cf.hasGrill ? 0.67 : 0.61;
          node.cookCrabMat.color.copy(rawColor).lerp(cookedCrabColor, cf.cooking.progress);
          node.cookCrabMat.roughness = 0.4 + cf.cooking.progress * 0.42;
        } else {
          node.cookFishGroup.position.y = cf.hasGrill ? 0.68 : 0.62;
          node.cookFishMat.color.copy(rawColor).lerp(cookedColor, cf.cooking.progress);
          node.cookFishMat.roughness = 0.34 + cf.cooking.progress * 0.48;
        }
      } else {
        node.cookFishGroup.visible = false;
        node.cookCrabGroup.visible = false;
      }
    }
  };

  const update: CampfireVisualSystem['update'] = (time, dt, isNight) => {
    for (const cf of cachedList) {
      const node = nodes.get(cf.id);
      if (!node || cf.stage !== 'lit') continue;

      const fuelScale = 0.65 + (cf.fuel / 100) * 0.55;
      const flicker =
        0.88 + Math.sin(time * 13.7 + cf.x) * 0.08 + Math.sin(time * 23.1 + cf.z) * 0.05;
      node.light.intensity = (isNight ? 8.2 : 4.2) * fuelScale * flicker;

      node.flames.forEach((sp, i) => {
        const phase = time * (7.5 + i * 1.1) + i * 1.7;
        const s = (0.58 - i * 0.055) * fuelScale * (0.9 + Math.sin(phase) * 0.16);
        sp.scale.set(s, s * 1.45, 1);
        sp.position.x = Math.sin(phase * 0.8) * 0.11;
        sp.position.z = Math.cos(phase * 0.7) * 0.11;
        sp.position.y = (0.28 + i * 0.11) * fuelScale + Math.sin(phase) * 0.04;
      });

      for (const sm of node.smokes) {
        sm.age = (sm.age + dt * 0.55) % 3.0;
        const frac = sm.age / 3.0;
        sm.sprite.position.set(
          sm.driftX * frac * 3.2 + Math.sin(time + sm.age) * 0.12,
          0.75 + frac * 3.2,
          sm.driftZ * frac * 3.2,
        );
        const sc = 0.42 + frac * 1.25;
        sm.sprite.scale.set(sc, sc, 1);
        (sm.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(frac * Math.PI) * 0.32;
      }

      for (const em of node.embers) {
        em.age = (em.age + dt * 0.9) % 2.0;
        const f = em.age / 2.0;
        em.mesh.position.set(
          em.vx * f * 2.4 + Math.sin(time * 4 + em.age * 5) * 0.08,
          0.35 + f * 2.1,
          em.vz * f * 2.4,
        );
        em.mesh.scale.setScalar(Math.max(0.1, 1 - f));
      }
    }
  };

  const getSeatPos: CampfireVisualSystem['getSeatPos'] = (campfireId) => {
    return nodes.get(campfireId)?.seatPos ?? null;
  };

  return {
    sync,
    update,
    getSeatPos,
    dispose: () => {
      for (const node of nodes.values()) {
        scene.remove(node.group);
      }
      nodes.clear();
      disposables.forEach((d) => d.dispose());
    },
  };
}
