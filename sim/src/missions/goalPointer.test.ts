import { describe, expect, it } from 'vitest';
import { goalPointer, type GoalPointer } from './goalPointer';

const TAN = Math.tan((25 * Math.PI) / 180);
const ASPECT = 16 / 9;
const point = (x: number, y: number, z: number): GoalPointer =>
  goalPointer({ x, y, z }, TAN, ASPECT, { x: 0, y: 0, inView: false, angleDeg: 0 });

describe('goalPointer', () => {
  it('is in the middle of the picture for a goal straight ahead', () => {
    const pointer = point(0, 0, -50);
    expect(pointer.inView).toBe(true);
    expect(pointer.x).toBeCloseTo(0.5, 6);
    expect(pointer.y).toBeCloseTo(0.5, 6);
  });

  it('is where the goal is drawn while that is in the picture', () => {
    // Half-way to the right edge and half-way to the top one.
    const pointer = point(50 * TAN * ASPECT * 0.5, 50 * TAN * 0.5, -50);
    expect(pointer.inView).toBe(true);
    expect(pointer.x).toBeCloseTo(0.75, 6);
    expect(pointer.y).toBeCloseTo(0.25, 6);
  });

  it('sits at the edge with an arrow to the side the goal is on', () => {
    const right = point(200, 0, -50);
    expect(right.inView).toBe(false);
    expect(right.x).toBeGreaterThan(0.9);
    expect(right.x).toBeLessThan(1);
    expect(right.y).toBeCloseTo(0.5, 6);
    expect(right.angleDeg).toBeCloseTo(0, 6);

    const left = point(-200, 0, -50);
    expect(left.x).toBeLessThan(0.1);
    expect(Math.abs(left.angleDeg)).toBeCloseTo(180, 6);

    // Up in the picture is up on the page: the arrow turns anticlockwise from "right".
    const above = point(0, 200, -50);
    expect(above.y).toBeLessThan(0.1);
    expect(above.x).toBeCloseTo(0.5, 6);
    expect(above.angleDeg).toBeCloseTo(-90, 6);

    const below = point(0, -200, -50);
    expect(below.y).toBeGreaterThan(0.9);
    expect(below.angleDeg).toBeCloseTo(90, 6);
  });

  it('points the way to turn for a goal behind the camera', () => {
    const behindRight = point(30, 0, 50);
    expect(behindRight.inView).toBe(false);
    expect(behindRight.x).toBeGreaterThan(0.9);
    const behindLeft = point(-30, 0, 50);
    expect(behindLeft.x).toBeLessThan(0.1);
    // Straight behind: an arrow all the same, not a spot in the middle.
    const behind = point(0, 0, 50);
    expect(behind.inView).toBe(false);
    expect(behind.x).toBeGreaterThan(0.9);
  });

  it('keeps the arrow inside the picture whatever the direction', () => {
    for (let turn = 0; turn < 360; turn += 15) {
      const angle = (turn * Math.PI) / 180;
      const pointer = point(Math.cos(angle) * 500, Math.sin(angle) * 500, -10);
      expect(pointer.inView).toBe(false);
      expect(pointer.x).toBeGreaterThan(0.02);
      expect(pointer.x).toBeLessThan(0.98);
      expect(pointer.y).toBeGreaterThan(0.02);
      expect(pointer.y).toBeLessThan(0.98);
    }
  });
});
