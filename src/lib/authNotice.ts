import { PROVIDER_LABELS, type Provider } from '../api/faucet';
import { SITE } from '../config';

export interface AuthNotice {
  color: 'success' | 'warning' | 'danger';
  text: string;
}

function label(provider: string | null): string {
  return provider && provider in PROVIDER_LABELS ? PROVIDER_LABELS[provider as Provider] : 'account';
}

/**
 * Turns the status the server puts on the page's address after a GitHub or X
 * sign-in (?auth=…&provider=…) into a message for the claim card.
 */
export function authNotice(search: string): AuthNotice | null {
  const params = new URLSearchParams(search);
  const auth = params.get('auth');
  const provider = params.get('provider');
  switch (auth) {
    case 'ok':
      return { color: 'success', text: `Verified with your ${label(provider)} account. Now enter where to send the ETH.` };
    case 'not-paid':
      return provider === 'x'
        ? { color: 'warning', text: 'That X account isn’t on X Premium, so it can’t claim.' }
        : { color: 'warning', text: 'That GitHub account isn’t on GitHub Pro, so it can’t claim.' };
    case 'human':
      return {
        color: 'warning',
        text: "The human check didn't pass, so X sign-in didn't start. Please complete the check and try again.",
      };
    case 'paused':
      return {
        color: 'warning',
        text: 'The faucet is paused for maintenance, so sign-ins and claims are off. Please check back soon.',
      };
    case 'network':
      return {
        color: 'warning',
        text: "Sign-in from VPNs, Tor and cloud servers isn't accepted. Please try again from your home or mobile connection.",
      };
    case 'too-new':
      return {
        color: 'warning',
        text: `That ${label(provider)} account is less than ${SITE.minAccountAgeDays} days old, so it can't claim yet.`,
      };
    case 'browser': {
      const next = Number(params.get('next'));
      const when = next ? ` It can claim again after ${new Date(next * 1000).toLocaleString()}.` : '';
      return { color: 'warning', text: `This browser already claimed in the last 24 hours.${when}` };
    }
    case 'cooldown': {
      const next = Number(params.get('next'));
      const when = next ? ` It can claim again after ${new Date(next * 1000).toLocaleString()}.` : '';
      return { color: 'warning', text: `That account already claimed in the last 24 hours.${when}` };
    }
    case 'email-cooldown': {
      const next = Number(params.get('next'));
      const when = next ? ` It can claim again after ${new Date(next * 1000).toLocaleString()}.` : '';
      return {
        color: 'warning',
        text: `An account with the same email already claimed in the last 24 hours, through GitHub or X.${when}`,
      };
    }
    case 'too-many-emails':
      return {
        color: 'warning',
        text: 'That GitHub account has too many verified emails for the once-a-day check. Please use another way to sign in.',
      };
    case 'error':
      return { color: 'danger', text: 'Sign-in didn’t finish. Please try again.' };
    case 'busy':
      return {
        color: 'warning',
        text: `${label(provider)} sign-in is busy right now. Please wait a few minutes and try again, or use another way to sign in.`,
      };
    case 'empty':
      return {
        color: 'warning',
        text: 'The faucet is out of Sepolia ETH right now, so sign-in is paused. Please check back soon.',
      };
    case 'limit':
      return {
        color: 'warning',
        text: `${label(provider)} sign-in has reached its limit for today. Please try again tomorrow, or use another way to sign in.`,
      };
    default:
      return null;
  }
}

/** Removes the sign-in status from the address bar so a reload doesn't show it again. */
export function clearAuthParams(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('auth')) return;
  for (const key of ['auth', 'provider', 'next']) url.searchParams.delete(key);
  window.history.replaceState(null, '', url.toString());
}
