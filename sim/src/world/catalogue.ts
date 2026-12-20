import type { EnvId, EnvironmentInfo } from './environment';
import { TestField } from './testField';

/**
 * Every place the simulator knows about, in the order the pilot sees them. One without
 * `create` would be planned and listed, but not built yet; all six are built.
 *
 * Only the test field is part of the code a visit begins with: it is small, and it is
 * the place to fall back on. Every other place is fetched when it is first flown in.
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
    create: () => import('./hills').then((place) => new place.Hills()),
  },
  {
    id: 'mountains',
    name: 'Mountains',
    summary: 'High peaks with snow, conifer woods, a lake in the valley.',
    create: () => import('./mountains').then((place) => new place.Mountains()),
  },
  {
    id: 'ocean',
    name: 'Ocean',
    summary: 'Open sea with islands, a lighthouse, a ship at anchor and buoys.',
    create: () => import('./ocean').then((place) => new place.Ocean()),
  },
  {
    id: 'beach',
    name: 'Beach',
    summary: 'A long shore of sand with surf, dunes, palms, a pier and a lifeguard tower.',
    create: () => import('./beach').then((place) => new place.Beach()),
  },
  {
    id: 'city',
    name: 'City',
    summary: 'Streets, towers, a park, a river with bridges and a landmark tower to land on.',
    create: () => import('./city').then((place) => new place.City()),
  },
];

export function environmentInfo(id: EnvId): EnvironmentInfo {
  const info = ENVIRONMENTS.find((entry) => entry.id === id);
  if (!info) {
    throw new Error(`Unknown environment "${id}"`);
  }
  return info;
}
