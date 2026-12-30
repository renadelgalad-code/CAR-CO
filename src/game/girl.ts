import * as THREE from 'three';
import { paintAnswerSignCanvas, type ProceduralTextureLibrary } from './pbrTextures';

export type GirlState = 'idle' | 'entering' | 'seated' | 'rejected';

export interface RoadsideGirl {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  signGroup: THREE.Group;
  optionIndex: number;
  optionText: string;
  isCorrect: boolean;
  worldX: number;
  worldZ: number;
  state: GirlState;
  animTime: number;
  resetForOption: (
    optionIndex: number,
    optionText: string,
    isCorrect: boolean,
    worldX: number,
    worldZ: number,
  ) => void;
  setActive: (active: boolean) => void;
  setLockProgress: (progress: number, inRange: boolean, speedOk: boolean) => void;
  startEnter: () => void;
  startReject: () => void;
  update: (dt: number, elapsed: number, playerCarSeatWorld?: THREE.Vector3, playerCarZ?: number) => number;
}

export interface RoadsideGirlPool {
  acquireTrio: (exclude?: RoadsideGirl | null) => [RoadsideGirl, RoadsideGirl, RoadsideGirl];
  hideAll: (exclude?: RoadsideGirl | null) => void;
  dispose: () => void;
}

const PALETTES = [
  {
    accentHex: '#1d6fe8',
    accent: 0x1d6fe8,
    skin: 0xf6cfb0,
    hair: 0xe3b14d,
    coat: 0x1d6fe8,
    skirt: 0xf5f7fa,
    scarf: 0x8fd0ff,
    bag: 0x432b1c,
    shoe: 0xffffff,
  },
  {
    accentHex: '#e5394d',
    accent: 0xe5394d,
    skin: 0xebb68e,
    hair: 0x6b341e,
    coat: 0xe5394d,
    skirt: 0x1f283d,
    scarf: 0xffffff,
    bag: 0x261a14,
    shoe: 0xfef2f2,
  },
  {
    accentHex: '#10a367',
    accent: 0x10a367,
    skin: 0xf7d6be,
    hair: 0x2c1b12,
    coat: 0x10a367,
    skirt: 0xfbf5e6,
    scarf: 0xffcf56,
    bag: 0x5c361e,
    shoe: 0xffffff,
  },
];

/**
 * Persistent 4-slot RoadsideGirl pool:
 * - Zero mid-drive allocations or hitches
 * - Scaled up with vivid color-coded outfits, expressive facial details & massive fog-free signs visible from 250+ m
 * - Enlarged illuminated stop bay ring + translucent floor disc spanning the pullout & right lane
 */
export function createRoadsideGirlPool(
  scene: THREE.Scene,
  textures: ProceduralTextureLibrary,
  anisotropy: number,
): RoadsideGirlPool {
  // Compact neat ground ring (actual detection zone in engine.ts is much wider & longer invisibly)
  const padGeo = new THREE.RingGeometry(2.95, 3.45, 40);
  padGeo.rotateX(-Math.PI / 2);
  const padFillGeo = new THREE.CircleGeometry(2.95, 40);
  padFillGeo.rotateX(-Math.PI / 2);

  // Clean hovering diamond marker directly above the answer banner
  const beaconOrbGeo = new THREE.OctahedronGeometry(0.46, 0);
  const shadowGeo = new THREE.PlaneGeometry(2.1, 2.1);

  // Slightly larger, cleaner character proportions for unmistakable silhouettes from far away
  const legGeo = new THREE.CylinderGeometry(0.072, 0.056, 0.84, 8);
  const shoeGeo = new THREE.BoxGeometry(0.14, 0.11, 0.28);
  const skirtGeo = new THREE.CylinderGeometry(0.20, 0.34, 0.46, 10);
  const beltGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.07, 10);
  const torsoGeo = new THREE.CylinderGeometry(0.175, 0.205, 0.56, 10);
  const collarGeo = new THREE.TorusGeometry(0.155, 0.05, 6, 12);
  const bagGeo = new THREE.BoxGeometry(0.24, 0.22, 0.10);
  const headGeo = new THREE.SphereGeometry(0.19, 12, 10);
  const hairCapGeo = new THREE.SphereGeometry(0.205, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const hairBangGeo = new THREE.BoxGeometry(0.32, 0.07, 0.09);
  const hairTailGeo = new THREE.CylinderGeometry(0.07, 0.11, 0.44, 8);
  const eyeGeo = new THREE.SphereGeometry(0.027, 6, 6);
  const catchlightGeo = new THREE.SphereGeometry(0.01, 4, 4);
  const smileGeo = new THREE.TorusGeometry(0.052, 0.011, 4, 10, Math.PI);
  const blushGeo = new THREE.SphereGeometry(0.032, 6, 4);
  const armGeo = new THREE.CylinderGeometry(0.052, 0.044, 0.62, 8);
  const handGeo = new THREE.SphereGeometry(0.06, 8, 8);

  // Sleek elevated answer banner (sits high above girl's raised hand with clean gap!)
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.065, 4.9, 6);
  const signBoxGeo = new THREE.BoxGeometry(6.4, 2.8, 0.12);

  const sharedGeos: THREE.BufferGeometry[] = [
    padGeo,
    padFillGeo,
    beaconOrbGeo,
    shadowGeo,
    legGeo,
    shoeGeo,
    skirtGeo,
    beltGeo,
    torsoGeo,
    collarGeo,
    bagGeo,
    headGeo,
    hairCapGeo,
    hairBangGeo,
    hairTailGeo,
    eyeGeo,
    catchlightGeo,
    smileGeo,
    blushGeo,
    armGeo,
    handGeo,
    poleGeo,
    signBoxGeo,
  ];

  // Lightweight shared materials (zero heavy PBR math on character bodies!)
  const signPoleMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const signBackMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const smileMat = new THREE.MeshBasicMaterial({ color: 0xc24152 });
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xf497a9 });
  const beltMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });

  const paletteMats = PALETTES.map((p) => ({
    accentHex: p.accentHex,
    accentHexNum: p.accent,
    skin: new THREE.MeshLambertMaterial({ color: p.skin }),
    hair: new THREE.MeshLambertMaterial({ color: p.hair }),
    coat: new THREE.MeshLambertMaterial({ color: p.coat }),
    skirt: new THREE.MeshLambertMaterial({ color: p.skirt }),
    scarf: new THREE.MeshLambertMaterial({ color: p.scarf }),
    bag: new THREE.MeshLambertMaterial({ color: p.bag }),
    shoe: new THREE.MeshLambertMaterial({ color: p.shoe }),
  }));

  const disposableMats: THREE.Material[] = [
    signPoleMat,
    signBackMat,
    eyeMat,
    catchlightMat,
    smileMat,
    blushMat,
    beltMat,
    shadowMat,
    ...paletteMats.flatMap((m) => [m.skin, m.hair, m.coat, m.skirt, m.scarf, m.bag, m.shoe]),
  ];
  const disposableTexs: THREE.Texture[] = [];

  function createSlot(): RoadsideGirl {
    const group = new THREE.Group();
    group.visible = false;

    // Enlarged illuminated ground ring + translucent inner disc spanning pullout & right lane
    const padMat = new THREE.MeshBasicMaterial({
      color: 0x1d6fe8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      fog: false,
    });
    const padRing = new THREE.Mesh(padGeo, padMat);
    padRing.position.set(2.85, 0.04, 0);
    group.add(padRing);

    const padFillMat = new THREE.MeshBasicMaterial({
      color: 0x1d6fe8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const padFill = new THREE.Mesh(padFillGeo, padFillMat);
    padFill.position.set(2.85, 0.025, 0);
    group.add(padFill);

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x1d6fe8, fog: false });
    const beaconOrb = new THREE.Mesh(beaconOrbGeo, beaconMat);
    beaconOrb.position.set(-0.65, 6.55, 0.15);
    group.add(beaconOrb);

    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    group.add(shadow);

    // Expressive scaled-up roadside girl (facing driver coming along +Z)
    const bodyPivot = new THREE.Group();
    bodyPivot.scale.setScalar(1.32);
    bodyPivot.rotation.y = Math.PI * 0.85;
    group.add(bodyPivot);

    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.11, 0.90, 0);
    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.11, 0.90, 0);
    bodyPivot.add(leftLegPivot, rightLegPivot);

    const initPal = paletteMats[0];
    const lLeg = new THREE.Mesh(legGeo, initPal.skin);
    lLeg.position.y = -0.42;
    leftLegPivot.add(lLeg);
    const rLeg = new THREE.Mesh(legGeo, initPal.skin);
    rLeg.position.y = -0.42;
    rightLegPivot.add(rLeg);

    const lShoe = new THREE.Mesh(shoeGeo, initPal.shoe);
    lShoe.position.set(0, -0.84, 0.05);
    leftLegPivot.add(lShoe);
    const rShoe = new THREE.Mesh(shoeGeo, initPal.shoe);
    rShoe.position.set(0, -0.84, 0.05);
    rightLegPivot.add(rShoe);

    const skirt = new THREE.Mesh(skirtGeo, initPal.skirt);
    skirt.position.y = 0.96;
    bodyPivot.add(skirt);

    const belt = new THREE.Mesh(beltGeo, beltMat);
    belt.position.y = 1.18;
    bodyPivot.add(belt);

    const torso = new THREE.Mesh(torsoGeo, initPal.coat);
    torso.position.y = 1.42;
    bodyPivot.add(torso);

    const scarf = new THREE.Mesh(collarGeo, initPal.scarf);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.68;
    bodyPivot.add(scarf);

    const bag = new THREE.Mesh(bagGeo, initPal.bag);
    bag.position.set(0.24, 1.05, 0.06);
    bodyPivot.add(bag);

    const headPivot = new THREE.Group();
    headPivot.position.y = 1.88;
    bodyPivot.add(headPivot);

    const head = new THREE.Mesh(headGeo, initPal.skin);
    headPivot.add(head);

    const hairCap = new THREE.Mesh(hairCapGeo, initPal.hair);
    hairCap.position.set(0, 0.03, -0.02);
    headPivot.add(hairCap);

    const hairBang = new THREE.Mesh(hairBangGeo, initPal.hair);
    hairBang.position.set(0, 0.11, 0.15);
    headPivot.add(hairBang);

    const hairTail = new THREE.Mesh(hairTailGeo, initPal.hair);
    hairTail.position.set(0, -0.10, -0.20);
    hairTail.rotation.x = 0.35;
    headPivot.add(hairTail);

    // Clear, friendly facial details (visible whenever you get near or pass)
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.068, 0.025, 0.165);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.068, 0.025, 0.165);
    const clL = new THREE.Mesh(catchlightGeo, catchlightMat);
    clL.position.set(-0.062, 0.035, 0.186);
    const clR = new THREE.Mesh(catchlightGeo, catchlightMat);
    clR.position.set(0.074, 0.035, 0.186);
    const smile = new THREE.Mesh(smileGeo, smileMat);
    smile.position.set(0, -0.052, 0.168);
    smile.rotation.z = Math.PI;
    const blushL = new THREE.Mesh(blushGeo, blushMat);
    blushL.scale.set(1.2, 0.65, 0.5);
    blushL.position.set(-0.11, -0.025, 0.145);
    const blushR = new THREE.Mesh(blushGeo, blushMat);
    blushR.scale.set(1.2, 0.65, 0.5);
    blushR.position.set(0.11, -0.025, 0.145);
    headPivot.add(eyeL, eyeR, clL, clR, smile, blushL, blushR);

    // Overhead waving arm
    const waveArmPivot = new THREE.Group();
    waveArmPivot.position.set(-0.24, 1.58, 0);
    bodyPivot.add(waveArmPivot);
    const waveArm = new THREE.Mesh(armGeo, initPal.coat);
    waveArm.position.y = -0.29;
    waveArmPivot.add(waveArm);
    const waveHand = new THREE.Mesh(handGeo, initPal.skin);
    waveHand.position.y = -0.62;
    waveArmPivot.add(waveHand);

    // Resting hip/greeting arm
    const holdArmPivot = new THREE.Group();
    holdArmPivot.position.set(0.24, 1.58, 0);
    bodyPivot.add(holdArmPivot);
    const holdArm = new THREE.Mesh(armGeo, initPal.coat);
    holdArm.position.y = -0.29;
    holdArmPivot.add(holdArm);
    holdArmPivot.rotation.z = 0.4;
    holdArmPivot.rotation.x = -0.45;

    const pole = new THREE.Mesh(poleGeo, signPoleMat);
    pole.position.set(-3.3, 2.4, 0.23);
    group.add(pole);

    // Sleek elevated fog-free answer banner facing driver (-Z) cleanly above waving hand
    const signGroup = new THREE.Group();
    signGroup.position.set(-0.65, 4.85, 0.15);
    signGroup.rotation.y = Math.PI;
    group.add(signGroup);

    const signCanvas = document.createElement('canvas');
    signCanvas.width = 1024;
    signCanvas.height = 448;
    const signCtx = signCanvas.getContext('2d')!;
    paintAnswerSignCanvas(signCtx, 1024, 448, '', 'OPTION A', PALETTES[0].accentHex);

    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.anisotropy = Math.min(8, anisotropy);
    signTex.generateMipmaps = true;
    signTex.minFilter = THREE.LinearMipmapNearestFilter;
    signTex.magFilter = THREE.LinearFilter;
    signTex.needsUpdate = true;

    const signFrontMat = new THREE.MeshBasicMaterial({
      map: signTex,
      fog: false,
    });

    const signBox = new THREE.Mesh(signBoxGeo, [
      signBackMat,
      signBackMat,
      signBackMat,
      signBackMat,
      signFrontMat,
      signBackMat,
    ]);
    signGroup.add(signBox);

    disposableMats.push(padMat, padFillMat, beaconMat, signFrontMat);
    disposableTexs.push(signTex);

    scene.add(group);

    let optionIndex = 0;
    let optionText = '';
    let isCorrect = false;
    let worldX = 0;
    let worldZ = 0;
    let state: GirlState = 'idle';
    let animTime = 0;
    let accentHexNum = PALETTES[0].accent;
    const startWorld = new THREE.Vector3();

    return {
      group,
      bodyPivot,
      signGroup,
      get optionIndex() {
        return optionIndex;
      },
      get optionText() {
        return optionText;
      },
      get isCorrect() {
        return isCorrect;
      },
      get worldX() {
        return worldX;
      },
      get worldZ() {
        return worldZ;
      },
      get state() {
        return state;
      },
      get animTime() {
        return animTime;
      },
      resetForOption(nextIndex, nextText, nextCorrect, nextX, nextZ) {
        optionIndex = nextIndex;
        optionText = nextText;
        isCorrect = nextCorrect;
        worldX = nextX;
        worldZ = nextZ;
        state = 'idle';
        animTime = 0;

        const pal = paletteMats[nextIndex % paletteMats.length];
        accentHexNum = pal.accentHexNum;

        lLeg.material = pal.skin;
        rLeg.material = pal.skin;
        head.material = pal.skin;
        waveHand.material = pal.skin;
        hairCap.material = pal.hair;
        hairBang.material = pal.hair;
        hairTail.material = pal.hair;
        torso.material = pal.coat;
        waveArm.material = pal.coat;
        holdArm.material = pal.coat;
        skirt.material = pal.skirt;
        scarf.material = pal.scarf;
        bag.material = pal.bag;
        lShoe.material = pal.shoe;
        rShoe.material = pal.shoe;

        group.position.set(nextX, 0, nextZ);
        group.rotation.set(0, 0, 0);
        bodyPivot.position.set(0, 0, 0);
        bodyPivot.rotation.set(0, Math.PI * 0.85, 0);
        bodyPivot.scale.setScalar(1.32);
        headPivot.rotation.set(0, 0, 0);
        leftLegPivot.rotation.set(0, 0, 0);
        rightLegPivot.rotation.set(0, 0, 0);
        waveArmPivot.rotation.set(0, 0, -2.5);

        signGroup.visible = true;
        signGroup.position.set(-0.65, 4.85, 0.15);
        signGroup.rotation.set(0, Math.PI, 0);
        signGroup.scale.setScalar(1);
        pole.visible = true;

        padRing.visible = true;
        padRing.scale.set(1, 1, 1);
        padMat.color.setHex(accentHexNum);
        padMat.opacity = 0.82;

        padFill.visible = true;
        padFillMat.color.setHex(accentHexNum);
        padFillMat.opacity = 0.14;

        shadow.visible = true;
        beaconOrb.visible = true;
        beaconMat.color.setHex(accentHexNum);

        const badgeLabel = ['OPTION A', 'OPTION B', 'OPTION C'][nextIndex] ?? `OPTION ${nextIndex + 1}`;
        paintAnswerSignCanvas(signCtx, 1024, 448, nextText, badgeLabel, pal.accentHex);
        signTex.needsUpdate = true;
        group.visible = true;
      },
      setActive(active) {
        group.visible = active;
      },
      setLockProgress(progress, inRange, speedOk) {
        if (state !== 'idle') {
          padRing.visible = false;
          padFill.visible = false;
          return;
        }
        padRing.visible = true;
        padFill.visible = true;
        if (inRange) {
          const activeCol = speedOk ? 0x18d677 : 0xf5a623;
          padMat.color.setHex(activeCol);
          padMat.opacity = 0.88 + progress * 0.12;
          const s = 1 + progress * 0.1;
          padRing.scale.set(s, 1, s);
          padFillMat.color.setHex(activeCol);
          padFillMat.opacity = 0.2 + progress * 0.18;
        } else {
          padMat.color.setHex(accentHexNum);
          padMat.opacity = 0.78;
          padRing.scale.set(1, 1, 1);
          padFillMat.color.setHex(accentHexNum);
          padFillMat.opacity = 0.14;
        }
      },
      startEnter() {
        if (state !== 'idle') return;
        state = 'entering';
        animTime = 0;
        signGroup.visible = false;
        pole.visible = false;
        padRing.visible = false;
        padFill.visible = false;
        shadow.visible = false;
        beaconOrb.visible = false;
        startWorld.copy(group.position);
      },
      startReject() {
        if (state !== 'idle') return;
        state = 'rejected';
        animTime = 0;
        padRing.visible = false;
        padFill.visible = false;
        beaconMat.color.setHex(0xef4d58);
      },
      update(dt, elapsed, playerCarSeatWorld, playerCarZ) {
        animTime += dt;

        if (state === 'idle') {
          waveArmPivot.rotation.z = -2.45 + Math.sin(elapsed * 5.8 + optionIndex * 1.3) * 0.45;
          waveArmPivot.rotation.x = Math.sin(elapsed * 2.9 + optionIndex) * 0.14;
          bodyPivot.position.y = Math.sin(elapsed * 2.5 + optionIndex) * 0.04;
          const distAhead = playerCarZ !== undefined ? Math.max(0, worldZ - playerCarZ) : 0;
          const farBoost = 1 + Math.min(0.45, Math.max(0, (distAhead - 38) / 140) * 0.45);
          signGroup.scale.setScalar(farBoost);
          signGroup.position.y = 4.85 + (farBoost - 1) * 1.45 + Math.sin(elapsed * 2.1 + optionIndex) * 0.05;
          beaconOrb.rotation.y = elapsed * 1.8 + optionIndex;
          beaconOrb.position.y = 6.6 + (farBoost - 1) * 2.1 + Math.sin(elapsed * 2.6 + optionIndex) * 0.15;
          return 0;
        }

        if (state === 'entering') {
          const dur = 1.15;
          const t = Math.min(1, animTime / dur);
          const e = t * t * (3 - 2 * t);

          let door = 0;
          if (t < 0.25) door = t / 0.25;
          else if (t < 0.72) door = 1;
          else door = 1 - (t - 0.72) / 0.28;

          if (playerCarSeatWorld) {
            group.position.lerpVectors(startWorld, playerCarSeatWorld, e);
            group.position.y = Math.sin(e * Math.PI) * 0.28;
          }

          bodyPivot.rotation.y = THREE.MathUtils.lerp(Math.PI * 0.85, 0, e);
          waveArmPivot.rotation.z = THREE.MathUtils.lerp(-2.2, -0.15, e);
          const sitT = Math.max(0, (t - 0.35) / 0.65);
          leftLegPivot.rotation.x = -sitT * 1.25;
          rightLegPivot.rotation.x = -sitT * 1.25;
          bodyPivot.scale.setScalar(THREE.MathUtils.lerp(1.32, 0.86, sitT));

          if (t >= 1) {
            state = 'seated';
            animTime = 0;
          }
          return door;
        }

        if (state === 'rejected') {
          if (animTime < 0.85) {
            headPivot.rotation.y = Math.sin(animTime * 22) * 0.55 * (1 - animTime / 0.85);
            waveArmPivot.rotation.z = -0.35;
          } else {
            headPivot.rotation.y = 0;
            bodyPivot.rotation.y = THREE.MathUtils.lerp(bodyPivot.rotation.y, -Math.PI * 0.45, dt * 4);
            signGroup.rotation.y = THREE.MathUtils.lerp(signGroup.rotation.y, 0.25, dt * 3);
          }
          return 0;
        }

        return 0;
      },
    };
  }

  const slots: RoadsideGirl[] = [createSlot(), createSlot(), createSlot(), createSlot()];

  return {
    acquireTrio(exclude) {
      const free = slots.filter((s) => s !== exclude);
      return [free[0], free[1], free[2]];
    },
    hideAll(exclude) {
      for (const s of slots) {
        if (s !== exclude) s.setActive(false);
      }
    },
    dispose() {
      for (const s of slots) scene.remove(s.group);
      for (const g of sharedGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTexs) t.dispose();
    },
  };
}
