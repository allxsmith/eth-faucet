/** The Easter egg scenes, what each one says, and how long it plays. */
export const SCENES = [
  {
    id: 'battle',
    title: 'Battle at the gold star.',
    caption: 'A pod of cosmic whales rolls and dives through the fire of a green alien fleet, and sees it off.',
    ms: 9000,
  },
  {
    id: 'earth',
    title: 'Earth.',
    caption: 'A cosmic whale swims past the pale blue dot. Something on the Moon glints in the sunlight. Tap the Moon to fly there.',
    ms: 10000,
  },
  {
    id: 'moon',
    title: 'The Moon.',
    caption: 'An ancient cosmic whale rests in the lunar dust. Far off lies the burnt-out wreck of an alien raider marked XRP, both left from a battle eons before people.',
    ms: 7000,
  },
  {
    id: 'home',
    title: 'Cetus Prime, the whales’ home world.',
    caption: 'Pods come and go from a starbase marked with the Ether diamond, high above an ocean world. Coral trees line the horizon, and a whale city glows under the waves.',
    ms: 8000,
  },
] as const;

export type SceneId = (typeof SCENES)[number]['id'];

/** The hidden stars in the hero's sky, and the scene each one opens. */
export const STARS = [
  { scene: 'battle', label: 'Zoom to the gold star' },
  { scene: 'earth', label: 'Zoom to the blue star' },
  { scene: 'home', label: 'Zoom to the teal star' },
] as const satisfies readonly { scene: SceneId; label: string }[];

/** Earth's scene goes on to the Moon when someone taps it. */
export const NEXT_SCENE: Partial<Record<SceneId, { scene: SceneId; label: string }>> = {
  earth: { scene: 'moon', label: 'Fly to the Moon' },
};

export function sceneInfo(id: SceneId) {
  return SCENES.find(scene => scene.id === id) ?? SCENES[0];
}

/** How long the warp jump takes, out to a scene and back home. */
export const WARP_MS = 1200;

/** With reduced motion, a quick fade in and out stands in for the warp. */
export const FADE_MS = 250;

/** How long the zoom from Earth to the Moon takes (see .space-trip-scene). */
export const HOP_MS = 900;

let trip: Promise<typeof import('../components/SpaceTrip')> | undefined;

/**
 * Loads the trip (the warp, the scenes and their CSS) once. It's its own
 * chunk, off the first page load, fetched when a star is pointed at, focused
 * or clicked. A failed load (a flaky network, or a deploy that replaced the
 * chunk) is not kept, so the next star tries again.
 */
export function loadTrip() {
  trip ??= import('../components/SpaceTrip').catch((error: unknown) => {
    trip = undefined;
    throw error;
  });
  return trip;
}
