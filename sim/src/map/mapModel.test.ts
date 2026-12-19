import { describe, expect, it } from 'vitest';
import {
  chooseHalfSpan,
  keepOnMap,
  MAP_CHOSEN,
  MAP_MODES,
  MapPainter,
  type MapSource,
  nextMapMode,
  paintCell,
  scaleLabel,
  toMap,
  trackStride,
  waterLevel,
} from './mapModel';

const level = (height: number): MapSource => ({
  topAt: () => height,
  landAt: () => height,
  waterAt: () => null,
});

describe('how the map is shown', () => {
  it('goes from small to large to off and round again', () => {
    expect(MAP_MODES).toEqual(['small', 'large', 'off']);
    expect(nextMapMode('small')).toBe('large');
    expect(nextMapMode('large')).toBe('off');
    expect(nextMapMode('off')).toBe('small');
  });
});

describe('how much the map shows', () => {
  const [first, second, third] = MAP_CHOSEN.halfSpans;

  it('shows the least at the home point', () => {
    expect(chooseHalfSpan(0, null)).toBe(first);
  });

  it('shows more as soon as the home point would leave it', () => {
    expect(chooseHalfSpan(first * MAP_CHOSEN.homeInside - 1, first)).toBe(first);
    expect(chooseHalfSpan(first * MAP_CHOSEN.homeInside + 1, first)).toBe(second);
    expect(chooseHalfSpan(second * MAP_CHOSEN.homeInside + 1, first)).toBe(third);
  });

  it('shows less again only when the home point is well inside the smaller map', () => {
    const border = first * MAP_CHOSEN.homeInside;
    // Just inside the border of the smaller map: it stays as it is.
    expect(chooseHalfSpan(border - 1, second)).toBe(second);
    expect(chooseHalfSpan(border * MAP_CHOSEN.narrowAt - 1, second)).toBe(first);
  });

  it('never flips back and forth at a border', () => {
    let inUse: number | null = null;
    const used: number[] = [];
    for (const distance of [70, 79, 81, 79, 81, 79, 81]) {
      inUse = chooseHalfSpan(distance, inUse);
      used.push(inUse);
    }
    expect(used).toEqual([first, first, second, second, second, second, second]);
  });

  it('stops at the widest map however far the aircraft is', () => {
    const widest = MAP_CHOSEN.halfSpans[MAP_CHOSEN.halfSpans.length - 1];
    expect(chooseHalfSpan(1e6, null)).toBe(widest);
    expect(chooseHalfSpan(1e6, first)).toBe(widest);
  });
});

describe('where a spot lies on the map', () => {
  const view = { centreX: 100, centreZ: -50, halfSpan: 200 };
  const point = { x: 0, y: 0, outside: false };

  it('has the middle of the view in the middle', () => {
    expect(toMap(view, 100, -50, 160, point)).toMatchObject({ x: 80, y: 80, outside: false });
  });

  it('has north up and east to the right', () => {
    // North is −Z.
    expect(toMap(view, 100, -250, 160, point)).toMatchObject({ x: 80, y: 0 });
    expect(toMap(view, 300, -50, 160, point)).toMatchObject({ x: 160, y: 80 });
    expect(toMap(view, 0, 50, 160, point)).toMatchObject({ x: 40, y: 120 });
  });

  it('leaves a point inside the map where it is', () => {
    const inside = keepOnMap({ x: 30, y: 120, outside: false }, 160, 9);
    expect(inside).toEqual({ x: 30, y: 120, outside: false });
  });

  it('puts a point beyond the edge onto the edge, in its direction', () => {
    const east = keepOnMap({ x: 400, y: 80, outside: false }, 160, 9);
    expect(east).toEqual({ x: 151, y: 80, outside: true });
    const northWest = keepOnMap({ x: -240, y: -80, outside: false }, 160, 10);
    expect(northWest.outside).toBe(true);
    expect(northWest.x).toBeCloseTo(10, 6);
    // Half as far up as to the left, as before.
    expect(northWest.y).toBeCloseTo(45, 6);
  });
});

describe('the scale and the track', () => {
  it('names half of what the map shows from its middle to its edge', () => {
    expect(scaleLabel(100)).toEqual({ metres: 50, text: '50 m' });
    expect(scaleLabel(1600)).toEqual({ metres: 800, text: '800 m' });
    expect(scaleLabel(6400)).toEqual({ metres: 3200, text: '3.2 km' });
  });

  it('draws every point of a short track and thins a long one', () => {
    expect(trackStride(0)).toBe(1);
    expect(trackStride(400)).toBe(1);
    expect(trackStride(MAP_CHOSEN.trackPoints * 3)).toBe(3);
    expect(Math.ceil(27_000 / trackStride(27_000))).toBeLessThanOrEqual(MAP_CHOSEN.trackPoints);
  });
});

describe('the colour of a square', () => {
  const colour = (source: MapSource, top: number, west = NaN, north = NaN): number[] => {
    const pixels = new Uint8ClampedArray(4);
    paintCell(source, 0, 0, 2, top, west, north, pixels, 0);
    return [...pixels];
  };

  it('is green for low land and nearly white for the highest', () => {
    const [r, g, b, a] = colour(level(10), 10);
    expect(g).toBeGreaterThan(r ?? 0);
    expect(g).toBeGreaterThan(b ?? 0);
    expect(a).toBe(255);
    const high = colour(level(2000), 2000);
    expect(Math.min(...high.slice(0, 3))).toBeGreaterThan(220);
  });

  it('is blue where water lies over the bed, darker where it is deep', () => {
    const water = (depth: number): MapSource => ({
      topAt: () => -depth,
      landAt: () => -depth,
      waterAt: () => 0,
    });
    const shallow = colour(water(0.5), -0.5);
    const deep = colour(water(40), -40);
    expect(shallow[2]).toBeGreaterThan(shallow[0] ?? 0);
    expect(deep[2]).toBeGreaterThan(deep[0] ?? 0);
    expect((deep[0] ?? 0) + (deep[1] ?? 0)).toBeLessThan((shallow[0] ?? 0) + (shallow[1] ?? 0));
  });

  it('is land where something solid stands out of the water', () => {
    const ship: MapSource = { topAt: () => 6, landAt: () => -30, waterAt: () => 0 };
    const [r, g, b] = colour(ship, 6, 6, 6);
    // A level deck: the grey of a roof, not the blue of the sea.
    expect(Math.abs((r ?? 0) - (b ?? 0))).toBeLessThan(20);
    expect(g).toBeGreaterThan(150);
  });

  it('is light for a level roof and dark for a tree', () => {
    const land = level(5);
    const ground = colour(land, 5, 5, 5);
    const roof = colour({ ...land, topAt: () => 40 }, 40, 40, 40);
    const tree = colour({ ...land, topAt: () => 14 }, 14, 11, 12.5);
    const sum = (c: number[]): number => (c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0);
    expect(sum(roof)).toBeGreaterThan(sum(ground) + 100);
    // The tree is lit like a slope, so it is compared without that.
    const flatTree = colour({ ...land, topAt: () => 14 }, 14, 13.9, 13.9);
    expect(sum(flatTree)).toBeLessThan(sum(ground));
    expect(tree[3]).toBe(255);
  });

  it('is sand just above the water, and land higher up', () => {
    const shade = (height: number, shore: number | null): number[] => {
      const pixels = new Uint8ClampedArray(4);
      paintCell(level(height), 0, 0, 2, height, height, height, pixels, 0, shore);
      return [...pixels];
    };
    const beach = shade(0.5, 0);
    const meadow = shade(8, 0);
    const inland = shade(0.5, null);
    // Sand is pale and more red than green; a meadow is green.
    expect(beach[0]).toBeGreaterThan(beach[1] ?? 0);
    expect(beach[0]).toBeGreaterThan(190);
    expect(meadow[1]).toBeGreaterThan(meadow[0] ?? 0);
    expect(meadow).toEqual(shade(8, null));
    expect(inland[1]).toBeGreaterThan(inland[0] ?? 0);
    // Half-way up it is in between.
    const upper = shade(2.5, 0);
    expect(upper[0]).toBeGreaterThan(meadow[0] ?? 0);
    expect(upper[0]).toBeLessThan(beach[0] ?? 0);
  });

  it('is brighter on ground that rises to the south-east and darker on ground that falls', () => {
    const land = level(100);
    const flat = colour(land, 100, 100, 100);
    const rising = colour(land, 100, 99, 99);
    const falling = colour(land, 100, 101, 101);
    expect(rising[1]).toBeGreaterThan(flat[1] ?? 0);
    expect(falling[1]).toBeLessThan(flat[1] ?? 0);
  });
});

describe('the picture of the land', () => {
  const view = { centreX: 0, centreZ: 0, halfSpan: 100 };

  it('wants a picture when it has none, and none when it has one that fits', () => {
    const painter = new MapPainter(16);
    expect(painter.wants(view)).toBe(true);
    painter.begin(view);
    expect(painter.busy).toBe(true);
    // One is on its way: no second one is begun.
    expect(painter.wants(view)).toBe(false);
    expect(painter.work(level(0), 16)).toBe(true);
    expect(painter.busy).toBe(false);
    expect(painter.wants(view)).toBe(false);
  });

  it('is made a few rows at a time and keeps the old picture until it is done', () => {
    const painter = new MapPainter(16);
    painter.begin(view);
    painter.work(level(0), 16);
    const first = painter.image;
    expect(first?.version).toBe(1);
    painter.begin({ ...view, centreX: 500 });
    expect(painter.work(level(0), 5)).toBe(false);
    expect(painter.work(level(0), 5)).toBe(false);
    expect(painter.image).toBe(first);
    expect(painter.work(level(0), 5)).toBe(false);
    expect(painter.work(level(0), 5)).toBe(true);
    expect(painter.image?.version).toBe(2);
    expect(painter.image?.centreX).toBe(500);
  });

  it('covers more than the map shows, and is made again when the aircraft has flown on', () => {
    const painter = new MapPainter(16);
    painter.begin(view);
    painter.work(level(0), 16);
    expect(painter.image?.half).toBe(100 * MAP_CHOSEN.cover);
    const moved = MAP_CHOSEN.redrawAt * view.halfSpan;
    expect(painter.wants({ ...view, centreX: moved - 1 })).toBe(false);
    expect(painter.wants({ ...view, centreZ: -(moved + 1) })).toBe(true);
    // More or less of the place is to be shown.
    expect(painter.wants({ ...view, halfSpan: 200 })).toBe(true);
  });

  it('asks the place once for every square, at its middle, row by row from the north', () => {
    const asked: [number, number][] = [];
    const painter = new MapPainter(4);
    painter.begin({ centreX: 10, centreZ: 20, halfSpan: 10 });
    painter.work(
      {
        topAt: (x, z) => {
          asked.push([x, z]);
          return 0;
        },
        landAt: () => 0,
        waterAt: () => null,
      },
      4,
    );
    expect(asked).toHaveLength(16);
    // The picture reaches 16 m from the middle; its squares are 8 m wide.
    expect(asked[0]).toEqual([-2, 8]);
    expect(asked[3]).toEqual([22, 8]);
    expect(asked[15]).toEqual([22, 32]);
  });

  it('paints water and land where they are', () => {
    const painter = new MapPainter(8);
    painter.begin(view);
    // Water in the west, land in the east.
    painter.work(
      {
        topAt: (x) => (x < 0 ? -5 : 3),
        landAt: (x) => (x < 0 ? -5 : 3),
        waterAt: (x) => (x < 0 ? 0 : null),
      },
      8,
    );
    const pixels = painter.image?.pixels ?? new Uint8ClampedArray(0);
    const at = (column: number, row: number): number[] => [
      ...pixels.slice((row * 8 + column) * 4, (row * 8 + column) * 4 + 4),
    ];
    const west = at(1, 4);
    const east = at(6, 4);
    expect(west[2]).toBeGreaterThan(west[1] ?? 0);
    expect(east[1]).toBeGreaterThan(east[2] ?? 0);
  });

  it('finds the level of the water where there is some', () => {
    expect(waterLevel(level(3), 0, 0, 100)).toBeNull();
    const lake: MapSource = {
      topAt: (x) => (x < 0 ? 290 : 320),
      landAt: (x) => (x < 0 ? 290 : 320),
      waterAt: (x) => (x < 0 ? 300 : null),
    };
    expect(waterLevel(lake, 0, 0, 100)).toBe(300);
    // Water under a deck or a ship does not count as open water there.
    const covered: MapSource = { topAt: () => 4, landAt: () => -5, waterAt: () => 0 };
    expect(waterLevel(covered, 0, 0, 100)).toBeNull();
  });

  it('paints sand along a shore', () => {
    const painter = new MapPainter(8);
    painter.begin(view);
    // The land rises one metre in twenty from the water in the west.
    const height = (x: number): number => x / 20;
    painter.work({ topAt: height, landAt: height, waterAt: (x) => (x < 0 ? 0 : null) }, 8);
    const pixels = painter.image?.pixels ?? new Uint8ClampedArray(0);
    // The picture reaches 160 m: the fifth square is 20 m inland, the last 140 m.
    const shore = [...pixels.slice((4 * 8 + 4) * 4, (4 * 8 + 4) * 4 + 3)];
    const inland = [...pixels.slice((4 * 8 + 7) * 4, (4 * 8 + 7) * 4 + 3)];
    expect(shore[0]).toBeGreaterThan(shore[1] ?? 0);
    expect(inland[1]).toBeGreaterThan(inland[0] ?? 0);
  });

  it('works within the time it is given, one row at least', () => {
    const painter = new MapPainter(8);
    painter.begin(view);
    let now = 0;
    const clock = (): number => {
      now += 1;
      return now;
    };
    // Every look at the clock takes a millisecond: one row fits into two.
    expect(painter.workWithin(level(0), 2, clock)).toBe(false);
    expect(painter.cellMs).toBeGreaterThan(0);
    let calls = 1;
    while (!painter.workWithin(level(0), 2, clock)) {
      calls += 1;
    }
    expect(calls).toBeGreaterThan(2);
    expect(calls).toBeLessThanOrEqual(8);
    // With all the time in the world it is finished in one go.
    painter.begin({ ...view, centreX: 900 });
    expect(painter.workWithin(level(0), Infinity, clock)).toBe(true);
  });

  it('forgets everything when the place changes', () => {
    const painter = new MapPainter(8);
    painter.begin(view);
    painter.work(level(0), 8);
    painter.begin({ ...view, centreX: 300 });
    painter.clear();
    expect(painter.image).toBeNull();
    expect(painter.busy).toBe(false);
    expect(painter.wants(view)).toBe(true);
  });
});
