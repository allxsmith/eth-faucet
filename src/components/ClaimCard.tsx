import { useState, type FormEvent } from 'react';
import {
  Box,
  Button,
  Card,
  Field,
  Input,
  Progress,
  Steps,
  Tag,
} from '@allxsmith/bestax-bulma';
import type { ClaimResult, FaucetClient } from '../api/faucet';
import { SITE } from '../config';
import { checkRecipient } from '../lib/address';

interface ClaimCardProps {
  client: FaucetClient;
  onClaimed: (result: ClaimResult) => void;
}

const STEPS = [
  { label: 'Enter address' },
  { label: 'Verify' },
  { label: 'Claim' },
];

/** Section 3: the claim card. Address or ENS input, verify area, claim button. */
export function ClaimCard({ client, onClaimed }: ClaimCardProps) {
  const [recipient, setRecipient] = useState('');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = checkRecipient(recipient);
  const showError = touched && !check.valid;
  const step = sending ? 2 : check.valid ? 1 : 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!check.valid || sending) return;
    setSending(true);
    setError(null);
    try {
      const result = await client.claim(recipient.trim());
      onClaimed(result);
      setRecipient('');
      setTouched(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The claim failed.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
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
            disabled={sending}
          />
          {/* Placeholder: captcha or proof-of-work goes here once that's decided. */}
          <Box
            className="verify-placeholder"
            textAlign="centered"
            textColor="grey"
            mb="4"
          >
            Captcha or proof-of-work check goes here
          </Box>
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
              disabled={sending}
            >
              Send me {SITE.dropEth} ETH
            </Button>
          </Field>
        </form>
      </Card.Content>
    </Card>
  );
}
