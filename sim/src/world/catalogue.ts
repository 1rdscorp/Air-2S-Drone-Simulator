import { Beach } from './beach';
import { City } from './city';
import type { EnvId, EnvironmentInfo } from './environment';
import { Hills } from './hills';
import { Mountains } from './mountains';
import { Ocean } from './ocean';
import { TestField } from './testField';

/**
 * Every place the simulator knows about, in the order the pilot sees them. One without
 * `create` would be planned and listed, but not built yet; all six are built.
 */
export const ENVIRONMENTS: readonly EnvironmentInfo[] = [
  {
    id: 'test',
    name: 'Test Field',
    summary: 'Flat ground with a landing pad and obstacles to fly round, between and onto.',
    create: () => new TestField(),
  },
  {
    id: 'hills',
    name: 'Hills',
    summary: 'Rolling grassland without end, different for every seed.',
    create: () => new Hills(),
  },
  {
    id: 'mountains',
    name: 'Mountains',
    summary: 'High peaks with snow, conifer woods, a lake in the valley.',
    create: () => new Mountains(),
  },
  {
    id: 'ocean',
    name: 'Ocean',
    summary: 'Open sea with islands, a lighthouse, a ship at anchor and buoys.',
    create: () => new Ocean(),
  },
  {
    id: 'beach',
    name: 'Beach',
    summary: 'A long shore of sand with surf, dunes, palms, a pier and a lifeguard tower.',
    create: () => new Beach(),
  },
  {
    id: 'city',
    name: 'City',
    summary: 'Streets, towers, a park, a river with bridges and a landmark tower to land on.',
    create: () => new City(),
  },
];

export function environmentInfo(id: EnvId): EnvironmentInfo {
  const info = ENVIRONMENTS.find((entry) => entry.id === id);
  if (!info) {
    throw new Error(`Unknown environment "${id}"`);
  }
  return info;
}
