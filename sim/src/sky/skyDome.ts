import { BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector2, Vector3 } from 'three';
import type { SceneLight } from './skyModel';

/**
 * The sky that is drawn: a dome round the camera, coloured from the horizon up, with the
 * glow round the sun and the sun's disc. It is drawn first and behind everything. Its
 * colour at the horizon is the colour the haze fades into, so far land melts into it.
 * At night it has stars, which turn about the pole with the hours, and the moon with as
 * much of its disc lit as its place against the sun makes it.
 */

/** The sun is drawn this many degrees across: a good deal bigger than it is, as cameras show it. */
export const SUN_DISC_DEG = 1.5;
/** The moon is drawn as big as the sun. */
export const MOON_DISC_DEG = 1.5;
/** The sky is cut into squares this many to a side of a cube's face; one in `STAR_SHARE` holds a star. */
export const STAR_GRID = 64;
export const STAR_SHARE = 0.16;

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
uniform float uStars;
uniform vec3 uPole;
uniform vec2 uTurn;
uniform vec3 uMoonDirection;
uniform vec3 uMoonDisc;
uniform vec3 uMoonGlow;
uniform float uMoonRadius;

varying vec3 vDirection;

float hash(vec3 p) {
  p = fract(p * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

// The star of the square of sky that a direction falls into, if it holds one.
// The squares are those of a cube round the viewer, so they are much the same size everywhere.
vec3 starLight(vec3 d, float pixel) {
  vec3 a = abs(d);
  vec3 face;
  vec2 uv;
  if (a.x >= a.y && a.x >= a.z) {
    face = vec3(sign(d.x), 0.0, 0.0);
    uv = d.yz / a.x;
  } else if (a.y >= a.z) {
    face = vec3(0.0, sign(d.y), 0.0);
    uv = d.xz / a.y;
  } else {
    face = vec3(0.0, 0.0, sign(d.z));
    uv = d.xy / a.z;
  }
  vec2 cell = floor(uv * STAR_GRID);
  vec3 id = vec3(cell, dot(face, vec3(1.0, 2.0, 3.0)));
  float chance = hash(id);
  if (chance > STAR_SHARE) {
    return vec3(0.0);
  }
  // Where in its square the star is: away from the rim, so that it is whole.
  vec2 spot = (cell + 0.15 + 0.7 * vec2(hash(id + 7.0), hash(id + 13.0))) / STAR_GRID;
  vec3 towards;
  if (face.x != 0.0) {
    towards = vec3(face.x, spot.x, spot.y);
  } else if (face.y != 0.0) {
    towards = vec3(spot.x, face.y, spot.y);
  } else {
    towards = vec3(spot.x, spot.y, face.z);
  }
  float apart = length(d - normalize(towards));
  // A point of light, a good pixel wide whatever the size of the picture.
  float size = max(pixel * 1.3, 0.0009);
  float point = max(1.0 - apart / size, 0.0);
  // Few stars are bright, most are faint.
  float rank = chance / STAR_SHARE;
  float bright = 0.07 + 1.6 * pow(1.0 - rank, 7.0);
  vec3 tint = mix(vec3(1.0, 0.86, 0.72), vec3(0.78, 0.87, 1.0), hash(id + 29.0));
  return tint * bright * point * point;
}

float moonSeas(vec2 p) {
  // A few dark patches, always the same: broad waves laid over each other.
  float v = sin(p.x * 3.1 + 1.7) * sin(p.y * 2.7 - 0.6) + 0.6 * sin(p.x * 5.3 - p.y * 4.1 + 2.0);
  return smoothstep(0.1, 0.9, v * 0.5 + 0.45);
}

void main() {
  vec3 direction = normalize(vDirection);
  float height = direction.y;
  float pixel = length(fwidth(direction)) * 0.7;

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

  // The moon: a ball lit by the sun, so its shape follows from where both stand.
  float towardsMoon = dot(direction, uMoonDirection);
  float moonUp = smoothstep(-0.012, 0.004, height);
  float moonCover = 0.0;
  if (towardsMoon > 0.999) {
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDirection));
    vec3 up = cross(uMoonDirection, right);
    vec3 off = direction - uMoonDirection * towardsMoon;
    vec2 p = vec2(dot(off, right), dot(off, up)) / uMoonRadius;
    float r = length(p);
    moonCover = (1.0 - smoothstep(1.0 - 1.5 * pixel / uMoonRadius, 1.0, r)) * moonUp;
    if (moonCover > 0.0) {
      float z = sqrt(max(1.0 - r * r, 0.0));
      vec3 normal = right * p.x + up * p.y - uMoonDirection * z;
      float lit = smoothstep(-0.04, 0.14, dot(normal, uSunDirection));
      float face = mix(0.72, 1.0, z) * (1.0 - 0.3 * moonSeas(p));
      // The dark part is not quite black: the earth shines on it.
      colour += uMoonDisc * face * (0.012 + 0.988 * lit) * moonCover;
    }
  }
  float nearMoon = max(towardsMoon, 0.0);
  colour += uMoonGlow * (pow(nearMoon, 2500.0) * 0.4 + pow(nearMoon, 160.0) * 0.04) * aboveGround;

  // The stars, turned about the pole with the hours. The moon hides those behind it.
  if (uStars > 0.0 && height > -0.02) {
    vec3 turned = direction * uTurn.x + cross(uPole, direction) * uTurn.y
      + uPole * dot(uPole, direction) * (1.0 - uTurn.x);
    float clear = smoothstep(-0.01, 0.22, height) * (1.0 - moonCover);
    colour += starLight(turned, pixel) * uStars * clear;
  }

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
      defines: { STAR_GRID: STAR_GRID.toFixed(1), STAR_SHARE: STAR_SHARE.toFixed(3) },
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
        uStars: { value: 0 },
        uPole: { value: new Vector3(0, 1, 0) },
        // Cosine and sine of how far the sky has turned.
        uTurn: { value: new Vector2(1, 0) },
        uMoonDirection: { value: new Vector3(0, -1, 0) },
        uMoonDisc: { value: new Vector3() },
        uMoonGlow: { value: new Vector3() },
        uMoonRadius: { value: Math.sin((MOON_DISC_DEG / 2) * (Math.PI / 180)) },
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

    const moon = light.moonDirection;
    (uniforms.uMoonDirection?.value as Vector3).set(moon.x, moon.y, moon.z);
    set('uMoonDisc', light.moonDisc);
    // The glow round the moon: as much as there is moon, and only in a dark sky.
    const glow = light.moonLit * light.stars;
    (uniforms.uMoonGlow?.value as Vector3).set(
      light.moonDisc[0] * glow,
      light.moonDisc[1] * glow,
      light.moonDisc[2] * glow,
    );

    const stars = uniforms.uStars;
    if (stars) {
      stars.value = light.stars;
    }
    (uniforms.uPole?.value as Vector3).set(light.pole.x, light.pole.y, light.pole.z);
    // The stars are looked up in a sky that stands still, so the view is turned back.
    (uniforms.uTurn?.value as Vector2).set(Math.cos(light.starsTurn), -Math.sin(light.starsTurn));
  }
}
