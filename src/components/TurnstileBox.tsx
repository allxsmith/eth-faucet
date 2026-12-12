import { useEffect, useRef, useState } from 'react';

/** The bit of Cloudflare's Turnstile script the box uses. */
interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme: 'auto';
      appearance: 'interaction-only';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
      'before-interactive-callback': () => void;
      'after-interactive-callback': () => void;
    }
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;

/** Loads Cloudflare's Turnstile script once per page. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
    script.onerror = () => {
      loading = null;
      reject(new Error('turnstile'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

interface TurnstileBoxProps {
  siteKey: string;
  /** What the check is for; the worker checks it matches. Default 'claim'. */
  action?: 'claim' | 'signin';
  /** Called with a fresh token, or null when it expires or fails. */
  onToken: (token: string | null) => void;
  /** Change it to get a new check (a token works once). */
  resetKey: number;
  /**
   * Told true while Cloudflare checks out of sight, and false once it answers,
   * fails or asks the person something, so the page can show the whale in a
   * button rather than in a line that would push the page about.
   */
  onChecking?: (checking: boolean) => void;
}

/**
 * Cloudflare Turnstile's human check, run when the worker asks for it. It
 * works out of sight (appearance "interaction-only") and only shows when
 * Cloudflare needs the person to do something, like tick a box. Its token
 * goes with the claim or sign-in; the worker checks it with Cloudflare.
 */
export function TurnstileBox({ siteKey, action = 'claim', onToken, resetKey, onChecking }: TurnstileBoxProps) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const tokenHandler = useRef(onToken);
  // True only while Cloudflare shows something the person must answer.
  const [asking, setAsking] = useState(false);
  // True while Cloudflare works out of sight, so the page can say so.
  const [checking, setChecking] = useState(true);
  const checkingHandler = useRef(onChecking);
  useEffect(() => {
    checkingHandler.current = onChecking;
  }, [onChecking]);
  const quietlyChecking = checking && !asking;
  useEffect(() => {
    checkingHandler.current?.(quietlyChecking);
  }, [quietlyChecking]);
  useEffect(() => () => checkingHandler.current?.(false), []);
  useEffect(() => {
    tokenHandler.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile().then(
      api => {
        if (cancelled || !box.current) return;
        widget.current = api.render(box.current, {
          sitekey: siteKey,
          action,
          theme: 'auto',
          appearance: 'interaction-only',
          callback: token => {
            setChecking(false);
            tokenHandler.current(token);
          },
          'expired-callback': () => {
            // Cloudflare fetches a fresh token by itself.
            setChecking(true);
            tokenHandler.current(null);
          },
          'error-callback': () => {
            setChecking(false);
            tokenHandler.current(null);
          },
          'before-interactive-callback': () => setAsking(true),
          'after-interactive-callback': () => setAsking(false),
        });
      },
      () => {
        setChecking(false);
        tokenHandler.current(null);
      }
    );
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (resetKey > 0 && widget.current && window.turnstile) {
      window.turnstile.reset(widget.current);
      setChecking(true);
      tokenHandler.current(null);
    }
  }, [resetKey]);

  // The box stays in the page (Cloudflare needs it) but takes no room until
  // there's something to answer.
  return <div ref={box} className={asking ? 'mb-3' : undefined} role="group" aria-label="Human check" />;
}
