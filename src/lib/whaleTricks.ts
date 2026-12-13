/** The tricks, in the order the whale does them, one per click. */
export const WHALE_TRICKS = [
  { id: 'spout', says: 'The whale spouts a shower of drops.' },
  { id: 'flip', says: 'The whale does a somersault.' },
  { id: 'breach', says: 'The whale breaches and splashes back down.' },
] as const;

export type WhaleTrick = (typeof WHALE_TRICKS)[number]['id'];

/** How long a trick runs, matching the animations in src/index.css. */
export const TRICK_MS = 1400;
