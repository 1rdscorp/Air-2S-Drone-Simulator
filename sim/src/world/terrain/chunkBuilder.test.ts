import { describe, expect, it } from 'vitest';
import {
  InlineChunkBuilder,
  WorkerChunkBuilder,
  type WorkerLike,
  type WorkerOrder,
  type WorkerReply,
} from './chunkBuilder';
import { buildChunkData, type ChunkData } from './chunkData';
import { createHeightField, type TerrainShape } from './heightField';

const SHAPE: TerrainShape = {
  seed: 9,
  baseHeight: 0,
  amplitude: 100,
  wavelength: 900,
  octaves: 5,
  gain: 0.5,
  lacunarity: 2,
  ridge: 0,
  flats: [],
};
const REQUEST = { x0: 64, z0: 128, size: 64, cells: 32 };

/** A stand-in for a web worker that answers when the test says so. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: WorkerReply }) => void) | null = null;
  readonly orders: WorkerOrder[] = [];
  terminated = false;

  postMessage(message: WorkerOrder): void {
    this.orders.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** The tiles this worker was asked for and has not answered yet. */
  get builds(): Extract<WorkerOrder, { type: 'build' }>[] {
    return this.orders.filter((order) => order.type === 'build');
  }

  answer(id: number, data: ChunkData): void {
    this.onmessage?.({ data: { id, data } });
  }
}

const someData = (marker: number): ChunkData => ({
  positions: new Float32Array([marker]),
  normals: new Float32Array(3),
  indices: new Uint16Array(3),
  minY: marker,
  maxY: marker,
});

describe('InlineChunkBuilder', () => {
  it('builds the tile itself, the same as the tile builder does', async () => {
    const builder = new InlineChunkBuilder(SHAPE);
    const data = await builder.build(REQUEST);
    const expected = buildChunkData(createHeightField(SHAPE), REQUEST);

    expect(builder.kind).toBe('inline');
    expect(data.positions).toEqual(expected.positions);
    expect(data.normals).toEqual(expected.normals);
    expect(data.indices).toEqual(expected.indices);
    expect(() => {
      builder.dispose();
    }).not.toThrow();
  });
});

describe('WorkerChunkBuilder', () => {
  function setup(count = 2) {
    const workers: FakeWorker[] = [];
    const builder = new WorkerChunkBuilder(
      SHAPE,
      () => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker;
      },
      count,
    );
    return { builder, workers };
  }

  it('tells every worker the shape of the land before anything else', () => {
    const { builder, workers } = setup(3);

    expect(builder.kind).toBe('worker');
    expect(workers).toHaveLength(3);
    for (const worker of workers) {
      expect(worker.orders).toEqual([{ type: 'shape', shape: SHAPE }]);
    }
  });

  it('starts at least one worker, whatever number is asked for', () => {
    expect(setup(0).workers).toHaveLength(1);
  });

  it('gives each order to the worker with the least to do', () => {
    const { builder, workers } = setup(2);

    void builder.build(REQUEST);
    void builder.build({ ...REQUEST, x0: 0 });
    void builder.build({ ...REQUEST, x0: 128 });
    void builder.build({ ...REQUEST, x0: 192 });

    expect(workers[0]?.builds).toHaveLength(2);
    expect(workers[1]?.builds).toHaveLength(2);

    // The second worker finishes one: the next order goes to it.
    const done = workers[1]?.builds[0];
    workers[1]?.answer(done?.id ?? -1, someData(1));
    void builder.build({ ...REQUEST, x0: 256 });
    expect(workers[1]?.builds).toHaveLength(3);
    expect(workers[0]?.builds).toHaveLength(2);
  });

  it('hands each finished tile to whoever asked for it, in whatever order they finish', async () => {
    const { builder, workers } = setup(1);
    const first = builder.build(REQUEST);
    const second = builder.build({ ...REQUEST, x0: 0 });
    const [orderA, orderB] = workers[0]?.builds ?? [];

    expect(orderA?.request).toEqual(REQUEST);
    workers[0]?.answer(orderB?.id ?? -1, someData(22));
    workers[0]?.answer(orderA?.id ?? -1, someData(11));

    expect((await first).minY).toBe(11);
    expect((await second).minY).toBe(22);
  });

  it('stops every worker when it is disposed of, and ignores what they still send', () => {
    const { builder, workers } = setup(2);
    let arrived = false;
    void builder.build(REQUEST).then(() => {
      arrived = true;
    });
    const order = workers[0]?.builds[0];

    builder.dispose();
    workers[0]?.answer(order?.id ?? -1, someData(1));

    expect(workers.every((worker) => worker.terminated)).toBe(true);
    expect(workers.every((worker) => worker.onmessage === null)).toBe(true);
    expect(arrived).toBe(false);
  });
});
