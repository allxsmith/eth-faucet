import {
  createPublicClient,
  getAddress,
  http,
  isAddressEqual,
  labelhash,
  namehash,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { mainnet } from 'viem/chains';
import { normalize } from 'viem/ens';
import type { Env } from './env';

/**
 * Mainnet ENS contracts, from https://docs.ens.domains/ens-deployments.
 *
 * ENSv2 is live: migrated and new .eth names are owned in the v2 ETH
 * Registry. Names not migrated yet show there as RESERVED with no owner, and
 * their owner is still in the v1 .eth registrar (or the v1 Name Wrapper when
 * the name is wrapped).
 */
export const ENS_V2_ETH_REGISTRY: Address = '0xf60aba43e1f7f3dab1186ff03b561401c9df85e2';
export const ENS_V1_BASE_REGISTRAR: Address = '0x57f1887a8BF19b14fC0dF6Fd9B2acc9Af147eA85';
export const ENS_V1_NAME_WRAPPER: Address = '0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401';

/**
 * The name, normalized, if it is a second-level .eth name like "whale.eth".
 * Subnames such as "pod.whale.eth" are refused: anyone who owns a name can
 * make subnames for free.
 */
export function secondLevelEthName(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 255) return null;
  let name: string;
  try {
    name = normalize(raw.trim());
  } catch {
    return null;
  }
  const labels = name.split('.');
  if (labels.length !== 2 || labels[1] !== 'eth' || !labels[0]) return null;
  return name;
}

/**
 * A Sign-In with Ethereum (EIP-4361) message, so wallets show it clearly.
 * Signing it costs nothing and sends no transaction.
 */
export function ensSignInMessage(input: {
  siteUrl: string;
  address: Address;
  name: string;
  nonce: string;
  issuedAt: number;
  expiresAt: number;
}): string {
  const url = new URL(input.siteUrl);
  return [
    `${url.host} wants you to sign in with your Ethereum account:`,
    input.address,
    '',
    `Prove you own ${input.name} to claim from the Cosmic Whale Faucet. Signing is free and sends no transaction.`,
    '',
    `URI: ${url.origin}`,
    'Version: 1',
    'Chain ID: 1',
    `Nonce: ${input.nonce}`,
    `Issued At: ${new Date(input.issuedAt * 1000).toISOString()}`,
    `Expiration Time: ${new Date(input.expiresAt * 1000).toISOString()}`,
  ].join('\n');
}

/** Reads ENS on mainnet. Swapped for a fake in tests. */
export interface EnsVerifier {
  /** The address that owns a second-level .eth name now, or null if nobody does. */
  ownerOf(name: string): Promise<Address | null>;
  /** True if `signature` over `message` is from `address` (also smart-contract wallets). */
  verifySignature(address: Address, message: string, signature: Hex): Promise<boolean>;
}

/** Contract reads the verifier needs; a viem public client fits. */
export interface EnsReader {
  readContract(args: {
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args: readonly unknown[];
  }): Promise<unknown>;
}

const findOwnerAbi = [
  {
    type: 'function',
    name: 'findOwner',
    stateMutability: 'view',
    inputs: [{ name: 'label', type: 'string' }],
    outputs: [{ type: 'address' }],
  },
] as const;

const ownerOfAbi = [
  {
    type: 'function',
    name: 'ownerOf',
    stateMutability: 'view',
    inputs: [{ name: 'id', type: 'uint256' }],
    outputs: [{ type: 'address' }],
  },
] as const;

function realAddress(value: unknown): Address | null {
  if (typeof value !== 'string') return null;
  try {
    const address = getAddress(value);
    return isAddressEqual(address, zeroAddress) ? null : address;
  } catch {
    return null;
  }
}

/**
 * Current owner of a second-level .eth name across ENSv2 and v1.
 * Expired names have no owner in either.
 */
export async function findEthNameOwner(reader: EnsReader, name: string): Promise<Address | null> {
  const label = name.slice(0, -'.eth'.length);

  // ENSv2: returns the zero address when the name is expired, unregistered or
  // still reserved for a v1 owner who hasn't migrated.
  const v2 = realAddress(
    await reader.readContract({
      address: ENS_V2_ETH_REGISTRY,
      abi: findOwnerAbi,
      functionName: 'findOwner',
      args: [label],
    })
  );
  if (v2) return v2;

  // v1: ownerOf reverts when the name is expired or was never registered.
  // A name already migrated to v2 points at the migration graveyard here,
  // which will never match a signer.
  let v1: Address | null;
  try {
    v1 = realAddress(
      await reader.readContract({
        address: ENS_V1_BASE_REGISTRAR,
        abi: ownerOfAbi,
        functionName: 'ownerOf',
        args: [BigInt(labelhash(label))],
      })
    );
  } catch {
    return null;
  }
  if (!v1 || !isAddressEqual(v1, ENS_V1_NAME_WRAPPER)) return v1;

  // Wrapped in the v1 Name Wrapper: the real owner holds its ERC-1155 token.
  return realAddress(
    await reader.readContract({
      address: ENS_V1_NAME_WRAPPER,
      abi: ownerOfAbi,
      functionName: 'ownerOf',
      args: [BigInt(namehash(name))],
    })
  );
}

/** How long one mainnet read for ENS sign-in may take. */
const ENS_READ_TIMEOUT_MS = 5_000;

export function createViemEnsVerifier(env: Env): EnsVerifier {
  // CCIP-Read off, so a contract wallet's signature check can't make the
  // worker fetch a URL of its choosing, and each read is bounded by a timeout
  // and one retry, as for recipient names.
  const client = createPublicClient({
    chain: mainnet,
    ccipRead: false,
    transport: http(env.MAINNET_RPC_URL, { timeout: ENS_READ_TIMEOUT_MS, retryCount: 1 }),
  });
  return {
    ownerOf: name => findEthNameOwner(client as unknown as EnsReader, name),
    verifySignature: (address, message, signature) =>
      client.verifyMessage({ address, message, signature }),
  };
}
