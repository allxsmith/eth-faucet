import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Button,
  Card,
  Field,
  Input,
  Notification,
  Progress,
  Steps,
  Tag,
} from '@allxsmith/bestax-bulma';
import type { ClaimResult, FaucetClient, FaucetStatus } from '../api/faucet';
import { SITE } from '../config';
import { checkRecipient } from '../lib/address';
import { authNotice, clearAuthParams, type AuthNotice } from '../lib/authNotice';
import { SignInPanel } from './SignInPanel';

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
  const [status, setStatus] = useState<FaucetStatus>({ providers: [], signedIn: null });
  const [notice, setNotice] = useState<AuthNotice | null>(() =>
    typeof window === 'undefined' ? null : authNotice(window.location.search)
  );

  const refresh = useCallback(() => {
    client.status().then(setStatus, () => setStatus({ providers: [], signedIn: null }));
  }, [client]);

  useEffect(() => {
    refresh();
    clearAuthParams();
  }, [refresh]);

  const signedIn = status.signedIn?.provider ?? null;
  const check = checkRecipient(recipient);
  const showError = touched && !check.valid;
  const step = sending ? 2 : signedIn ? 1 : 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!check.valid || sending || !signedIn) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await client.claim(recipient.trim());
      onClaimed(result);
      setRecipient('');
      setTouched(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The claim failed.');
    } finally {
      setSending(false);
      refresh();
    }
  }

  return (
    <Card id="claim">
      <Card.Header>
        <Card.Header.Title as="h2">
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
          <Notification color={notice.color} isLight hasDelete onDelete={() => setNotice(null)}>
            {notice.text}
          </Notification>
        )}
        <SignInPanel
          client={client}
          providers={status.providers}
          signedIn={signedIn}
          onChange={() => {
            setNotice(null);
            refresh();
          }}
          onError={message => setError(message || null)}
        />
        <form onSubmit={handleSubmit} noValidate>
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
            <p className="is-size-7 has-text-grey mb-3">
              Tip: send to a different address than the wallet that owns your
              name, so the claim isn't tied to it on-chain.
            </p>
          )}
          {sending && (
            <Progress color="primary" size="small" mb="4">
              Sending
            </Progress>
          )}
          {error && (
            <p className="has-text-danger mb-3" role="alert">
              {error}
            </p>
          )}
          <Field>
            <Button
              type="submit"
              color="primary"
              isFullwidth
              isLoading={sending}
              disabled={sending || !signedIn}
            >
              Send me {SITE.dropEth} ETH
            </Button>
          </Field>
        </form>
      </Card.Content>
    </Card>
  );
}
