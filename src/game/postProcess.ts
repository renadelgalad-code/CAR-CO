import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const CINEMA_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSpeedBlur: { value: 0.0 },
    uLateralBlur: { value: 0.0 },
    uFlashColor: { value: new THREE.Color(0x000000) },
    uFlashStrength: { value: 0.0 },
    uExposure: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSpeedBlur;
    uniform float uLateralBlur;
    uniform vec3 uFlashColor;
    uniform float uFlashStrength;
    uniform float uExposure;
    varying vec2 vUv;

    // Exact match to Three.js built-in ACESFilmicToneMapping (Stephen Hill fit)
    vec3 RRTAndODTFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }

    vec3 acesFilmicThree(vec3 color) {
      const mat3 ACESInputMat = mat3(
        0.59719, 0.07600, 0.02840,
        0.35458, 0.90834, 0.13383,
        0.04823, 0.01566, 0.83777
      );
      const mat3 ACESOutputMat = mat3(
         1.60475, -0.10208, -0.00327,
        -0.53108,  1.10813, -0.07276,
        -0.07367, -0.00605,  1.07602
      );
      color = color * (1.0 / 0.6);
      color = ACESInputMat * color;
      color = RRTAndODTFit(color);
      color = ACESOutputMat * color;
      return clamp(color, 0.0, 1.0);
    }

    vec3 sampleScene(vec2 uv) {
      return texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
    }

    void main() {
      // Anchor radial speed streaks near the road vanishing point above the Porsche
      vec2 center = vec2(0.5, 0.45);
      vec2 dir = vUv - center;
      float dist = length(dir);

      // Protect the Porsche silhouette & entire forward sign-reading zone so distant answers stay razor-sharp
      float radialMask = smoothstep(0.46, 0.94, dist);
      vec2 vel = dir * (uSpeedBlur * radialMask * 0.072);
      vel.x += uLateralBlur * 0.014 * radialMask;

      vec3 centerSample = sampleScene(vUv);
      vec3 col;
      if (dot(vel, vel) > 0.000002) {
        col = centerSample * 0.40
            + sampleScene(vUv - vel * 0.28) * 0.26
            + sampleScene(vUv - vel * 0.58) * 0.20
            + sampleScene(vUv + vel * 0.20) * 0.14;
      } else {
        col = centerSample;
      }

      // Exact matching exposure & ACESFilmic tone mapping (zero brightness jump at any speed!)
      col = acesFilmicThree(col * uExposure);

      // Gentle rich filmic color vibrancy
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = clamp(mix(vec3(luma), col, 1.12), 0.0, 1.0);

      // Very subtle constant optical vignette (independent of speed)
      float vig = smoothstep(1.38, 0.54, dist * 1.05);
      col *= mix(0.95, 1.0, vig);

      // Answer flash
      col = mix(col, uFlashColor, uFlashStrength * 0.34);

      // Exact linear -> sRGB display encoding
      vec3 lo = col * 12.92;
      vec3 hi = 1.055 * pow(max(col, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      col = mix(lo, hi, step(vec3(0.0031308), col));

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface PostProcessController {
  render: (
    enabled: boolean,
    speedKmh: number,
    steerRate: number,
    boost: boolean,
    flashKind: 'correct' | 'wrong' | null,
    flashAlpha: number,
  ) => void;
  resize: (width: number, height: number, pixelRatio: number) => void;
  setRtScale: (scale: number) => void;
  setBloomQuality: (enabled: boolean) => void;
  dispose: () => void;
}

export function createPostProcess(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  isSoftwareGl: boolean,
): PostProcessController {
  let rt: THREE.WebGLRenderTarget | null = null;
  let composer: EffectComposer | null = null;
  let gradePass: ShaderPass | null = null;
  let cachedW = Math.max(2, renderer.domElement.width);
  let cachedH = Math.max(2, renderer.domElement.height);
  let cachedRatio = renderer.getPixelRatio();
  let rtScale = 1.0;
  let smoothSpeedBlur = 0;
  let smoothLateralBlur = 0;

  function applyComposerSize(): void {
    if (!composer || !gradePass) return;
    const effRatio = Math.max(0.65, cachedRatio * rtScale);
    composer.setPixelRatio(effRatio);
    composer.setSize(cachedW, cachedH);
    gradePass.uniforms.uResolution.value.set(
      Math.max(2, Math.round(cachedW * effRatio)),
      Math.max(2, Math.round(cachedH * effRatio)),
    );
  }

  function ensureComposer(): { composer: EffectComposer; gradePass: ShaderPass } {
    if (!composer || !rt || !gradePass) {
      const effRatio = Math.max(0.65, cachedRatio * rtScale);
      const rtw = Math.max(2, Math.round(cachedW * effRatio));
      const rth = Math.max(2, Math.round(cachedH * effRatio));
      rt = new THREE.WebGLRenderTarget(rtw, rth, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
      });
      composer = new EffectComposer(renderer, rt);
      composer.setPixelRatio(effRatio);
      composer.setSize(cachedW, cachedH);
      composer.addPass(new RenderPass(scene, camera));
      gradePass = new ShaderPass(CINEMA_GRADE_SHADER);
      gradePass.uniforms.uResolution.value.set(rtw, rth);
      composer.addPass(gradePass);
    }
    return { composer, gradePass };
  }

  const green = new THREE.Color(0x2fd67c);
  const red = new THREE.Color(0xef4d58);
  const black = new THREE.Color(0x000000);

  return {
    render(enabled, speedKmh, steerRate, boost, flashKind, flashAlpha) {
      const norm = Math.max(0, Math.min(1, (speedKmh - 30) / 118));
      const targetSpeedBlur = Math.min(1.0, (norm * 0.65 + norm * norm * 0.42) * (boost ? 1.22 : 1.0));
      const targetLateralBlur = Math.max(-1, Math.min(1, steerRate)) * norm;
      smoothSpeedBlur += (targetSpeedBlur - smoothSpeedBlur) * 0.22;
      smoothLateralBlur += (targetLateralBlur - smoothLateralBlur) * 0.2;

      // Keep ONE consistent render pipeline whether stopped or moving so exposure NEVER jumps!
      if (!enabled || isSoftwareGl) {
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.render(scene, camera);
        return;
      }

      const active = ensureComposer();
      renderer.toneMapping = THREE.NoToneMapping;

      active.gradePass.uniforms.uSpeedBlur.value = smoothSpeedBlur;
      active.gradePass.uniforms.uLateralBlur.value = smoothLateralBlur;
      active.gradePass.uniforms.uFlashColor.value.copy(
        flashKind === 'correct' ? green : flashKind === 'wrong' ? red : black,
      );
      active.gradePass.uniforms.uFlashStrength.value = flashKind ? flashAlpha : 0;
      active.composer.render();
    },
    resize(width, height, pixelRatio) {
      cachedW = Math.max(2, width);
      cachedH = Math.max(2, height);
      cachedRatio = pixelRatio;
      applyComposerSize();
    },
    setRtScale(scale) {
      const next = Math.max(0.65, Math.min(1.0, scale));
      if (Math.abs(next - rtScale) > 0.02) {
        rtScale = next;
        applyComposerSize();
      }
    },
    setBloomQuality() {
      // Unnatural glare bloom intentionally omitted for razor-sharp HD/4K clarity
    },
    dispose() {
      rt?.dispose();
      composer?.dispose();
      rt = null;
      composer = null;
      gradePass = null;
    },
  };
}
