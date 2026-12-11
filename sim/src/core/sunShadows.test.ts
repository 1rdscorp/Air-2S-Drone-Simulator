import { DirectionalLight, Mesh, PerspectiveCamera, Scene, ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../world/collision';
import {
  aircraftShadowSpot,
  cascadeBox,
  CASCADES,
  castsFarShadow,
  FAR_SHADOW_LAYER,
  installSunCascades,
  LONGEST_BEAM_M,
  type ShadowAim,
  SHADOW_MAP_PX,
  sunlightDirection,
  STILL_AT_LATEST,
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
    moment: 0,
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

  it('draw only big things into the widest map', () => {
    expect(CASCADES[CASCADES.length - 1]?.bigOnly).toBe(true);
    expect(CASCADES.slice(0, -1).some((cascade) => cascade.bigOnly)).toBe(false);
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

  it('lets the widest map see only what is marked as big', () => {
    const sun = new SunShadows(new Scene(), 64);
    const tree = new Mesh();
    const hill = new Mesh();
    castsFarShadow(hill);
    // The renderer takes the layers of a shadow camera once it has one beyond the first.
    const usesOwnLayers = (light: DirectionalLight): boolean =>
      (light.shadow.camera.layers.mask & 0xfffffffe) !== 0;
    const wide = sun.lights[sun.lights.length - 1] as DirectionalLight;
    expect(usesOwnLayers(wide)).toBe(true);
    expect(hill.layers.test(wide.shadow.camera.layers)).toBe(true);
    expect(tree.layers.test(wide.shadow.camera.layers)).toBe(false);
    for (const near of sun.lights.slice(0, -1)) {
      expect(usesOwnLayers(near)).toBe(false);
    }
    // To the view itself, a hill is still what it was.
    expect(hill.layers.test(new PerspectiveCamera().layers)).toBe(true);
    expect(FAR_SHADOW_LAYER).toBeGreaterThan(0);
  });

  it('gives all its lights the same colour and strength', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.setLight([1, 0.5, 0.25], 1.7);
    for (const light of sun.lights) {
      expect(light.color.toArray()).toEqual([1, 0.5, 0.25]);
      expect(light.intensity).toBe(1.7);
    }
  });

  /** Which maps would be drawn for the next picture; clears the marks as the renderer does. */
  const drawnBy = (sun: SunShadows): boolean[] =>
    sun.lights.map((light) => {
      const was = light.shadow.needsUpdate;
      light.shadow.needsUpdate = false;
      return was;
    });

  /** Aims for `pictures` pictures and counts how often each map is drawn. */
  function count(sun: SunShadows, pictures: number, aimOf: (picture: number) => ShadowAim) {
    const counts = CASCADES.map(() => 0);
    for (let picture = 0; picture < pictures; picture++) {
      sun.aim(aimOf(picture));
      const now = drawnBy(sun);
      now.forEach((yes, index) => {
        counts[index] = (counts[index] ?? 0) + (yes ? 1 : 0);
      });
      // Never two of the maps that take turns for the same picture.
      expect(
        now.filter((yes, index) => yes && (CASCADES[index]?.every ?? 1) > 1).length,
      ).toBeLessThan(2);
    }
    return counts;
  }

  it('draws every map for the first picture', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    expect(drawnBy(sun)).toEqual(CASCADES.map(() => true));
  });

  it('draws the near maps for every picture, the far ones rarely while nothing moves', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    drawnBy(sun);
    const pictures = 720;
    // The flight goes on, but aircraft and camera stay where they are.
    const counts = count(sun, pictures, (picture) => aimWith({ moment: (picture + 1) / 60 }));
    CASCADES.forEach((cascade, index) => {
      if (cascade.every === 1) {
        expect(counts[index]).toBe(pictures);
      } else {
        // Now and then all the same: land and trees may have arrived since.
        const atLatest = cascade.atLatest ?? cascade.every;
        expect(counts[index]).toBeGreaterThanOrEqual(
          Math.floor(pictures / (atLatest + cascade.every)),
        );
        expect(counts[index]).toBeLessThanOrEqual(Math.ceil(pictures / atLatest));
      }
    });
  });

  it('leaves the near maps alone while the flight stands still, but not for ever', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith({ moment: 7 }));
    drawnBy(sun);
    const pictures = STILL_AT_LATEST * 6;
    const counts = count(sun, pictures, () => aimWith({ moment: 7 }));
    CASCADES.forEach((cascade, index) => {
      if (cascade.every === 1) {
        // Now and then all the same: land and trees may have arrived since.
        expect(counts[index]).toBe(pictures / STILL_AT_LATEST);
      }
    });
  });

  it('draws a near map of a flight that stands still when the view or the sun moves', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    drawnBy(sun);
    sun.aim(aimWith());
    expect(drawnBy(sun).slice(0, 2)).toEqual([false, false]);

    // The camera looks at another spot: the map that follows the view.
    sun.aim(aimWith({ camera: { x: 25, y: 3, z: 6 } }));
    expect(drawnBy(sun).slice(0, 2)).toEqual([false, true]);
    // The aircraft is somewhere else: the map that follows its shadow.
    sun.aim(aimWith({ camera: { x: 25, y: 3, z: 6 }, aircraft: { x: 3, y: 0, z: 0 } }));
    expect(drawnBy(sun)[0]).toBe(true);
    // The hour is changed while the flight waits: both.
    sun.aim(
      aimWith({
        camera: { x: 25, y: 3, z: 6 },
        aircraft: { x: 3, y: 0, z: 0 },
        sunDirection: sunAt(56.9, 121),
      }),
    );
    expect(drawnBy(sun).slice(0, 2)).toEqual([true, true]);
  });

  it('draws a far map that no longer fits without waiting for its turn, when asked to', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    drawnBy(sun);
    // A jump in place, as a long step of the simulation makes it.
    const far = aimWith({
      aircraft: { x: 5000, y: 0, z: 0 },
      camera: { x: 5000, y: 3, z: 6 },
      moment: 60,
    });
    sun.refreshDue();
    sun.aim(far);
    expect(drawnBy(sun)).toEqual(CASCADES.map(() => true));

    // Asked again with nothing moved a good way: the near maps only.
    sun.refreshDue();
    sun.aim({ ...far, moment: 61 });
    expect(drawnBy(sun)).toEqual(CASCADES.map((cascade) => cascade.every === 1));
  });

  it('draws a far map again once the view has moved a good way, but not for every picture', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    drawnBy(sun);
    // Flying north at 20 m/s, 60 pictures a second, for a minute.
    const pictures = 3600;
    const counts = count(sun, pictures, (picture) =>
      aimWith({
        camera: { x: 0, y: 30, z: -picture / 3 },
        aircraft: { x: 0, y: 28, z: -picture / 3 - 6 },
      }),
    );
    CASCADES.forEach((cascade, index) => {
      if (cascade.every > 1) {
        // 1200 m flown: at least as often as the map's slack is used up ...
        expect(counts[index]).toBeGreaterThanOrEqual(Math.floor(1200 / (cascade.half * 0.12)) - 1);
        // ... and far less often than its turn comes.
        expect(counts[index]).toBeLessThan(pictures / cascade.every / 2);
      }
    });
  });

  it('draws the far maps at every turn while the sun moves', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith());
    drawnBy(sun);
    const pictures = 120;
    // An hour of the day for every second: a quarter of a degree a picture.
    const counts = count(sun, pictures, (picture) =>
      aimWith({ sunDirection: sunAt(40, 100 + picture * 0.25) }),
    );
    CASCADES.forEach((cascade, index) => {
      expect(counts[index]).toBe(pictures / cascade.every);
    });
  });

  it('keeps a far map through a sun that all but stands still', () => {
    const sun = new SunShadows(new Scene(), 64);
    sun.aim(aimWith({ sunDirection: sunAt(40, 100) }));
    drawnBy(sun);
    // Real time: a degree in four minutes, 0.00007 degrees a picture.
    const counts = count(sun, 60, (picture) =>
      aimWith({ sunDirection: sunAt(40, 100 + picture * 0.00007) }),
    );
    CASCADES.forEach((cascade, index) => {
      if (cascade.every > 1) {
        expect(counts[index]).toBe(0);
      }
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

describe('the size of the shadow maps', () => {
  it('is that of the quality it was made for, and can be changed', () => {
    const shadows = new SunShadows(new Scene(), 1024);
    expect(shadows.mapSize).toBe(1024);

    shadows.setMapSize(4096);
    expect(shadows.mapSize).toBe(4096);
    for (const light of shadows.lights) {
      expect(light.shadow.mapSize.toArray()).toEqual([4096, 4096]);
      expect(light.shadow.map).toBeNull(); // the renderer makes a new one of the new size
    }
  });

  it('keeps a lit surface one pixel of the map off itself, whatever the size', () => {
    const coarse = new SunShadows(new Scene(), 1024);
    const fine = new SunShadows(new Scene(), 1024);
    fine.setMapSize(4096);

    CASCADES.forEach((cascade, index) => {
      const pixel = (cascade.half * 2) / 4096;
      expect(fine.lights[index]?.shadow.normalBias).toBeCloseTo(pixel * 1.5, 9);
      expect(coarse.lights[index]?.shadow.normalBias).toBeCloseTo(pixel * 4 * 1.5, 9);
    });
  });

  it('has every map drawn again after a change, and does nothing when nothing changes', () => {
    const shadows = new SunShadows(new Scene(), 1024);
    const aim: ShadowAim = {
      sunDirection: sunAt(40, 120),
      aircraft: { x: 0, y: 10, z: 0 },
      ground: 0,
      camera: { x: 0, y: 12, z: 6 },
      view: { x: 0, y: 0, z: -1 },
      moment: 0,
    };
    // As the renderer does once it has drawn a map.
    const drawn = (): void => {
      for (const light of shadows.lights) {
        light.shadow.needsUpdate = false;
      }
    };
    shadows.aim(aim);
    drawn();
    // Standing still, nothing is drawn again, and the same size again changes nothing ...
    shadows.aim(aim);
    expect(shadows.lights.some((light) => light.shadow.needsUpdate)).toBe(false);
    shadows.setMapSize(1024);
    shadows.aim(aim);
    expect(shadows.lights.some((light) => light.shadow.needsUpdate)).toBe(false);
    // ... until the maps get another size.
    shadows.setMapSize(2048);
    shadows.aim(aim);
    expect(shadows.lights.every((light) => light.shadow.needsUpdate)).toBe(true);
  });
});
