import { DirectionalLight, Scene, ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../world/collision';
import {
  aircraftShadowSpot,
  cascadeBox,
  CASCADES,
  installSunCascades,
  LONGEST_BEAM_M,
  type ShadowAim,
  SHADOW_MAP_PX,
  sunlightDirection,
  SunShadows,
  viewFocus,
  withSunCascades,
} from './sunShadows';

const DEG = Math.PI / 180;

/** Unit vector towards a sun `elevation` degrees up at compass bearing `bearing`. */
function sunAt(elevation: number, bearing: number): Vec3 {
  const level = Math.cos(elevation * DEG);
  return {
    x: level * Math.sin(bearing * DEG),
    y: Math.sin(elevation * DEG),
    z: -level * Math.cos(bearing * DEG),
  };
}

function aimWith(change: Partial<ShadowAim> = {}): ShadowAim {
  return {
    sunDirection: sunAt(57, 121),
    aircraft: { x: 0, y: 0, z: 0 },
    ground: 0,
    camera: { x: 0, y: 3, z: 6 },
    view: { x: 0, y: -0.3, z: -0.954 },
    ...change,
  };
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** How far a point is from the line through the middle of a box, along the sunbeam. */
function offBeam(box: { target: Vec3 }, point: Vec3, sun: Vec3): number {
  const away = minus(point, box.target);
  const along = dot(away, sun);
  return Math.hypot(away.x - sun.x * along, away.y - sun.y * along, away.z - sun.z * along);
}

describe('CASCADES', () => {
  it('go from a small sharp map to a wide one, each well wider than the one before', () => {
    expect(CASCADES.length).toBeGreaterThanOrEqual(3);
    expect(CASCADES[0]?.follows).toBe('aircraft');
    for (let index = 1; index < CASCADES.length; index++) {
      expect(CASCADES[index]?.half).toBeGreaterThan((CASCADES[index - 1]?.half ?? 0) * 3);
      expect(CASCADES[index]?.follows).toBe('view');
    }
  });

  it('draw the near maps for every picture and the far ones only now and then', () => {
    expect(CASCADES[0]?.every).toBe(1);
    expect(CASCADES[1]?.every).toBe(1);
    expect(CASCADES[CASCADES.length - 1]?.every).toBeGreaterThan(1);
  });

  it('are sharp enough for the aircraft: a pixel of the first map is under a centimetre', () => {
    expect(((CASCADES[0]?.half ?? 0) * 2) / SHADOW_MAP_PX).toBeLessThan(0.01);
  });
});

describe('sunlightDirection', () => {
  it('is the direction of the sun while it is up', () => {
    const sun = sunAt(30, 200);
    expect(sunlightDirection(sun)).toBe(sun);
  });

  it('is never flatter than a little above the horizon, and keeps its bearing', () => {
    for (const elevation of [0.2, 0, -3, -40]) {
      const light = sunlightDirection(sunAt(elevation, 300));
      expect(light.y).toBeGreaterThan(0.01);
      expect(Math.hypot(light.x, light.y, light.z)).toBeCloseTo(1, 9);
      expect(Math.atan2(light.x, -light.z) / DEG).toBeCloseTo(-60, 6);
    }
  });

  it('copes with a sun straight below', () => {
    expect(sunlightDirection({ x: 0, y: -1, z: 0 })).toEqual({ x: 0, y: 1, z: 0 });
  });
});

describe('aircraftShadowSpot', () => {
  it('is under an aircraft that stands on the ground', () => {
    const spot = aircraftShadowSpot(aimWith({ aircraft: { x: 5, y: 2, z: -7 }, ground: 2 }));
    expect(spot).toEqual({ x: 5, y: 2, z: -7 });
  });

  it('is where the sunbeam through a flying aircraft meets the ground', () => {
    const aim = aimWith({ aircraft: { x: 10, y: 80, z: 20 }, ground: 30 });
    const spot = aircraftShadowSpot(aim);
    expect(spot.y).toBeCloseTo(30, 9);
    // The aircraft, the spot and the sun are in one line.
    expect(offBeam({ target: spot }, aim.aircraft, aim.sunDirection)).toBeCloseTo(0, 6);
    // The sun is in the south-east, so the shadow falls to the north-west.
    expect(spot.x).toBeLessThan(10);
    expect(spot.z).toBeLessThan(20);
  });

  it('is not followed for ever when the sun is low', () => {
    const aim = aimWith({ sunDirection: sunAt(1, 270), aircraft: { x: 0, y: 100, z: 0 } });
    const spot = aircraftShadowSpot(aim);
    expect(Math.hypot(spot.x, spot.y - 100, spot.z)).toBeCloseTo(LONGEST_BEAM_M, 6);
    expect(offBeam({ target: spot }, aim.aircraft, aim.sunDirection)).toBeCloseTo(0, 6);
  });
});

describe('viewFocus', () => {
  it('is the spot on the ground the camera looks at when that is close', () => {
    const focus = viewFocus(
      aimWith({ camera: { x: 0, y: 10, z: 0 }, view: { x: 0, y: -0.7071, z: -0.7071 } }),
      640,
    );
    expect(focus.x).toBeCloseTo(0, 6);
    expect(focus.y).toBe(0);
    expect(focus.z).toBeCloseTo(-10, 3);
  });

  it('is a little ahead of a camera that looks far or at the sky', () => {
    for (const view of [
      { x: 0, y: 0, z: -1 },
      { x: 0, y: 0.5, z: -0.866 },
      { x: 0, y: -0.01, z: -1 },
    ]) {
      const focus = viewFocus(aimWith({ camera: { x: 100, y: 50, z: 100 }, view }), 90);
      expect(focus.y).toBe(0);
      expect(focus.x).toBeCloseTo(100, 6);
      expect(focus.z).toBeLessThan(100 - 30);
      expect(focus.z).toBeGreaterThan(100 - 90);
    }
  });

  it('is on the ground below the aircraft, whatever its height there', () => {
    expect(viewFocus(aimWith({ ground: 412 }), 90).y).toBe(412);
  });
});

describe('cascadeBox', () => {
  const sharp = CASCADES[0] as (typeof CASCADES)[number];
  const wide = CASCADES[2] as (typeof CASCADES)[number];

  it('looks down the sunbeam at its square', () => {
    for (const cascade of CASCADES) {
      const aim = aimWith();
      const box = cascadeBox(cascade, aim);
      const beam = minus(box.position, box.target);
      const length = Math.hypot(beam.x, beam.y, beam.z);
      expect(beam.x / length).toBeCloseTo(aim.sunDirection.x, 9);
      expect(beam.y / length).toBeCloseTo(aim.sunDirection.y, 9);
      expect(beam.z / length).toBeCloseTo(aim.sunDirection.z, 9);
      expect(box.half).toBe(cascade.half);
      // The square itself is well inside what the map holds, towards the sun and away from it.
      expect(length).toBeGreaterThan(box.near + cascade.half);
      expect(box.far).toBeGreaterThan(length + 100);
    }
  });

  it('keeps the aircraft and its shadow in the sharp map, at any height', () => {
    for (const height of [0, 2, 30, 120, 400]) {
      for (const sun of [sunAt(57, 121), sunAt(20, 250), sunAt(68, 180), sunAt(8, 60)]) {
        const aim = aimWith({ sunDirection: sun, aircraft: { x: 300, y: height, z: -200 } });
        const box = cascadeBox(sharp, aim);
        const pixel = (sharp.half * 2) / SHADOW_MAP_PX;
        // Across the beam the aircraft is in the middle, to within the snap to a pixel.
        expect(offBeam(box, aim.aircraft, sun)).toBeLessThan(pixel);
        // Along the beam it is between the light and the far end.
        const fromLight = dot(minus(box.position, aim.aircraft), sun);
        expect(fromLight).toBeGreaterThan(box.near);
        expect(fromLight).toBeLessThan(box.far);
      }
    }
  });

  it('moves in whole pixels of the map, so that shadows do not crawl', () => {
    const sun = sunAt(40, 100);
    const pixel = (wide.half * 2) / SHADOW_MAP_PX;
    const at = (x: number) =>
      cascadeBox(wide, aimWith({ sunDirection: sun, camera: { x, y: 30, z: 0 } }));
    const first = at(0);
    let moved = 0;
    for (let x = 0.01; x < 3; x += 0.01) {
      const shift = minus(at(x).target, first.target);
      const across = Math.hypot(shift.x, shift.y, shift.z);
      // Any move is by a whole number of pixels, sideways or up the map.
      const along = dot(shift, sun);
      const sideways = Math.sqrt(Math.max(across * across - along * along, 0));
      if (sideways > 1e-6) {
        moved++;
        const pixels = sideways / pixel;
        const diagonal = pixels / Math.SQRT2;
        const whole =
          Math.abs(pixels - Math.round(pixels)) < 1e-6 ||
          Math.abs(diagonal - Math.round(diagonal)) < 1e-6 ||
          Math.abs(pixels * pixels - Math.round(pixels * pixels)) < 1e-6;
        expect(whole).toBe(true);
      }
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('is in the same place again when the view is', () => {
    const aim = aimWith({ camera: { x: 812.3, y: 40, z: -77.7 } });
    expect(cascadeBox(wide, aim)).toEqual(cascadeBox(wide, { ...aim }));
  });

  it('takes the size of the map into account', () => {
    const aim = aimWith({ camera: { x: 0.3, y: 20, z: 0.3 } });
    const coarse = cascadeBox(wide, aim, 64);
    const fine = cascadeBox(wide, aim, 2048);
    expect(coarse.target).not.toEqual(fine.target);
  });

  it('copes with a sun straight overhead', () => {
    const box = cascadeBox(wide, aimWith({ sunDirection: { x: 0, y: 1, z: 0 } }));
    expect(Number.isFinite(box.position.x + box.position.y + box.position.z)).toBe(true);
    expect(box.position.y).toBeGreaterThan(box.target.y);
  });
});

describe('withSunCascades', () => {
  // The renderer's own text, as it is before anything has been changed in it.
  const original = ShaderChunk.lights_fragment_begin;

  it('fits the shader of the installed renderer', () => {
    const changed = withSunCascades(original);
    expect(changed).not.toBe(original);
    expect(changed).toContain('float sunShade');
    // The light itself is worked out once, from the first light; no loop over the lights is left.
    expect(changed).toContain('directionalLights[ 0 ]');
    expect(changed).not.toContain('for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ )');
    expect(changed.match(/RE_Direct\( directLight/g)?.length).toBe(
      original.match(/RE_Direct\( directLight/g)?.length ?? 0,
    );
  });

  it('leaves the other kinds of light alone', () => {
    const changed = withSunCascades(original);
    const before = original.slice(0, original.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'));
    expect(changed.startsWith(before)).toBe(true);
    for (const kept of [
      'NUM_POINT_LIGHTS',
      'NUM_SPOT_LIGHTS',
      'NUM_HEMI_LIGHTS',
      'RE_IndirectDiffuse',
    ]) {
      if (original.includes(kept)) {
        expect(changed).toContain(kept);
      }
    }
    const count = (text: string, word: string): number => text.split(word).length - 1;
    expect(count(changed, '#if') + count(changed, '#ifdef')).toBeGreaterThan(0);
    // Every "#if" still has its "#endif".
    expect(count(changed, '#if')).toBe(count(changed, '#endif'));
  });

  it('does nothing the second time', () => {
    const once = withSunCascades(original);
    expect(withSunCascades(once)).toBe(once);
  });

  it('refuses a shader it was not written for', () => {
    expect(() => withSunCascades('void main() {}')).toThrow(/Sun shadows/);
    expect(() =>
      withSunCascades(original.replace('getShadow( directionalShadowMap[ i ]', 'shadowOf( map')),
    ).toThrow(/Sun shadows/);
  });

  it('is put into the renderer once', () => {
    installSunCascades();
    const installed = ShaderChunk.lights_fragment_begin;
    expect(installed).toContain('float sunShade');
    installSunCascades();
    expect(ShaderChunk.lights_fragment_begin).toBe(installed);
  });
});

describe('SunShadows', () => {
  it('adds one light with a shadow map for every cascade, and no other', () => {
    const scene = new Scene();
    const sun = new SunShadows(scene, 256);
    expect(sun.lights).toHaveLength(CASCADES.length);
    const lights: DirectionalLight[] = [];
    scene.traverse((object) => {
      if (object instanceof DirectionalLight) {
        lights.push(object);
      }
    });
    expect(lights).toEqual(sun.lights);
    sun.lights.forEach((light, index) => {
      const cascade = CASCADES[index];
      expect(light.name).toBe(`sun-${index}`);
      expect(light.castShadow).toBe(true);
      expect(light.shadow.mapSize.x).toBe(256);
      expect(light.shadow.camera.right).toBe(cascade?.half);
      expect(light.shadow.camera.left).toBe(-(cascade?.half ?? 0));
      expect(light.shadow.autoUpdate).toBe(false);
      expect(scene.children).toContain(light.target);
    });
  });

  it('gives all its lights the same colour and strength', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.setLight([1, 0.5, 0.25], 1.7);
    for (const light of sun.lights) {
      expect(light.color.toArray()).toEqual([1, 0.5, 0.25]);
      expect(light.intensity).toBe(1.7);
    }
  });

  it('draws every map for the first picture, then the far ones only when it is their turn', () => {
    const sun = new SunShadows(new Scene(), 64);
    const drawn = (): boolean[] =>
      sun.lights.map((light) => {
        const was = light.shadow.needsUpdate;
        light.shadow.needsUpdate = false; // as the renderer does once it has drawn the map
        return was;
      });
    sun.aim(aimWith());
    expect(drawn()).toEqual(CASCADES.map(() => true));

    const counts = CASCADES.map(() => 0);
    const pictures = 120;
    for (let picture = 0; picture < pictures; picture++) {
      sun.aim(aimWith());
      const now = drawn();
      now.forEach((yes, index) => {
        counts[index] = (counts[index] ?? 0) + (yes ? 1 : 0);
      });
      // Never two of the maps that take turns for the same picture.
      expect(
        now.filter((yes, index) => yes && (CASCADES[index]?.every ?? 1) > 1).length,
      ).toBeLessThan(2);
    }
    CASCADES.forEach((cascade, index) => {
      expect(counts[index]).toBe(pictures / cascade.every);
    });
  });

  it('draws every map again when asked to', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    for (const light of sun.lights) {
      light.shadow.needsUpdate = false;
    }
    sun.refreshAll();
    sun.aim(aimWith());
    expect(sun.lights.every((light) => light.shadow.needsUpdate)).toBe(true);
  });

  it('puts the lights where the boxes are', () => {
    const sun = new SunShadows(new Scene(), 128);
    const aim = aimWith({ aircraft: { x: 40, y: 25, z: -60 }, camera: { x: 40, y: 28, z: -54 } });
    sun.aim(aim);
    sun.lights.forEach((light, index) => {
      const box = cascadeBox(CASCADES[index] as (typeof CASCADES)[number], aim, 128);
      expect(light.position.x).toBeCloseTo(box.position.x, 9);
      expect(light.position.y).toBeCloseTo(box.position.y, 9);
      expect(light.target.position.z).toBeCloseTo(box.target.z, 9);
      expect(light.shadow.camera.far).toBe(box.far);
    });
  });

  it('leaves a map where it is until it is drawn again', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    const last = sun.lights[sun.lights.length - 1] as DirectionalLight;
    const before = last.position.clone();
    last.shadow.needsUpdate = false;
    sun.aim(aimWith({ camera: { x: 900, y: 3, z: 900 } }));
    if (!last.shadow.needsUpdate) {
      expect(last.position.equals(before)).toBe(true);
    }
    sun.refreshAll();
    sun.aim(aimWith({ camera: { x: 900, y: 3, z: 900 } }));
    expect(last.position.equals(before)).toBe(false);
  });

  it('draws nothing while there is no sunlight', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.setLight([1, 1, 1], 0);
    sun.aim(aimWith());
    expect(sun.lights.some((light) => light.shadow.needsUpdate)).toBe(false);
    // The maps are all drawn as soon as the sun is back.
    sun.setLight([1, 1, 1], 0.4);
    sun.aim(aimWith());
    expect(sun.lights.every((light) => light.shadow.needsUpdate)).toBe(true);
  });
});
