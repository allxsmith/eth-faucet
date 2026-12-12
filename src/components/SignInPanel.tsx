import { useState, type FormEvent } from 'react';
import { Button, Buttons, Field, Icon, Input, Tag } from '@allxsmith/bestax-bulma';
import { PROVIDER_LABELS, type FaucetClient, type Provider } from '../api/faucet';

interface SignInPanelProps {
  client: FaucetClient;
  providers: Provider[];
  signedIn: Provider | null;
  onChange: () => void;
  onError: (message: string) => void;
}

const BUTTONS: Record<Provider, { label: string; icon: string }> = {
  github: { label: 'GitHub Pro', icon: 'github' },
  x: { label: 'Paid X', icon: 'x-twitter' },
  ens: { label: 'ENS name', icon: 'ethereum' },
};

/** Step 1 of a claim: prove a paid GitHub or X account, or own a .eth name. */
export function SignInPanel({ client, providers, signedIn, onChange, onError }: SignInPanelProps) {
  const [ensOpen, setEnsOpen] = useState(false);
  const [ensName, setEnsName] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    onError('');
    try {
      await action();
      onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  function signInEns(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await client.signInWithEns(ensName.trim());
      setEnsOpen(false);
      setEnsName('');
    });
  }

  if (signedIn) {
    return (
      <Field mb="4">
        <Tag color="success" isLight mr="2">
          Verified with {PROVIDER_LABELS[signedIn]}
        </Tag>
        <Button size="small" color="text" onClick={() => run(() => client.signOut())} disabled={busy}>
          Sign out
        </Button>
      </Field>
    );
  }

  return (
    <div className="mb-4">
      <p className="mb-2">Verify with one of these to claim:</p>
      <Buttons>
        {providers.map(provider => (
          <Button
            key={provider}
            color={provider === 'ens' && ensOpen ? 'primary' : undefined}
            isOutlined
            disabled={busy}
            onClick={() =>
              provider === 'ens'
                ? setEnsOpen(open => !open)
                : run(() => client.startSignIn(provider))
            }
          >
            <Icon name={BUTTONS[provider].icon} variant="brands" />
            <span>{BUTTONS[provider].label}</span>
          </Button>
        ))}
      </Buttons>
      {ensOpen && (
        <form onSubmit={signInEns} noValidate>
          <Input
            label="Your .eth name"
            placeholder="whale.eth"
            value={ensName}
            onChange={event => setEnsName(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            message="Your wallet will ask you to sign a message. It's free and sends nothing. Subnames don't count."
          />
          <Field>
            <Button type="submit" color="primary" isOutlined isLoading={busy} disabled={busy || !ensName.trim()}>
              Sign with my wallet
            </Button>
          </Field>
        </form>
      )}
      <p className="is-size-7 has-text-grey">
        We keep only a one-way fingerprint of the account for 24 hours, never next
        to your wallet. <a href="#privacy">What we keep</a>
      </p>
    </div>
  );
}
