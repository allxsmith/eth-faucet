import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env';
import { rpcHeaders } from '../src/rpc';

const base = {} as Env;

describe('rpcHeaders', () => {
  it('sends nothing when the service token is not set', () => {
    expect(rpcHeaders(base)).toEqual({});
  });

  it('sends nothing when only half the token is set', () => {
    expect(rpcHeaders({ ...base, RPC_ACCESS_CLIENT_ID: 'id.access' })).toEqual({});
  });

  it('sends both Access headers when the token is set', () => {
    expect(
      rpcHeaders({ ...base, RPC_ACCESS_CLIENT_ID: 'id.access', RPC_ACCESS_CLIENT_SECRET: 's3cret' })
    ).toEqual({ 'CF-Access-Client-Id': 'id.access', 'CF-Access-Client-Secret': 's3cret' });
  });
});
