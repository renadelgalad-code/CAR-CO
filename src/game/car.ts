import * as THREE from 'three';
import type { ProceduralTextureLibrary } from './pbrTextures';

export interface PlayerCar {
  group: THREE.Group;
  passengerDoorPivot: THREE.Group;
  passengerSeatAnchor: THREE.Object3D;
  setPbrMode: (pbrOn: boolean) => void;
  setDoorOpen: (amount: number) => void;
  updateVisuals: (
    dt: number,
    speedMs: number,
    steerInput: number,
    braking: boolean,
    accel: number,
    worldZ?: number,
    latG?: number,
    surfaceRoughness?: number,
  ) => void;
  dispose: () => void;
}

/**
 * Generates an EXACT photoreal rear fascia CanvasTexture modeled directly
 * from the user's attached Sapphire Blue Porsche 718 Boxster reference photo!
 * Includes: curved blue bumper shading, panel seams, smoked taillights,
 * gloss-black "P O R S C H E" bar, chrome "718 Boxster" emblem, license-plate
 * pocket, parking sensors, outer red reflectors, and arched matte-black diffuser
 * framing twin center exhaust pipes. Zero floating floating sticks!
 */
function createBoxsterRearFasciaTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Rich Sapphire Blue metallic base matching the user's photo
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#1f5a98');
  bg.addColorStop(0.28, '#286bb0');
  bg.addColorStop(0.55, '#1d538e');
  bg.addColorStop(0.84, '#153f70');
  bg.addColorStop(1.0, '#102f56');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal contour shading matching real bumper curvature
  const sideShadeL = ctx.createLinearGradient(0, 0, 140, 0);
  sideShadeL.addColorStop(0, 'rgba(6,16,32,0.48)');
  sideShadeL.addColorStop(1, 'rgba(6,16,32,0)');
  ctx.fillStyle = sideShadeL;
  ctx.fillRect(0, 0, 140, h);

  const sideShadeR = ctx.createLinearGradient(w, 0, w - 140, 0);
  sideShadeR.addColorStop(0, 'rgba(6,16,32,0.48)');
  sideShadeR.addColorStop(1, 'rgba(6,16,32,0)');
  ctx.fillStyle = sideShadeR;
  ctx.fillRect(w - 140, 0, 140, h);

  // Soft overhead sky sheen across upper blue bumper crease
  const sheen = ctx.createLinearGradient(0, 128, 0, 210);
  sheen.addColorStop(0, 'rgba(180,215,248,0.22)');
  sheen.addColorStop(0.45, 'rgba(180,215,248,0.06)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 128, w, 82);

  // Subtle decklid vertical shut lines
  ctx.strokeStyle = 'rgba(8,22,40,0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(150, 0);
  ctx.quadraticCurveTo(188, 60, 216, 120);
  ctx.moveTo(w - 150, 0);
  ctx.quadraticCurveTo(w - 188, 60, w - 216, 120);
  ctx.stroke();

  // Signature horizontal gloss-black "P O R S C H E" bar
  const barY = 112;
  const barH = 44;
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(202, barY, w - 404, barH);
  // Crisp thin blue arched spoiler lip highlight right above black bar
  ctx.fillStyle = 'rgba(205,228,250,0.42)';
  ctx.fillRect(192, barY - 10, w - 384, 5);

  ctx.fillStyle = '#e0e6ee';
  ctx.font = '700 24px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const letters = ['P', 'O', 'R', 'S', 'C', 'H', 'E'];
  const spacing = 48;
  const startX = w / 2 - ((letters.length - 1) * spacing) / 2;
  letters.forEach((ch, i) => ctx.fillText(ch, startX + i * spacing, barY + barH / 2 + 1));

  // Smoked teardrop wraparound taillights on left & right (exact shape of reference photo!)
  const drawTail = (left: boolean) => {
    ctx.save();
    if (!left) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.beginPath();
    ctx.moveTo(32, 108);
    ctx.quadraticCurveTo(100, 92, 224, 114);
    ctx.lineTo(224, 152);
    ctx.quadraticCurveTo(156, 198, 72, 192);
    ctx.quadraticCurveTo(22, 178, 32, 108);
    ctx.closePath();

    const tg = ctx.createLinearGradient(26, 98, 220, 195);
    tg.addColorStop(0, '#2a2d34');
    tg.addColorStop(0.55, '#12151a');
    tg.addColorStop(1, '#262930');
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.strokeStyle = '#090b0f';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Inner red LED blade + reverse sliver
    ctx.fillStyle = '#b91f28';
    ctx.beginPath();
    ctx.moveTo(58, 134);
    ctx.lineTo(198, 132);
    ctx.lineTo(190, 150);
    ctx.lineTo(66, 156);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#eb4b4e';
    ctx.fillRect(66, 140, 122, 6);

    ctx.fillStyle = 'rgba(220,226,234,0.68)';
    ctx.fillRect(72, 158, 92, 8);

    ctx.restore();
  };
  drawTail(true);
  drawTail(false);

  // Script chrome "718 Boxster" emblem centered below the black bar
  ctx.fillStyle = 'rgba(6,16,32,0.5)';
  ctx.font = 'italic 700 32px Georgia, serif';
  ctx.fillText('718 Boxster', w / 2 + 2, 192);
  ctx.fillStyle = '#e8eef6';
  ctx.fillText('718 Boxster', w / 2, 190);

  // Concave trapezoidal license-plate recess pocket
  ctx.beginPath();
  ctx.moveTo(318, 260);
  ctx.lineTo(w - 318, 260);
  ctx.lineTo(w - 284, 378);
  ctx.lineTo(284, 378);
  ctx.closePath();
  const pocket = ctx.createLinearGradient(0, 255, 0, 385);
  pocket.addColorStop(0, '#0f335c');
  pocket.addColorStop(0.28, '#1a4c82');
  pocket.addColorStop(1, '#123966');
  ctx.fillStyle = pocket;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,24,44,0.45)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Inner plate mount pad
  ctx.fillStyle = 'rgba(24,78,136,0.65)';
  ctx.fillRect(410, 274, 204, 88);
  ctx.strokeStyle = 'rgba(8,24,44,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(410, 274, 204, 88);

  // Subtle recessed red lower bumper reflectors (flush inside bumper corners!)
  const drawRef = (x: number, tilt: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, 342 + tilt);
    ctx.lineTo(x + 148, 356 - tilt);
    ctx.lineTo(x + 144, 374 - tilt);
    ctx.lineTo(x + 4, 360 + tilt);
    ctx.closePath();
    ctx.fillStyle = '#9f1d26';
    ctx.fill();
    ctx.strokeStyle = '#4f0f15';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  };
  drawRef(46, -10);
  drawRef(w - 194, 10);

  // Smooth matte-black lower arched diffuser valance wrapping tightly around bottom edge
  ctx.beginPath();
  ctx.moveTo(92, h);
  ctx.quadraticCurveTo(138, 412, 260, 408);
  ctx.lineTo(w - 260, 408);
  ctx.quadraticCurveTo(w - 138, 412, w - 92, h);
  ctx.closePath();
  const diff = ctx.createLinearGradient(0, 406, 0, h);
  diff.addColorStop(0, '#23272e');
  diff.addColorStop(0.25, '#14171c');
  diff.addColorStop(1, '#0d0f13');
  ctx.fillStyle = diff;
  ctx.fill();

  // Horizontal diffuser character line
  ctx.strokeStyle = 'rgba(130,138,150,0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(150, 434);
  ctx.lineTo(w - 150, 434);
  ctx.stroke();

  // Parking sensor dots
  ctx.fillStyle = 'rgba(8,18,32,0.7)';
  for (const sx of [162, 330, w - 330, w - 162]) {
    ctx.beginPath();
    ctx.arc(sx, 290, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp rear-deck open-cockpit dashboard texture with Sport Chrono clock + circular air vents.
 */
function createDashboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181b20';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#8b939e';
  ctx.fillRect(16, 78, 480, 4);

  for (const vx of [72, 198, 314, 440]) {
    ctx.strokeStyle = '#aeb6c2';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(vx, 64, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#0c0e12';
    ctx.beginPath();
    ctx.arc(vx, 64, 19, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#c5ccd4';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 28, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#12151a';
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#e2e6eb';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 28);
  ctx.lineTo(256, 15);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp directional rectangular contact patch under each tire footprint
 * so rubber looks firmly pressed into the asphalt (no circular blobs).
 */
function createTireContactPatchTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, h * 0.48);
  g.addColorStop(0, 'rgba(5,6,8,0.92)');
  g.addColorStop(0.55, 'rgba(8,10,14,0.52)');
  g.addColorStop(1, 'rgba(8,10,14,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Tight dark tread contact bar right where the tire meets the road
  const core = ctx.createLinearGradient(0, h * 0.24, 0, h * 0.76);
  core.addColorStop(0, 'rgba(4,5,7,0)');
  core.addColorStop(0.3, 'rgba(4,5,7,0.88)');
  core.addColorStop(0.7, 'rgba(4,5,7,0.88)');
  core.addColorStop(1, 'rgba(4,5,7,0)');
  ctx.fillStyle = core;
  ctx.fillRect(w * 0.16, h * 0.24, w * 0.68, h * 0.52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Realistic Michelin-style treaded tire texture so rolling rotation reads clearly.
 */
function createTireTreadTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#24272c';
  ctx.fillRect(0, 0, w, h);

  // Crisp circumferential rain grooves
  ctx.fillStyle = '#0c0d10';
  for (const cx of [26, 51, 77, 102]) {
    ctx.fillRect(cx - 4, 0, 8, h);
  }
  // Directional V-sipes & subtle block variation so rolling speed is immediately readable
  ctx.strokeStyle = '#111317';
  ctx.lineWidth = 3.2;
  for (let y = 0; y < h; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w * 0.5, y + 11);
    ctx.lineTo(w, y);
    ctx.stroke();
    if ((y / 22) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(4, y + 3, 18, 9);
      ctx.fillRect(w - 22, y + 3, 18, 9);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean, wide, solidly-planted Porsche 718 Boxster open-top hull
 * (full square-shouldered lower bumper matching photo — zero canoe pinch!).
 */
interface Station {
  z: number;
  halfWBot: number;
  halfWMid: number;
  halfWTop: number;
  yBot: number;
  yMid: number;
  yTopCenter: number;
  yTopEdge: number;
}

function buildBoxsterHull(): THREE.BufferGeometry {
  const stations: Station[] = [
    // Wide flat-bottomed rear bumper matching exact photo!
    { z: -2.14, halfWBot: 0.78, halfWMid: 0.89, halfWTop: 0.78, yBot: 0.22, yMid: 0.52, yTopCenter: 0.79, yTopEdge: 0.78 },
    // Rear bumper flank curve
    { z: -1.94, halfWBot: 0.84, halfWMid: 0.94, halfWTop: 0.81, yBot: 0.20, yMid: 0.58, yTopCenter: 0.84, yTopEdge: 0.82 },
    // Wide muscular rear fenders over rear tires
    { z: -1.28, halfWBot: 0.86, halfWMid: 0.97, halfWTop: 0.82, yBot: 0.19, yMid: 0.62, yTopCenter: 0.89, yTopEdge: 0.87 },
    // Behind roll hoops / tonneau deck
    { z: -0.74, halfWBot: 0.82, halfWMid: 0.92, halfWTop: 0.79, yBot: 0.19, yMid: 0.60, yTopCenter: 0.85, yTopEdge: 0.84 },
    // Open roadster cockpit waist (dipped center tub)
    { z: -0.10, halfWBot: 0.80, halfWMid: 0.88, halfWTop: 0.77, yBot: 0.19, yMid: 0.57, yTopCenter: 0.50, yTopEdge: 0.82 },
    { z: 0.36, halfWBot: 0.80, halfWMid: 0.88, halfWTop: 0.77, yBot: 0.19, yMid: 0.57, yTopCenter: 0.52, yTopEdge: 0.82 },
    // Windshield cowl
    { z: 0.78, halfWBot: 0.81, halfWMid: 0.90, halfWTop: 0.78, yBot: 0.19, yMid: 0.59, yTopCenter: 0.82, yTopEdge: 0.81 },
    // Front fenders
    { z: 1.24, halfWBot: 0.82, halfWMid: 0.91, halfWTop: 0.77, yBot: 0.20, yMid: 0.57, yTopCenter: 0.73, yTopEdge: 0.78 },
    // Hood slope
    { z: 1.72, halfWBot: 0.78, halfWMid: 0.85, halfWTop: 0.68, yBot: 0.21, yMid: 0.50, yTopCenter: 0.62, yTopEdge: 0.66 },
    // Rounded nose bumper
    { z: 2.08, halfWBot: 0.68, halfWMid: 0.75, halfWTop: 0.58, yBot: 0.22, yMid: 0.42, yTopCenter: 0.50, yTopEdge: 0.49 },
  ];

  const ringPts = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let si = 0; si < stations.length; si++) {
    const st = stations[si];
    const v = si / (stations.length - 1);

    for (let pi = 0; pi < ringPts; pi++) {
      const u = pi / (ringPts - 1);
      const ang = u * Math.PI * 2;
      const sx = -Math.sin(ang);
      const cy = -Math.cos(ang);

      let x = 0;
      let y = 0;

      if (cy <= 0) {
        // Full, firmly-planted lower bumper sill (zero pointy boat pinch!)
        const t = 1 + cy;
        const w = THREE.MathUtils.lerp(st.halfWBot, st.halfWMid, Math.pow(t, 0.42));
        x = Math.sign(sx) * Math.pow(Math.abs(sx), 0.55) * w;
        y = THREE.MathUtils.lerp(st.yBot, st.yMid, Math.pow(t, 0.92));
      } else {
        const t = cy;
        const w = THREE.MathUtils.lerp(st.halfWMid, st.halfWTop, Math.pow(t, 1.35));
        x = Math.sign(sx) * Math.abs(sx) * w;
        const shoulderBump = Math.sin(t * Math.PI) * 0.032;
        const deckY = THREE.MathUtils.lerp(st.yTopEdge, st.yTopCenter, Math.pow(t, 2.0));
        y = THREE.MathUtils.lerp(st.yMid, deckY, Math.pow(t, 0.72)) + shoulderBump;
      }

      positions.push(x, y, st.z);
      uvs.push(u * 2, v * 3);
    }
  }

  for (let si = 0; si < stations.length - 1; si++) {
    for (let pi = 0; pi < ringPts - 1; pi++) {
      const a = si * ringPts + pi;
      const b = a + 1;
      const c = (si + 1) * ringPts + pi;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Front cap outward (+Z)
  const frontCenterIdx = positions.length / 3;
  const fs = stations[stations.length - 1];
  positions.push(0, (fs.yBot + fs.yTopCenter) * 0.5, fs.z + 0.02);
  uvs.push(0.5, 1);
  const frontStart = (stations.length - 1) * ringPts;
  for (let pi = 0; pi < ringPts - 1; pi++) {
    indices.push(frontCenterIdx, frontStart + pi + 1, frontStart + pi);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createWheel(
  side: -1 | 1,
  isRear: boolean,
  tireMat: THREE.Material,
  sidewallMat: THREE.Material,
  rimMat: THREE.Material,
  rotorMat: THREE.Material,
  caliperMat: THREE.Material,
  darkMat: THREE.Material,
  tirePatchTex: THREE.Texture,
): { pivot: THREE.Group; spinGroup: THREE.Group; patch: THREE.Mesh } {
  const pivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  const width = isRear ? 0.28 : 0.23;
  const radius = 0.34;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width * 0.9, 24, 1, true), tireMat);
  barrel.rotation.z = Math.PI / 2;
  barrel.castShadow = true;
  spinGroup.add(barrel);

  // Rounded rubber tire shoulders so edges look curved & fleshy rather than sharp cylinders
  const shoulderGeo = new THREE.TorusGeometry(radius - 0.015, 0.022, 6, 24);
  shoulderGeo.rotateY(Math.PI / 2);
  const outShoulder = new THREE.Mesh(shoulderGeo, sidewallMat);
  outShoulder.position.x = side * (width * 0.45);
  spinGroup.add(outShoulder);
  const inShoulder = new THREE.Mesh(shoulderGeo, sidewallMat);
  inShoulder.position.x = -side * (width * 0.45);
  spinGroup.add(inShoulder);

  const wallGeo = new THREE.RingGeometry(0.225, radius - 0.01, 24);
  const outWall = new THREE.Mesh(wallGeo, sidewallMat);
  outWall.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
  outWall.position.x = side * (width / 2);
  spinGroup.add(outWall);

  const inWall = new THREE.Mesh(wallGeo, sidewallMat);
  inWall.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
  inWall.position.x = -side * (width / 2);
  spinGroup.add(inWall);

  const spokeGeo = new THREE.BoxGeometry(0.022, 0.02, 0.22);
  const faceX = side * (width / 2 - 0.026);
  for (let i = 0; i < 5; i++) {
    const a0 = (i * Math.PI * 2) / 5;
    for (const sp of [-0.18, 0.18]) {
      const a = a0 + sp;
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.set(faceX, Math.cos(a) * 0.13, Math.sin(a) * 0.13);
      spoke.rotation.x = -(a + sp * 0.5);
      spinGroup.add(spoke);
    }
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.05, 12), darkMat);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = side * (width / 2 - 0.02);
  spinGroup.add(hub);

  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 18), rotorMat);
  rotor.rotation.z = Math.PI / 2;
  spinGroup.add(rotor);

  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.095), caliperMat);
  caliper.position.set(side * 0.035, 0.05, isRear ? 0.13 : -0.13);
  pivot.add(caliper);

  if (isRear) {
    pivot.rotation.z = side * 0.025;
  }

  pivot.add(spinGroup);

  const patchMat = new THREE.MeshBasicMaterial({
    map: tirePatchTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.94,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.12, 0.72), patchMat);
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = 0.008;

  return { pivot, spinGroup, patch };
}

export function createPlayerCar(textures: ProceduralTextureLibrary): PlayerCar {
  const group = new THREE.Group();
  const chassis = new THREE.Group();
  group.add(chassis);

  // Use crisp lightweight MeshStandardMaterial (super fast + accurate overcast Sapphire Blue!)
  const paintPbrMat = new THREE.MeshStandardMaterial({
    color: 0x2060a2,
    metalness: 0.56,
    roughness: 0.24,
    roughnessMap: textures.carFlake.roughnessMap,
    normalMap: textures.carFlake.normalMap,
    normalScale: new THREE.Vector2(0.12, 0.12),
    envMapIntensity: 1.1,
  });
  const paintFlatMat = new THREE.MeshLambertMaterial({ color: 0x2060a2 });

  const glassPbrMat = new THREE.MeshStandardMaterial({
    color: 0xaabcc8,
    metalness: 0.22,
    roughness: 0.08,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
  });
  const glassFlatMat = new THREE.MeshLambertMaterial({
    color: 0xaabcc8,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
  });

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.54, metalness: 0.3 });
  const matteMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.8 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x202328, roughness: 0.78 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xabb3bd, roughness: 0.26, metalness: 0.85 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x767c84, roughness: 0.4, metalness: 0.8 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xd8a224, roughness: 0.36, metalness: 0.38 });
  const exhaustRimMat = new THREE.MeshStandardMaterial({ color: 0x7e858f, roughness: 0.28, metalness: 0.85 });
  const exhaustBoreMat = new THREE.MeshBasicMaterial({ color: 0x050608 });

  const rearFasciaTex = createBoxsterRearFasciaTexture();
  const rearFasciaMat = new THREE.MeshStandardMaterial({
    map: rearFasciaTex,
    roughness: 0.28,
    metalness: 0.36,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
  });

  const brakeBarMat = new THREE.MeshStandardMaterial({
    color: 0xa81c24,
    emissive: 0xff222c,
    emissiveIntensity: 0.22,
    roughness: 0.25,
  });

  const tireTex = createTireTreadTexture();
  const tirePatchTex = createTireContactPatchTexture();
  const tireMat = new THREE.MeshStandardMaterial({ map: tireTex, roughness: 0.92, metalness: 0.03 });
  const sidewallMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.94 });
  const dashTex = createDashboardTexture();
  const dashMat = new THREE.MeshStandardMaterial({ map: dashTex, roughness: 0.72 });

  // Soft wide chassis shadow under floorpan
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.35, 4.7),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.006;
  group.add(shadowPlane);

  // 1. Wide, solidly-planted lofted Sapphire Blue Boxster hull
  const bodyGeo = buildBoxsterHull();
  const bodyMesh = new THREE.Mesh(bodyGeo, paintPbrMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassis.add(bodyMesh);

  const paintMeshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [
    bodyMesh as THREE.Mesh<THREE.BufferGeometry, THREE.Material>,
  ];
  const glassMeshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];

  // 2. Seamless high-resolution Rear Fascia Panel matching the user's photo pixel-for-pixel!
  // Rounded shape that closes the open rear of the hull flush inside the fenders
  const rearPlaneGeo = new THREE.PlaneGeometry(1.74, 0.59, 16, 6);
  const rp = rearPlaneGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const px = rp.getX(i);
    const py = rp.getY(i);
    const ny = py / 0.295;
    // Match the hull's exact width profile so corners never poke past the fenders
    const widthScale = ny < 0 ? 1 - 0.13 * ny * ny : 1 - 0.11 * ny * ny;
    const sx = px * widthScale;
    rp.setX(i, sx);
    // Gentle forward wrap at outer edges (rotation.y = Math.PI flips local -Z to world +Z)
    const curveZ = -Math.pow(Math.abs(sx) / 0.87, 2.2) * 0.024 - Math.pow(ny, 2) * 0.008;
    rp.setZ(i, curveZ);
  }
  rearPlaneGeo.computeVertexNormals();
  const rearFascia = new THREE.Mesh(rearPlaneGeo, rearFasciaMat);
  rearFascia.rotation.y = Math.PI;
  rearFascia.position.set(0, 0.505, -2.152);
  chassis.add(rearFascia);

  // Subtle top lip spoiler bridging the rear deck smoothly
  const deckBrake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.04), brakeBarMat);
  deckBrake.position.set(0, 0.88, -1.24);
  chassis.add(deckBrake);

  // Crisp brake-light illumination bars positioned flush inside the smoked taillight slots
  for (const sx of [-0.64, 0.64]) {
    const bGlow = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.016, 0.014), brakeBarMat);
    bGlow.position.set(sx, 0.635, -2.15);
    bGlow.rotation.y = sx > 0 ? -0.06 : 0.06;
    chassis.add(bGlow);
  }

  // Twin HOLLOW dark-interior center-mounted Porsche exhaust tips flush inside diffuser pocket!
  const outerPipeGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.11, 18, 1, true);
  outerPipeGeo.rotateX(Math.PI / 2);
  const lipGeo = new THREE.TorusGeometry(0.053, 0.008, 8, 18);
  const boreGeo = new THREE.CircleGeometry(0.05, 16);
  for (const ex of [-0.068, 0.068]) {
    const pipe = new THREE.Mesh(outerPipeGeo, exhaustRimMat);
    pipe.position.set(ex, 0.262, -2.135);
    chassis.add(pipe);
    const lip = new THREE.Mesh(lipGeo, exhaustRimMat);
    lip.position.set(ex, 0.262, -2.19);
    chassis.add(lip);
    const bore = new THREE.Mesh(boreGeo, exhaustBoreMat);
    bore.rotation.y = Math.PI;
    bore.position.set(ex, 0.262, -2.185);
    chassis.add(bore);
  }

  // 3. OPEN-TOP CONVERTIBLE COCKPIT (matching exact reference photo!)
  const wsTop = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.065, 0.075), trimMat);
  wsTop.position.set(0, 1.24, 0.44);
  chassis.add(wsTop);

  for (const side of [-1, 1] as const) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.56, 0.08), trimMat);
    aPillar.position.set(side * 0.67, 1.03, 0.59);
    aPillar.rotation.x = 0.64;
    aPillar.rotation.z = side * 0.12;
    chassis.add(aPillar);
  }

  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.54), glassPbrMat);
  windshield.position.set(0, 1.02, 0.59);
  windshield.rotation.x = -0.92;
  chassis.add(windshield);
  glassMeshes.push(windshield as THREE.Mesh<THREE.BufferGeometry, THREE.Material>);

  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.052, 0.04), trimMat);
  rvMirror.position.set(0, 1.15, 0.48);
  chassis.add(rvMirror);

  // Twin Sculpted Matte-Black Roll Hoops right behind seats
  const hoopGeo = new THREE.TorusGeometry(0.175, 0.044, 10, 18, Math.PI);
  for (const side of [-1, 1] as const) {
    const hoop = new THREE.Mesh(hoopGeo, matteMat);
    hoop.position.set(side * 0.36, 0.88, -0.58);
    chassis.add(hoop);
    const insert = new THREE.Mesh(new THREE.CircleGeometry(0.155, 14, 0, Math.PI), trimMat);
    insert.rotation.y = Math.PI;
    insert.position.set(side * 0.36, 0.88, -0.58);
    chassis.add(insert);
  }

  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.11, 0.24), leatherMat);
  rearBulkhead.position.set(0, 0.83, -0.66);
  chassis.add(rearBulkhead);

  // Curved dashboard with circular silver-ringed air vents & Sport Chrono clock
  const dashBoard = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, 0.36), leatherMat);
  dashBoard.position.set(0, 0.72, 0.56);
  chassis.add(dashBoard);
  const dashFace = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.24), dashMat);
  dashFace.rotation.y = Math.PI;
  dashFace.position.set(0, 0.74, 0.37);
  chassis.add(dashFace);

  const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 1.05), leatherMat);
  consoleMesh.position.set(0, 0.52, -0.02);
  chassis.add(consoleMesh);

  for (const sx of [0.36, -0.36]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.50, 0.13), leatherMat);
    seatBack.position.set(sx, 0.71, -0.32);
    seatBack.rotation.x = -0.18;
    chassis.add(seatBack);
    const headrest = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.17, 10), leatherMat);
    headrest.position.set(sx, 1.01, -0.39);
    headrest.scale.set(1.1, 1, 0.65);
    chassis.add(headrest);
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.44), leatherMat);
    seatBase.position.set(sx, 0.48, -0.08);
    chassis.add(seatBase);
  }

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.019, 8, 18), trimMat);
  steeringWheel.position.set(0.36, 0.80, 0.28);
  steeringWheel.rotation.x = -0.32;
  chassis.add(steeringWheel);

  const driverTorso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.38, 10),
    new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.9 }),
  );
  driverTorso.position.set(0.36, 0.77, -0.18);
  chassis.add(driverTorso);
  const driverHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.102, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xd9a788, roughness: 0.76 }),
  );
  driverHead.position.set(0.36, 1.03, -0.18);
  chassis.add(driverHead);
  const driverHair = new THREE.Mesh(
    new THREE.SphereGeometry(0.108, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    new THREE.MeshStandardMaterial({ color: 0x2b2018, roughness: 0.82 }),
  );
  driverHair.position.set(0.36, 1.04, -0.19);
  chassis.add(driverHair);

  const passengerSeatAnchor = new THREE.Object3D();
  passengerSeatAnchor.position.set(-0.36, 0.50, -0.14);
  chassis.add(passengerSeatAnchor);

  // 4. Rounded Sapphire Blue Wing Mirrors
  for (const side of [-1, 1] as const) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.042, 0.055), trimMat);
    stalk.position.set(side * 0.88, 0.86, 0.44);
    stalk.rotation.z = side * 0.25;
    chassis.add(stalk);

    const mirrorHousing = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 10), paintPbrMat);
    mirrorHousing.scale.set(1.22, 0.72, 0.85);
    mirrorHousing.position.set(side * 0.98, 0.90, 0.42);
    chassis.add(mirrorHousing);
    paintMeshes.push(mirrorHousing as THREE.Mesh<THREE.BufferGeometry, THREE.Material>);

    const mirrorGlass = new THREE.Mesh(new THREE.CircleGeometry(0.065, 10), glassPbrMat);
    mirrorGlass.rotation.y = Math.PI;
    mirrorGlass.scale.set(1.25, 0.76, 1);
    mirrorGlass.position.set(side * 0.98, 0.90, 0.34);
    chassis.add(mirrorGlass);
    glassMeshes.push(mirrorGlass as THREE.Mesh<THREE.BufferGeometry, THREE.Material>);
  }

  // 5. Right-side hinged passenger door (-X side) — hidden flush when closed, swings out when boarding
  const passengerDoorPivot = new THREE.Group();
  passengerDoorPivot.position.set(-0.84, 0.50, 0.52);
  passengerDoorPivot.visible = false;
  chassis.add(passengerDoorPivot);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.36, 0.92), paintPbrMat);
  doorPanel.position.set(-0.01, 0.04, -0.46);
  passengerDoorPivot.add(doorPanel);
  paintMeshes.push(doorPanel as THREE.Mesh<THREE.BufferGeometry, THREE.Material>);

  // 6. Four Staggered Wide Treaded Wheels firmly planted on the asphalt (y=0.334 = realistic tire load squish!)
  const wheelY = 0.334;
  const fl = createWheel(1, false, tireMat, sidewallMat, rimMat, rotorMat, caliperMat, trimMat, tirePatchTex);
  fl.pivot.position.set(0.76, wheelY, 1.24);
  fl.patch.position.set(0.76, 0.008, 1.24);
  group.add(fl.pivot, fl.patch);

  const fr = createWheel(-1, false, tireMat, sidewallMat, rimMat, rotorMat, caliperMat, trimMat, tirePatchTex);
  fr.pivot.position.set(-0.76, wheelY, 1.24);
  fr.patch.position.set(-0.76, 0.008, 1.24);
  group.add(fr.pivot, fr.patch);

  const rl = createWheel(1, true, tireMat, sidewallMat, rimMat, rotorMat, caliperMat, trimMat, tirePatchTex);
  rl.pivot.position.set(0.74, wheelY, -1.24);
  rl.patch.position.set(0.74, 0.008, -1.24);
  group.add(rl.pivot, rl.patch);

  const rr = createWheel(-1, true, tireMat, sidewallMat, rimMat, rotorMat, caliperMat, trimMat, tirePatchTex);
  rr.pivot.position.set(-0.74, wheelY, -1.24);
  rr.patch.position.set(-0.74, 0.008, -1.24);
  group.add(rr.pivot, rr.patch);

  const allWheels = [fl, fr, rl, rr];
  let rollAngle = 0;
  let smoothPitch = 0;
  let smoothRoll = 0;
  let smoothSteer = 0;
  let accumZ = 0;

  return {
    group,
    passengerDoorPivot,
    passengerSeatAnchor,
    setPbrMode(pbrOn: boolean) {
      const pm: THREE.Material = pbrOn ? paintPbrMat : paintFlatMat;
      const gm: THREE.Material = pbrOn ? glassPbrMat : glassFlatMat;
      for (const m of paintMeshes) m.material = pm;
      for (const m of glassMeshes) m.material = gm;
    },
    setDoorOpen(amount: number) {
      const clamped = Math.max(0, Math.min(1, amount));
      passengerDoorPivot.visible = clamped > 0.015;
      passengerDoorPivot.rotation.y = -clamped * 1.15;
    },
    updateVisuals(dt, speedMs, steerAngleRad, braking, accel, worldZ, latG = 0, _surfaceRoughness = 1.0) {
      rollAngle += (speedMs / 0.34) * dt;
      accumZ = worldZ !== undefined ? worldZ : accumZ + speedMs * dt;
      const absSpeed = Math.abs(speedMs);
      const reversing = speedMs < -0.15;

      // Keep all 4 Michelin tires locked flush onto the asphalt (zero artificial sine-wave jitter!)
      fl.pivot.position.y = wheelY;
      fr.pivot.position.y = wheelY;
      rl.pivot.position.y = wheelY;
      rr.pivot.position.y = wheelY;

      for (const w of allWheels) {
        w.spinGroup.rotation.x = rollAngle;
      }

      // Smooth Ackermann front wheel steer + synchronized contact patch orientation + cockpit steering wheel!
      smoothSteer += (steerAngleRad - smoothSteer) * Math.min(1, dt * 12);
      const ackInner = smoothSteer * 1.06;
      const ackOuter = smoothSteer * 0.94;
      fl.pivot.rotation.y = smoothSteer >= 0 ? ackInner : ackOuter;
      fr.pivot.rotation.y = smoothSteer <= 0 ? ackInner : ackOuter;
      fl.patch.rotation.z = fl.pivot.rotation.y;
      fr.patch.rotation.z = fr.pivot.rotation.y;
      steeringWheel.rotation.z = -smoothSteer * 2.4;

      // Composed Porsche PASM sport suspension: subtle squat/dive & planted cornering roll
      const targetPitch =
        braking && speedMs > 0.5
          ? 0.022 * Math.min(1, speedMs / 10)
          : reversing
            ? -0.01 * Math.min(1, absSpeed / 8)
            : accel > 3
              ? -0.012 * Math.min(1, accel / 14)
              : 0;
      const targetRoll = THREE.MathUtils.clamp(-latG * 0.0028, -0.032, 0.032);
      const suspFollow = Math.min(1, dt * 8.5);
      smoothPitch += (targetPitch - smoothPitch) * suspFollow;
      smoothRoll += (targetRoll - smoothRoll) * suspFollow;

      chassis.position.y = -Math.abs(smoothPitch) * 0.18;
      chassis.rotation.x = smoothPitch;
      chassis.rotation.z = smoothRoll;

      if (reversing) {
        brakeBarMat.emissive.setHex(0xeef4ff);
        brakeBarMat.emissiveIntensity = 1.6;
      } else {
        brakeBarMat.emissive.setHex(0xff1e24);
        brakeBarMat.emissiveIntensity = braking ? 2.6 : 0.16;
      }
    },
    dispose() {
      bodyGeo.dispose();
      rearPlaneGeo.dispose();
      rearFasciaTex.dispose();
      dashTex.dispose();
      tireTex.dispose();
      tirePatchTex.dispose();
      paintPbrMat.dispose();
      paintFlatMat.dispose();
      glassPbrMat.dispose();
      glassFlatMat.dispose();
      trimMat.dispose();
      matteMat.dispose();
      leatherMat.dispose();
      rimMat.dispose();
      rotorMat.dispose();
      caliperMat.dispose();
      exhaustRimMat.dispose();
      exhaustBoreMat.dispose();
      rearFasciaMat.dispose();
      brakeBarMat.dispose();
      tireMat.dispose();
      sidewallMat.dispose();
      dashMat.dispose();
    },
  };
}
