import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Button,
  Card,
  Field,
  Input,
  Notification,
  Paragraph,
  StatusRegion,
  Steps,
  Tag,
} from '@allxsmith/bestax-bulma';
import { errorFor, FaucetError, type ClaimResult, type FaucetClient, type FaucetStatus } from '../api/faucet';
import { SITE } from '../config';
import { checkRecipient } from '../lib/address';
import { authNotice, clearAuthParams, type AuthNotice } from '../lib/authNotice';
import { claimedUntil, markClaimed } from '../lib/claimedStamp';
import { arrivedAtClaim, keepInView } from '../lib/keepInView';
import { SignInPanel } from './SignInPanel';
import { TurnstileBox } from './TurnstileBox';
import { WhaleLoader } from './WhaleLoader';

const describe = (item: { id: string }) => item.id;

/** How long a claim marks this browser, as the worker's cookie does. */
const CLAIMED_SECONDS = 24 * 60 * 60;

interface ClaimCardProps {
  client: FaucetClient;
  onClaimed: (result: ClaimResult) => void;
}

const STEPS = [
  { label: 'Verify' },
  { label: 'Enter address' },
  { label: 'Claim' },
];

/** Section 3: the claim card. Sign-in, address or ENS input, claim button. */
export function ClaimCard({ client, onClaimed }: ClaimCardProps) {
  const [recipient, setRecipient] = useState('');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Goes up with every error shown, so the same message twice still scrolls.
  const [errorCount, setErrorCount] = useState(0);
  const [status, setStatus] = useState<FaucetStatus>({ providers: [], signedIn: null });
  const [humanToken, setHumanToken] = useState<string | null>(null);
  const [humanReset, setHumanReset] = useState(0);
  const [humanChecking, setHumanChecking] = useState(false);
  const [notice, setNotice] = useState<AuthNotice | null>(() =>
    typeof window === 'undefined' ? null : authNotice(window.location.search)
  );
  // Set once the first status answer has drawn the sign-in buttons, so the
  // card is its full height before the page scrolls to it.
  const [statusLoaded, setStatusLoaded] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Back from GitHub or X, or opened at #claim. Read once, before the
  // sign-in status is cleared from the address.
  const landing = useRef(typeof window !== 'undefined' && arrivedAtClaim(window.location));

  function fail(message: string | null) {
    setError(message);
    if (message) setErrorCount(count => count + 1);
  }

  const refresh = useCallback(() => {
    client.status().then(
      next => {
        setStatus(next);
        setStatusLoaded(true);
      },
      () => {
        setStatus({ providers: [], signedIn: null });
        setStatusLoaded(true);
      }
    );
  }, [client]);

  useEffect(() => {
    refresh();
    clearAuthParams();
  }, [refresh]);

  // The browser looks for #claim before React draws the card, so after a
  // GitHub or X sign-in the page would stay at the top (on a phone the card
  // is a screen or more down). Scroll to the card once it's drawn, and move
  // focus to the sign-in message so screen readers read it out.
  useEffect(() => {
    if (!statusLoaded || !landing.current) return;
    const frame = requestAnimationFrame(() => {
      landing.current = false;
      // A jump, not a glide: this is the page opening at its anchor. It
      // moves only when the message (or, with none, the card's title) is
      // off screen; on a phone the whole card is taller than the window.
      // bestax's Card takes no ref, so find it by its anchor id.
      const card = document.getElementById('claim');
      const check = noticeRef.current ?? card?.querySelector('.card-header') ?? card;
      keepInView(card, { block: 'start', smooth: false }, check);
      noticeRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [statusLoaded]);

  // A failed sign-in or claim shows its message under the address box. Bring
  // it into view when it's off screen; focus stays where the person left it,
  // and role="alert" reads it out.
  useEffect(() => {
    if (errorCount) keepInView(formRef.current?.querySelector('[role="alert"]') ?? null, { block: 'center' });
  }, [errorCount]);

  const signedIn = status.signedIn?.provider ?? null;
  const siteKey = status.turnstileSiteKey ?? null;
  const needsHuman = !!siteKey && !humanToken;
  const check = checkRecipient(recipient);
  const showError = touched && !check.valid;
  const step = sending ? 2 : signedIn ? 1 : 0;
  // The whale swims in the claim button, so waiting never moves the page.
  const waiting = sending
    ? 'Sending your ETH…'
    : signedIn && siteKey && !humanToken && humanChecking
      ? "Checking you're human…"
      : null;
  // Only the payout is read out; the quiet human check isn't news.
  const announce = useMemo(() => (sending ? [{ id: 'Sending your ETH…' }] : []), [sending]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!check.valid || sending || !signedIn || needsHuman) return;
    // This browser claimed in the last 24 hours (a hint; the worker decides).
    // Demo mode sends nothing, so it neither reads nor sets the mark.
    const until = client.isDemo ? null : claimedUntil();
    if (until) {
      fail(errorFor('browser_cooldown', { nextClaimAt: until }).message);
      return;
    }
    setSending(true);
    setError(null);
    setNotice(null);
    const now = Math.floor(Date.now() / 1000);
    try {
      const result = await client.claim(recipient.trim(), humanToken ?? undefined);
      if (!client.isDemo) markClaimed(now + CLAIMED_SECONDS);
      onClaimed(result);
      setRecipient('');
      setTouched(false);
    } catch (err) {
      if (err instanceof FaucetError && !client.isDemo) {
        // The send may have gone out, or the worker already knows this browser claimed.
        if (err.code === 'payout_unconfirmed') markClaimed(now + CLAIMED_SECONDS);
        if (err.code === 'browser_cooldown' && err.nextClaimAt) markClaimed(err.nextClaimAt);
      }
      fail(err instanceof Error ? err.message : 'The claim failed.');
    } finally {
      setSending(false);
      // A Turnstile token works once, so every try gets a fresh check.
      if (siteKey) setHumanReset(value => value + 1);
      refresh();
    }
  }

  return (
    <Card id="claim">
      <Card.Header>
        {/* Focused by the hero's phone button (goToClaim), so it's out of the
            tab order and draws no ring. */}
        <Card.Header.Title as="h2" id="claim-title" tabIndex={-1}>
          Claim {SITE.dropEth} {SITE.network} ETH
        </Card.Header.Title>
      </Card.Header>
      <Card.Content>
        {client.isDemo && (
          <Tag color="warning" isLight mb="3">
            Demo mode: no ETH is sent yet
          </Tag>
        )}
        <Steps items={STEPS} value={step} size="small" mb="4" />
        {notice && (
          // Focused on the way back from GitHub or X (see above), so it's
          // what a screen reader reads first.
          <div ref={noticeRef} tabIndex={-1} className="claim-notice">
            <Notification color={notice.color} isLight hasDelete onDelete={() => setNotice(null)}>
              {notice.text}
            </Notification>
          </div>
        )}
        {status.paused && (
          <Notification color="warning" isLight role="status">
            The faucet is paused for maintenance, so sign-ins and claims are off. Please check back soon.
          </Notification>
        )}
        <SignInPanel
          client={client}
          providers={status.providers}
          signedIn={signedIn}
          siteKey={siteKey}
          onChange={() => {
            setNotice(null);
            refresh();
          }}
          onError={message => fail(message || null)}
        />
        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <Input
            label="Your Sepolia address or ENS name"
            placeholder="0x… or name.eth"
            value={recipient}
            onChange={event => setRecipient(event.target.value)}
            onBlur={() => setTouched(true)}
            iconLeftName="wallet"
            color={showError ? 'danger' : undefined}
            message={showError && !check.valid ? check.reason : undefined}
            messageColor="danger"
            autoComplete="off"
            spellCheck={false}
            disabled={sending || !signedIn}
          />
          {signedIn === 'ens' && (
            <Paragraph textSize="7" textColor="grey" mb="3">
              Tip: send to a different address than the wallet that owns your
              name, so the claim isn't tied to it on-chain.
            </Paragraph>
          )}
          {signedIn && siteKey && (
            <TurnstileBox
              siteKey={siteKey}
              onToken={setHumanToken}
              resetKey={humanReset}
              onChecking={setHumanChecking}
            />
          )}
          {error && (
            <Paragraph textColor="danger" mb="3" role="alert">
              {error}
            </Paragraph>
          )}
          <Field>
            <Button
              type="submit"
              color="primary"
              isFullwidth
              disabled={sending || !signedIn || needsHuman}
            >
              {waiting ? <WhaleLoader size="inline" label={waiting} /> : `Send me ${SITE.dropEth} ETH`}
            </Button>
          </Field>
          <StatusRegion items={announce} describe={describe} />
        </form>
      </Card.Content>
    </Card>
  );
}
