import Phaser from 'phaser';

import type { WeatherEffect } from '@sylvie/types';

export type ShaderEffect = WeatherEffect | 'none' | 'vignette';

export interface ShaderEffectLayerOptions {
  width?: number;
  height?: number;
  depth?: number;
}

const EFFECT_INDEX: Record<ShaderEffect, number> = {
  none: 0,
  clear: 0,
  rain: 1,
  snow: 2,
  fog: 3,
  storm: 4,
  vignette: 5,
};

const WEATHER_SHADER = `
precision mediump float;
varying vec2 outTexCoord;
uniform float uTime;
uniform float uEffect;
uniform float uIntensity;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 uv = vec2(outTexCoord.x, 1.0 - outTexCoord.y);
  vec3 color = vec3(0.0);
  float alpha = 0.0;

  if (uEffect > 0.5 && uEffect < 1.5) {
    vec2 p = vec2(uv.x * 46.0 + uv.y * 10.0, uv.y * 22.0 - uTime * 1.8);
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;
    float rnd = hash(cell);
    float streak = step(0.72, rnd) * smoothstep(0.16, 0.0, abs(f.x)) * smoothstep(0.5, 0.0, abs(f.y));
    color = vec3(0.64, 0.78, 1.0);
    alpha = streak * 0.42;
  } else if (uEffect > 1.5 && uEffect < 2.5) {
    vec2 p = uv * vec2(38.0, 22.0);
    p.x += sin(uv.y * 7.0 + uTime * 0.45) * 0.65;
    p.y -= uTime * 0.75;
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;
    float flake = step(0.82, hash(cell)) * smoothstep(0.2, 0.0, length(f));
    color = vec3(0.92, 0.96, 1.0);
    alpha = flake * 0.62;
  } else if (uEffect > 2.5 && uEffect < 3.5) {
    float n = noise(uv * vec2(3.0, 2.0) + vec2(uTime * 0.015, 0.0));
    color = vec3(0.66, 0.74, 0.84);
    alpha = 0.06 + n * 0.13;
  } else if (uEffect > 3.5 && uEffect < 4.5) {
    vec2 p = vec2(uv.x * 50.0 + uv.y * 12.0, uv.y * 24.0 - uTime * 2.2);
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;
    float rnd = hash(cell);
    float streak = step(0.7, rnd) * smoothstep(0.14, 0.0, abs(f.x)) * smoothstep(0.5, 0.0, abs(f.y));
    float flash = step(0.997, hash(vec2(floor(uTime * 0.5), 7.0))) * 0.55;
    color = vec3(0.28, 0.37, 0.56) + vec3(flash);
    alpha = 0.05 + streak * 0.5 + flash * 0.18;
  } else if (uEffect > 4.5) {
    float d = distance(uv, vec2(0.5));
    color = vec3(0.0);
    alpha = smoothstep(0.32, 0.78, d) * 0.4;
  } else {
    discard;
  }

  float finalAlpha = clamp(alpha * uIntensity, 0.0, 0.85);
  gl_FragColor = vec4(color * finalAlpha, finalAlpha);
}
`;

/**
 * 可复用的全屏 Shader 效果层。
 * 当前内置雨、雪、雾、雷雨与暗角，由 GPU 实时绘制，不依赖额外贴图。
 * 场景只需在创建时实例化，并在状态变化时调用 setEffect。
 */
export class ShaderEffectLayer {
  private readonly shader: Phaser.GameObjects.Shader;

  constructor(scene: Phaser.Scene, options: ShaderEffectLayerOptions = {}) {
    const width = options.width ?? scene.scale.width;
    const height = options.height ?? scene.scale.height;
    this.shader = scene.add.shader(
      {
        name: 'SylvieShaderEffects',
        shaderName: 'SylvieShaderEffects',
        fragmentSource: WEATHER_SHADER,
        setupUniforms: (
          setUniform: (name: string, value: unknown) => void,
          drawingContext: { setBlendMode: (mode: number) => void },
        ) => {
          drawingContext.setBlendMode(Phaser.BlendModes.NORMAL);
          setUniform('uTime', scene.game.loop.getDuration());
        },
      },
      width / 2,
      height / 2,
      width,
      height,
    );
    this.shader
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(options.depth ?? 8000)
      .setBlendMode(Phaser.BlendModes.NORMAL);
    this.setEffect('none');
  }

  setEffect(effect: ShaderEffect, intensity = 1): void {
    const value = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 1;
    this.shader.setUniform('uEffect', EFFECT_INDEX[effect] ?? 0);
    this.shader.setUniform('uIntensity', value);
    this.shader.setVisible(effect !== 'none' && effect !== 'clear');
  }

  destroy(): void {
    this.shader.destroy();
  }
}
