import { useMemo, useState, type FormEvent } from 'react';
import { Button, Buttons, Field, Icon, Input, Link, Paragraph, StatusRegion, Tag } from '@allxsmith/bestax-bulma';
import { PROVIDER_LABELS, type FaucetClient, type Provider } from '../api/faucet';
import { TurnstileBox } from './TurnstileBox';
import { WhaleArt, WhaleLoader } from './WhaleLoader';

interface SignInPanelProps {
  client: FaucetClient;
  providers: Provider[];
  signedIn: Provider | null;
  /** The Turnstile site key when sign-ins need a human check (X and ENS). */
  siteKey?: string | null;
  onChange: () => void;
  onError: (message: string) => void;
}

/** What the whale says while a sign-in is under way. */
const WAITING: Record<Provider, string> = {
  github: 'Taking you to GitHub…',
  x: 'Taking you to X…',
  ens: 'Checking your .eth name…',
};

const describe = (item: { id: string }) => item.id;

const BUTTONS: Record<Provider, { label: string; icon: string }> = {
  github: { label: 'GitHub Pro', icon: 'github' },
  x: { label: 'X Premium', icon: 'x-twitter' },
  ens: { label: 'ENS name', icon: 'ethereum' },
};

/** Step 1 of a claim: prove GitHub Pro or X Premium, or own a .eth name. */
export function SignInPanel({ client, providers, signedIn, siteKey, onChange, onError }: SignInPanelProps) {
  const [ensOpen, setEnsOpen] = useState(false);
  const [ensName, setEnsName] = useState('');
  const [busy, setBusy] = useState(false);
  const [signingIn, setSigningIn] = useState<Provider | null>(null);
  const [humanToken, setHumanToken] = useState<string | null>(null);
  const [humanReset, setHumanReset] = useState(0);
  const [humanChecking, setHumanChecking] = useState(false);
  // Said once to screen readers; on screen the whale swims in the button
  // that was pressed, so nothing on the page moves.
  const announce = useMemo(() => (signingIn ? [{ id: WAITING[signingIn] }] : []), [signingIn]);
  // X and ENS sign-in spend a billed lookup or mainnet reads, so they wait
  // for the human check when the server asks for one. GitHub doesn't need it.
  const askHuman = !!siteKey && providers.some(provider => provider !== 'github');
  const needsHuman = (provider: Provider) => !!siteKey && provider !== 'github' && !humanToken;
  const swimming = (provider: Provider) => signingIn === provider || (needsHuman(provider) && humanChecking);

  async function run(action: () => Promise<void>, provider: Provider | null = null) {
    setBusy(true);
    setSigningIn(provider);
    onError('');
    try {
      await action();
      onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
      setSigningIn(null);
      // A token works once, so a failed try gets a fresh check.
      if (siteKey) setHumanReset(value => value + 1);
    }
  }

  function signInEns(event: FormEvent) {
    event.preventDefault();
    if (needsHuman('ens')) return;
    void run(async () => {
      await client.signInWithEns(ensName.trim(), humanToken ?? undefined);
      setEnsOpen(false);
      setEnsName('');
    }, 'ens');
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
    <div className="sign-in-panel mb-4">
      <Paragraph mb="2">Verify with one of these to claim:</Paragraph>
      {/* One row of equal buttons when they fit, a full-width stack when they
          don't, never two and one. See .verify-buttons in index.css. */}
      <Buttons className="verify-buttons">
        {providers.map(provider => (
          <Button
            key={provider}
            isFullWidth
            color={provider === 'ens' && ensOpen ? 'primary' : undefined}
            disabled={busy || (provider === 'x' && needsHuman('x'))}
            onClick={() =>
              provider === 'ens'
                ? setEnsOpen(open => !open)
                : run(
                    () => client.startSignIn(provider, provider === 'x' ? (humanToken ?? undefined) : undefined),
                    provider
                  )
            }
          >
            {provider !== 'ens' && swimming(provider) ? (
              <span className="icon">
                <WhaleArt />
              </span>
            ) : (
              <Icon name={BUTTONS[provider].icon} variant="brands" />
            )}
            <span>{BUTTONS[provider].label}</span>
          </Button>
        ))}
      </Buttons>
      {askHuman && siteKey && (
        <TurnstileBox
          siteKey={siteKey}
          action="signin"
          onToken={setHumanToken}
          resetKey={humanReset}
          onChecking={setHumanChecking}
        />
      )}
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
            <Button type="submit" color="primary" isOutlined disabled={busy || !ensName.trim() || needsHuman('ens')}>
              {signingIn === 'ens' ? (
                <WhaleLoader size="inline" label={WAITING.ens} />
              ) : swimming('ens') ? (
                <WhaleLoader size="inline" label="Checking you're human…" />
              ) : (
                'Sign with my wallet'
              )}
            </Button>
          </Field>
        </form>
      )}
      <StatusRegion items={announce} describe={describe} />
      <Paragraph textSize="7" textColor="grey">
        We keep only one-way fingerprints of what you sign in with for 24 hours,
        never next to the wallet you claim to. <Link href="#privacy">What we keep</Link>
      </Paragraph>
    </div>
  );
}
