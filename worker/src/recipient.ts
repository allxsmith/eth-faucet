const HEX_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const ENS_NAME = /^(?:[a-z0-9-]+\.)+eth$/i;

/** Same shape check as the page's, done again on the server. */
export function looksLikeRecipient(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length <= 255 && (HEX_ADDRESS.test(trimmed) || ENS_NAME.test(trimmed));
}
