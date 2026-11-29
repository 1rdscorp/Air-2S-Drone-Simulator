import { buildChunkData, type ChunkData, type ChunkRequest } from './chunkData';
import { createHeightField, type TerrainShape } from './heightField';

/** Something that builds tiles of land. Building takes time, so it answers later. */
export interface ChunkBuilder {
  /** 'worker': built in the background. 'inline': built by the caller's own thread. */
  readonly kind: 'worker' | 'inline';
  build(request: ChunkRequest): Promise<ChunkData>;
  /** Stops all work. Tiles that were being built never arrive. */
  dispose(): void;
}

/** Builds tiles on the caller's own thread. For tests, and for browsers without workers. */
export class InlineChunkBuilder implements ChunkBuilder {
  readonly kind = 'inline';
  private readonly field;

  constructor(shape: TerrainShape) {
    this.field = createHeightField(shape);
  }

  build(request: ChunkRequest): Promise<ChunkData> {
    return Promise.resolve(buildChunkData(this.field, request));
  }

  dispose(): void {
    // Nothing is running.
  }
}

/** What is sent to a worker. */
export type WorkerOrder =
  { type: 'shape'; shape: TerrainShape } | { type: 'build'; id: number; request: ChunkRequest };

/** What a worker sends back. */
export interface WorkerReply {
  id: number;
  data: ChunkData;
}

/** The part of a web worker that is used here. Tests put a stand-in in its place. */
export interface WorkerLike {
  postMessage(message: WorkerOrder): void;
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  terminate(): void;
}

/**
 * Builds tiles in background workers, so that making new land never holds up the flight.
 * Each order goes to the worker with the least to do.
 */
export class WorkerChunkBuilder implements ChunkBuilder {
  readonly kind = 'worker';
  private readonly workers: { worker: WorkerLike; busy: number }[];
  private readonly waiting = new Map<number, (data: ChunkData) => void>();
  private nextId = 1;

  constructor(shape: TerrainShape, makeWorker: () => WorkerLike, count: number) {
    this.workers = Array.from({ length: Math.max(1, count) }, () => {
      const entry = { worker: makeWorker(), busy: 0 };
      entry.worker.onmessage = (event) => {
        entry.busy--;
        const resolve = this.waiting.get(event.data.id);
        this.waiting.delete(event.data.id);
        resolve?.(event.data.data);
      };
      entry.worker.postMessage({ type: 'shape', shape });
      return entry;
    });
  }

  build(request: ChunkRequest): Promise<ChunkData> {
    const target = this.workers.reduce((least, entry) => (entry.busy < least.busy ? entry : least));
    const id = this.nextId++;
    target.busy++;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      target.worker.postMessage({ type: 'build', id, request });
    });
  }

  dispose(): void {
    for (const { worker } of this.workers) {
      worker.onmessage = null;
      worker.terminate();
    }
    this.waiting.clear();
  }
}
