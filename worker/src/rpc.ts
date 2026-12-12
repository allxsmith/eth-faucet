import { http, type HttpTransport } from 'viem';
import type { Env } from './env';

/**
 * Headers that let the worker through a Cloudflare Access policy in front of
 * the RPC hostname, such as a Cloudflare Ethereum Gateway. Empty when the
 * service token isn't set, so a plain RPC URL (Alchemy, Infura) still works.
 */
export function rpcHeaders(env: Env): Record<string, string> {
  const id = env.RPC_ACCESS_CLIENT_ID;
  const secret = env.RPC_ACCESS_CLIENT_SECRET;
  if (!id || !secret) return {};
  return { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret };
}

/** A viem HTTP transport for `url` that sends the Access headers when set. */
export function rpcTransport(url: string | undefined, env: Env): HttpTransport {
  const headers = rpcHeaders(env);
  return Object.keys(headers).length ? http(url, { fetchOptions: { headers } }) : http(url);
}
