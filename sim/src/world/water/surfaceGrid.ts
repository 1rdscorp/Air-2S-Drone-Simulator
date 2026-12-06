/**
 * The points the water is drawn with: rings round the viewer.
 *
 * The rings are close together near the centre and grow apart by a fixed ratio, so the
 * squares between them look about the same size on the screen wherever they are. The
 * grid travels with the camera; the waves stay where they are in the world.
 */

export interface SurfaceGrid {
  /** x and z of every point, relative to the centre; two numbers per point. */
  positions: Float32Array;
  indices: Uint32Array;
  /** Width of a square divided by its distance from the centre. */
  cellPerDistance: number;
}

export interface SurfaceGridOptions {
  /** Points round every ring. */
  segments: number;
  /** Radius of the first ring, in metres. */
  innerRadius: number;
  /** The grid reaches at least this far, in metres. */
  reach: number;
}

export function buildSurfaceGrid(options: SurfaceGridOptions): SurfaceGrid {
  const { segments, innerRadius, reach } = options;
  if (segments < 8 || innerRadius <= 0 || reach <= innerRadius) {
    throw new Error(
      'Water grid: needs 8 points or more round a ring and a reach beyond the first ring',
    );
  }
  // A square: as long along the ray as it is wide round the ring.
  const cellPerDistance = (2 * Math.PI) / segments;
  const growth = 1 + cellPerDistance;
  const rings = Math.ceil(Math.log(reach / innerRadius) / Math.log(growth)) + 1;

  const positions = new Float32Array((1 + rings * segments) * 2);
  // Point 0 is the centre.
  let radius = innerRadius;
  for (let ring = 0; ring < rings; ring++) {
    for (let s = 0; s < segments; s++) {
      const angle = (s / segments) * 2 * Math.PI;
      const at = (1 + ring * segments + s) * 2;
      positions[at] = Math.cos(angle) * radius;
      positions[at + 1] = Math.sin(angle) * radius;
    }
    radius *= growth;
  }

  const indices = new Uint32Array((segments + (rings - 1) * segments * 2) * 3);
  let n = 0;
  // Seen from above, every triangle runs anticlockwise, so its face points up.
  for (let s = 0; s < segments; s++) {
    indices[n++] = 0;
    indices[n++] = 1 + ((s + 1) % segments);
    indices[n++] = 1 + s;
  }
  for (let ring = 0; ring < rings - 1; ring++) {
    const inner = 1 + ring * segments;
    const outer = inner + segments;
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      indices[n++] = inner + s;
      indices[n++] = inner + next;
      indices[n++] = outer + s;
      indices[n++] = inner + next;
      indices[n++] = outer + next;
      indices[n++] = outer + s;
    }
  }
  return { positions, indices, cellPerDistance };
}
