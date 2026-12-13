/** The tricks, in the order the whale does them, one per click. Both are
 * gentle: a burst of ETH diamonds from the spout, and a flap of the tail. */
export const WHALE_TRICKS = [
  { id: 'spout', says: 'The whale spouts a burst of ETH diamonds and flicks its tail.' },
  { id: 'flap', says: 'The whale flaps its tail and sprinkles a few diamonds.' },
] as const;

export type WhaleTrick = (typeof WHALE_TRICKS)[number]['id'];

/** How long a trick runs, matching the animations in src/index.css. */
export const TRICK_MS = 1500;
