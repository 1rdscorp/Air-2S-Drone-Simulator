import type { Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { Goal } from './mission';
import { ballShare, columnShare, MARKER, markerGain, MissionMarkers } from './missionMarkers';

const GOALS: Goal[] = [
  { kind: 'takeOff', text: 'Up', height: 1 },
  { kind: 'gate', text: 'Gate', x: 0, y: 10, z: -20, radius: 3, headingDeg: 90 },
  { kind: 'hover', text: 'Ball', x: 30, y: 12, z: 0, radius: 2.5, hold: 3 },
  { kind: 'photo', text: 'Photo', x: 60, y: 20, z: 0, within: 80 },
  { kind: 'land', text: 'Mark', x: 100, y: 2, z: 0, radius: 2 },
];

const flat = (): number => 0;

function meshes(markers: MissionMarkers, goal: number): Mesh[] {
  return (markers.root.children[goal]?.children ?? []) as Mesh[];
}

describe('MissionMarkers', () => {
  it('draws nothing until a mission is shown', () => {
    const markers = new MissionMarkers();
    expect(markers.count).toBe(0);
    expect(markers.visible).toBe(0);
    expect(markers.root.children).toHaveLength(0);
  });

  it('gives every goal with a place a marker, where the goal is', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, flat);
    // A take-off has no place and no marker.
    expect(markers.count).toBe(4);
    expect(markers.visible).toBe(4);
    expect(meshes(markers, 0)).toHaveLength(0);

    const gate = markers.root.children[1];
    expect(gate?.position.toArray()).toEqual([0, 10, -20]);
    // The ring stands across the way through it: a gate flown eastwards faces east.
    expect(gate?.rotation.y).toBeCloseTo(-Math.PI / 2, 6);
    expect(meshes(markers, 1)[0]?.scale.x).toBe(3);

    // A ball, its ring, and a pole down to the surface.
    const [ball, , pole] = meshes(markers, 2);
    expect(meshes(markers, 2)).toHaveLength(3);
    expect(ball?.scale.x).toBe(2.5);
    expect(pole?.scale.y).toBeCloseTo(12 - 2.5, 6);
    expect((pole?.position.y ?? 0) - (pole?.scale.y ?? 0) / 2).toBeCloseTo(-12, 6);

    // The diamond floats above what is to be photographed, not on it.
    expect(markers.root.children[3]?.position.y).toBe(20 + MARKER.diamondLift);

    // A column and a ring on the landing spot.
    const [column, ring] = meshes(markers, 4);
    expect(markers.root.children[4]?.position.toArray()).toEqual([100, 2, 0]);
    expect(column?.scale.toArray()).toEqual([2, MARKER.columnHeight, 2]);
    expect(ring?.scale.x).toBe(2);
  });

  it('stands a pole only where there is room for one', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, () => 9.4);
    expect(meshes(markers, 2)).toHaveLength(2);
  });

  it('shows the next goal bright, later ones faint, and takes reached ones away', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, flat);
    const opacity = (goal: number): number =>
      (meshes(markers, goal)[0]?.material as MeshBasicMaterial).opacity;

    markers.update(1);
    expect(opacity(1)).toBe(1);
    expect(opacity(3)).toBeLessThan(0.5);
    expect(markers.visible).toBe(4);

    markers.update(3);
    expect(markers.root.children[1]?.visible).toBe(false);
    expect(markers.root.children[2]?.visible).toBe(false);
    expect(opacity(3)).toBe(1);
    expect(markers.visible).toBe(2);

    markers.update(GOALS.length);
    expect(markers.visible).toBe(0);
    expect(markers.count).toBe(4);
  });

  it('casts no shadows and writes nothing a photo could keep', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, flat);
    markers.root.traverse((object) => {
      expect(object.castShadow).toBe(false);
      expect(object.receiveShadow).toBe(false);
    });
    expect(markers.root.name).toBe('mission-markers');
  });

  it('fades the column of a landing spot as the viewer comes near, and keeps the ring', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, flat);
    const [column, ring] = meshes(markers, 4);
    const veil = (): number => (column?.material as MeshBasicMaterial).opacity;

    markers.update(4, { x: 0, y: 30, z: 0 });
    const far = veil();
    expect(far).toBeGreaterThan(0.1);
    expect(column?.visible).toBe(true);

    markers.update(4, { x: 100 - 30, y: 30, z: 0 });
    expect(veil()).toBeLessThan(far);
    expect(veil()).toBeGreaterThan(0);

    // Close by it is gone, however high the viewer is.
    markers.update(4, { x: 100, y: 300, z: MARKER.columnGoneWithin - 1 });
    expect(column?.visible).toBe(false);
    expect((ring?.material as MeshBasicMaterial).opacity).toBe(1);
    expect(ring?.visible).toBe(true);

    // And back again from afar.
    markers.update(4, { x: 100, y: 30, z: 500 });
    expect(column?.visible).toBe(true);
    expect(veil()).toBe(far);
  });

  it('fades a hover ball and its ring for a viewer inside it, and keeps the pole', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, flat);
    const [ball, ring, pole] = meshes(markers, 2);
    const opacity = (mesh: Mesh | undefined): number =>
      (mesh?.material as MeshBasicMaterial).opacity;

    markers.update(2, { x: 0, y: 12, z: 0 });
    expect(opacity(ring)).toBe(1);
    const far = opacity(ball);
    expect(far).toBeGreaterThan(0.1);

    // The chase camera with the aircraft in the middle of the ball: a few metres off.
    markers.update(2, { x: 30, y: 13, z: 4 });
    expect(opacity(ball)).toBeLessThan(far);
    expect(opacity(ball)).toBeGreaterThan(0);
    expect(opacity(ring)).toBeLessThan(1);

    // The drone camera, in the ball: nothing of it is in the way.
    markers.update(2, { x: 30.5, y: 12, z: 0 });
    expect(ball?.visible).toBe(false);
    expect(ring?.visible).toBe(false);
    expect(pole?.visible).toBe(true);
    expect(opacity(pole)).toBe(1);
  });

  it('is made darker for a picture that is exposed longer, and keeps its colour', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, flat);
    const colour = (): number[] =>
      (meshes(markers, 1)[0]?.material as MeshBasicMaterial).color.toArray();

    markers.update(1, undefined, 1);
    const day = colour();
    markers.update(1, undefined, 2.2);
    const night = colour();
    night.forEach((value, index) => {
      expect(value).toBeCloseTo((day[index] ?? 0) / 2.2, 6);
    });
    // Back by day, it is what it was: nothing adds up from picture to picture.
    markers.update(1, undefined, 1);
    expect(colour()).toEqual(day);
  });

  it('frees everything when the mission is left, and when another is shown', () => {
    const markers = new MissionMarkers();
    markers.show(GOALS, flat);
    const freed: string[] = [];
    const seen = new Set<unknown>();
    markers.root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) {
        return;
      }
      for (const thing of [mesh.geometry, mesh.material as MeshBasicMaterial]) {
        if (!seen.has(thing)) {
          seen.add(thing);
          thing.addEventListener('dispose', () => freed.push(thing.type));
        }
      }
    });
    const made = seen.size;
    expect(made).toBeGreaterThan(8);

    markers.show(GOALS.slice(0, 2), flat);
    expect(freed).toHaveLength(made);
    expect(markers.count).toBe(1);

    markers.clear();
    expect(markers.count).toBe(0);
    expect(markers.root.children).toHaveLength(0);
  });
});

describe('ballShare and markerGain', () => {
  it('shows a ball from a few radii away and not from inside', () => {
    expect(ballShare(0, 2.5)).toBe(0);
    expect(ballShare(2.5 * MARKER.ballGoneWithin, 2.5)).toBe(0);
    expect(ballShare(2.5 * MARKER.ballFullBeyond, 2.5)).toBe(1);
    expect(ballShare(100, 2.5)).toBe(1);
    // The same number of radii is the same share, whatever the size.
    expect(ballShare(6, 3)).toBeCloseTo(ballShare(5, 2.5), 9);
  });

  it('undoes the exposure, within limits', () => {
    expect(markerGain(1)).toBe(1);
    expect(markerGain(2)).toBe(0.5);
    // A darker picture does not make the markers brighter than their colour.
    expect(markerGain(0.5)).toBe(1);
    expect(markerGain(1000)).toBe(MARKER.leastGain);
    expect(markerGain(0)).toBe(1);
  });
});

describe('columnShare', () => {
  it('is all there from afar, gone close by, and in between in between', () => {
    expect(columnShare(1000)).toBe(1);
    expect(columnShare(MARKER.columnFullBeyond)).toBe(1);
    expect(columnShare(MARKER.columnGoneWithin)).toBe(0);
    expect(columnShare(0)).toBe(0);
    const middle = columnShare((MARKER.columnFullBeyond + MARKER.columnGoneWithin) / 2);
    expect(middle).toBeCloseTo(0.5, 6);
  });
});
