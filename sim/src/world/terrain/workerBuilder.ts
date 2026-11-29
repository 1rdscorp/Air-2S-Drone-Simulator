import {
  type ChunkBuilder,
  InlineChunkBuilder,
  WorkerChunkBuilder,
  type WorkerLike,
} from './chunkBuilder';
import type { TerrainShape } from './heightField';

/** Background workers used for building land. Two keep up with the fastest flight. */
const WORKERS = 2;

/**
 * The builder for this browser: background workers where there are any, and otherwise
 * the page's own thread.
 */
export function createChunkBuilder(shape: TerrainShape): ChunkBuilder {
  if (typeof Worker === 'undefined') {
    return new InlineChunkBuilder(shape);
  }
  try {
    const makeWorker = (): WorkerLike =>
      new Worker(new URL('./terrainWorker.ts', import.meta.url), {
        type: 'module',
        name: 'terrain',
      }) as unknown as WorkerLike;
    return new WorkerChunkBuilder(shape, makeWorker, WORKERS);
  } catch {
    return new InlineChunkBuilder(shape);
  }
}
