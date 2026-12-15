import {
  type BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { Goal } from './mission';

/**
 * The goals of a mission, drawn in the world: a ring for a gate, a ball on a thin pole
 * for a hover, a column of light over a landing spot, a diamond over what is to be
 * photographed. The goal that is next is bright, later ones are faint, and a goal that
 * has been reached is gone.
 *
 * The markers light themselves, so they are seen at night; they are made darker as the
 * picture's exposure goes up, so that they keep their colour there. They are not solid
 * and cast no shadows, and they are left out of a photo.
 */

/** Sizes of the markers, in metres. */
export const MARKER = {
  /** How thick the ring of a gate is, as a share of its radius. */
  ringTube: 0.05,
  /** The pole under a hover ball: its radius. */
  pole: 0.06,
  /** The column of light over a landing spot: how high it stands. */
  columnHeight: 30,
  /**
   * The column is for finding the spot from afar. Near it, it would veil the whole
   * picture, so it fades out as the viewer comes nearer: all there beyond the first
   * distance over the ground, gone within the second. The ring on the spot stays.
   */
  columnFullBeyond: 45,
  columnGoneWithin: 14,
  /**
   * A hover ball fades as well, by the viewer's distance from its middle in radii: from
   * inside it would tint the whole picture, and its ring would cross it.
   */
  ballFullBeyond: 3.2,
  ballGoneWithin: 1,
  /** The markers are never made darker than this share of their colour. */
  leastGain: 0.1,
  /** The ring round a landing spot lies this far above it. */
  landingRingLift: 0.12,
  /** The diamond over a photo's subject: its size, and how far above the subject it floats. */
  diamond: 1.6,
  diamondLift: 7,
} as const;

const NEXT_COLOR = 0xffd166;
const LANDING_COLOR = 0x7ee787;
const PHOTO_COLOR = 0x79c0ff;

/** How much a part hides when its goal is the next one, and when it is a later one. */
interface Looks {
  next: number;
  later: number;
}

const SOLID: Looks = { next: 1, later: 0.28 };
const BALL: Looks = { next: 0.24, later: 0.07 };
const COLUMN: Looks = { next: 0.2, later: 0.06 };

const share = (value: number, gone: number, full: number): number =>
  Math.max(0, Math.min(1, (value - gone) / (full - gone)));

/** How much of a landing spot's column is shown to a viewer that far from it over the ground, 0 to 1. */
export function columnShare(distance: number): number {
  return share(distance, MARKER.columnGoneWithin, MARKER.columnFullBeyond);
}

/** How much of a hover ball is shown to a viewer that far from its middle, 0 to 1. */
export function ballShare(distance: number, radius: number): number {
  return share(distance / radius, MARKER.ballGoneWithin, MARKER.ballFullBeyond);
}

/** How much darker the markers are drawn in a picture of that exposure, so that they look the same. */
export function markerGain(exposure: number): number {
  return Math.max(MARKER.leastGain, Math.min(1, 1 / Math.max(exposure, 1e-6)));
}

/** A viewer's place in the world. */
export interface Viewer {
  x: number;
  y: number;
  z: number;
}

/** One part of a marker, with a material of its own. */
interface Part {
  mesh: Mesh;
  material: MeshBasicMaterial;
  color: number;
  looks: Looks;
  /** Whether it fades as the viewer comes near (`Marker.near`). */
  fades: boolean;
}

/** The marker of one goal. */
interface Marker {
  group: Group;
  parts: Part[];
  /** How much of the fading parts a viewer sees, 0 to 1. */
  near(viewer: Viewer): number;
}

export class MissionMarkers {
  /** Everything that is drawn. Put it into the scene once. */
  readonly root = new Group();
  private readonly geometries: BufferGeometry[] = [];
  private markers: Marker[] = [];

  constructor() {
    this.root.name = 'mission-markers';
  }

  /** How many goals have a marker right now. */
  get count(): number {
    return this.markers.filter((marker) => marker.parts.length > 0).length;
  }

  /** How many of them are drawn: the goals not yet reached. */
  get visible(): number {
    return this.markers.filter((marker) => marker.parts.length > 0 && marker.group.visible).length;
  }

  /**
   * Builds the markers of a mission's goals; whatever was shown before is freed.
   * @param surfaceAt the top of what is over a spot: the poles stand on it
   */
  show(goals: readonly Goal[], surfaceAt: (x: number, z: number) => number): void {
    this.clear();
    const keep = <G extends BufferGeometry>(geometry: G): G => {
      this.geometries.push(geometry);
      return geometry;
    };
    const ring = keep(new TorusGeometry(1, MARKER.ringTube, 8, 48));
    const ball = keep(new SphereGeometry(1, 28, 18));
    const pole = keep(new CylinderGeometry(1, 1, 1, 8));
    const column = keep(new CylinderGeometry(1, 1, 1, 40, 1, true));
    const diamond = keep(new OctahedronGeometry(1));
    const always = (): number => 1;

    this.markers = goals.map((goal, index) => {
      const group = new Group();
      group.name = `goal-${index}-${goal.kind}`;
      const parts: Part[] = [];
      const add = (
        geometry: BufferGeometry,
        color: number,
        looks: Looks,
        place: (mesh: Mesh) => void,
        fades = false,
      ): void => {
        // A veil is seen through and from inside: it must not hide what is behind it.
        const veil = looks.next < 1;
        const material = new MeshBasicMaterial({
          color,
          transparent: true,
          opacity: looks.later,
          depthWrite: !veil,
          side: veil ? DoubleSide : FrontSide,
        });
        const mesh = new Mesh(geometry, material);
        place(mesh);
        group.add(mesh);
        parts.push({ mesh, material, color, looks, fades });
      };
      let near: Marker['near'] = always;
      switch (goal.kind) {
        case 'takeOff':
          break;
        case 'gate':
          group.position.set(goal.x, goal.y, goal.z);
          // The ring stands across the way through it.
          group.rotation.y = (-goal.headingDeg * Math.PI) / 180;
          add(ring, NEXT_COLOR, SOLID, (mesh) => mesh.scale.setScalar(goal.radius));
          break;
        case 'hover': {
          group.position.set(goal.x, goal.y, goal.z);
          add(ball, NEXT_COLOR, BALL, (mesh) => mesh.scale.setScalar(goal.radius), true);
          add(
            ring,
            NEXT_COLOR,
            SOLID,
            (mesh) => {
              mesh.scale.setScalar(goal.radius);
              mesh.rotation.x = Math.PI / 2;
            },
            true,
          );
          const length = goal.y - goal.radius - surfaceAt(goal.x, goal.z);
          if (length > 0.5) {
            add(pole, NEXT_COLOR, SOLID, (mesh) => {
              mesh.scale.set(MARKER.pole, length, MARKER.pole);
              mesh.position.y = -goal.radius - length / 2;
            });
          }
          near = (viewer) =>
            ballShare(
              Math.hypot(viewer.x - goal.x, viewer.y - goal.y, viewer.z - goal.z),
              goal.radius,
            );
          break;
        }
        case 'land':
          group.position.set(goal.x, goal.y, goal.z);
          add(
            column,
            LANDING_COLOR,
            COLUMN,
            (mesh) => {
              mesh.scale.set(goal.radius, MARKER.columnHeight, goal.radius);
              mesh.position.y = MARKER.columnHeight / 2;
            },
            true,
          );
          add(ring, LANDING_COLOR, SOLID, (mesh) => {
            mesh.scale.setScalar(goal.radius);
            mesh.rotation.x = Math.PI / 2;
            mesh.position.y = MARKER.landingRingLift;
          });
          near = (viewer) => columnShare(Math.hypot(viewer.x - goal.x, viewer.z - goal.z));
          break;
        case 'photo':
          group.position.set(goal.x, goal.y + MARKER.diamondLift, goal.z);
          add(diamond, PHOTO_COLOR, { next: 1, later: 0.3 }, (mesh) =>
            mesh.scale.set(MARKER.diamond, MARKER.diamond * 1.5, MARKER.diamond),
          );
          break;
      }
      this.root.add(group);
      return { group, parts, near };
    });
    this.update(0);
  }

  /**
   * Shows the markers for a picture: the goal that is next bright, later ones faint, the
   * ones before it gone. Give the number of goals when all are reached.
   * @param viewer where the picture is taken from: a ball and a column fade near it
   * @param exposure the exposure the picture is drawn with: the markers are made darker by it
   */
  update(next: number, viewer?: Viewer, exposure = 1): void {
    const gain = markerGain(exposure);
    this.markers.forEach((marker, index) => {
      marker.group.visible = index >= next;
      if (!marker.group.visible) {
        return;
      }
      const look = index === next ? 'next' : 'later';
      const near = viewer ? marker.near(viewer) : 1;
      for (const part of marker.parts) {
        const opacity = part.looks[look] * (part.fades ? near : 1);
        part.material.opacity = opacity;
        part.material.color.setHex(part.color).multiplyScalar(gain);
        part.mesh.visible = opacity > 0.002;
      }
    });
  }

  /** Takes the markers away and frees what they were made of. */
  clear(): void {
    this.root.clear();
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    for (const marker of this.markers) {
      for (const part of marker.parts) {
        part.material.dispose();
      }
    }
    this.geometries.length = 0;
    this.markers = [];
  }
}
