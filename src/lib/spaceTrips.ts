/** The Easter egg scenes, what each one says, and how long it plays. */
export const SCENES = [
  {
    id: 'battle',
    title: 'Battle at the gold star.',
    caption: 'A pod of cosmic whales sees off a fleet of alien warships.',
    ms: 7000,
  },
  {
    id: 'earth',
    title: 'Earth.',
    caption: 'A cosmic whale swims past the pale blue dot. Tap the Moon to fly there.',
    ms: 10000,
  },
  {
    id: 'moon',
    title: 'The Moon.',
    caption: 'An ancient cosmic whale rests in the lunar dust.',
    ms: 7000,
  },
  {
    id: 'home',
    title: 'Cetus Prime, the whales’ home world.',
    caption: 'Pods come and go from the space port above the coral spires.',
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

/** How long each zoom in and out takes (see .space-trip in src/index.css). */
export const ZOOM_MS = 800;

let scenes: Promise<typeof import('../components/SpaceScenes')> | undefined;

/** Loads the scene art once. It's its own chunk, off the first page load. */
export function loadScenes() {
  scenes ??= import('../components/SpaceScenes');
  return scenes;
}
