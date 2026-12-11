import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  type DataTexture,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Sphere,
  Vector3,
} from 'three';
import type { Hit, Vec3 } from '../collision';
import type { ChunkBuilder } from './chunkBuilder';
import { castsFarShadow } from '../../core/sunShadows';
import type { ChunkData } from './chunkData';
import { createHeightField, type HeightField, type TerrainShape } from './heightField';
import {
  checkDetail,
  type ChunkNode,
  DEFAULT_DETAIL,
  nodeKey,
  nodeSize,
  scaledDetail,
  selectChunks,
  type TerrainDetail,
} from './quadtree';
import { createDetailTexture, createTerrainMaterial, type TerrainLook } from './terrainMaterial';

/** Tiles being built at one time. More would only queue up behind the workers. */
const MAX_BEING_BUILT = 16;
/**
 * Finished tiles are taken in at this rate, in tiles per second of real time: three per
 * frame at 60 frames a second. Taking in many at once is the one thing here that could
 * make a frame late, so there is a lowest and a highest number per frame as well. On a
 * slow machine, whose frames are long anyway, more are taken in per frame; that way the
 * land keeps up with the flight at any frame rate.
 */
const NEW_TILES_PER_SECOND = 180;
const MIN_NEW_TILES_PER_FRAME = 3;
const MAX_NEW_TILES_PER_FRAME = 12;
/** A built tile that has not been needed for this long is thrown away, in seconds of real time. */
const KEEP_UNUSED_SECONDS = 6;

export interface TerrainOptions {
  shape: TerrainShape;
  look: TerrainLook;
  /** Everything drawn is put in here. */
  root: Object3D;
  builder: ChunkBuilder;
  detail?: TerrainDetail;
  /** Land stays fine this many times as far from the viewer: the graphics quality. Left out: 1. */
  land?: number | undefined;
  /**
   * Real time in milliseconds. Only used to pace the work (how many tiles are taken in
   * per frame, when unused ones are thrown away); what is drawn once everything is built
   * never depends on it. Tests put their own clock here.
   */
  now?: () => number;
}

/** What the land is doing right now. */
export interface TerrainStats {
  /** Tiles drawn. */
  tiles: number;
  /** Tiles built and kept, drawn or not. */
  built: number;
  /** Tiles wanted but not there yet. */
  waiting: number;
  /** True when nothing is waiting: the land is as detailed as it gets for this viewer. */
  settled: boolean;
  /** Where tiles are built: 'worker' is in the background. */
  builder: 'worker' | 'inline';
  /** Most tiles handed to the graphics card in one frame so far. */
  mostNewTilesInAFrame: number;
  /** The longest the land has held up one frame so far, in milliseconds of real time. */
  slowestUpdateMs: number;
}

interface Chunk {
  node: ChunkNode;
  mesh: Mesh;
  /** When it was last drawn or relied on, in milliseconds of real time. */
  lastUsed: number;
}

/**
 * Generated land: an endless height field drawn as tiles that get finer towards the
 * viewer. Tiles are built in the background and swapped in when they are ready.
 */
export class Terrain {
  readonly field: HeightField;
  readonly detail: TerrainDetail;
  private readonly root: Object3D;
  private readonly builder: ChunkBuilder;
  private readonly material: MeshStandardMaterial;
  private readonly detailTexture: DataTexture;
  private readonly chunks = new Map<string, Chunk>();
  private readonly beingBuilt = new Set<string>();
  private readonly finished: { node: ChunkNode; data: ChunkData }[] = [];
  private drawn: Chunk[] = [];
  private missing = 0;
  private readonly now: () => number;
  private lastUpdate: number | null = null;
  private mostNewTiles = 0;
  private slowestUpdateMs = 0;
  private disposed = false;
  private onArrival: (() => void) | null = null;

  constructor(options: TerrainOptions) {
    this.detail = scaledDetail(options.detail ?? DEFAULT_DETAIL, options.land);
    checkDetail(this.detail);
    this.field = createHeightField(options.shape);
    this.root = options.root;
    this.builder = options.builder;
    this.now = options.now ?? (() => performance.now());
    this.detailTexture = createDetailTexture(options.shape.seed);
    this.material = createTerrainMaterial(options.look, this.detailTexture);
  }

  heightAt(x: number, z: number): number {
    return this.field.heightAt(x, z);
  }

  /** The first point where a ray meets the land. Steps along the ray, then closes in. */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (!(length > 0) || !(maxDistance > 0)) {
      return null;
    }
    const dx = direction.x / length;
    const dy = direction.y / length;
    const dz = direction.z / length;
    const above = (t: number): number =>
      origin.y + dy * t - this.field.heightAt(origin.x + dx * t, origin.z + dz * t);

    let before = 0;
    let gap = above(0);
    if (gap < 0) {
      return null; // the ray starts under the ground
    }
    while (before < maxDistance) {
      // Longer steps high above the ground, short ones close to it.
      const t = Math.min(before + Math.min(Math.max(gap * 0.5, 0.5), 8), maxDistance);
      const next = above(t);
      if (next <= 0) {
        let low = before;
        let high = t;
        for (let i = 0; i < 24; i++) {
          const middle = (low + high) / 2;
          if (above(middle) > 0) {
            low = middle;
          } else {
            high = middle;
          }
        }
        const point = { x: origin.x + dx * high, y: 0, z: origin.z + dz * high };
        point.y = this.field.heightAt(point.x, point.z);
        return { distance: high, point, normal: this.normalAt(point.x, point.z) };
      }
      before = t;
      gap = next;
    }
    return null;
  }

  /** The direction the land faces at a point: straight up on level ground. */
  normalAt(x: number, z: number): Vec3 {
    const reach = 1;
    const nx = this.field.sample(x - reach, z) - this.field.sample(x + reach, z);
    const nz = this.field.sample(x, z - reach) - this.field.sample(x, z + reach);
    const ny = 2 * reach;
    const length = Math.hypot(nx, ny, nz);
    return { x: nx / length, y: ny / length, z: nz / length };
  }

  /**
   * Builds everything a viewer at this point needs, however long it takes. Used while the
   * loading screen is shown.
   * @param progress told how far it is, 0 to 1
   */
  async prepare(view: Vec3, progress?: (done: number) => void): Promise<void> {
    for (;;) {
      this.refresh(view, Infinity, this.now());
      if (this.disposed || this.stats().settled) {
        progress?.(1);
        return;
      }
      const finest = this.drawn.reduce((level, chunk) => Math.max(level, chunk.node.level), -1);
      progress?.((finest + 1) / (this.detail.maxLevel + 2));
      await new Promise<void>((resolve) => {
        this.onArrival = resolve;
      });
    }
  }

  /** Call for every drawn frame: brings in finished tiles and chooses what to draw. */
  update(view: Vec3): void {
    const started = this.now();
    const sinceLast = this.lastUpdate === null ? 0 : (started - this.lastUpdate) / 1000;
    this.lastUpdate = started;
    const allowed = Math.min(
      Math.max(Math.round(sinceLast * NEW_TILES_PER_SECOND), MIN_NEW_TILES_PER_FRAME),
      MAX_NEW_TILES_PER_FRAME,
    );
    this.refresh(view, allowed, started);
    this.slowestUpdateMs = Math.max(this.slowestUpdateMs, this.now() - started);
  }

  stats(): TerrainStats {
    const waiting = this.missing + this.finished.length;
    return {
      tiles: this.drawn.length,
      built: this.chunks.size,
      waiting,
      settled: waiting === 0 && this.beingBuilt.size === 0,
      builder: this.builder.kind,
      mostNewTilesInAFrame: this.mostNewTiles,
      slowestUpdateMs: Math.round(this.slowestUpdateMs * 10) / 10,
    };
  }

  /** Frees every tile, the material and its texture, and stops the builder. */
  dispose(): void {
    this.disposed = true;
    this.builder.dispose();
    for (const chunk of this.chunks.values()) {
      this.root.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
    }
    this.chunks.clear();
    this.drawn = [];
    this.finished.length = 0;
    this.beingBuilt.clear();
    this.material.dispose();
    this.detailTexture.dispose();
    this.onArrival?.();
    this.onArrival = null;
  }

  private refresh(view: Vec3, newTilesAllowed: number, time: number): void {
    if (this.disposed) {
      return;
    }

    let added = 0;
    while (this.finished.length > 0 && added < newTilesAllowed) {
      const next = this.finished.shift();
      if (next) {
        this.addChunk(next.node, next.data);
        added++;
      }
    }
    this.mostNewTiles = Math.max(this.mostNewTiles, Number.isFinite(newTilesAllowed) ? added : 0);

    const selection = selectChunks(
      { ...view, ground: this.field.heightAt(view.x, view.z) },
      this.detail,
      (node) => this.chunks.has(nodeKey(node)),
    );

    for (const chunk of this.drawn) {
      chunk.mesh.visible = false;
    }
    this.drawn = [];
    for (const node of selection.used) {
      const chunk = this.chunks.get(nodeKey(node));
      if (chunk) {
        chunk.lastUsed = time;
      }
    }
    for (const node of selection.draw) {
      const chunk = this.chunks.get(nodeKey(node));
      if (chunk) {
        chunk.mesh.visible = true;
        this.drawn.push(chunk);
      }
    }

    // Ask for what is missing, the most urgent first, a few at a time.
    const arrived = new Set(this.finished.map((entry) => nodeKey(entry.node)));
    this.missing = 0;
    for (const node of selection.missing) {
      const key = nodeKey(node);
      if (arrived.has(key)) {
        continue;
      }
      this.missing++;
      if (!this.beingBuilt.has(key) && this.beingBuilt.size < MAX_BEING_BUILT) {
        this.request(node, key);
      }
    }

    for (const [key, chunk] of this.chunks) {
      if (time - chunk.lastUsed > KEEP_UNUSED_SECONDS * 1000) {
        this.root.remove(chunk.mesh);
        chunk.mesh.geometry.dispose();
        this.chunks.delete(key);
      }
    }
  }

  private request(node: ChunkNode, key: string): void {
    const size = nodeSize(this.detail, node.level);
    this.beingBuilt.add(key);
    void this.builder
      .build({ x0: node.ix * size, z0: node.iz * size, size, cells: this.detail.cells })
      .then((data) => {
        if (this.disposed) {
          return;
        }
        this.beingBuilt.delete(key);
        this.finished.push({ node, data });
        const waiter = this.onArrival;
        this.onArrival = null;
        waiter?.();
      });
  }

  private addChunk(node: ChunkNode, data: ChunkData): void {
    const key = nodeKey(node);
    if (this.chunks.has(key)) {
      return;
    }
    const size = nodeSize(this.detail, node.level);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
    geometry.setIndex(new BufferAttribute(data.indices, 1));
    if (data.cover) {
      geometry.setAttribute('cover', new BufferAttribute(data.cover, 1));
    }
    // Known from the building; working it out again from every point would cost time.
    const skirt = (size / this.detail.cells) * 2 + 1;
    geometry.boundingBox = new Box3(
      new Vector3(0, data.minY - skirt, 0),
      new Vector3(size, data.maxY, size),
    );
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());

    const mesh = new Mesh(geometry, this.material);
    mesh.name = `terrain-${key}`;
    mesh.position.set(node.ix * size, 0, node.iz * size);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    // Hills shade the land behind them, far away too.
    mesh.castShadow = true;
    castsFarShadow(mesh);
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.root.add(mesh);
    this.chunks.set(key, { node, mesh, lastUsed: this.now() });
  }
}
