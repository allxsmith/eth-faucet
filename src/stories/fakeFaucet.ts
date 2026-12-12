/**
 * Fake faucet backends for stories. Nothing here touches the network, a
 * wallet or the worker, so every story runs offline with no secrets.
 */
import { errorFor, type ClaimResult, type FaucetClient, type Provider } from '../api/faucet';
import { createElement, useMemo, type ComponentType } from 'react';
import { SITE } from '../config';

/** A made-up but well-formed transaction hash. */
export const STORY_TX = `0x${'5e'.repeat(32)}`;

/** A made-up recipient that passes the claim card's address check. */
export const STORY_ADDRESS = '0x5eE7dF0000000000000000000000000000c0ffee';

/** A fixed "next claim" time for cooldown stories: 12 Dec 2026, 18:00 UTC. */
export const STORY_NEXT_CLAIM_AT = Date.UTC(2026, 11, 12, 18) / 1000;

/** What the fake server does when someone presses the claim button. */
export type ClaimOutcome =
  | 'success'
  | 'pending'
  | 'cooldown'
  | 'daily_cap'
  | 'payout_failed'
  | 'payout_unconfirmed'
  | 'ens_daily_cap'
  | 'bad_recipient'
  | 'not_signed_in';

/** What the fake server does for an ENS sign-in. */
export type EnsOutcome =
  | 'success'
  | 'pending'
  | 'not_second_level_eth'
  | 'ens_not_registered'
  | 'ens_not_owner'
  | 'bad_signature'
  | 'no_wallet'
  | 'ens_unavailable'
  | 'ens_daily_cap'
  | 'ens_busy'
  | 'rate_limited';

export interface FakeFaucetOptions {
  /** Sign-in methods the server offers. Defaults to all three. */
  providers?: Provider[];
  /** Start with a claim session open for this provider. */
  signedIn?: Provider | null;
  claim?: ClaimOutcome;
  ens?: EnsOutcome;
  /** Never answer the status call, to show the card before it loads. */
  statusPending?: boolean;
  /** Show the "Demo mode" tag, as the page does with no backend. */
  isDemo?: boolean;
  /** How long a claim or sign-in takes, in milliseconds. */
  delayMs?: number;
}

const never = <T>() => new Promise<T>(() => {});
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** A FaucetClient that answers like the worker would, from fixed outcomes. */
export function fakeFaucet({
  providers = ['github', 'x', 'ens'],
  signedIn: initial = null,
  claim = 'success',
  ens = 'success',
  statusPending = false,
  isDemo = false,
  delayMs = 300,
}: FakeFaucetOptions = {}): FaucetClient {
  let signedIn: Provider | null = initial;
  return {
    isDemo,
    status: () =>
      statusPending
        ? never()
        : Promise.resolve({ providers, signedIn: signedIn ? { provider: signedIn } : null }),
    // GitHub and X leave the page in real life; here the sign-in just works.
    startSignIn: async provider => {
      signedIn = provider;
    },
    signInWithEns: async name => {
      if (ens === 'pending') return never();
      await wait(delayMs);
      if (!/^[^.\s]+\.eth$/i.test(name.trim())) throw errorFor('not_second_level_eth');
      if (ens !== 'success') throw errorFor(ens);
      signedIn = 'ens';
    },
    signOut: async () => {
      signedIn = null;
    },
    claim: async (): Promise<ClaimResult> => {
      if (claim === 'pending') return never();
      await wait(delayMs);
      if (!signedIn || claim === 'not_signed_in') throw errorFor('not_signed_in');
      if (claim === 'cooldown') throw errorFor('cooldown', { nextClaimAt: STORY_NEXT_CLAIM_AT });
      if (claim !== 'success') throw errorFor(claim);
      // The worker clears the claim session after a payout.
      signedIn = null;
      return { txHash: STORY_TX, amountEth: SITE.dropEth };
    },
  };
}

const AUTH_PARAMS = ['auth', 'provider', 'next'];

function setAuthParams(params: Record<string, string> | null) {
  const url = new URL(window.location.href);
  for (const key of AUTH_PARAMS) url.searchParams.delete(key);
  for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
  window.history.replaceState(null, '', url.toString());
}

/**
 * Puts a sign-in result on the page's address (?auth=…), as the worker does
 * when GitHub or X sends someone back. The claim card reads it once when it
 * mounts and then clears it, so the decorator puts it back on every render
 * (a remount, or a theme switch, shows it again). beforeEach takes it off
 * when the story is left, so the next story starts clean.
 */
export function returnedFromSignIn(params: Record<string, string>) {
  return {
    decorators: [
      (Story: ComponentType) => {
        setAuthParams(params);
        return createElement(Story);
      },
    ],
    beforeEach: () => () => setAuthParams(null),
  };
}

/**
 * One fake client per mounted story, so a sign-in in one story (or one run
 * of a play function) never leaks into the next. A new client is made when
 * the options change, so the Controls panel's faucet settings take effect.
 */
export function useFakeFaucet(options: FakeFaucetOptions = {}): FaucetClient {
  // Keyed on the options' content, not the object, which is new each render.
  const key = JSON.stringify(options);
  return useMemo(() => fakeFaucet(JSON.parse(key) as FakeFaucetOptions), [key]);
}
