import * as THREE from 'three';
import { fbm2D } from './noise';

export interface AtmosphereController {
  group: THREE.Group;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  fogColor: THREE.Color;
  currentFogDensity: number;
  buildEnvMap: (pmrem: THREE.PMREMGenerator) => THREE.WebGLRenderTarget;
  setEnabled: (atmosphereOn: boolean, volumetricFogOn: boolean) => void;
  update: (carZ: number, timeSec: number, scene: THREE.Scene) => void;
  dispose: () => void;
}

const FOG_BANK_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FOG_BANK_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float edgeX = smoothstep(0.0, 0.32, vUv.x) * (1.0 - smoothstep(0.68, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
    gl_FragColor = vec4(uColor, edgeX * edgeY * uOpacity);
  }
`;

const SEA_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SEA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  varying vec3 vWorldPos;

  void main() {
    vec2 p = vWorldPos.xz;
    float wave = sin(p.x * 0.16 + uTime * 1.2) * 0.5 + sin(p.y * 0.13 - uTime * 0.9) * 0.5;
    float shoreBlend = exp(-max(0.0, p.x - 36.0) * 0.016);
    vec3 waterCol = mix(vec3(0.05, 0.36, 0.62), vec3(0.11, 0.64, 0.80), shoreBlend * 0.75 + wave * 0.08);
    float shimmer = max(0.0, wave) * 0.09;
    waterCol += vec3(0.95, 0.97, 1.0) * shimmer;
    float foam = smoothstep(0.6, 0.98, wave * 0.5 + 0.5) * exp(-max(0.0, p.x - 34.0) * 0.2);
    waterCol = mix(waterCol, vec3(0.95, 0.98, 1.0), foam * 0.45);
    float dist = length(p - cameraPosition.xz);
    float fogAmt = clamp(1.0 - exp(-dist * dist * 0.00042 * 0.00042), 0.0, 1.0);
    gl_FragColor = vec4(mix(waterCol, uFogColor, fogAmt), 1.0);
  }
`;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pre-bakes a crisp sunny Mediterranean sky dome with bright azure zenith,
 * warm sunlit horizon glow, and soft scattered white clouds ONCE at boot.
 */
function createBakedSkyTexture(sunDir: THREE.Vector3): THREE.DataTexture {
  const w = 512;
  const h = 256;
  const data = new Uint8Array(w * h * 4);

  const zenith = [0.16, 0.48, 0.86];
  const midSky = [0.38, 0.69, 0.94];
  const horiz = [0.80, 0.90, 0.97];
  const cloudShade = [0.82, 0.89, 0.95];
  const cloudBright = [0.99, 0.99, 0.98];

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const phi = (1 - v) * Math.PI;
    const sinPhi = Math.sin(phi);
    const dy = Math.cos(phi);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const theta = u * Math.PI * 2;
      const dx = -Math.cos(theta) * sinPhi;
      const dz = Math.sin(theta) * sinPhi;

      const elev = Math.max(-0.2, Math.min(1.0, dy));
      const horizon = Math.pow(1.0 - Math.max(elev, 0.0), 2.8);

      const tSky = smoothstep(0.05, 0.72, Math.max(elev, 0.0));
      let r = midSky[0] + (zenith[0] - midSky[0]) * tSky;
      let g = midSky[1] + (zenith[1] - midSky[1]) * tSky;
      let b = midSky[2] + (zenith[2] - midSky[2]) * tSky;

      r = r + (horiz[0] - r) * horizon;
      g = g + (horiz[1] - g) * horizon;
      b = b + (horiz[2] - b) * horizon;

      // Soft warm solar glow
      const dotSun = Math.max(0, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z);
      const halo = Math.pow(dotSun, 6.0) * 0.22 + Math.pow(dotSun, 80.0) * 0.55;
      r += halo * 1.0;
      g += halo * 0.94;
      b += halo * 0.78;

      if (dy > 0.03) {
        const cu = (dx / (dy + 0.24)) * 1.25;
        const cv = (dz / (dy + 0.24)) * 1.25;
        const c = fbm2D(cu * 1.7 + 11.2, cv * 1.7 + 6.4, 3, 211);
        const detail = fbm2D(cu * 4.1 + 2.8, cv * 4.1 + 1.5, 2, 509);
        const cover = smoothstep(0.46, 0.85, c * 0.76 + detail * 0.24);
        const fade = smoothstep(0.03, 0.20, dy) * (1.0 - smoothstep(0.72, 0.98, dy) * 0.45);
        const ct = smoothstep(0.25, 0.78, detail);
        const cr = cloudShade[0] + (cloudBright[0] - cloudShade[0]) * ct;
        const cg = cloudShade[1] + (cloudBright[1] - cloudShade[1]) * ct;
        const cb = cloudShade[2] + (cloudBright[2] - cloudShade[2]) * ct;
        const alpha = cover * fade * 0.62;
        r = r + (cr - r) * alpha;
        g = g + (cg - g) * alpha;
        b = b + (cb - b) * alpha;
      } else if (dy < 0.0) {
        const gt = smoothstep(0.0, -0.18, dy);
        r = horiz[0] * 0.9 + (0.42 - horiz[0] * 0.9) * gt;
        g = horiz[1] * 0.9 + (0.60 - horiz[1] * 0.9) * gt;
        b = horiz[2] * 0.9 + (0.44 - horiz[2] * 0.9) * gt;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createDistantHillsGeometry(seed: number, baseH: number, amp: number, radius: number): THREE.BufferGeometry {
  const segs = 56;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const angle = t * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const h =
      baseH +
      fbm2D(Math.cos(angle) * 2.8 + 4.1, Math.sin(angle) * 2.8 + 1.9, 3, seed) * amp +
      Math.max(0, Math.sin(angle * 3.0 + 0.6)) * (amp * 0.22);

    positions.push(x, -22, z);
    positions.push(x, h, z);
    uvs.push(t * 8, 0);
    uvs.push(t * 8, 1);

    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2);
      indices.push(a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createAtmosphere(): AtmosphereController {
  const group = new THREE.Group();
  const sunDirection = new THREE.Vector3(0.36, 0.70, 0.62).normalize();
  const sunColor = new THREE.Color(0xfff8ec);
  const fogColor = new THREE.Color(0xcde5f7);
  const flatBg = new THREE.Color(0xa6cbe8);

  const skyTex = createBakedSkyTexture(sunDirection);
  const skyGeo = new THREE.SphereGeometry(840, 20, 14);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  group.add(skyMesh);

  // Two clean rolling sunlit coastal ridges (zero clutter, ultra-lightweight!)
  const hillsFarGeo = createDistantHillsGeometry(709, 22, 76, 610);
  const hillsFarMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x8bb6d8),
    fog: true,
    side: THREE.DoubleSide,
  });
  const hillsFar = new THREE.Mesh(hillsFarGeo, hillsFarMat);
  hillsFar.position.y = -6;
  group.add(hillsFar);

  const hillsMidGeo = createDistantHillsGeometry(997, 10, 42, 390);
  const hillsMidMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x6c9c72),
    fog: true,
    side: THREE.DoubleSide,
  });
  const hillsMid = new THREE.Mesh(hillsMidGeo, hillsMidMat);
  hillsMid.position.y = -6;
  group.add(hillsMid);

  // Single animated sparkling Mediterranean sea plane on the far left (+X) — 1 draw call!
  const seaGeo = new THREE.PlaneGeometry(520, 1200, 1, 1);
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = new THREE.ShaderMaterial({
    vertexShader: SEA_VERT,
    fragmentShader: SEA_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDirection.clone() },
      uFogColor: { value: fogColor.clone() },
    },
  });
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.position.set(295, -1.6, 0);
  group.add(seaMesh);

  // Optional soft mist banks (off by default)
  const fogGroup = new THREE.Group();
  fogGroup.visible = false;
  group.add(fogGroup);

  const fogBanks: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; offsetZ: number; laneX: number }[] = [];
  const bankGeo = new THREE.PlaneGeometry(58, 10);
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: FOG_BANK_VERT,
      fragmentShader: FOG_BANK_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(0xe5f1fa) },
        uOpacity: { value: 0.04 },
      },
    });
    const mesh = new THREE.Mesh(bankGeo, mat);
    const laneX = (i % 2 === 0 ? -1 : 1) * 20;
    const offsetZ = i * 120 + 60;
    mesh.position.set(laneX, 4.0, offsetZ);
    fogGroup.add(mesh);
    fogBanks.push({ mesh, mat, offsetZ, laneX });
  }

  // Very light horizon haze so girls & answer boards remain razor-sharp from 250+ m
  const baseFogDensity = 0.00038;
  const fogObj = new THREE.FogExp2(fogColor.getHex(), baseFogDensity);

  let atmosphereOn = true;
  let volumetricFogOn = false;
  let currentFogDensity = baseFogDensity;

  return {
    group,
    sunDirection,
    sunColor,
    fogColor,
    get currentFogDensity() {
      return currentFogDensity;
    },
    buildEnvMap(pmrem: THREE.PMREMGenerator): THREE.WebGLRenderTarget {
      const envScene = new THREE.Scene();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 20, 12), skyMat);
      envScene.add(dome);
      const rt = pmrem.fromScene(envScene, 0.04);
      dome.geometry.dispose();
      return rt;
    },
    setEnabled(atmo: boolean, volFog: boolean) {
      atmosphereOn = atmo;
      volumetricFogOn = volFog;
      skyMesh.visible = atmo;
      hillsFar.visible = atmo;
      hillsMid.visible = atmo;
      seaMesh.visible = atmo;
      fogGroup.visible = volFog;
    },
    update(carZ: number, timeSec: number, scene: THREE.Scene) {
      skyMesh.position.set(0, 0, carZ);
      hillsFar.position.set(0, -6, carZ);
      hillsMid.position.set(0, -6, carZ);
      seaMesh.position.set(295, -1.6, carZ);
      seaMat.uniforms.uTime.value = timeSec;
      seaMat.uniforms.uFogColor.value.copy(atmosphereOn ? fogColor : flatBg);

      scene.background = atmosphereOn ? fogColor : flatBg;

      if (volumetricFogOn) {
        const patch = 0.5 + 0.5 * Math.sin(carZ * 0.005 + 0.6);
        const density = 0.0009 + patch * 0.0011;
        currentFogDensity = density;
        fogObj.density = density;
        fogObj.color.copy(atmosphereOn ? fogColor : flatBg);
        scene.fog = fogObj;

        const bankSpan = 360;
        for (const b of fogBanks) {
          const zRel = ((b.offsetZ - carZ) % bankSpan + bankSpan) % bankSpan;
          b.mesh.position.z = carZ + zRel;
          b.mesh.position.x = b.laneX + Math.sin(timeSec * 0.2 + b.offsetZ) * 3.5;
          b.mat.uniforms.uOpacity.value = 0.03 + patch * 0.04;
        }
      } else {
        currentFogDensity = atmosphereOn ? baseFogDensity : 0;
        if (atmosphereOn) {
          fogObj.density = baseFogDensity;
          fogObj.color.copy(fogColor);
          scene.fog = fogObj;
        } else {
          scene.fog = null;
        }
      }
    },
    dispose() {
      skyTex.dispose();
      skyGeo.dispose();
      skyMat.dispose();
      hillsFarGeo.dispose();
      hillsFarMat.dispose();
      hillsMidGeo.dispose();
      hillsMidMat.dispose();
      seaGeo.dispose();
      seaMat.dispose();
      bankGeo.dispose();
      fogBanks.forEach((b) => b.mat.dispose());
    },
  };
}
