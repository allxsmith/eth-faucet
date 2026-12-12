export type RecipientCheck =
  | { valid: true; kind: 'address' | 'ens' }
  | { valid: false; reason: string };

const HEX_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const ENS_NAME = /^(?:[a-z0-9-]+\.)+eth$/i;

/**
 * A first, client-side check of what someone typed in the claim box.
 *
 * It only checks the shape. The faucet server does the real checks (EIP-55
 * checksum, ENS resolution, contract addresses, balance limits).
 */
export function checkRecipient(raw: string): RecipientCheck {
  const value = raw.trim();
  if (!value) {
    return { valid: false, reason: 'Enter a Sepolia address or an ENS name.' };
  }
  if (HEX_ADDRESS.test(value)) return { valid: true, kind: 'address' };
  if (ENS_NAME.test(value)) return { valid: true, kind: 'ens' };
  if (value.toLowerCase().startsWith('0x')) {
    return {
      valid: false,
      reason: 'An address is 0x followed by 40 hex characters.',
    };
  }
  return {
    valid: false,
    reason: 'That is not an address, or an ENS name ending in .eth.',
  };
}

/** 0x1234…abcd, for tables and messages. */
export function shortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
