import { PROVIDER_LABELS, type Provider } from '../api/faucet';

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
    case 'cooldown': {
      const next = Number(params.get('next'));
      const when = next ? ` It can claim again after ${new Date(next * 1000).toLocaleString()}.` : '';
      return { color: 'warning', text: `That account already claimed in the last 24 hours.${when}` };
    }
    case 'x-refused':
      return {
        color: 'danger',
        text: 'X wouldn’t share that account’s subscription with the faucet, so it can’t check X Premium. Try GitHub Pro or a .eth name instead.',
      };
    case 'error':
      return { color: 'danger', text: 'Sign-in didn’t finish. Please try again.' };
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
