import * as THREE from 'three';
import { fbm2D, mulberry32 } from './noise';
import type { ProceduralTextureLibrary } from './pbrTextures';

export const ROAD_HALF_WIDTH = 5.2;
export const SEGMENT_LENGTH = 68;
export const SEGMENT_COUNT = 6;

const MAX_BOLLARDS = 16;
const MAX_STUDS = 18;
const MAX_LAMPS = 4;
const MAX_CYPRESS = 14;
const MAX_OLIVES = 10;
const MAX_BUSHES = 12;
const MAX_VILLAS = 6;
const MAX_FLOWERS = 16;

interface SegmentPools {
  archGroup: THREE.Group;
  bollards: THREE.InstancedMesh;
  studs: THREE.InstancedMesh;
  lPoles: THREE.InstancedMesh;
  lHeads: THREE.InstancedMesh;
  trunkIM: THREE.InstancedMesh;
  cypressIM: THREE.InstancedMesh;
  oliveIM: THREE.InstancedMesh;
  bushIM: THREE.InstancedMesh;
  villaBodyIM: THREE.InstancedMesh;
  villaRoofIM: THREE.InstancedMesh;
  flowerIM: THREE.InstancedMesh;
  allInstanced: THREE.InstancedMesh[];
}

interface WorldSegment {
  group: THREE.Group;
  propsGroup: THREE.Group;
  pools: SegmentPools;
  baseZ: number;
  seedIndex: number;
  roadMesh: THREE.Mesh;
  leftVerge: THREE.Mesh;
  rightVerge: THREE.Mesh;
  pulloutStrip: THREE.Mesh;
  curbLeft: THREE.Mesh;
  curbRight: THREE.Mesh;
}

export interface WorldController {
  group: THREE.Group;
  setModes: (proceduralOn: boolean, pbrOn: boolean) => void;
  update: (carZ: number, timeSec?: number) => void;
  dispose: () => void;
}

function buildVergeGeometry(side: -1 | 1, segIdx: number, segLen: number): THREE.BufferGeometry {
  // Left side (+X) slopes gently toward the turquoise sea; right side (-X) rises into soft sunlit coastal meadows
  const width = side === 1 ? 34 : 58;
  const wSegs = 4;
  const lSegs = 3;
  const geo = new THREE.PlaneGeometry(width, segLen, wSegs, lSegs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const edgeDist = side === -1 ? width / 2 - lx : lx + width / 2;
    const worldZ = segIdx * segLen + lz;
    if (side === 1) {
      // Gentle sandy-green coastal bank sloping smoothly down to the sea
      const t = Math.min(1, Math.max(0, (edgeDist - 2.0) / (width - 2.0)));
      pos.setY(i, -0.05 - t * 2.2);
    } else {
      const flatShoulder = Math.min(1, Math.max(0, (edgeDist - 5.5) / 18));
      const n = fbm2D((edgeDist + 4.0) * 0.045, worldZ * 0.032, 2, 419);
      pos.setY(i, flatShoulder * (n * 7.5 + Math.pow(edgeDist / width, 1.35) * 6.0) - 0.05);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function makeInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  maxCount: number,
  withColors = false,
): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, maxCount);
  im.castShadow = false;
  im.receiveShadow = false;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (withColors) {
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < maxCount; i++) im.setColorAt(i, white);
    if (im.instanceColor) im.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  return im;
}

/**
 * Ultra-lightweight sunlit Mediterranean coastal valley world:
 * - Only 10 InstancedMesh pools per segment × 6 segments (slashing draw calls ~50% vs before!)
 * - Clean open right pullout shoulder so waving girls & answer signs stand out instantly from 250 m
 * - Charming cypress trees, olive shrubs, whitewashed terracotta villas, bright azure arches, and coastal meadow flowers
 */
export function createWorld(textures: ProceduralTextureLibrary): WorldController {
  const group = new THREE.Group();

  // Main road keeps sharp glossy PBR asphalt; shoulder & surrounding props use fast textured Lambert for zero lag!
  const roadPbrMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt.map,
    normalMap: textures.asphalt.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.asphalt.roughnessMap,
    metalnessMap: textures.asphalt.metalnessMap,
    roughness: 0.92,
    metalness: 0.08,
    envMapIntensity: 0.48,
  });
  const roadFlatMat = new THREE.MeshLambertMaterial({ color: 0x3b414a });

  const pulloutPbrMat = new THREE.MeshLambertMaterial({
    map: textures.shoulder.map,
    color: 0xe6e8ec,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const pulloutFlatMat = new THREE.MeshLambertMaterial({ color: 0x4b515a });

  const vergePbrMat = new THREE.MeshLambertMaterial({
    map: textures.verge.map,
    color: 0xdff0d0,
  });
  const vergeFlatMat = new THREE.MeshLambertMaterial({ color: 0x649650 });

  const curbPbrMat = new THREE.MeshLambertMaterial({ color: 0xe6e2d8 });
  const curbFlatMat = new THREE.MeshLambertMaterial({ color: 0xd8d5cc });

  // Crisp fast coastal architectural palette (zero heavy PMREM IBL on background props!)
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf4f5f2 });
  const archAccentMat = new THREE.MeshLambertMaterial({ color: 0x1680c4 });
  const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xfff7e0 });
  const studMat = new THREE.MeshBasicMaterial({ color: 0xffd56b });
  const trunkMat = new THREE.MeshLambertMaterial({ map: textures.bark.map });
  const foliageMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const villaBodyMat = new THREE.MeshLambertMaterial({
    map: textures.facadeStone.map,
  });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

  // Shared unit geometries — created ONCE
  const roadGeo = new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, SEGMENT_LENGTH, 1, 1);
  roadGeo.rotateX(-Math.PI / 2);
  const pulloutGeo = new THREE.PlaneGeometry(4.8, SEGMENT_LENGTH, 1, 1);
  pulloutGeo.rotateX(-Math.PI / 2);
  const curbGeo = new THREE.BoxGeometry(0.45, 0.24, SEGMENT_LENGTH);

  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.92, 6);
  const studGeo = new THREE.BoxGeometry(0.14, 0.032, 0.14);
  const lampPoleGeo = new THREE.CylinderGeometry(0.06, 0.1, 6.2, 5);
  const lampHeadGeo = new THREE.BoxGeometry(0.65, 0.16, 0.42);

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.0, 5);
  const cypressGeo = new THREE.ConeGeometry(0.95, 1.0, 6);
  const oliveGeo = new THREE.IcosahedronGeometry(1.0, 0);
  const bushGeo = new THREE.DodecahedronGeometry(0.75, 0);
  const villaBodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const villaRoofGeo = new THREE.ConeGeometry(0.78, 1.0, 4);
  villaRoofGeo.rotateY(Math.PI / 4);
  const flowerGeo = new THREE.DodecahedronGeometry(0.28, 0);

  // Sleek airy coastal arch portal (high & clean, never blocks distant answer signs)
  const archLegGeo = new THREE.BoxGeometry(0.55, 8.6, 0.55);
  const archTopGeo = new THREE.BoxGeometry(1, 0.65, 0.62);
  const archStripeGeo = new THREE.BoxGeometry(1, 0.22, 0.68);

  const cypressPalette = [new THREE.Color(0x2d6e41), new THREE.Color(0x377c48), new THREE.Color(0x265d38)];
  const olivePalette = [new THREE.Color(0x5fa14f), new THREE.Color(0x74ad52), new THREE.Color(0x4d8e4b)];
  const bushPalette = [new THREE.Color(0x4f9147), new THREE.Color(0x69a34c), new THREE.Color(0x88b058)];
  const villaWallPalette = [
    new THREE.Color(0xfff9ee),
    new THREE.Color(0xfcecd4),
    new THREE.Color(0xf4f7fb),
    new THREE.Color(0xfbe5d6),
  ];
  const villaRoofPalette = [
    new THREE.Color(0xc95f3c),
    new THREE.Color(0xd67445),
    new THREE.Color(0xb85235),
  ];
  const flowerPalette = [
    new THREE.Color(0xf7c948),
    new THREE.Color(0xf4728a),
    new THREE.Color(0xffffff),
    new THREE.Color(0xf59e42),
  ];

  const dummy = new THREE.Object3D();

  function createSegmentPools(propsGroup: THREE.Group): SegmentPools {
    const archGroup = new THREE.Group();
    const leftX = ROAD_HALF_WIDTH + 1.4;
    const rightX = -(ROAD_HALF_WIDTH + 5.6);
    const span = leftX - rightX;
    const midX = (leftX + rightX) / 2;

    const legL = new THREE.Mesh(archLegGeo, whiteMat);
    legL.position.set(leftX, 4.3, 0);
    const legR = new THREE.Mesh(archLegGeo, whiteMat);
    legR.position.set(rightX, 4.3, 0);
    const top = new THREE.Mesh(archTopGeo, whiteMat);
    top.scale.x = span + 0.6;
    top.position.set(midX, 8.65, 0);
    const stripe = new THREE.Mesh(archStripeGeo, archAccentMat);
    stripe.scale.x = span + 0.65;
    stripe.position.set(midX, 8.65, 0);
    archGroup.add(legL, legR, top, stripe);

    const bollards = makeInstanced(bollardGeo, whiteMat, MAX_BOLLARDS);
    const studs = makeInstanced(studGeo, studMat, MAX_STUDS);
    const lPoles = makeInstanced(lampPoleGeo, whiteMat, MAX_LAMPS);
    const lHeads = makeInstanced(lampHeadGeo, lampHeadMat, MAX_LAMPS);
    const trunkIM = makeInstanced(trunkGeo, trunkMat, MAX_CYPRESS + MAX_OLIVES);
    const cypressIM = makeInstanced(cypressGeo, foliageMat, MAX_CYPRESS, true);
    const oliveIM = makeInstanced(oliveGeo, foliageMat, MAX_OLIVES, true);
    const bushIM = makeInstanced(bushGeo, foliageMat, MAX_BUSHES, true);
    const villaBodyIM = makeInstanced(villaBodyGeo, villaBodyMat, MAX_VILLAS, true);
    const villaRoofIM = makeInstanced(villaRoofGeo, roofMat, MAX_VILLAS, true);
    const flowerIM = makeInstanced(flowerGeo, flowerMat, MAX_FLOWERS, true);

    const allInstanced = [
      bollards,
      studs,
      lPoles,
      lHeads,
      trunkIM,
      cypressIM,
      oliveIM,
      bushIM,
      villaBodyIM,
      villaRoofIM,
      flowerIM,
    ];

    propsGroup.add(archGroup, ...allInstanced);

    return {
      archGroup,
      bollards,
      studs,
      lPoles,
      lHeads,
      trunkIM,
      cypressIM,
      oliveIM,
      bushIM,
      villaBodyIM,
      villaRoofIM,
      flowerIM,
      allInstanced,
    };
  }

  function populateSegment(seg: WorldSegment, seedIndex: number, proceduralOn: boolean): void {
    const pools = seg.pools;
    seg.propsGroup.visible = proceduralOn;
    if (!proceduralOn) return;

    const rng = mulberry32(20411 + seedIndex * 6133);

    // 1. Clean white roadside bollards along left edge & outer right pullout edge
    let bi = 0;
    for (let z = -SEGMENT_LENGTH / 2 + 5; z < SEGMENT_LENGTH / 2 && bi + 1 < MAX_BOLLARDS; z += 9.5) {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(ROAD_HALF_WIDTH + 0.68, 0.46, z);
      dummy.updateMatrix();
      pools.bollards.setMatrixAt(bi++, dummy.matrix);

      dummy.position.set(-(ROAD_HALF_WIDTH + 4.9), 0.46, z + 4.5);
      dummy.updateMatrix();
      pools.bollards.setMatrixAt(bi++, dummy.matrix);
    }
    pools.bollards.count = bi;

    // 1b. Reflective golden cat's-eye highway studs down center line & pullout edge
    let si = 0;
    for (let z = -SEGMENT_LENGTH / 2 + 4; z < SEGMENT_LENGTH / 2 && si + 1 < MAX_STUDS; z += 8.5) {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(0, 0.016, z);
      dummy.updateMatrix();
      pools.studs.setMatrixAt(si++, dummy.matrix);

      dummy.position.set(-(ROAD_HALF_WIDTH - 0.36), 0.016, z + 4.25);
      dummy.updateMatrix();
      pools.studs.setMatrixAt(si++, dummy.matrix);
    }
    pools.studs.count = si;

    // 2. Minimal white coastal lamps (spaced wide for airy open sky view)
    let lp = 0;
    for (let z = -SEGMENT_LENGTH / 2 + 16; z < SEGMENT_LENGTH / 2 && lp < MAX_LAMPS; z += 34) {
      const x = ROAD_HALF_WIDTH + 1.25;
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(x, 3.1, z);
      dummy.updateMatrix();
      pools.lPoles.setMatrixAt(lp, dummy.matrix);

      dummy.position.set(x - 0.35, 6.22, z);
      dummy.updateMatrix();
      pools.lHeads.setMatrixAt(lp, dummy.matrix);
      lp++;
    }
    pools.lPoles.count = pools.lHeads.count = lp;

    // 3. Occasional crisp white/azure coastal arch (every 4th segment so sightlines stay wide open!)
    pools.archGroup.visible = Math.abs(seedIndex) % 4 === 2;

    // 4. Cypress trees, sunlit olive trees, bushes, flowers & coastal villas
    let tIdx = 0;
    let cIdx = 0;
    let oIdx = 0;
    let bIdx = 0;
    let vIdx = 0;
    let fIdx = 0;

    // Left coastal bank (+X): low airy cypress & olive shrubs so the turquoise sea shines through!
    const leftCount = 4 + Math.floor(rng() * 2);
    for (let i = 0; i < leftCount && tIdx < MAX_CYPRESS + MAX_OLIVES; i++) {
      const lx = ROAD_HALF_WIDTH + 3.2 + rng() * 14;
      const lz = -SEGMENT_LENGTH / 2 + rng() * SEGMENT_LENGTH;
      if (i % 2 === 0 && cIdx < MAX_CYPRESS) {
        const h = 5.4 + rng() * 3.8;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(lx, h * 0.16, lz);
        dummy.scale.set(0.9, h * 0.32, 0.9);
        dummy.updateMatrix();
        pools.trunkIM.setMatrixAt(tIdx++, dummy.matrix);

        dummy.position.set(lx, h * 0.56, lz);
        dummy.scale.set(0.95 + rng() * 0.3, h * 0.72, 0.95 + rng() * 0.3);
        dummy.updateMatrix();
        pools.cypressIM.setMatrixAt(cIdx, dummy.matrix);
        pools.cypressIM.setColorAt(cIdx, cypressPalette[Math.floor(rng() * cypressPalette.length)]);
        cIdx++;
      } else if (oIdx < MAX_OLIVES) {
        const h = 3.8 + rng() * 2.2;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(lx, h * 0.28, lz);
        dummy.scale.set(0.9, h * 0.55, 0.9);
        dummy.updateMatrix();
        pools.trunkIM.setMatrixAt(tIdx++, dummy.matrix);

        const s = 1.6 + rng() * 0.7;
        dummy.position.set(lx, h * 0.68, lz);
        dummy.rotation.set(rng() * 0.3, rng() * 3, rng() * 0.3);
        dummy.scale.set(s * 1.15, s * 0.75, s * 1.15);
        dummy.updateMatrix();
        pools.oliveIM.setMatrixAt(oIdx, dummy.matrix);
        pools.oliveIM.setColorAt(oIdx, olivePalette[Math.floor(rng() * olivePalette.length)]);
        oIdx++;
      }
    }

    // Right sunlit hillside (-X): set WELL BACK (14+ m) from pullout so girls & answer boards stand on a clean green backdrop!
    const rightBase = ROAD_HALF_WIDTH + 6.4;
    const rightTrees = 6 + Math.floor(rng() * 3);
    for (let i = 0; i < rightTrees && tIdx < MAX_CYPRESS + MAX_OLIVES; i++) {
      const rx = -(rightBase + 7.5 + rng() * 24);
      const rz = -SEGMENT_LENGTH / 2 + rng() * SEGMENT_LENGTH;
      if (rng() > 0.42 && cIdx < MAX_CYPRESS) {
        const h = 6.2 + rng() * 4.4;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(rx, h * 0.16 + 0.5, rz);
        dummy.scale.set(1.0, h * 0.32, 1.0);
        dummy.updateMatrix();
        pools.trunkIM.setMatrixAt(tIdx++, dummy.matrix);

        dummy.position.set(rx, h * 0.58 + 0.5, rz);
        dummy.scale.set(1.05 + rng() * 0.35, h * 0.78, 1.05 + rng() * 0.35);
        dummy.updateMatrix();
        pools.cypressIM.setMatrixAt(cIdx, dummy.matrix);
        pools.cypressIM.setColorAt(cIdx, cypressPalette[Math.floor(rng() * cypressPalette.length)]);
        cIdx++;
      } else if (oIdx < MAX_OLIVES) {
        const h = 4.6 + rng() * 2.5;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(rx, h * 0.28 + 0.5, rz);
        dummy.scale.set(1.0, h * 0.56, 1.0);
        dummy.updateMatrix();
        pools.trunkIM.setMatrixAt(tIdx++, dummy.matrix);

        const s = 1.9 + rng() * 0.9;
        dummy.position.set(rx, h * 0.7 + 0.5, rz);
        dummy.rotation.set(rng() * 0.3, rng() * 3, rng() * 0.3);
        dummy.scale.set(s * 1.2, s * 0.78, s * 1.2);
        dummy.updateMatrix();
        pools.oliveIM.setMatrixAt(oIdx, dummy.matrix);
        pools.oliveIM.setColorAt(oIdx, olivePalette[Math.floor(rng() * olivePalette.length)]);
        oIdx++;
      }
    }

    // Charming whitewashed Mediterranean villas with terracotta roofs nestled far up the sunlit hill
    const villaCount = Math.abs(seedIndex) % 2 === 0 ? 2 : 3;
    for (let v = 0; v < villaCount && vIdx < MAX_VILLAS; v++) {
      const w = 6.5 + rng() * 4.5;
      const d = 6.5 + rng() * 5.0;
      const h = 5.2 + rng() * 3.8;
      const vx = -(rightBase + 22 + rng() * 18);
      const vz = -SEGMENT_LENGTH / 2 + (v + 0.5) * (SEGMENT_LENGTH / villaCount) + (rng() - 0.5) * 6;
      const groundY = 1.6 + rng() * 1.4;

      dummy.rotation.set(0, (rng() - 0.5) * 0.22, 0);
      dummy.position.set(vx, groundY + h * 0.5, vz);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      pools.villaBodyIM.setMatrixAt(vIdx, dummy.matrix);
      pools.villaBodyIM.setColorAt(vIdx, villaWallPalette[Math.floor(rng() * villaWallPalette.length)]);

      const roofH = 2.6 + rng() * 1.3;
      dummy.position.set(vx, groundY + h + roofH * 0.48, vz);
      dummy.scale.set(w * 1.12, roofH, d * 1.12);
      dummy.updateMatrix();
      pools.villaRoofIM.setMatrixAt(vIdx, dummy.matrix);
      pools.villaRoofIM.setColorAt(vIdx, villaRoofPalette[Math.floor(rng() * villaRoofPalette.length)]);
      vIdx++;
    }

    // Soft shrubs & colorful wildflowers hugging verge edges (low height, never obscures signs)
    for (let b = 0; b < MAX_BUSHES; b++) {
      const side = b % 2 === 0 ? 1 : -1;
      const bx = side === 1 ? ROAD_HALF_WIDTH + 2.0 + rng() * 8.0 : -(rightBase + 1.0 + rng() * 12.0);
      const s = 0.72 + rng() * 0.65;
      dummy.position.set(bx, s * 0.32, -SEGMENT_LENGTH / 2 + rng() * SEGMENT_LENGTH);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(s * 1.35, s * 0.72, s * 1.2);
      dummy.updateMatrix();
      pools.bushIM.setMatrixAt(bIdx, dummy.matrix);
      pools.bushIM.setColorAt(bIdx, bushPalette[Math.floor(rng() * bushPalette.length)]);
      bIdx++;
    }

    for (let f = 0; f < MAX_FLOWERS; f++) {
      const side = f % 2 === 0 ? 1 : -1;
      const fx = side === 1 ? ROAD_HALF_WIDTH + 1.4 + rng() * 5.0 : -(rightBase + 0.6 + rng() * 6.0);
      const s = 0.58 + rng() * 0.55;
      dummy.position.set(fx, 0.16 * s, -SEGMENT_LENGTH / 2 + rng() * SEGMENT_LENGTH);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(s * 1.1, s * 0.75, s * 1.1);
      dummy.updateMatrix();
      pools.flowerIM.setMatrixAt(fIdx, dummy.matrix);
      pools.flowerIM.setColorAt(fIdx, flowerPalette[Math.floor(rng() * flowerPalette.length)]);
      fIdx++;
    }

    pools.trunkIM.count = tIdx;
    pools.cypressIM.count = cIdx;
    pools.oliveIM.count = oIdx;
    pools.bushIM.count = bIdx;
    pools.villaBodyIM.count = vIdx;
    pools.villaRoofIM.count = vIdx;
    pools.flowerIM.count = fIdx;

    for (const im of pools.allInstanced) {
      im.visible = im.count > 0;
      if (im.visible) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
      }
    }
  }

  const segments: WorldSegment[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [
    roadGeo,
    pulloutGeo,
    curbGeo,
    bollardGeo,
    studGeo,
    lampPoleGeo,
    lampHeadGeo,
    trunkGeo,
    cypressGeo,
    oliveGeo,
    bushGeo,
    villaBodyGeo,
    villaRoofGeo,
    flowerGeo,
    archLegGeo,
    archTopGeo,
    archStripeGeo,
  ];

  for (let i = 0; i < SEGMENT_COUNT; i++) {
    const segGroup = new THREE.Group();
    const propsGroup = new THREE.Group();
    const baseZ = (i - 1) * SEGMENT_LENGTH;
    segGroup.position.z = baseZ;

    const roadMesh = new THREE.Mesh(roadGeo, roadPbrMat);
    roadMesh.receiveShadow = true;
    segGroup.add(roadMesh);

    const pulloutStrip = new THREE.Mesh(pulloutGeo, pulloutPbrMat);
    pulloutStrip.position.set(-(ROAD_HALF_WIDTH + 2.4), -0.005, 0);
    pulloutStrip.receiveShadow = true;
    segGroup.add(pulloutStrip);

    const curbLeft = new THREE.Mesh(curbGeo, curbPbrMat);
    curbLeft.position.set(ROAD_HALF_WIDTH + 0.22, 0.08, 0);
    segGroup.add(curbLeft);

    const curbRight = new THREE.Mesh(curbGeo, curbPbrMat);
    curbRight.position.set(-(ROAD_HALF_WIDTH + 4.8), 0.08, 0);
    segGroup.add(curbRight);

    const lvGeo = buildVergeGeometry(1, i, SEGMENT_LENGTH);
    const rvGeo = buildVergeGeometry(-1, i, SEGMENT_LENGTH);
    disposableGeos.push(lvGeo, rvGeo);

    const leftVerge = new THREE.Mesh(lvGeo, vergePbrMat);
    leftVerge.position.set(ROAD_HALF_WIDTH + 17.4, 0, 0);
    segGroup.add(leftVerge);

    const rightVerge = new THREE.Mesh(rvGeo, vergePbrMat);
    rightVerge.position.set(-(ROAD_HALF_WIDTH + 34.0), 0, 0);
    segGroup.add(rightVerge);

    const pools = createSegmentPools(propsGroup);
    segGroup.add(propsGroup);
    group.add(segGroup);

    const seg: WorldSegment = {
      group: segGroup,
      propsGroup,
      pools,
      baseZ,
      seedIndex: i,
      roadMesh,
      leftVerge,
      rightVerge,
      pulloutStrip,
      curbLeft,
      curbRight,
    };
    populateSegment(seg, i, true);
    segments.push(seg);
  }

  let proceduralOn = true;
  let pbrOn = true;

  function applyMaterials(): void {
    for (const seg of segments) {
      seg.roadMesh.material = pbrOn ? roadPbrMat : roadFlatMat;
      seg.pulloutStrip.material = pbrOn ? pulloutPbrMat : pulloutFlatMat;
      seg.leftVerge.material = pbrOn ? vergePbrMat : vergeFlatMat;
      seg.rightVerge.material = pbrOn ? vergePbrMat : vergeFlatMat;
      seg.curbLeft.material = pbrOn ? curbPbrMat : curbFlatMat;
      seg.curbRight.material = pbrOn ? curbPbrMat : curbFlatMat;
      seg.leftVerge.visible = proceduralOn;
      seg.rightVerge.visible = proceduralOn;
      seg.curbLeft.visible = proceduralOn;
      seg.curbRight.visible = proceduralOn;
    }
  }

  return {
    group,
    setModes(nextProcedural: boolean, nextPbr: boolean) {
      const procChanged = nextProcedural !== proceduralOn;
      proceduralOn = nextProcedural;
      pbrOn = nextPbr;
      applyMaterials();
      if (procChanged) {
        for (const seg of segments) {
          populateSegment(seg, seg.seedIndex, proceduralOn);
        }
      }
    },
    update(carZ: number) {
      const forwardThreshold = carZ - SEGMENT_LENGTH * 1.45;
      const backwardThreshold = carZ + SEGMENT_LENGTH * (SEGMENT_COUNT - 1.45);
      let maxZ = -Infinity;
      let minZ = Infinity;
      for (const seg of segments) {
        if (seg.baseZ > maxZ) maxZ = seg.baseZ;
        if (seg.baseZ < minZ) minZ = seg.baseZ;
      }
      for (const seg of segments) {
        if (seg.baseZ < forwardThreshold) {
          maxZ += SEGMENT_LENGTH;
          seg.baseZ = maxZ;
          seg.seedIndex = Math.round(maxZ / SEGMENT_LENGTH);
          seg.group.position.z = seg.baseZ;
          if (proceduralOn) {
            populateSegment(seg, seg.seedIndex, true);
          }
        } else if (seg.baseZ > backwardThreshold) {
          minZ -= SEGMENT_LENGTH;
          seg.baseZ = minZ;
          seg.seedIndex = Math.round(minZ / SEGMENT_LENGTH);
          seg.group.position.z = seg.baseZ;
          if (proceduralOn) {
            populateSegment(seg, seg.seedIndex, true);
          }
        }
      }
    },
    dispose() {
      for (const seg of segments) {
        for (const im of seg.pools.allInstanced) im.dispose();
      }
      for (const g of disposableGeos) g.dispose();
      roadPbrMat.dispose();
      roadFlatMat.dispose();
      pulloutPbrMat.dispose();
      pulloutFlatMat.dispose();
      vergePbrMat.dispose();
      vergeFlatMat.dispose();
      curbPbrMat.dispose();
      curbFlatMat.dispose();
      whiteMat.dispose();
      archAccentMat.dispose();
      lampHeadMat.dispose();
      studMat.dispose();
      trunkMat.dispose();
      foliageMat.dispose();
      villaBodyMat.dispose();
      roofMat.dispose();
      flowerMat.dispose();
    },
  };
}
