import { labelhash, namehash, zeroAddress, type Address } from 'viem';
import { describe, expect, it } from 'vitest';
import {
  ENS_V1_BASE_REGISTRAR,
  ENS_V1_NAME_WRAPPER,
  ENS_V2_ETH_REGISTRY,
  ensSignInMessage,
  findEthNameOwner,
  secondLevelEthName,
  type EnsReader,
} from '../src/ens';

const ALICE = '0x1111111111111111111111111111111111111111' as Address;
const GRAVEYARD = '0x9999999999999999999999999999999999999999' as Address;

describe('secondLevelEthName', () => {
  it.each([
    ['whale.eth', 'whale.eth'],
    ['  Whale.ETH ', 'whale.eth'],
    ['pod.whale.eth', null],
    ['whale.xyz', null],
    ['eth', null],
    ['.eth', null],
    ['whale..eth', null],
    [42, null],
  ])('%j -> %j', (raw, expected) => {
    expect(secondLevelEthName(raw)).toBe(expected);
  });
});

describe('ensSignInMessage', () => {
  it('is a Sign-In with Ethereum message naming the site, wallet and ENS name', () => {
    const message = ensSignInMessage({
      siteUrl: 'https://faucet.example.com',
      address: ALICE,
      name: 'whale.eth',
      nonce: 'abc123',
      issuedAt: 0,
      expiresAt: 600,
    });
    expect(message.split('\n').slice(0, 2)).toEqual([
      'faucet.example.com wants you to sign in with your Ethereum account:',
      ALICE,
    ]);
    expect(message).toContain('Prove you own whale.eth');
    expect(message).toContain('Chain ID: 1');
    expect(message).toContain('Nonce: abc123');
    expect(message).toContain('Expiration Time: 1970-01-01T00:10:00.000Z');
  });
});

/** A fake chain: v2 owner, v1 registrar owner (throws when unset), wrapper owner. */
function reader(chain: { v2?: Address; v1?: Address; wrapped?: Address }): EnsReader & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async readContract({ address, functionName, args }) {
      calls.push(`${address}.${functionName}`);
      if (address === ENS_V2_ETH_REGISTRY) {
        expect(args).toEqual(['whale']);
        return chain.v2 ?? zeroAddress;
      }
      if (address === ENS_V1_BASE_REGISTRAR) {
        expect(args).toEqual([BigInt(labelhash('whale'))]);
        if (!chain.v1) throw new Error('execution reverted');
        return chain.v1;
      }
      expect(args).toEqual([BigInt(namehash('whale.eth'))]);
      return chain.wrapped ?? zeroAddress;
    },
  };
}

describe('findEthNameOwner', () => {
  it('uses the ENSv2 owner when there is one', async () => {
    const r = reader({ v2: ALICE });
    expect(await findEthNameOwner(r, 'whale.eth')).toBe(ALICE);
    expect(r.calls).toHaveLength(1);
  });

  it('falls back to the v1 registrar for names not migrated yet', async () => {
    expect(await findEthNameOwner(reader({ v1: ALICE }), 'whale.eth')).toBe(ALICE);
  });

  it('follows a v1 name into the Name Wrapper', async () => {
    expect(
      await findEthNameOwner(reader({ v1: ENS_V1_NAME_WRAPPER, wrapped: ALICE }), 'whale.eth')
    ).toBe(ALICE);
  });

  it('has no owner for expired or unregistered names', async () => {
    expect(await findEthNameOwner(reader({}), 'whale.eth')).toBeNull();
    expect(await findEthNameOwner(reader({ v1: ENS_V1_NAME_WRAPPER }), 'whale.eth')).toBeNull();
  });

  it('reports the graveyard, not the person, for a migrated name that expired in v2', async () => {
    expect(await findEthNameOwner(reader({ v1: GRAVEYARD }), 'whale.eth')).toBe(GRAVEYARD);
  });
});
