import { BaseError, HttpRequestError, keccak256, RpcRequestError, TimeoutError, type Hex } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { nodeRefused, sendSafely, type Broadcaster } from '../src/payout';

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

describe('nodeRefused', () => {
  it('is true only when the node answered with a refusal', () => {
    expect(nodeRefused(refused('insufficient funds for gas * price + value'))).toBe(true);
    expect(nodeRefused(refused('already known'))).toBe(false);
    expect(nodeRefused(refused('nonce too low'))).toBe(false);
    expect(nodeRefused(timeout())).toBe(false);
    expect(nodeRefused(new HttpRequestError({ status: 504, url: RPC_URL }))).toBe(false);
    expect(nodeRefused(new Error('socket hang up'))).toBe(false);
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
  });
});
