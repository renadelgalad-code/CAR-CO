import * as THREE from 'three';

const PARTICLE_VERT = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec3 aVelocity;
  attribute vec4 aMeta; // x: spawnTime, y: life, z: startSize, w: endSize
  attribute vec4 aColor; // rgb + alpha

  uniform float uTime;
  uniform float uGravity;
  uniform float uDrag;

  varying vec2 vUv;
  varying vec4 vColor;
  varying float vAlive;

  void main() {
    float age = uTime - aMeta.x;
    float life = max(0.001, aMeta.y);
    float t = age / life;

    if (age < 0.0 || t >= 1.0) {
      vAlive = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vAlive = 1.0;
    vUv = uv;

    // GPU-driven ballistic motion with exponential drag
    float dragFactor = (1.0 - exp(-uDrag * age)) / max(0.001, uDrag);
    vec3 worldCenter = aOrigin + aVelocity * dragFactor + vec3(0.0, 0.5 * uGravity * age * age, 0.0);

    float size = mix(aMeta.z, aMeta.w, t);
    // Camera-facing billboard expansion directly in view space
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 vertexPos = worldCenter + (camRight * position.x + camUp * position.y) * size;

    float fade = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.42, 1.0, t));
    vColor = vec4(aColor.rgb, aColor.a * fade);

    gl_Position = projectionMatrix * viewMatrix * vec4(vertexPos, 1.0);
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vAlive;

  void main() {
    if (vAlive < 0.5) discard;
    vec4 tex = texture2D(uMap, vUv);
    float alpha = tex.a * vColor.a;
    if (alpha < 0.015) discard;
    gl_FragColor = vec4(vColor.rgb * tex.rgb, alpha);
  }
`;

class GpuEmitter {
  readonly mesh: THREE.Mesh;
  private readonly maxCount: number;
  private readonly material: THREE.ShaderMaterial;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly origins: Float32Array;
  private readonly velocities: Float32Array;
  private readonly metas: Float32Array;
  private readonly colors: Float32Array;
  private readonly originAttr: THREE.InstancedBufferAttribute;
  private readonly velAttr: THREE.InstancedBufferAttribute;
  private readonly metaAttr: THREE.InstancedBufferAttribute;
  private readonly colorAttr: THREE.InstancedBufferAttribute;
  private cursor = 0;
  private dirty = false;
  private lastExpireTime = -1;

  constructor(
    maxCount: number,
    texture: THREE.Texture,
    gravity: number,
    drag: number,
    additive: boolean,
  ) {
    this.maxCount = maxCount;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    geo.instanceCount = maxCount;

    this.origins = new Float32Array(maxCount * 3);
    this.velocities = new Float32Array(maxCount * 3);
    this.metas = new Float32Array(maxCount * 4);
    this.colors = new Float32Array(maxCount * 4);

    // Initialize all particles expired
    for (let i = 0; i < maxCount; i++) {
      this.metas[i * 4] = -999;
      this.metas[i * 4 + 1] = 1;
    }

    this.originAttr = new THREE.InstancedBufferAttribute(this.origins, 3);
    this.velAttr = new THREE.InstancedBufferAttribute(this.velocities, 3);
    this.metaAttr = new THREE.InstancedBufferAttribute(this.metas, 4);
    this.colorAttr = new THREE.InstancedBufferAttribute(this.colors, 4);

    this.originAttr.setUsage(THREE.DynamicDrawUsage);
    this.velAttr.setUsage(THREE.DynamicDrawUsage);
    this.metaAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('aOrigin', this.originAttr);
    geo.setAttribute('aVelocity', this.velAttr);
    geo.setAttribute('aMeta', this.metaAttr);
    geo.setAttribute('aColor', this.colorAttr);

    const material = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uGravity: { value: gravity },
        uDrag: { value: drag },
        uMap: { value: texture },
      },
    });

    this.geo = geo;
    this.material = material;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    base.dispose();
  }

  emit(
    now: number,
    ox: number,
    oy: number,
    oz: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startSize: number,
    endSize: number,
    r: number,
    g: number,
    b: number,
    a: number,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;
    const i3 = i * 3;
    const i4 = i * 4;

    this.origins[i3] = ox;
    this.origins[i3 + 1] = oy;
    this.origins[i3 + 2] = oz;

    this.velocities[i3] = vx;
    this.velocities[i3 + 1] = vy;
    this.velocities[i3 + 2] = vz;

    this.metas[i4] = now;
    this.metas[i4 + 1] = life;
    this.metas[i4 + 2] = startSize;
    this.metas[i4 + 3] = endSize;

    this.colors[i4] = r;
    this.colors[i4 + 1] = g;
    this.colors[i4 + 2] = b;
    this.colors[i4 + 3] = a;

    this.mesh.visible = true;
    this.dirty = true;
    const expireAt = now + life;
    if (expireAt > this.lastExpireTime) {
      this.lastExpireTime = expireAt;
    }
  }

  update(now: number): void {
    if (now > this.lastExpireTime && !this.dirty) {
      if (this.mesh.visible) this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.material.uniforms.uTime.value = now;
    if (this.dirty) {
      this.originAttr.needsUpdate = true;
      this.velAttr.needsUpdate = true;
      this.metaAttr.needsUpdate = true;
      this.colorAttr.needsUpdate = true;
      this.dirty = false;
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}

export interface GpuParticleSystem {
  group: THREE.Group;
  setEnabled: (on: boolean) => void;
  setDensityScale: (scale: number) => void;
  emitTyreSmoke: (now: number, x: number, y: number, z: number, carVz: number) => void;
  emitVergeDust: (now: number, x: number, y: number, z: number, carVz: number) => void;
  emitSparks: (now: number, x: number, y: number, z: number, normalX: number, carVz: number, count?: number) => void;
  update: (now: number) => void;
  dispose: () => void;
}

export function createGpuParticleSystem(softTexture: THREE.Texture): GpuParticleSystem {
  const group = new THREE.Group();
  const smoke = new GpuEmitter(64, softTexture, 0.35, 1.4, false);
  const dust = new GpuEmitter(72, softTexture, -0.15, 1.6, false);
  const sparks = new GpuEmitter(48, softTexture, -13.5, 0.65, true);
  smoke.mesh.visible = false;
  dust.mesh.visible = false;
  sparks.mesh.visible = false;

  group.add(smoke.mesh, dust.mesh, sparks.mesh);

  let enabled = true;
  let densityScale = 1.0;

  return {
    group,
    setEnabled(on: boolean) {
      enabled = on;
      group.visible = on;
    },
    setDensityScale(scale: number) {
      densityScale = scale;
    },
    emitTyreSmoke(now, x, y, z, carVz) {
      if (!enabled) return;
      if (Math.random() > densityScale) return;
      const vx = (Math.random() - 0.5) * 1.4;
      const vy = 0.65 + Math.random() * 0.9;
      const vz = carVz * 0.25 + (Math.random() - 0.5) * 1.2;
      const shade = 0.78 + Math.random() * 0.16;
      smoke.emit(now, x, y, z, vx, vy, vz, 0.85 + Math.random() * 0.45, 0.48, 1.95, shade, shade, shade * 1.03, 0.46);
    },
    emitVergeDust(now, x, y, z, carVz) {
      if (!enabled) return;
      if (Math.random() > densityScale) return;
      const vx = (Math.random() - 0.5) * 2.2;
      const vy = 0.85 + Math.random() * 1.2;
      const vz = carVz * 0.2 + (Math.random() - 0.5) * 1.8;
      dust.emit(now, x, y, z, vx, vy, vz, 0.65 + Math.random() * 0.5, 0.42, 1.55, 0.66, 0.56, 0.42, 0.42);
    },
    emitSparks(now, x, y, z, normalX, carVz, count = 10) {
      if (!enabled) return;
      const n = Math.max(2, Math.round(count * densityScale));
      for (let i = 0; i < n; i++) {
        const vx = normalX * (3.5 + Math.random() * 5.2) + (Math.random() - 0.5) * 2.4;
        const vy = 2.4 + Math.random() * 4.5;
        const vz = carVz * 0.45 + (Math.random() - 0.5) * 4.5;
        sparks.emit(now, x, y, z, vx, vy, vz, 0.26 + Math.random() * 0.26, 0.22, 0.04, 1.0, 0.74 + Math.random() * 0.24, 0.28, 0.96);
      }
    },
    update(now) {
      if (!enabled) return;
      smoke.update(now);
      dust.update(now);
      sparks.update(now);
    },
    dispose() {
      smoke.dispose();
      dust.dispose();
      sparks.dispose();
    },
  };
}
