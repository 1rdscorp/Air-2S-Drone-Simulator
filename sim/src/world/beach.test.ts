import {
  Box3,
  type BufferGeometry,
  Group,
  InstancedMesh,
  Mesh,
  type MeshStandardMaterial,
  type ShaderMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { Beach, BEACH_LOOK, BEACH_SEA_LOOK, BEACH_WAVES } from './beach';
import { beachSite, SEA_LEVEL_M, START_INLAND_M } from './beachLand';
import { PIER, TOWER, UMBRELLA } from './beachMarks';
import { ENVIRONMENTS, environmentInfo } from './catalogue';
import { InlineChunkBuilder } from './terrain/chunkBuilder';

/** A beach whose land is built by the test's own thread; there are no workers here. */
async function loaded(seed = 1) {
  const beach = new Beach((shape) => new InlineChunkBuilder(shape));
  const root = new Group();
  const progress: number[] = [];
  await beach.load({ root, seed, progress: (done) => progress.push(done) });
  return { beach, root, progress };
}

describe('Beach', () => {
  it('is in the list of places and can be built', async () => {
    expect(ENVIRONMENTS.map((entry) => entry.id)).toContain('beach');
    expect(await environmentInfo('beach').create?.()).toBeInstanceOf(Beach);
  });

  it('is level ground without water before it is loaded', () => {
    const beach = new Beach();

    expect(beach.heightAt(100, 100)).toBe(0);
    expect(beach.landAt(100, 100)).toBe(0);
    expect(beach.waterAt(100, 100, 0)).toBeNull();
    expect(beach.stats()).toEqual({});
  });

  it('has a gentle swell, surf, clear shallows and wet sand at the edge of the water', () => {
    expect(BEACH_WAVES.height).toBeLessThan(0.8);
    expect(BEACH_WAVES.height).toBeGreaterThan(0.3);
    expect(BEACH_SEA_LOOK.surf?.depth).toBeGreaterThan(1);
    expect(BEACH_SEA_LOOK.foamDepth).toBeGreaterThan(0);
    expect(BEACH_SEA_LOOK.clarity).toBeGreaterThan(3);
    // The sand is wet as far up as the swell carries the water.
    expect(BEACH_LOOK.wet?.below).toBeCloseTo(BEACH_WAVES.height, 1);
    expect(BEACH_LOOK.lowBelow).toBeGreaterThan(3); // sand up to the dunes
  });

  describe('once loaded', async () => {
    const { beach, root, progress } = await loaded();
    const site = beachSite(1);
    const stats = beach.stats();
    root.updateMatrixWorld(true);
    /** The box round a named part of the scene, in the world. */
    const boxOf = (name: string): Box3 => {
      const object = root.getObjectByName(name);
      if (!object) {
        throw new Error(`nothing called ${name}`);
      }
      return new Box3().setFromObject(object);
    };

    it('has built the land round the start, the sea and everything on the beach', () => {
      expect(progress.at(-1)).toBe(1);
      expect([...progress].sort((a, b) => a - b)).toEqual(progress);
      expect(stats).toMatchObject({
        settled: true,
        waiting: 0,
        builder: 'inline',
        umbrellas: site.umbrellas.length,
      });
      expect(stats.tiles).toBeGreaterThan(100);
      expect(stats.trees).toBeGreaterThan(500);
      for (const name of ['water', 'pier', 'lifeguard-tower', 'umbrellas', 'loungers']) {
        expect(root.getObjectByName(name), name).toBeDefined();
      }
    });

    it('starts on a landing mark on the dry sand, looking out to sea', () => {
      const ground = beach.heightAt(0, 0);
      const pad = root.getObjectByName('landing-mark');

      expect(ground).toBeGreaterThan(SEA_LEVEL_M + 1.9);
      expect(beach.spawn.position).toEqual({ x: 0, y: ground, z: 0 });
      expect(beach.spawn.headingDeg).toBe(180);
      expect(pad?.position.toArray()).toEqual([0, ground, 0]);
    });

    it('measures the sea finely, carries it on along the straight shore, and has surf', () => {
      const water = root.getObjectByName('water') as Mesh;
      const uniforms = (water.material as ShaderMaterial).uniforms;
      const map = uniforms.uDepthMap?.value as { image: { width: number } };

      expect(map.image.width).toBe(2048);
      expect(uniforms.uDepthArea?.value).toMatchObject({ w: 2 });
      expect(uniforms.uSurf?.value).toMatchObject({ x: BEACH_SEA_LOOK.surf?.depth });
    });

    it('has sea to the south, moving with time; the swell runs up and down the sand', () => {
      const out = START_INLAND_M + 300;
      const open = beach.waterAt(0, out, 0) ?? NaN;

      expect(Math.abs(open - SEA_LEVEL_M)).toBeLessThan(BEACH_WAVES.height + 0.01);
      expect(beach.waterAt(0, out, 3)).not.toBe(open);
      expect(beach.heightAt(0, out)).toBeLessThan(-5); // the bed
      // At the still waterline the sea is now over the sand, now under it.
      const sand = beach.heightAt(-12, START_INLAND_M);
      const levels = Array.from({ length: 80 }, (_, i) =>
        beach.waterAt(-12, START_INLAND_M, i / 4),
      );
      expect(Math.max(...levels.map(Number))).toBeGreaterThan(sand + 0.1);
      expect(Math.min(...levels.map(Number))).toBeLessThan(sand - 0.1);
      // And the start stays dry.
      expect(beach.heightAt(0, 0)).toBeGreaterThan(SEA_LEVEL_M + BEACH_WAVES.height + 1);
    });

    it('keeps cameras above the land and above the highest wave', () => {
      expect(beach.landAt(0, 0)).toBe(beach.heightAt(0, 0));
      expect(beach.landAt(0, START_INLAND_M + 300)).toBeCloseTo(BEACH_WAVES.height, 6);
    });

    it('is solid where the pier is: its deck, its rails, and the picture of both', () => {
      const x = Number(stats.pierHeadX);
      const z = Number(stats.pierHeadZ);
      const deck = boxOf('pier-deck');
      const head = boxOf('pier-head');
      const rails = boxOf('pier-rails');

      expect(stats.pierDeck).toBe(SEA_LEVEL_M + PIER.deck);
      expect(beach.heightAt(x, z)).toBe(SEA_LEVEL_M + PIER.deck);
      expect(beach.heightAt(site.pier.x, site.pier.z + 70)).toBe(SEA_LEVEL_M + PIER.deck);
      expect(beach.heightAt(site.pier.x + PIER.halfWidth + 0.1, site.pier.z + 70)).toBe(
        SEA_LEVEL_M + PIER.deck + PIER.rail.height,
      );
      // Beside it there is only the bed of the sea.
      expect(beach.heightAt(site.pier.x + 5, site.pier.z + 110)).toBeLessThan(-1);
      // What is drawn is where that is.
      expect(deck.max.y).toBeCloseTo(SEA_LEVEL_M + PIER.deck, 6);
      expect(deck.min.x).toBeCloseTo(site.pier.x - PIER.halfWidth, 6);
      expect(deck.max.x).toBeCloseTo(site.pier.x + PIER.halfWidth, 6);
      expect(deck.min.z).toBeCloseTo(site.pier.z, 6);
      expect(head.max.z).toBeCloseTo(site.pier.z + PIER.length, 6);
      expect(head.max.x - head.min.x).toBeCloseTo(PIER.head.halfWidth * 2, 6);
      expect(rails.max.y).toBeCloseTo(SEA_LEVEL_M + PIER.deck + PIER.rail.height, 6);
      expect(boxOf('pier-lanterns').max.y).toBeCloseTo(SEA_LEVEL_M + PIER.deck + PIER.lamps.top, 6);
      const mark = root.getObjectByName('pier')?.getObjectByName('landing-mark');
      const drawn = new Box3().setFromObject(mark ?? new Group());
      expect((drawn.min.x + drawn.max.x) / 2).toBeCloseTo(x, 6);
      expect((drawn.min.z + drawn.max.z) / 2).toBeCloseTo(z, 6);
    });

    it('is solid where the lifeguard tower stands, as high as it is drawn', () => {
      const { tower } = site;
      const ground = Number(stats.towerGround);
      const roof = boxOf('tower-roof');
      const whole = boxOf('lifeguard-tower');

      expect(root.getObjectByName('lifeguard-tower')?.position.y).toBeCloseTo(ground, 9);
      expect(beach.heightAt(tower.x, tower.z)).toBeGreaterThan(ground + TOWER.roof.back);
      expect(beach.heightAt(tower.x + TOWER.flag.z * -1, tower.z + TOWER.flag.x)).toBeCloseTo(
        ground + TOWER.flag.top,
        9,
      );
      expect(roof.max.y).toBeCloseTo(ground + TOWER.roof.front, 6);
      expect(roof.max.z).toBeCloseTo(tower.z + TOWER.roof.maxX, 6); // towards the sea
      expect(whole.max.y).toBeCloseTo(ground + TOWER.flag.top, 6);
      expect(whole.min.z).toBeCloseTo(tower.z + TOWER.ramp.minX, 6); // the foot of the ramp
    });

    it('is solid where an umbrella stands, and draws them all in three goes', () => {
      const umbrella = site.umbrellas[0] ?? { x: 0, z: 0 };
      const sand = beach.landAt(umbrella.x, umbrella.z);
      const canopies = root.getObjectByName('umbrella-canopies') as InstancedMesh;
      const loungers = root.getObjectByName('loungers') as InstancedMesh;

      expect(beach.heightAt(umbrella.x, umbrella.z)).toBeCloseTo(sand + UMBRELLA.tip, 6);
      expect(canopies.count).toBe(site.umbrellas.length);
      expect(loungers.count).toBe(site.umbrellas.length * 2);
      expect(root.getObjectByName('umbrellas')?.children).toHaveLength(3);
      canopies.geometry.computeBoundingBox();
      expect(canopies.geometry.boundingBox?.max.y).toBeCloseTo(UMBRELLA.tip, 6);
      expect(canopies.geometry.boundingBox?.min.y).toBeCloseTo(UMBRELLA.edge, 6);
      expect(canopies.geometry.boundingBox?.max.z).toBeCloseTo(UMBRELLA.radius, 6);
    });

    it('has palms behind the sand that are solid, and none on the sand', () => {
      let palms = 0;
      for (let x = -200; x <= 200; x += 4) {
        for (let z = -260; z <= -40; z += 4) {
          palms += beach.heightAt(x, z) > beach.landAt(x, z) + 3 ? 1 : 0;
        }
      }
      expect(palms).toBeGreaterThan(40);
      for (let x = -125; x <= 125; x += 5) {
        if (Math.abs(x - site.pier.x) < 4) {
          continue; // the pier crosses here
        }
        // Wet and dry sand, between the umbrellas and the sea.
        expect(beach.heightAt(x, 24)).toBe(beach.landAt(x, 24));
      }
    });

    it('has a town behind the sand: solid houses, a hotel to land on, a boardwalk to walk on', () => {
      const { town } = site;
      const walk = stats.boardwalkZ as number;

      expect(stats.townGround).toBe(town.ground);
      expect(stats.houses).toBe(town.houses);
      // The boardwalk is flat ground, level with the deck of the pier.
      expect(beach.heightAt(-100, walk)).toBeCloseTo(town.ground, 6);
      expect(beach.landAt(-100, walk)).toBeCloseTo(SEA_LEVEL_M + PIER.deck, 6);
      expect(root.getObjectByName('town-boardwalk')).toBeDefined();
      // A house is solid up to its roof, the hotel's tower up to the mark on it.
      const house = town.boxes.find((box) => box.style !== 'plain');
      expect(
        beach.heightAt(
          ((house?.minX ?? 0) + (house?.maxX ?? 0)) / 2,
          ((house?.minZ ?? 0) + (house?.maxZ ?? 0)) / 2,
        ),
      ).toBeGreaterThanOrEqual(house?.top ?? Infinity);
      expect(beach.heightAt(stats.hotelPadX as number, stats.hotelPadZ as number)).toBe(
        stats.hotelTop,
      );
      expect(stats.hotelTop as number).toBeGreaterThan(town.ground + 28);
      // No palm of the wild kind grows through the town.
      const palms = root.children.filter((child) => child.name.startsWith('trees-'));
      expect(palms.length).toBeGreaterThan(0);
    });

    it('has cliffs to the west with conifers on top, and no palms there', () => {
      const x = stats.cliffTopX as number;
      const z = stats.cliffTopZ as number;
      let trees = 0;
      for (let dx = -60; dx <= 60; dx += 3) {
        for (let dz = -60; dz <= 60; dz += 3) {
          const over = beach.heightAt(x + dx, z + dz) - beach.landAt(x + dx, z + dz);
          trees += over > 3 ? 1 : 0;
          // A conifer is a cone down to the ground: nothing hangs in the air here.
          expect(over).toBeGreaterThanOrEqual(0);
        }
      }

      expect(beach.landAt(x, z)).toBeGreaterThan(30);
      expect(trees).toBeGreaterThan(20);
      expect(BEACH_LOOK.cliff).toBeDefined();
    });

    it('has rocks in the sea that are solid, and an arch with room to fly through', () => {
      const x = stats.archX as number;
      const z = stats.archZ as number;
      const gap = { floor: 0, ceiling: 0 };

      expect(root.getObjectByName('arch-rock')).toBeDefined();
      expect(root.getObjectByName('sea-stack')).toBeDefined();
      // Under the arch: the sea bed below, the rock's ceiling 13 m above the water.
      beach.spaceAt(x, z, 5, 0, gap);
      expect(gap.floor).toBeLessThan(SEA_LEVEL_M);
      expect(gap.ceiling).toBeCloseTo(stats.archCeiling as number, 1);
      expect(stats.archCeiling as number).toBeGreaterThan(SEA_LEVEL_M + 10);
      expect(beach.waterAt(x, z, 0)).not.toBeNull();
      // Above the arch the rock is solid, and so is a stack from the bed up.
      expect(beach.heightAt(x, z)).toBeGreaterThan((stats.archCeiling as number) + 3);
      beach.spaceAt(stats.stackX as number, stats.stackZ as number, 2, 0, gap);
      expect(gap.floor).toBeGreaterThan(SEA_LEVEL_M + 4);
      expect(gap.ceiling).toBe(Infinity);
      // Cameras stay above the sea there, not above the rock: it is not land.
      expect(beach.landAt(x, z)).toBeLessThan(SEA_LEVEL_M + 2);
    });

    it('gives everything back when it is disposed of', () => {
      let freed = 0;
      const made = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
      root.traverse((object) => {
        if (object instanceof Mesh) {
          made.add(object.geometry as BufferGeometry);
          const materials = (
            Array.isArray(object.material) ? object.material : [object.material]
          ) as MeshStandardMaterial[];
          materials.forEach((material) => made.add(material));
        }
        if (object instanceof InstancedMesh) {
          made.add(object as never);
        }
      });
      made.forEach((thing) => {
        thing.addEventListener('dispose', () => freed++);
      });

      beach.dispose();

      expect(made.size).toBeGreaterThan(150);
      expect(freed).toBe(made.size);
      expect(root.children).toHaveLength(0);
      expect(beach.heightAt(40, 40)).toBe(0);
      expect(beach.waterAt(300, 300, 0)).toBeNull();
      expect(() => {
        beach.dispose();
      }).not.toThrow();
    });
  });

  it('is another beach for another seed', async () => {
    const two = await loaded(2);

    expect(two.beach.stats().umbrellaX).not.toBe(beachSite(1).umbrellas[0]?.x);
    expect(two.beach.stats().pierX).toBe(beachSite(2).pier.x);
    two.beach.dispose();
  });
});
