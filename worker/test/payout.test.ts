import { BaseError, getAddress, HttpRequestError, keccak256, RpcRequestError, TimeoutError, type Hex } from 'viem';
import { generatePrivateKey } from 'viem/accounts';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import {
  checkPayoutCost,
  createViemPayout,
  PayoutLimitError,
  payoutLimits,
  readBroadcastError,
  sendSafely,
  type Broadcaster,
} from '../src/payout';

const TO = '0x1234567890abcdef1234567890ABCDEF12345678' as const;
const SIGNED: Hex = '0x02f86c0180843b9aca00';
const HASH = keccak256(SIGNED);
const RPC_URL = 'https://rpc.example';

function refused(message: string) {
  // viem wraps the node's JSON-RPC error in its own errors; the answer is the cause.
  return new BaseError('Transaction failed.', {
    cause: new RpcRequestError({ body: { method: 'eth_sendRawTransaction' }, error: { code: -32000, message }, url: RPC_URL }),
  });
}
const timeout = () => new TimeoutError({ body: { method: 'eth_sendRawTransaction' }, url: RPC_URL });

/** A chain whose broadcasts answer in turn from `answers` (an Error throws). */
function chain(answers: (Error | 'ok')[], options: { known?: boolean | Error; signFails?: boolean } = {}) {
  const broadcasts: Hex[] = [];
  const fake: Broadcaster & { broadcasts: Hex[] } = {
    broadcasts,
    sign: vi.fn(async () => {
      if (options.signFails) throw new HttpRequestError({ status: 503, url: RPC_URL });
      return SIGNED;
    }),
    broadcast: vi.fn(async (signed: Hex) => {
      broadcasts.push(signed);
      const answer = answers.shift() ?? 'ok';
      if (answer !== 'ok') throw answer;
    }),
    isKnown: vi.fn(async () => {
      if (options.known instanceof Error) throw options.known;
      return options.known ?? false;
    }),
    resetNonce: vi.fn(),
  };
  return fake;
}

describe('readBroadcastError', () => {
  it('reads what the node said, and treats no clear answer as lost', () => {
    expect(readBroadcastError(refused('insufficient funds for gas * price + value'))).toBe('refused');
    expect(readBroadcastError(refused('transaction underpriced'))).toBe('refused');
    expect(readBroadcastError(refused('already known'))).toBe('has_it');
    expect(readBroadcastError(refused('nonce too low'))).toBe('nonce_used');
    expect(readBroadcastError(refused('internal error'))).toBe('lost');
    expect(readBroadcastError(timeout())).toBe('lost');
    expect(readBroadcastError(new HttpRequestError({ status: 504, url: RPC_URL }))).toBe('lost');
    expect(readBroadcastError(new HttpRequestError({ status: 403, url: RPC_URL }))).toBe('lost');
    expect(readBroadcastError(new Error('socket hang up'))).toBe('lost');
  });

  it('reads JSON-RPC errors that a provider sends with a 4xx status, and rate limits', () => {
    const http = (status: number, details: string) => new HttpRequestError({ status, details, url: RPC_URL });
    expect(readBroadcastError(http(400, '{"code":-32000,"message":"insufficient funds"}'))).toBe('refused');
    expect(readBroadcastError(http(400, '{"code":-32000,"message":"already known"}'))).toBe('has_it');
    expect(readBroadcastError(http(429, 'Too Many Requests'))).toBe('busy');
    const limited = new BaseError('Request failed.', {
      cause: new RpcRequestError({ body: {}, error: { code: -32005, message: 'daily request count exceeded' }, url: RPC_URL }),
    });
    expect(readBroadcastError(limited)).toBe('busy');
  });
});

describe('sendSafely', () => {
  it('returns the hash of the signed transaction when the broadcast works', async () => {
    const fake = chain(['ok']);
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'sent', hash: HASH });
    expect(fake.broadcasts).toEqual([SIGNED]);
  });

  it('is not sent when signing fails, and asks for a fresh nonce next time', async () => {
    const fake = chain([], { signFails: true });
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'not_sent' });
    expect(fake.broadcasts).toEqual([]);
    expect(fake.resetNonce).toHaveBeenCalled();
  });

  it('is not sent when the node refuses it', async () => {
    const fake = chain([refused('insufficient funds for gas * price + value')]);
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'not_sent' });
    expect(fake.broadcasts).toHaveLength(1);
    expect(fake.resetNonce).toHaveBeenCalled();
  });

  it('is not sent when another send took the nonce first', async () => {
    const fake = chain([refused('nonce too low')], { known: false });
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'not_sent' });
    expect(fake.isKnown).toHaveBeenCalledWith(HASH);
    expect(fake.resetNonce).toHaveBeenCalled();
  });

  it('is not sent when the provider turns the first broadcast away', async () => {
    const fake = chain([new HttpRequestError({ status: 429, url: RPC_URL })]);
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'not_sent' });
  });

  it('keeps the claim when "nonce too low" can\'t be checked', async () => {
    const fake = chain([refused('nonce too low')], { known: timeout() });
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'unknown' });
  });

  it('counts "already known" as sent', async () => {
    expect(await sendSafely(chain([refused('already known')]), TO, 1n)).toEqual({ status: 'sent', hash: HASH });
  });

  it('after a timeout, sends the same signed bytes again rather than a new transaction', async () => {
    const fake = chain([timeout(), 'ok']);
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'sent', hash: HASH });
    expect(fake.broadcasts).toEqual([SIGNED, SIGNED]);
    expect(fake.sign).toHaveBeenCalledTimes(1);
  });

  it('after a timeout, counts a transaction the node already has as sent', async () => {
    expect(await sendSafely(chain([timeout(), refused('already known')]), TO, 1n)).toEqual({
      status: 'sent',
      hash: HASH,
    });
    // Mined already: the resend says "nonce too low", and the lookup finds it.
    const mined = chain([timeout(), refused('nonce too low')], { known: true });
    expect(await sendSafely(mined, TO, 1n)).toEqual({ status: 'sent', hash: HASH });
    expect(mined.isKnown).toHaveBeenCalledWith(HASH);
  });

  it('is unknown, never not_sent, when nothing settles it', async () => {
    const lost = chain([timeout(), timeout()], { known: false });
    expect(await sendSafely(lost, TO, 1n)).toEqual({ status: 'unknown' });
    expect(lost.resetNonce).toHaveBeenCalled();
    const lookupFails = chain([timeout(), timeout()], { known: timeout() });
    expect(await sendSafely(lookupFails, TO, 1n)).toEqual({ status: 'unknown' });
    // After a lost answer, "nonce too low" may mean the first try was mined.
    const maybeMined = chain([timeout(), refused('nonce too low')], { known: false });
    expect(await sendSafely(maybeMined, TO, 1n)).toEqual({ status: 'unknown' });
    // After a lost answer, even a refusal or a rate limit can't rule out the first copy.
    const refusedAfter = chain([timeout(), refused('insufficient funds')], { known: false });
    expect(await sendSafely(refusedAfter, TO, 1n)).toEqual({ status: 'unknown' });
    const busyAfter = chain([timeout(), new HttpRequestError({ status: 429, url: RPC_URL })], { known: false });
    expect(await sendSafely(busyAfter, TO, 1n)).toEqual({ status: 'unknown' });
  });
});

describe('recipients', () => {
  it("never looks a name up on Sepolia's ENS, which anyone can register in", async () => {
    // No mainnet RPC: names don't resolve, and the Sepolia RPC (unreachable here) is never asked.
    const payout = createViemPayout({
      FAUCET_PRIVATE_KEY: generatePrivateKey(),
      SEPOLIA_RPC_URL: 'https://sepolia.invalid',
    } as Env);
    expect(await payout.resolve('whale.eth')).toBeNull();
    expect(await payout.resolve(TO.toLowerCase())).toBe(getAddress(TO));
    // And no mainnet balance to read.
    expect(await payout.mainnetBalanceWei(getAddress(TO))).toBeNull();
  });
});

describe('payout cost ceilings', () => {
  const gwei = 1_000_000_000n;

  it('defaults to 60,000 gas and 50 gwei, and reads the settings', () => {
    expect(payoutLimits({})).toEqual({ gas: 60_000n, maxFeePerGas: 50n * gwei });
    expect(payoutLimits({ MAX_PAYOUT_GAS: '30000', MAX_FEE_GWEI: '20' })).toEqual({
      gas: 30_000n,
      maxFeePerGas: 20n * gwei,
    });
    // Nonsense falls back to the defaults; a limit under a plain transfer can't work.
    expect(payoutLimits({ MAX_PAYOUT_GAS: '10', MAX_FEE_GWEI: 'lots' })).toEqual({
      gas: 60_000n,
      maxFeePerGas: 50n * gwei,
    });
  });

  it('refuses a payout above either ceiling', () => {
    const limits = { gas: 60_000n, maxFeePerGas: 50n * gwei };
    expect(() => checkPayoutCost({ gas: 21_000n, maxFeePerGas: 2n * gwei }, limits)).not.toThrow();
    expect(() => checkPayoutCost({ gas: 60_001n, maxFeePerGas: 2n * gwei }, limits)).toThrow(PayoutLimitError);
    expect(() => checkPayoutCost({ gas: 21_000n, maxFeePerGas: 51n * gwei }, limits)).toThrow(/fees_too_high/);
    expect(() => checkPayoutCost({ gas: 21_000n, gasPrice: 51n * gwei }, limits)).toThrow(/fees_too_high/);
    expect(() => checkPayoutCost({ maxFeePerGas: gwei }, limits)).toThrow(/gas_too_high/);
  });

  it('reports a refused payout as not sent, with the reason, and sends nothing', async () => {
    const fake = chain([]);
    fake.sign = vi.fn(async () => {
      throw new PayoutLimitError('gas_too_high');
    });
    expect(await sendSafely(fake, TO, 1n)).toEqual({ status: 'not_sent', reason: 'gas_too_high' });
    expect(fake.broadcasts).toEqual([]);
    expect(fake.resetNonce).toHaveBeenCalled();
  });
});
