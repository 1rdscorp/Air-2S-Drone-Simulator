import { BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { SceneLight } from './skyModel';

/**
 * The sky that is drawn: a dome round the camera, coloured from the horizon up, with the
 * glow round the sun and the sun's disc. It is drawn first and behind everything. Its
 * colour at the horizon is the colour the haze fades into, so far land melts into it.
 * TODO(step-18): stars and the moon.
 */

/** The sun is drawn this many degrees across: a good deal bigger than it is, as cameras show it. */
export const SUN_DISC_DEG = 1.5;

const VERTEX = /* glsl */ `
varying vec3 vDirection;

void main() {
  vDirection = position;
  // Turned with the camera, never moved: the sky is endlessly far away.
  vec4 turned = viewMatrix * vec4(position, 0.0);
  gl_Position = projectionMatrix * vec4(turned.xyz, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uGlow;
uniform vec3 uDisc;
uniform vec3 uSunDirection;
uniform vec2 uDiscEdge;

varying vec3 vDirection;

void main() {
  vec3 direction = normalize(vDirection);
  float height = direction.y;

  // From the horizon up. Below it there is only haze.
  vec3 colour = mix(uHorizon, uZenith, pow(max(height, 0.0), 0.55));

  // The sky is brighter towards the sun: widely, most of all low down, and closely round it.
  float towardsSun = max(dot(direction, uSunDirection), 0.0);
  float low = 1.0 - smoothstep(0.0, 0.45, height);
  float aboveGround = smoothstep(-0.06, 0.01, height);
  float wide = pow(towardsSun, 5.0) * mix(0.12, 0.55, low);
  float close = pow(towardsSun, 90.0) * 0.8;
  colour += uGlow * (wide + close) * aboveGround;

  // The sun itself, as far as it is above the horizon.
  float disc = smoothstep(uDiscEdge.x, uDiscEdge.y, towardsSun);
  colour += uDisc * disc * smoothstep(-0.012, 0.004, height);

  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class SkyDome {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;

  constructor() {
    const edge = Math.cos((SUN_DISC_DEG / 2) * (Math.PI / 180));
    const material = new ShaderMaterial({
      name: 'sky',
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
      uniforms: {
        uHorizon: { value: new Vector3(1, 1, 1) },
        uZenith: { value: new Vector3(1, 1, 1) },
        uGlow: { value: new Vector3() },
        uDisc: { value: new Vector3() },
        uSunDirection: { value: new Vector3(0, 1, 0) },
        // The rim of the disc is a little soft.
        uDiscEdge: { value: [edge - (1 - edge) * 0.35, edge + (1 - edge) * 0.35] },
      },
    });
    this.mesh = new Mesh(new SphereGeometry(10, 32, 16), material);
    this.mesh.name = 'sky';
    // Wherever the camera is, it is inside the dome.
    this.mesh.frustumCulled = false;
    // Before everything else, so that everything else is drawn over it.
    this.mesh.renderOrder = -1000;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  /** Gives the sky the colours of a moment. */
  setLight(light: SceneLight): void {
    const { uniforms } = this.mesh.material;
    const set = (name: string, value: readonly [number, number, number]): void => {
      (uniforms[name]?.value as Vector3).set(value[0], value[1], value[2]);
    };
    set('uHorizon', light.horizon);
    set('uZenith', light.zenith);
    set('uGlow', light.glow);
    set('uDisc', light.disc);
    const sun = light.sunDirection;
    (uniforms.uSunDirection?.value as Vector3).set(sun.x, sun.y, sun.z);
  }
}
