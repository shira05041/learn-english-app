import type { Mission } from './schema';

/**
 * The places of the city map. A mission names its place in `location`.
 * Positions are in scene units on the ground; x points right and z towards the viewer.
 */
export interface Place {
  id: string;
  name_he: string;
  x: number;
  z: number;
  /** Height of the top of the building, where its pin stands. */
  top: number;
}

export const PLACES: readonly Place[] = [
  { id: 'fruit_shop', name_he: 'חנות הפירות', x: -11, z: -11, top: 8 },
  { id: 'library', name_he: 'הספרייה', x: 11, z: -11, top: 9.6 },
  { id: 'bus_station', name_he: 'תחנת האוטובוס', x: 11, z: 6, top: 5 },
  { id: 'bakery', name_he: 'המאפייה', x: -15, z: 8, top: 8.4 },
  { id: 'park', name_he: 'הגן הציבורי', x: -7.5, z: 15, top: 2.6 },
];

/**
 * done: every mission in it is completed. next: it holds the first mission not completed yet.
 * open: it can be played again. locked: its first mission is not open yet. soon: no missions yet.
 */
export type PlaceState = 'done' | 'next' | 'open' | 'locked' | 'soon';

export interface PlaceStatus {
  place: Place;
  state: PlaceState;
  /** Indexes into the missions array, in playing order. */
  missions: number[];
}

/** `missions` in playing order; `unlocked[i]` and `completed[i]` describe missions[i]. */
export function placeStatuses(missions: readonly Mission[], unlocked: readonly boolean[], completed: readonly boolean[]): PlaceStatus[] {
  const next = completed.indexOf(false);
  return PLACES.map((place) => {
    const indexes = missions.flatMap((mission, i) => (mission.location === place.id ? [i] : []));
    let state: PlaceState;
    if (indexes.length === 0) state = 'soon';
    else if (indexes.includes(next)) state = 'next';
    else if (indexes.every((i) => completed[i])) state = 'done';
    else if (indexes.some((i) => unlocked[i])) state = 'open';
    else state = 'locked';
    return { place, state, missions: indexes };
  });
}

/** The place a mission happens in, or undefined for a location the city does not have. */
export function placeOf(mission: Mission): Place | undefined {
  return PLACES.find((place) => place.id === mission.location);
}
