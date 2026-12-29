import { describe, expect, it } from 'vitest';
import { loadMissions } from '../../scripts/loadMissions';
import { PLACES, placeOf, placeStatuses, type PlaceState } from '../../src/core/city';
import type { Mission } from '../../src/core/schema';

const { missions } = loadMissions();
const fruit = missions.slice(0, 3);
const atLibrary = (mission: Mission, id: string): Mission => ({ ...mission, id, location: 'library' });
/** Three missions in the fruit shop, then two in the library. */
const city = [...fruit, atLibrary(fruit[0]!, 'library-01'), atLibrary(fruit[1]!, 'library-02')];

function states(completedCount: number, list = city): Record<string, PlaceState> {
  const completed = list.map((_, i) => i < completedCount);
  const unlocked = list.map((_, i) => i === 0 || completed[i - 1]!);
  return Object.fromEntries(placeStatuses(list, unlocked, completed).map(({ place, state }) => [place.id, state]));
}

describe('city places', () => {
  it('every mission of the content has a place in the city', () => {
    expect(missions.every((mission) => placeOf(mission))).toBe(true);
    expect(new Set(PLACES.map((place) => place.id)).size).toBe(PLACES.length);
  });

  it('the place of the first mission comes first, and places without missions are coming soon', () => {
    expect(states(0)).toMatchObject({ fruit_shop: 'next', library: 'locked', bakery: 'soon', park: 'soon', bus_station: 'soon' });
  });

  it('moves on to the next place when every mission of a place is done', () => {
    expect(states(2)).toMatchObject({ fruit_shop: 'next', library: 'locked' });
    expect(states(3)).toMatchObject({ fruit_shop: 'done', library: 'next' });
    expect(states(5)).toMatchObject({ fruit_shop: 'done', library: 'done' });
  });

  it('a place played out of order stays open to play again', () => {
    // The library's missions come between those of the fruit shop.
    const mixed = [fruit[0]!, atLibrary(fruit[1]!, 'library-01'), fruit[2]!];
    expect(states(2, mixed)).toMatchObject({ fruit_shop: 'next', library: 'done' });
    expect(states(1, mixed)).toMatchObject({ fruit_shop: 'open', library: 'next' });
  });

  it('keeps the indexes of each place in playing order', () => {
    const statuses = placeStatuses(city, city.map(() => true), city.map(() => false));
    expect(statuses.find((s) => s.place.id === 'fruit_shop')!.missions).toEqual([0, 1, 2]);
    expect(statuses.find((s) => s.place.id === 'library')!.missions).toEqual([3, 4]);
  });
});
