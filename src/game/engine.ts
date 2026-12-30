import * as THREE from 'three';
import { createAtmosphere, type AtmosphereController } from './atmosphere';
import { SoundEngine } from './audio';
import { createPlayerCar, type PlayerCar } from './car';
import { createRoadsideGirlPool, type RoadsideGirl, type RoadsideGirlPool } from './girl';
import { clamp } from './noise';
import { createGpuParticleSystem, type GpuParticleSystem } from './particles';
import { createProceduralTextureLibrary, type ProceduralTextureLibrary } from './pbrTextures';
import { createPostProcess, type PostProcessController } from './postProcess';
import { loadBestScore, QuestionDeck, saveBestScore } from './questions';
import {
  DEFAULT_GRAPHICS_FLAGS,
  type FeedbackState,
  type GamePhase,
  type GraphicsFlags,
  type HudSnapshot,
  type InputState,
  type LockCandidate,
  type QualityTier,
  type Question,
  type QuestionLevelFilter,
} from './types';
import { createWorld, ROAD_HALF_WIDTH, type WorldController } from './world';

const GIRL_X = -6.1; // Right-side paved pullout (-X is driver's right facing +Z)
const GIRL_SPACING_Z = 98;
const STOP_RING_OFFSET_X = 2.85; // Matches padRing offset inside girl.ts
const STOP_LATERAL_M = 8.4; // Wide invisible stop zone spanning full road width + pullout
const STOP_LONGITUDINAL_M = 16.5; // Long invisible stop zone before & after each girl
const STOP_DISTANCE_M = 16.5;
const HIT_GIRL_LATERAL_M = 1.75; // Direct car-to-girl body collision width
const HIT_GIRL_LONGITUDINAL_M = 2.95; // Direct car-to-girl body collision length
const STOP_SPEED_KMH = 28;
const STOP_HOLD_SEC = 0.28;
const QUESTION_READ_DELAY_SEC = 2.2;
const MAX_LIVES = 3;

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return /swiftshader|llvmpipe|software|mesa offscreen|warp/i.test(renderer);
    }
  } catch {
    // Ignore extension query failures
  }
  return false;
}

export class RoadsideGameEngine {
  private readonly mount: HTMLElement;
  private readonly onHud: (snapshot: HudSnapshot) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly textures: ProceduralTextureLibrary;
  private readonly atmosphere: AtmosphereController;
  private readonly world: WorldController;
  private readonly particles: GpuParticleSystem;
  private readonly postProcess: PostProcessController;
  private readonly car: PlayerCar;
  private readonly girlPool: RoadsideGirlPool;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sound = new SoundEngine();
  private readonly deck = new QuestionDeck();

  private readonly isSoftwareGl: boolean;
  private readonly isEmbedded: boolean;
  private qualityTier: QualityTier = 'high';
  private graphics: GraphicsFlags = { ...DEFAULT_GRAPHICS_FLAGS };
  private input: InputState = { left: false, right: false, brake: false, reverse: false, throttle: false };
  private reverseHoldTimer = 0;

  // Simulation state
  private phase: GamePhase = 'title';
  private score = 0;
  private bestScore = loadBestScore();
  private streak = 0;
  private lives = MAX_LIVES;
  private answeredCorrect = 0;
  private answeredTotal = 0;
  private carX = -1.8;
  private carZ = 0;
  private carYaw = 0;
  private steerAngle = 0;
  private speedMs = 18; // ~65 km/h gentle cruise on title screen
  private simTime = 0;
  private baseCruiseSpeedMs = 20;

  // Current question & roadside trio
  private currentQuestion: Question | null = null;
  private trio: RoadsideGirl[] = [];
  private questionResolved = false;
  private nextSpawnDelay = 0;
  private girlRevealAt = 0;
  private trioRevealed = false;
  private initialZoneDistance = 240;
  private lockCandidate: LockCandidate | null = null;
  private lockedGirlIndex = -1;
  private lockTimer = 0;

  // Seated passenger animation
  private passengerGirl: RoadsideGirl | null = null;
  private readonly seatWorldScratch = new THREE.Vector3();
  private readonly camPosScratch = new THREE.Vector3();
  private readonly camTargetScratch = new THREE.Vector3();

  // Feedback flash
  private feedback: FeedbackState | null = null;
  private flashKind: 'correct' | 'wrong' | null = null;
  private flashAlpha = 0;

  // Timing & auto-quality degradation
  private rafId = 0;
  private pacingTimerId = 0;
  private disposed = false;
  private contextLost = false;
  private lastTs = 0;
  private hudAccum = 0;
  private dustAccum = 0;
  private ewmaFps = 60;
  private lowFpsTimer = 0;
  private pixelRatio = 1;

  // Bound event listeners
  private readonly onResizeBound: () => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onVisibilityChangeBound: () => void;
  private readonly onBeforeUnloadBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(mount: HTMLElement, onHud: (snapshot: HudSnapshot) => void) {
    this.mount = mount;
    this.onHud = onHud;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer = renderer;
    this.isSoftwareGl = detectSoftwareGl(renderer.getContext());
    if (this.isSoftwareGl) {
      this.qualityTier = 'low';
    }

    this.isEmbedded = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    const enableShadows = !this.isSoftwareGl && !this.isEmbedded;
    const dprCap = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    this.pixelRatio = dprCap;
    renderer.setPixelRatio(this.pixelRatio);
    renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = enableShadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    this.scene = scene;

    const aspect = (mount.clientWidth || window.innerWidth) / Math.max(1, mount.clientHeight || window.innerHeight);
    const camera = new THREE.PerspectiveCamera(56, aspect, 0.25, 980);
    camera.position.set(-1.2, 3.3, -9.2);
    this.camera = camera;

    // High-contrast HD sunlit coastal key/fill lighting rig (zero extra GPU cost!)
    const hemi = new THREE.HemisphereLight(0x9ecaff, 0x6f6148, 0.92);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.55);
    sunLight.position.set(24, 32, 28);
    sunLight.castShadow = enableShadows;
    sunLight.shadow.mapSize.set(512, 512);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 96;
    const d = 14;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0003;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);
    this.sunLight = sunLight;

    const maxAniso = this.isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    this.textures = createProceduralTextureLibrary(maxAniso);

    this.atmosphere = createAtmosphere();
    scene.add(this.atmosphere.group);

    // Bake calm overcast sky reflections into scene.environment
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = this.atmosphere.buildEnvMap(this.pmrem);
    scene.environment = this.envRT.texture;

    this.world = createWorld(this.textures);
    scene.add(this.world.group);

    this.car = createPlayerCar(this.textures);
    this.car.group.position.set(this.carX, 0, this.carZ);
    scene.add(this.car.group);

    this.girlPool = createRoadsideGirlPool(scene, this.textures, maxAniso);

    this.particles = createGpuParticleSystem(this.textures.particleSoft);
    scene.add(this.particles.group);

    this.postProcess = createPostProcess(renderer, scene, camera, this.isSoftwareGl);
    this.postProcess.resize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight, this.pixelRatio);

    this.syncGraphicsFlags();
    this.applyQualityTier(this.qualityTier);
    if (!this.isSoftwareGl) {
      const warmTrio = this.girlPool.acquireTrio();
      for (const g of warmTrio) g.setActive(true);
      renderer.compile(scene, camera);
      this.girlPool.hideAll();
    }

    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKey(e, true);
    this.onKeyUpBound = (e) => this.handleKey(e, false);
    this.onVisibilityChangeBound = () => {
      if (document.visibilityState === 'hidden') {
        this.deck.flushPersistence();
      } else {
        this.lastTs = performance.now();
      }
    };
    this.onBeforeUnloadBound = () => {
      this.deck.flushPersistence();
    };
    this.onContextLostBound = (e) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.lastTs = performance.now();
      this.scheduleNextFrame();
    };

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    window.addEventListener('beforeunload', this.onBeforeUnloadBound);
    renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.emitHud();
    this.lastTs = performance.now();
    this.scheduleNextFrame();
  }

  private scheduleNextFrame(): void {
    if (this.disposed || this.contextLost) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed || this.contextLost) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            this.pacingTimerId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            this.pacingTimerId = window.setTimeout(() => {
              this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
            }, 35);
          }
        };
        this.pacingTimerId = window.setTimeout(poll, 6);
        return;
      }
    }
    this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
  }

  private handleResize(): void {
    const w = this.mount.clientWidth || window.innerWidth;
    const h = Math.max(1, this.mount.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h);
    this.postProcess.resize(w, h, this.pixelRatio);
  }

  private handleKey(e: KeyboardEvent, down: boolean): void {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') {
      this.input.left = down;
      if (down) e.preventDefault();
    } else if (k === 'arrowright' || k === 'd') {
      this.input.right = down;
      if (down) e.preventDefault();
    } else if (k === 'arrowdown' || k === 's') {
      this.input.reverse = down;
      if (down) e.preventDefault();
    } else if (k === ' ') {
      this.input.brake = down;
      if (down) e.preventDefault();
    } else if (k === 'arrowup' || k === 'w') {
      this.input.throttle = down;
      if (down) e.preventDefault();
    } else if (down && k === 'enter' && this.phase !== 'playing') {
      this.startGame();
    }
  }

  setInputFlag(key: keyof InputState, pressed: boolean): void {
    this.sound.unlock();
    this.input[key] = pressed;
  }

  toggleMute(): boolean {
    this.sound.unlock();
    const m = this.sound.toggleMute();
    this.emitHud();
    return m;
  }

  toggleGraphic(key: keyof GraphicsFlags): void {
    this.graphics[key] = !this.graphics[key];
    this.syncGraphicsFlags();
    this.emitHud();
  }

  setLevel(level: QuestionLevelFilter): void {
    this.deck.setLevel(level);
    if (this.phase === 'playing') {
      this.startGame();
      return;
    }
    this.emitHud();
  }

  goToTitle(): void {
    this.clearTrio();
    this.clearPassenger();
    this.currentQuestion = null;
    this.lockCandidate = null;
    this.feedback = null;
    this.phase = 'title';
    this.emitHud();
  }

  resetDeck(scope?: QuestionLevelFilter): void {
    this.deck.resetHistory(scope);
    this.emitHud();
  }

  private syncGraphicsFlags(): void {
    this.world.setModes(this.graphics.procedural, this.graphics.pbr);
    this.car.setPbrMode(this.graphics.pbr);
    this.atmosphere.setEnabled(this.graphics.atmosphere, this.graphics.volumetricFog);
    this.particles.setEnabled(this.graphics.particles);
  }

  private applyQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    const prevPixelRatio = this.pixelRatio;

    if (this.isSoftwareGl) {
      this.pixelRatio = 1;
      this.particles.setDensityScale(0.4);
      this.postProcess.setRtScale(0.65);
      this.postProcess.setBloomQuality(false);
    } else if (tier === 'high') {
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
      this.particles.setDensityScale(0.75);
      this.postProcess.setRtScale(1.0);
      this.postProcess.setBloomQuality(false);
    } else if (tier === 'medium') {
      this.pixelRatio = 1.0;
      this.particles.setDensityScale(0.45);
      this.postProcess.setRtScale(0.92);
      this.postProcess.setBloomQuality(false);
    } else {
      this.pixelRatio = 0.9;
      this.particles.setDensityScale(0.25);
      this.postProcess.setRtScale(0.8);
      this.postProcess.setBloomQuality(false);
    }

    if (Math.abs(prevPixelRatio - this.pixelRatio) > 0.01) {
      this.handleResize();
    }
  }

  startGame(): void {
    this.sound.unlock();
    this.clearTrio();
    this.clearPassenger();

    this.deck.startNewRun();
    if (this.deck.remainingCount === 0) {
      this.phase = 'completed';
      this.currentQuestion = null;
      this.emitHud();
      return;
    }

    this.phase = 'playing';
    this.score = 0;
    this.streak = 0;
    this.lives = MAX_LIVES;
    this.answeredCorrect = 0;
    this.answeredTotal = 0;
    this.carX = -1.6;
    this.carYaw = 0;
    this.steerAngle = 0;
    this.speedMs = 15; // ~54 km/h launch
    this.reverseHoldTimer = 0;
    this.baseCruiseSpeedMs = 21;
    this.feedback = null;
    this.flashKind = null;
    this.flashAlpha = 0;
    this.lockCandidate = null;
    this.lockedGirlIndex = -1;
    this.lockTimer = 0;
    this.questionResolved = false;
    this.nextSpawnDelay = 0;
    this.car.setDoorOpen(0);

    this.spawnNextQuestion();
    this.emitHud();
  }

  private clearTrio(): void {
    for (const g of this.trio) {
      if (g !== this.passengerGirl) {
        g.setActive(false);
      }
    }
    this.trio = [];
  }

  private clearPassenger(): void {
    if (this.passengerGirl) {
      this.passengerGirl.setActive(false);
      this.passengerGirl = null;
    }
  }

  private spawnNextQuestion(): void {
    this.clearTrio();
    const q = this.deck.draw();
    if (!q) {
      this.currentQuestion = null;
      this.questionResolved = true;
      this.lockCandidate = null;
      this.lockedGirlIndex = -1;
      this.lockTimer = 0;
      this.phase = 'completed';
      saveBestScore(this.bestScore);
      this.emitHud();
      return;
    }
    this.currentQuestion = q;
    this.questionResolved = false;
    this.lockCandidate = null;
    this.lockedGirlIndex = -1;
    this.lockTimer = 0;
    this.spawnTrioForQuestion(q);
  }

  private spawnTrioForQuestion(q: Question): void {
    this.clearTrio();
    // Spawn clearly ahead so player reads the question and spots the vivid signs approaching smoothly
    const lead = 210 + Math.random() * 35;
    const baseZ = this.carZ + lead;
    this.initialZoneDistance = lead;
    this.girlRevealAt = this.simTime + QUESTION_READ_DELAY_SEC;
    this.trioRevealed = false;

    const trio = this.girlPool.acquireTrio(this.passengerGirl);
    for (let i = 0; i < 3; i++) {
      const z = baseZ + i * GIRL_SPACING_Z;
      trio[i].resetForOption(i, q.options[i], i === q.correctIndex, GIRL_X, z);
      trio[i].setActive(false); // Keep hidden until player has time to read the question
    }
    this.trio = trio;
  }

  private tick(ts: number): void {
    if (this.disposed || this.contextLost) return;

    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = clamp(rawDt, 0.001, 0.05);
    this.simTime += dt;

    // EWMA FPS tracking & monotonic quality protection (no mid-drive shader/tier ping-pong)
    if (rawDt > 0.002 && rawDt < 0.25) {
      const instFps = 1 / rawDt;
      this.ewmaFps = this.ewmaFps * 0.9 + instFps * 0.1;

      if (!this.isSoftwareGl) {
        if (this.ewmaFps < 44) {
          this.lowFpsTimer += dt;
          if (this.lowFpsTimer > 1.0) {
            this.lowFpsTimer = 0;
            if (this.qualityTier === 'high') this.applyQualityTier('medium');
            else if (this.qualityTier === 'medium') this.applyQualityTier('low');
          }
        } else {
          this.lowFpsTimer = Math.max(0, this.lowFpsTimer - dt * 0.5);
        }
      }
    }

    this.stepSimulation(dt);
    this.renderFrame();

    this.hudAccum += dt;
    if (this.hudAccum >= 0.11) {
      this.hudAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private stepSimulation(dt: number): void {
    const isPlaying = this.phase === 'playing';
    const steerInput = (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0);
    const braking = isPlaying && (this.input.brake || (this.input.reverse && this.speedMs > 0.1));
    const wantsReverse = isPlaying && this.input.reverse && !this.input.brake && !this.input.throttle;
    const throttle = isPlaying && this.input.throttle;

    if (isPlaying) {
      // Speed builds continuously; player can brake hard to stop, hold S/Down to reverse, or press gas to sprint
      this.baseCruiseSpeedMs = Math.min(37, this.baseCruiseSpeedMs + dt * 0.16);
      const targetMax = throttle ? 44 : this.baseCruiseSpeedMs;
      const maxReverseMs = -10.5; // ~ -38 km/h smooth backing speed

      // Shoulder asphalt has slightly higher rolling resistance than main highway lanes
      const onShoulder = this.carX < -5.3;
      const surfaceDrag = onShoulder ? 1.45 : 0;
      let accel = 0;

      if (this.input.brake) {
        // Spacebar = pure ABS brake down to a clean standstill (never accidentally reverses)
        this.reverseHoldTimer = 0;
        if (this.speedMs >= 0) {
          accel = -(24.5 + surfaceDrag);
          this.speedMs = Math.max(0, this.speedMs + accel * dt);
        } else {
          accel = 24.5 + surfaceDrag;
          this.speedMs = Math.min(0, this.speedMs + accel * dt);
        }
      } else if (wantsReverse) {
        if (this.speedMs > 0.05) {
          this.reverseHoldTimer = 0;
          accel = -(24.5 + surfaceDrag);
          this.speedMs = Math.max(0, this.speedMs + accel * dt);
        } else {
          // Brief pause at 0 km/h before shifting smoothly into Reverse
          this.reverseHoldTimer += dt;
          if (this.reverseHoldTimer >= 0.22) {
            accel = -9.6;
            this.speedMs = Math.max(maxReverseMs, this.speedMs + accel * dt);
          } else {
            this.speedMs = 0;
          }
        }
      } else if (throttle) {
        this.reverseHoldTimer = 0;
        accel = 13.8 - surfaceDrag * 0.4;
        this.speedMs = Math.min(targetMax, this.speedMs + accel * dt);
      } else {
        this.reverseHoldTimer = 0;
        if (this.speedMs < 0) {
          // Gentle coast back to stop from reverse before rolling forward
          accel = 11.5;
          this.speedMs = Math.min(0, this.speedMs + accel * dt);
        } else {
          accel = this.speedMs < targetMax ? 5.6 - surfaceDrag * 0.3 : -(2.5 + surfaceDrag * 0.5);
          this.speedMs = clamp(this.speedMs + accel * dt, 0, targetMax);
        }
      }

      const absSpeed = Math.abs(this.speedMs);

      // Speed-sensitive planted highway steering & strong self-centering stability
      const speedNorm = clamp(absSpeed / 38, 0, 1);
      const maxSteer = THREE.MathUtils.lerp(0.36, 0.085, speedNorm);
      const targetSteer = steerInput * maxSteer;
      const steerFollowRate = steerInput !== 0 ? 7.5 : 12.0;
      this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * steerFollowRate);

      // Bicycle kinematics (wheelbase = 2.48 m) with high-speed stability damping
      const wheelbase = 2.48;
      const turnGain = THREE.MathUtils.lerp(0.78, 0.54, speedNorm);
      const effectiveSpeed = this.speedMs >= 0 ? Math.min(this.speedMs, 24) : this.speedMs;
      const rawYawRate =
        absSpeed > 0.15
          ? (effectiveSpeed / wheelbase) * Math.tan(this.steerAngle) * turnGain
          : 0;

      if (Math.abs(steerInput) > 0 && absSpeed > 0.15) {
        this.carYaw += rawYawRate * dt;
      } else if (absSpeed > 0.15) {
        this.carYaw *= Math.exp(-5.8 * clamp(absSpeed / 8, 0.3, 1) * dt);
      }
      const maxYaw = THREE.MathUtils.lerp(0.32, 0.18, speedNorm);
      this.carYaw = clamp(this.carYaw, -maxYaw, maxYaw);

      const moveVx = Math.sin(this.carYaw) * this.speedMs;
      const moveVz = Math.cos(this.carYaw) * this.speedMs;
      this.carX += moveVx * dt;
      this.carZ += moveVz * dt;

      // Smooth curb containment without harsh bounce-back
      const minX = -7.2; // Right curb outside pullout
      const maxX = ROAD_HALF_WIDTH - 1.05; // Left edge
      if (this.carX < minX) {
        if (Math.abs(moveVx) > 2.4) {
          this.particles.emitSparks(this.simTime, this.carX - 0.9, 0.35, this.carZ, 1, absSpeed, 7);
          this.sound.playBump();
        }
        this.carX = minX;
        this.carYaw = Math.max(0, this.carYaw * 0.4);
      } else if (this.carX > maxX) {
        if (Math.abs(moveVx) > 2.4) {
          this.particles.emitSparks(this.simTime, this.carX + 0.9, 0.35, this.carZ, -1, absSpeed, 7);
          this.sound.playBump();
        }
        this.carX = maxX;
        this.carYaw = Math.min(0, this.carYaw * 0.4);
      }

      // Surface micro-roughness (rumble strips at shoulder line & center dashed paint)
      const overCenterLine = Math.abs(this.carX) < 0.32;
      const overRumbleEdge = this.carX < -4.85 && this.carX > -5.55;
      const surfaceRoughness = overRumbleEdge ? 1.9 : onShoulder ? 1.45 : overCenterLine ? 1.35 : 1.0;

      // Cornering lateral G for realistic suspension body roll (zero roll when parked!)
      const latG = this.speedMs * rawYawRate;

      this.car.group.position.set(this.carX, 0, this.carZ);
      this.car.group.rotation.y = this.carYaw;
      this.car.updateVisuals(dt, this.speedMs, this.steerAngle, braking, accel, this.carZ, latG, surfaceRoughness);

      // Subtle verge dust only if the tires physically leave the asphalt
      if ((this.carX < -5.3 || this.carX > ROAD_HALF_WIDTH - 1.6) && absSpeed > 6) {
        this.dustAccum += dt;
        if (this.dustAccum >= 0.05) {
          this.dustAccum = 0;
          const sideX = this.carX < -5.3 ? this.carX - 0.78 : this.carX + 0.78;
          this.particles.emitVergeDust(this.simTime, sideX, 0.12, this.carZ - 1.24, absSpeed * 0.5);
        }
      }

      this.sound.updateDrive(absSpeed * 3.6, braking, true);
      this.updateQuizLogic(dt);
    } else {
      // Smooth autopilot cruise for title & game over backdrops
      this.speedMs = this.phase === 'title' ? 19 : 5;
      this.carZ += this.speedMs * dt;
      const nextX = Math.sin(this.simTime * 0.28) * 1.1 - 0.5;
      const slopeYaw = Math.cos(this.simTime * 0.28) * 0.035;
      this.carX = nextX;
      this.carYaw = slopeYaw;
      this.car.group.position.set(this.carX, 0, this.carZ);
      this.car.group.rotation.y = this.carYaw;
      this.car.updateVisuals(dt, this.speedMs, slopeYaw * 1.5, false, 0, this.carZ, slopeYaw * 4.0, 1.0);
      this.sound.updateDrive(this.speedMs * 3.6, false, false);
    }

    // Reveal the waving trio after the player has had time to read the question
    if (!this.trioRevealed && this.trio.length > 0 && this.simTime >= this.girlRevealAt) {
      this.trioRevealed = true;
      for (const g of this.trio) g.setActive(true);
    }

    // Update passenger door & girl animations
    let maxDoor = 0;
    this.car.passengerSeatAnchor.getWorldPosition(this.seatWorldScratch);
    if (this.trioRevealed) {
      for (const g of this.trio) {
        const d = g.update(dt, this.simTime, this.seatWorldScratch, this.carZ);
        if (d > maxDoor) maxDoor = d;
      }
    }
    if (this.passengerGirl) {
      const d = this.passengerGirl.update(dt, this.simTime, this.seatWorldScratch, this.carZ);
      if (d > maxDoor) maxDoor = d;
      // Keep seated passenger anchored firmly inside the car seat
      if (this.passengerGirl.state === 'seated') {
        this.passengerGirl.group.position.copy(this.seatWorldScratch);
        this.passengerGirl.group.rotation.y = this.car.group.rotation.y;
      }
    }
    this.car.setDoorOpen(maxDoor);

    // Decay answer screen flash
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
      if (this.flashAlpha === 0) this.flashKind = null;
    }
    if (this.feedback && this.simTime > this.feedback.until) {
      this.feedback = null;
    }

    // Stream world, atmosphere, sun & camera
    this.world.update(this.carZ);
    this.atmosphere.update(this.carZ, this.simTime, this.scene);
    this.particles.update(this.simTime);

    // Anchor crisp high-contrast key daylight shadow frustum near player car
    if (this.sunLight.castShadow) {
      this.sunLight.position.set(this.carX + 24, 32, this.carZ + 28);
      this.sunLight.target.position.set(this.carX, 0, this.carZ + 6);
    }

    // Follow camera locked rigidly on Z (zero surging/jitter at high speed) with silky smooth X tracking
    const speedFov = 55 + clamp((this.speedMs - 14) / 30, 0, 1) * 7.5;
    const nextFov = this.camera.fov + (speedFov - this.camera.fov) * Math.min(1, dt * 4.5);
    if (Math.abs(nextFov - this.camera.fov) > 0.12) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.phase === 'title') {
      this.camPosScratch.set(this.carX + 0.45, 2.05, this.carZ - 6.2);
      this.camTargetScratch.set(this.carX - 0.25, 0.95, this.carZ + 12);
    } else {
      // Low crisp automotive chase angle showing Boxster rear curves, cockpit, and tires gripping asphalt
      this.camPosScratch.set(this.carX * 0.85 - 0.18, 2.28, this.carZ - 6.9);
      this.camTargetScratch.set(this.carX * 0.72 - 0.55, 1.05, this.carZ + 15);
    }
    const camSmoothXY = Math.min(1, dt * 10);
    this.camera.position.x += (this.camPosScratch.x - this.camera.position.x) * camSmoothXY;
    this.camera.position.y += (this.camPosScratch.y - this.camera.position.y) * camSmoothXY;
    this.camera.position.z = this.camPosScratch.z;
    this.camera.lookAt(this.camTargetScratch);
  }

  private updateQuizLogic(dt: number): void {
    const speedKmh = Math.abs(this.speedMs * 3.6);

    if (this.questionResolved) {
      this.lockCandidate = null;
      this.nextSpawnDelay -= dt;
      if (this.nextSpawnDelay <= 0 && this.phase === 'playing') {
        this.spawnNextQuestion();
      }
      return;
    }

    if (!this.currentQuestion || this.trio.length === 0 || !this.trioRevealed) return;

    // Direct collision check: hitting the girl herself selects/counts her answer immediately at any speed
    for (const g of this.trio) {
      if (g.state !== 'idle') continue;
      if (
        Math.abs(this.carX - g.worldX) <= HIT_GIRL_LATERAL_M &&
        Math.abs(this.carZ - g.worldZ) <= HIT_GIRL_LONGITUDINAL_M
      ) {
        this.submitChoice(g);
        return;
      }
    }

    // Find closest active girl measured from the CENTER of her pullout bay
    let closestGirl: RoadsideGirl | null = null;
    let closestDist = Infinity;
    let closestInZone = false;
    for (const g of this.trio) {
      if (g.state !== 'idle') continue;
      const ringX = g.worldX + STOP_RING_OFFSET_X;
      const dx = Math.abs(this.carX - ringX);
      const dz = Math.abs(this.carZ - g.worldZ);
      const dist = Math.hypot(dx, dz);
      if (dist < closestDist) {
        closestDist = dist;
        closestGirl = g;
        closestInZone = dx <= STOP_LATERAL_M && dz <= STOP_LONGITUDINAL_M;
      }
    }

    // Core mechanic: slow below 28 km/h anywhere inside the wide invisible stop zone (works in reverse too!)
    const inRange = closestGirl !== null && closestInZone;
    const speedOk = speedKmh < STOP_SPEED_KMH;

    if (closestGirl && inRange) {
      if (this.lockedGirlIndex !== closestGirl.optionIndex) {
        this.lockedGirlIndex = closestGirl.optionIndex;
        this.lockTimer = 0;
      }
      if (speedOk) {
        this.lockTimer += dt;
      } else {
        this.lockTimer = Math.max(0, this.lockTimer - dt * 1.1);
      }

      const progress = clamp(this.lockTimer / STOP_HOLD_SEC, 0, 1);
      this.lockCandidate = {
        optionIndex: closestGirl.optionIndex,
        text: closestGirl.optionText,
        distance: Math.min(closestDist, STOP_DISTANCE_M - 0.1),
        progress,
        speedOk,
      };

      for (const g of this.trio) {
        g.setLockProgress(
          g === closestGirl ? progress : 0,
          g === closestGirl,
          speedOk,
        );
      }

      if (this.lockTimer >= STOP_HOLD_SEC) {
        this.submitChoice(closestGirl);
      }
      return;
    }

    this.lockedGirlIndex = -1;
    this.lockTimer = 0;
    this.lockCandidate = closestGirl && closestDist < 24
      ? {
          optionIndex: closestGirl.optionIndex,
          text: closestGirl.optionText,
          distance: closestDist,
          progress: 0,
          speedOk,
        }
      : null;

    for (const g of this.trio) {
      g.setLockProgress(0, false, false);
    }

    // Give generous space past the last girl so the player can reverse back if they overshoot!
    const lastGirlZ = this.trio[this.trio.length - 1].worldZ;
    if (this.carZ > lastGirlZ + 62) {
      this.spawnTrioForQuestion(this.currentQuestion);
    }
  }

  private submitChoice(girl: RoadsideGirl): void {
    const q = this.currentQuestion;
    if (!q) return;

    this.questionResolved = true;
    this.answeredTotal += 1;
    this.lockCandidate = null;
    this.lockTimer = 0;

    if (girl.isCorrect) {
      this.deck.markSolved(q.id);
      this.answeredCorrect += 1;
      this.streak += 1;
      this.score += 100 + Math.min(200, (this.streak - 1) * 25);
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        saveBestScore(this.bestScore);
      }

      this.clearPassenger();
      girl.startEnter();
      this.passengerGirl = girl;

      this.sound.playCorrect();
      window.setTimeout(() => {
        if (!this.disposed) this.sound.playDoorLatch();
      }, 980);

      this.flashKind = 'correct';
      this.flashAlpha = 1.0;
      this.feedback = {
        kind: 'correct',
        title: `Correct · +${100 + Math.min(200, (this.streak - 1) * 25)}`,
        explanation: q.explanation || `Answer: ${q.options[q.correctIndex]}`,
        until: this.simTime + 2.8,
      };
      this.nextSpawnDelay = 1.65;
    } else {
      this.deck.markMissed(q.id);
      this.streak = 0;
      this.lives = Math.max(0, this.lives - 1);
      girl.startReject();

      this.sound.playWrong();
      this.flashKind = 'wrong';
      this.flashAlpha = 1.0;
      this.feedback = {
        kind: 'wrong',
        title: `Wrong · Right answer: ${q.options[q.correctIndex]}`,
        explanation: q.explanation,
        until: this.simTime + 3.2,
      };

      if (this.lives <= 0) {
        this.phase = 'gameover';
        saveBestScore(this.bestScore);
      } else {
        this.nextSpawnDelay = 1.8;
      }
    }

    this.emitHud();
  }

  private renderFrame(): void {
    const steerNorm = clamp(this.steerAngle / 0.34, -1, 1);
    const boost = this.phase === 'playing' && this.input.throttle;
    this.postProcess.render(
      this.graphics.postProcess,
      this.speedMs * 3.6,
      steerNorm,
      boost,
      this.flashKind,
      this.flashAlpha,
    );
  }

  private emitHud(): void {
    let distanceToZone: number | null = null;
    if (this.phase === 'playing' && !this.questionResolved && this.trio.length > 0) {
      let minAhead = Infinity;
      for (const g of this.trio) {
        if (g.state === 'idle' && g.worldZ >= this.carZ - 4) {
          minAhead = Math.min(minAhead, Math.max(0, g.worldZ - this.carZ));
        }
      }
      distanceToZone = Number.isFinite(minAhead) ? minAhead : 0;
    }

    this.onHud({
      phase: this.phase,
      selectedLevel: this.deck.level,
      levelStats: this.deck.getLevelStats(),
      score: this.score,
      bestScore: this.bestScore,
      streak: this.streak,
      lives: this.lives,
      answeredCorrect: this.answeredCorrect,
      answeredTotal: this.answeredTotal,
      speedKmh: Math.round(this.speedMs * 3.6),
      isBraking: this.input.brake || (this.input.reverse && this.speedMs > 0.1),
      question: this.currentQuestion,
      distanceToZone,
      initialZoneDistance: this.initialZoneDistance,
      lock: this.lockCandidate,
      feedback: this.feedback,
      flashKind: this.flashKind,
      flashAlpha: this.flashAlpha,
      muted: this.sound.isMuted,
      graphics: { ...this.graphics },
      debug: {
        fps: Math.round(this.ewmaFps),
        qualityTier: this.qualityTier,
        isSoftwareGl: this.isSoftwareGl,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        deckRemaining: this.deck.remainingCount,
        deckTotal: this.deck.total,
        deckUsed: this.deck.solvedCount,
        fogDensity: this.atmosphere.currentFogDensity,
        distanceTraveled: Math.round(this.carZ),
      },
    });
  }

  dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.pacingTimerId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    window.removeEventListener('beforeunload', this.onBeforeUnloadBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.deck.flushPersistence();
    this.clearTrio();
    this.clearPassenger();
    this.girlPool.dispose();
    this.car.dispose();
    this.world.dispose();
    this.atmosphere.dispose();
    this.particles.dispose();
    this.postProcess.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }
}
