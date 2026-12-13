/** The three hidden stars and where each one goes. */
export const TRIPS = [
  {
    id: 'battle',
    starLabel: 'Zoom to the gold star',
    title: 'Battle at the gold star.',
    caption: 'A pod of cosmic whales sees off a fleet of alien warships.',
    ms: 7000,
  },
  {
    id: 'earth',
    starLabel: 'Zoom to the blue star',
    title: 'Earth.',
    caption: 'A cosmic whale swims past the pale blue dot.',
    ms: 5500,
  },
  {
    id: 'moon',
    starLabel: 'Zoom to the pale star',
    title: 'The Moon.',
    caption: 'An ancient cosmic whale rests in the lunar dust.',
    ms: 6500,
  },
] as const;

export type TripId = (typeof TRIPS)[number]['id'];

/** How long the zoom in and the zoom out each take (see .space-trip in CSS). */
export const ZOOM_MS = 800;

let scenes: Promise<typeof import('../components/SpaceScenes')> | undefined;

/** Loads the scene art once. It's its own chunk, off the first page load. */
export function loadScenes() {
  scenes ??= import('../components/SpaceScenes');
  return scenes;
}
