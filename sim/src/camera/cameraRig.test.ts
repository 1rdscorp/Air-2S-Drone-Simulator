import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { lensWorldPosition } from '../drone/droneModel';
import type { DronePose } from '../drone/droneState';
import {
  CAMERA_MODES,
  cameraLabelText,
  CameraRig,
  CHASE_DISTANCE_M,
  CHASE_HEIGHT_M,
  droneCameraHorizontalFov,
  droneCameraVerticalFovDeg,
  FREE_LIMITS,
  FREE_START,
  VIEW_FOV_DEG,
} from './cameraRig';

const DEG = Math.PI / 180;

function pose(change: Partial<DronePose> = {}): DronePose {
  return { x: 0, y: 10, z: 0, heading: 0, pitch: 0, roll: 0, gimbalTilt: 0, ...change };
}

function viewDirection(camera: PerspectiveCamera): Vector3 {
  return camera.getWorldDirection(new Vector3());
}

/** How far the camera is rolled sideways: 0 means the horizon is level. */
function horizonTilt(camera: PerspectiveCamera): number {
  const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  return Math.abs(right.y);
}

function place(rig: CameraRig, change: Partial<DronePose> = {}, elapsed = 0): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  rig.update(camera, pose(change), elapsed);
  return camera;
}

describe('camera modes', () => {
  it('starts with the chase camera unless told otherwise', () => {
    expect(new CameraRig().mode).toBe('chase');
    expect(new CameraRig('fpv').mode).toBe('fpv');
  });

  it('cycles chase -> drone camera -> free -> chase', () => {
    const rig = new CameraRig();

    expect(rig.next()).toBe('fpv');
    expect(rig.next()).toBe('free');
    expect(rig.next()).toBe('chase');
    expect(CAMERA_MODES).toEqual(['chase', 'fpv', 'free']);
  });

  it('names each view and says how to change it', () => {
    expect(cameraLabelText('chase')).toBe('Chase camera · V to change');
    expect(cameraLabelText('fpv')).toBe('Drone camera · V to change');
    expect(cameraLabelText('free')).toBe(
      'Free camera · drag to look around, scroll to zoom · V to change',
    );
  });
});

describe('chase camera', () => {
  it('sits behind and above an aircraft that faces north, looking north', () => {
    const camera = place(new CameraRig('chase'));

    expect(camera.position.x).toBeCloseTo(0, 9);
    expect(camera.position.z).toBeCloseTo(CHASE_DISTANCE_M, 9); // south of the aircraft
    expect(camera.position.y).toBeCloseTo(10 + CHASE_HEIGHT_M, 9);
    expect(viewDirection(camera).z).toBeLessThan(-0.9);
  });

  it('is behind the aircraft whatever way it faces', () => {
    const camera = place(new CameraRig('chase'), { heading: 90 * DEG });

    expect(camera.position.x).toBeCloseTo(-CHASE_DISTANCE_M, 9); // west of an east-facing aircraft
    expect(camera.position.z).toBeCloseTo(0, 9);
    expect(viewDirection(camera).x).toBeGreaterThan(0.9);
  });

  it('follows the aircraft wherever it is', () => {
    const camera = place(new CameraRig('chase'), { x: 500, y: 80, z: -300, heading: 200 * DEG });
    const offset = camera.position.clone().sub(new Vector3(500, 80, -300));

    expect(Math.hypot(offset.x, offset.z)).toBeCloseTo(CHASE_DISTANCE_M, 9);
    expect(offset.y).toBeCloseTo(CHASE_HEIGHT_M, 9);
  });

  it('stays level when the aircraft tilts, so the tilt can be seen', () => {
    const level = place(new CameraRig('chase'));
    const tilted = place(new CameraRig('chase'), { pitch: 25 * DEG, roll: -20 * DEG });

    expect(tilted.position.distanceTo(level.position)).toBeLessThan(1e-9);
    expect(horizonTilt(tilted)).toBeLessThan(1e-9);
  });

  it('swings round behind a turning aircraft with a short delay', () => {
    const rig = new CameraRig('chase');
    const camera = new PerspectiveCamera();
    rig.update(camera, pose(), 0);

    // The aircraft has turned to face east; one frame later the camera is only part of the way.
    rig.update(camera, pose({ heading: 90 * DEG }), 1 / 60);
    const soon = Math.atan2(viewDirection(camera).x, -viewDirection(camera).z) / DEG;
    expect(soon).toBeGreaterThan(2);
    expect(soon).toBeLessThan(45);

    for (let i = 0; i < 300; i++) {
      rig.update(camera, pose({ heading: 90 * DEG }), 1 / 60);
    }
    expect(camera.position.x).toBeCloseTo(-CHASE_DISTANCE_M, 9);
    expect(camera.position.z).toBeCloseTo(0, 9);
  });

  it('ends exactly in place, so a still aircraft gives a still picture', () => {
    const rig = new CameraRig('chase');
    const camera = new PerspectiveCamera();
    rig.update(camera, pose(), 0);
    for (let i = 0; i < 600; i++) {
      rig.update(camera, pose({ heading: 1 }), 1 / 60);
    }
    const settled = camera.position.clone();

    rig.update(camera, pose({ heading: 1 }), 1 / 60);

    expect(camera.position.equals(settled)).toBe(true);
    expect(camera.position.x).toBe(-Math.sin(1) * CHASE_DISTANCE_M);
  });

  it('jumps straight into place when asked to snap', () => {
    const rig = new CameraRig('chase');
    const camera = new PerspectiveCamera();
    rig.update(camera, pose(), 0);

    rig.snap();
    rig.update(camera, pose({ heading: 180 * DEG }), 1 / 60);

    expect(camera.position.z).toBeCloseTo(-CHASE_DISTANCE_M, 9);
  });

  it('keeps the camera above the ground when the aircraft has landed', () => {
    const camera = place(new CameraRig('chase'), { y: 0 });

    expect(camera.position.y).toBeGreaterThan(0.3);
  });
});

describe('cameras on sloping ground', () => {
  /** A hillside that rises to the south (behind an aircraft facing north): 1 m per metre. */
  const hillside = (_x: number, z: number): number => Math.max(z, 0);

  it('lifts the chase camera clear of ground that is higher behind the aircraft', () => {
    const rig = new CameraRig('chase');
    rig.setGround(hillside);
    const camera = place(rig, { y: 0.5 });

    // Behind the aircraft the ground is at 1.7 m, above the aircraft itself.
    expect(camera.position.z).toBeCloseTo(CHASE_DISTANCE_M, 9);
    expect(camera.position.y).toBeCloseTo(CHASE_DISTANCE_M + 0.25, 9);
    // It still looks at the aircraft, now from above.
    expect(viewDirection(camera).y).toBeLessThan(-0.3);
  });

  it('leaves the chase camera where it was when the ground is well below', () => {
    const rig = new CameraRig('chase');
    rig.setGround(hillside);
    const camera = place(rig, { y: 30 });

    expect(camera.position.y).toBeCloseTo(30 + CHASE_HEIGHT_M, 9);
  });

  it('keeps the free camera above the ground where the camera is, not where the aircraft is', () => {
    const rig = new CameraRig('free');
    rig.setGround(() => 40);
    rig.orbit(0, -90 * DEG); // as low as it goes
    const camera = place(rig, { y: 40 });

    expect(camera.position.y).toBeCloseTo(40.12, 9);
  });

  it('takes the ground to be level at 0 again when it is told nothing', () => {
    const rig = new CameraRig('chase');
    rig.setGround(hillside);
    rig.setGround(null);
    const camera = place(rig, { y: 0.5 });

    expect(camera.position.y).toBeCloseTo(0.5 + CHASE_HEIGHT_M, 9);
  });

  it('does not move the drone camera: it is where the aircraft is', () => {
    const rig = new CameraRig('fpv');
    const before = place(rig, { y: 0.5 }).position.clone();
    rig.setGround(() => 100);

    expect(place(rig, { y: 0.5 }).position.toArray()).toEqual(before.toArray());
  });
});

describe('drone camera (first person view)', () => {
  it('looks out from the lens of the aircraft', () => {
    const where = { x: 30, y: 25, z: -12, heading: 70 * DEG, pitch: 20 * DEG, roll: 10 * DEG };
    const camera = place(new CameraRig('fpv'), where);

    const lens = lensWorldPosition(pose(where), new Vector3());
    expect(camera.position.distanceTo(lens)).toBeLessThan(1e-9);
  });

  it('looks the way the nose points', () => {
    expect(viewDirection(place(new CameraRig('fpv'))).z).toBeCloseTo(-1, 9);

    const east = viewDirection(place(new CameraRig('fpv'), { heading: 90 * DEG }));
    expect(east.x).toBeCloseTo(1, 9);
    expect(east.z).toBeCloseTo(0, 9);
  });

  it('keeps the horizon level and the view straight ahead however the aircraft tilts', () => {
    const camera = place(new CameraRig('fpv'), { pitch: 30 * DEG, roll: -25 * DEG });

    expect(horizonTilt(camera)).toBeLessThan(1e-9);
    expect(viewDirection(camera).y).toBeCloseTo(0, 9);
  });

  it('turns with the aircraft at once, without the delay of the chase camera', () => {
    const rig = new CameraRig('fpv');
    const camera = new PerspectiveCamera();
    rig.update(camera, pose(), 0);
    rig.update(camera, pose({ heading: 90 * DEG }), 1 / 60);

    expect(viewDirection(camera).x).toBeCloseTo(1, 9);
  });

  it('tilts with the gimbal: down to straight down, without rolling', () => {
    for (const tilt of [-15, -45, -90, 24]) {
      const camera = place(new CameraRig('fpv'), { gimbalTilt: tilt * DEG, roll: 30 * DEG });

      expect(Math.asin(viewDirection(camera).y) / DEG, `tilt ${tilt}`).toBeCloseTo(tilt, 6);
      expect(horizonTilt(camera), `tilt ${tilt}`).toBeLessThan(1e-9);
    }
  });

  it('can draw things closer than the other views, because it sits among the propellers', () => {
    const fpv = place(new CameraRig('fpv'));
    const chase = place(new CameraRig('chase'));

    expect(fpv.near).toBeLessThan(chase.near);
  });
});

describe('field of view', () => {
  it('gives the drone camera the published lens: 88° across the diagonal of a 3:2 picture', () => {
    const halfWidth = Math.tan(droneCameraHorizontalFov() / 2);
    const halfHeight = halfWidth / (3 / 2);
    const diagonal = 2 * Math.atan(Math.hypot(halfWidth, halfHeight));

    expect(diagonal / DEG).toBeCloseTo(88, 9);
  });

  it('agrees with the published 22 mm equivalent focal length', () => {
    // A 22 mm lens on a 36 mm wide frame sees 2 * atan(18 / 22) from side to side.
    const from22mm = 2 * Math.atan(18 / 22);

    expect(Math.abs(droneCameraHorizontalFov() - from22mm) / DEG).toBeLessThan(1.5);
  });

  it('is about 49° from top to bottom on a 16:9 screen', () => {
    expect(droneCameraVerticalFovDeg(16 / 9)).toBeGreaterThan(48);
    expect(droneCameraVerticalFovDeg(16 / 9)).toBeLessThan(50);
  });

  it('keeps the width of the view the same on any screen shape', () => {
    for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
      const camera = new PerspectiveCamera(50, aspect, 0.1, 100);
      new CameraRig('fpv').update(camera, pose(), 0);
      const halfWidth = Math.tan((camera.fov * DEG) / 2) * aspect;

      expect(2 * Math.atan(halfWidth), `aspect ${aspect}`).toBeCloseTo(
        droneCameraHorizontalFov(),
        9,
      );
    }
  });

  it('uses the lens only for the drone camera; the other views keep their own', () => {
    const rig = new CameraRig('chase');
    const camera = new PerspectiveCamera(VIEW_FOV_DEG, 16 / 9, 0.1, 100);

    rig.update(camera, pose(), 0);
    expect(camera.fov).toBe(VIEW_FOV_DEG);

    rig.mode = 'fpv';
    rig.update(camera, pose(), 0);
    expect(camera.fov).toBeCloseTo(droneCameraVerticalFovDeg(16 / 9), 9);

    rig.mode = 'free';
    rig.update(camera, pose(), 0);
    expect(camera.fov).toBe(VIEW_FOV_DEG);
  });

  it('follows the window when its shape changes', () => {
    const rig = new CameraRig('fpv');
    const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
    rig.update(camera, pose(), 0);
    const wide = camera.fov;

    camera.aspect = 4 / 3;
    rig.update(camera, pose(), 0);

    expect(camera.fov).toBeGreaterThan(wide);
  });

  it('zooms the drone camera only: twice the zoom shows half as much', () => {
    const rig = new CameraRig('fpv');
    const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
    rig.update(camera, pose(), 0);
    const half = Math.tan((camera.fov * DEG) / 2);

    rig.lensZoom = 2;
    rig.update(camera, pose(), 0);
    expect(Math.tan((camera.fov * DEG) / 2)).toBeCloseTo(half / 2, 9);

    rig.lensZoom = 8;
    rig.update(camera, pose(), 0);
    expect(Math.tan((camera.fov * DEG) / 2)).toBeCloseTo(half / 8, 9);

    rig.mode = 'chase';
    rig.update(camera, pose(), 0);
    expect(camera.fov).toBe(VIEW_FOV_DEG);
    rig.mode = 'free';
    rig.update(camera, pose(), 0);
    expect(camera.fov).toBe(VIEW_FOV_DEG);
  });
});

describe('free camera', () => {
  it('looks at the aircraft from its starting spot', () => {
    const camera = place(new CameraRig('free'));
    const toAircraft = new Vector3(0, 10.05, 0).sub(camera.position);

    expect(toAircraft.length()).toBeCloseTo(FREE_START.distance, 6);
    expect(viewDirection(camera).distanceTo(toAircraft.normalize())).toBeLessThan(1e-9);
  });

  it('follows the position of the aircraft but does not turn with it', () => {
    const rig = new CameraRig('free');
    const here = place(rig);
    const moved = place(rig, { x: 100, y: 40, z: -60 });
    const turned = place(rig, { x: 100, y: 40, z: -60, heading: 170 * DEG, roll: 20 * DEG });

    const shift = moved.position.clone().sub(here.position);
    expect(shift.distanceTo(new Vector3(100, 30, -60))).toBeLessThan(1e-9);
    expect(turned.position.distanceTo(moved.position)).toBeLessThan(1e-9);
    expect(turned.quaternion.angleTo(moved.quaternion)).toBeLessThan(1e-6);
  });

  it('moves round the aircraft when the pilot drags', () => {
    const rig = new CameraRig('free');
    rig.azimuth = 0;
    rig.elevation = 0;
    rig.distance = 5;

    expect(place(rig).position.z).toBeCloseTo(-5, 9); // azimuth 0: north of the aircraft

    rig.orbit(90 * DEG, 0);
    const east = place(rig).position;
    expect(east.x).toBeCloseTo(5, 9);
    expect(east.z).toBeCloseTo(0, 9);

    rig.orbit(0, 30 * DEG);
    expect(place(rig).position.y).toBeCloseTo(10.05 + 2.5, 9);
  });

  it('stops at its highest and lowest viewing angle', () => {
    const rig = new CameraRig('free');

    rig.orbit(0, 500 * DEG);
    expect(rig.elevation).toBe(FREE_LIMITS.maxElevation);
    rig.orbit(0, -500 * DEG);
    expect(rig.elevation).toBe(FREE_LIMITS.minElevation);
  });

  it('zooms between its nearest and furthest distance', () => {
    const rig = new CameraRig('free');

    rig.zoom(0.5);
    expect(rig.distance).toBeCloseTo(FREE_START.distance / 2, 9);
    rig.zoom(1e-6);
    expect(rig.distance).toBe(FREE_LIMITS.minDistance);
    rig.zoom(1e9);
    expect(rig.distance).toBe(FREE_LIMITS.maxDistance);

    rig.zoom(Number.NaN);
    rig.zoom(-2);
    expect(rig.distance).toBe(FREE_LIMITS.maxDistance);
  });

  it('never goes under the ground', () => {
    const rig = new CameraRig('free');
    rig.orbit(0, -500 * DEG);
    rig.zoom(1e9);

    expect(place(rig, { y: 0 }).position.y).toBeGreaterThan(0.1);
  });

  it('keeps its place when the pilot changes to another view and back', () => {
    const rig = new CameraRig('free');
    rig.orbit(40 * DEG, 10 * DEG);
    rig.zoom(2);
    const before = place(rig).position.clone();

    rig.next();
    rig.next();
    rig.next();

    expect(rig.mode).toBe('free');
    expect(place(rig).position.distanceTo(before)).toBeLessThan(1e-9);
  });
});

describe('the chase camera under a roof', () => {
  /** A deck 5 m up, over everything south of z = 10. */
  const deck = (_x: number, z: number, y: number): number => (z < 10 && y < 5 ? 5 : Infinity);

  it('stays below what the aircraft flies under', () => {
    const rig = new CameraRig('chase');
    rig.setCeiling(deck);
    const camera = place(rig, { y: 4.5 });

    expect(camera.position.y).toBeLessThan(5);
    expect(camera.position.y).toBeGreaterThan(4.5);
    expect(camera.position.z).toBeCloseTo(CHASE_DISTANCE_M, 9);
  });

  it('is where it always is when there is room enough', () => {
    const rig = new CameraRig('chase');
    rig.setCeiling(deck);

    expect(place(rig, { y: 1 }).position.y).toBeCloseTo(1 + CHASE_HEIGHT_M, 9);
    // Above the deck, and out from under it, the sky is open.
    expect(place(rig, { y: 8 }).position.y).toBeCloseTo(8 + CHASE_HEIGHT_M, 9);
    expect(place(rig, { y: 4.5, z: 20 }).position.y).toBeCloseTo(4.5 + CHASE_HEIGHT_M, 9);
  });

  it('stays above the ground all the same, in a room that is very low', () => {
    const rig = new CameraRig('chase');
    rig.setCeiling(() => 0.3);
    const camera = place(rig, { y: 0.1 });

    expect(camera.position.y).toBeCloseTo(0.25, 9);
  });

  it('is open sky again when it is told nothing', () => {
    const rig = new CameraRig('chase');
    rig.setCeiling(deck);
    rig.setCeiling(null);

    expect(place(rig, { y: 4.5 }).position.y).toBeCloseTo(4.5 + CHASE_HEIGHT_M, 9);
  });
});
