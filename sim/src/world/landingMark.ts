import {
  CircleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
} from 'three';

/**
 * A landing mark: a dark disc with a yellow ring and an H, lying flat. It is painted on,
 * not solid: the aircraft stands on whatever is underneath.
 * @param y height of the surface it lies on
 */
export function landingMark(x: number, y: number, z: number, radius: number): Group {
  const mark = new Group();
  mark.name = 'landing-mark';
  // Paint lies on a surface without being part of it. Drawn at exactly the same depth the
  // two would flicker through each other, so each layer of paint is lifted by a few
  // millimetres and pulled towards the viewer a little more than the one below (polygon
  // offset). Both are kept small: anything larger would also cover the feet of an
  // aircraft standing on the mark.
  const paint = (color: number, layer: number): MeshStandardMaterial =>
    new MeshStandardMaterial({
      color,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -layer,
      polygonOffsetUnits: -2 * layer,
    });
  const dark = paint(0x2b2f36, 1);
  const yellow = paint(0xffd166, 2);
  const lift = 0.003;

  const disc = new Mesh(new CircleGeometry(radius, 48), dark);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = lift;
  disc.receiveShadow = true;

  const ring = new Mesh(new RingGeometry(radius * 0.82, radius * 0.94, 48), yellow);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = lift * 2;
  ring.receiveShadow = true;

  // The H: two uprights and a crossbar. Flat like the rest of the paint: the thin sides of
  // a slab, seen edge-on, are pulled in front of the paint next to them and show up as
  // hairlines. The crossbar runs on into the uprights; same paint at the same height
  // cannot be told apart.
  const stripe = new PlaneGeometry(1, 1);
  const stroke = radius * 0.14;
  const half = radius * 0.42;
  const parts: [number, number, number, number][] = [
    [-half * 0.75, 0, stroke, half * 2],
    [half * 0.75, 0, stroke, half * 2],
    [0, 0, half * 1.5, stroke],
  ];
  for (const [px, pz, width, depth] of parts) {
    const part = new Mesh(stripe, yellow);
    part.rotation.x = -Math.PI / 2;
    part.scale.set(width, depth, 1); // lying flat, the plane's second side runs north-south
    part.position.set(px, lift * 2, pz);
    part.receiveShadow = true;
    mark.add(part);
  }

  mark.add(disc, ring);
  mark.position.set(x, y, z);
  return mark;
}
