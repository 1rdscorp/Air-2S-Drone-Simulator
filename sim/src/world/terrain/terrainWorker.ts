/// <reference lib="webworker" />
import { buildChunkData } from './chunkData';
import type { WorkerOrder, WorkerReply } from './chunkBuilder';
import { createHeightField, type HeightField } from './heightField';

/**
 * The background worker that builds tiles of land. It is told the shape of the landscape
 * once, then gets one order per tile and hands the finished arrays back without copying.
 */
let field: HeightField | null = null;

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<WorkerOrder>): void => {
  const order = event.data;
  if (order.type === 'shape') {
    field = createHeightField(order.shape);
    return;
  }
  if (!field) {
    throw new Error('The terrain worker was asked for a tile before it was told the shape');
  }
  const data = buildChunkData(field, order.request);
  const reply: WorkerReply = { id: order.id, data };
  const handedOver = [data.positions.buffer, data.normals.buffer, data.indices.buffer];
  if (data.cover) {
    handedOver.push(data.cover.buffer);
  }
  scope.postMessage(reply, handedOver);
};
