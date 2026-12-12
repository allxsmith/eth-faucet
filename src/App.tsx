import { useState } from 'react';
import { ConfigProvider, Theme } from '@allxsmith/bestax-bulma';
import { faucet as defaultFaucet, type ClaimResult, type FaucetClient } from './api/faucet';
import { ActivitySection } from './components/ActivitySection';
import { BuiltWithBand } from './components/BuiltWithBand';
import { BuiltWithModal } from './components/BuiltWithModal';
import { ClaimCard } from './components/ClaimCard';
import { ClaimNotification } from './components/ClaimNotification';
import { FaqSection } from './components/FaqSection';
import { HeroSection } from './components/HeroSection';
import { PrivacySection } from './components/PrivacySection';
import { RecentClaims } from './components/RecentClaims';
import { RulesSection } from './components/RulesSection';
import { SiteFooter } from './components/SiteFooter';
import { SiteNavbar } from './components/SiteNavbar';
import { StatsSection } from './components/StatsSection';
import { hasSeenPitch, markPitchSeen } from './lib/pitch';
import { initialColorMode, saveColorMode, type ColorMode } from './lib/theme';

interface AppProps {
  /** Injected in tests; the page uses the configured client. */
  client?: FaucetClient;
}

type AfterClaim =
  | { kind: 'none' }
  | { kind: 'modal'; claim: ClaimResult }
  | { kind: 'notification'; claim: ClaimResult };

export default function App({ client = defaultFaucet }: AppProps) {
  const [mode, setMode] = useState<ColorMode>(initialColorMode);
  const [afterClaim, setAfterClaim] = useState<AfterClaim>({ kind: 'none' });

  function setDark(dark: boolean) {
    const next = dark ? 'dark' : 'light';
    setMode(next);
    saveColorMode(next);
  }

  function handleClaimed(claim: ClaimResult) {
    if (hasSeenPitch()) {
      setAfterClaim({ kind: 'notification', claim });
    } else {
      markPitchSeen();
      setAfterClaim({ kind: 'modal', claim });
    }
  }

  const close = () => setAfterClaim({ kind: 'none' });

  return (
    <ConfigProvider iconLibrary="fa">
      <Theme
        isRoot
        colorMode={mode}
        primaryH="176"
        primaryS="70%"
        primaryL="45%"
        linkH="226"
        linkS="88%"
        linkL="66%"
        schemeH="228"
        schemeS="38%"
      >
        <SiteNavbar dark={mode === 'dark'} onDarkChange={setDark} />
        <main>
          <HeroSection>
            <ClaimCard client={client} onClaimed={handleClaimed} />
            {afterClaim.kind === 'notification' && (
              <ClaimNotification claim={afterClaim.claim} onClose={close} />
            )}
          </HeroSection>
          <StatsSection />
          <ActivitySection />
          <RecentClaims />
          <RulesSection />
          <FaqSection />
          <PrivacySection />
          <BuiltWithBand />
        </main>
        <SiteFooter />
        {afterClaim.kind === 'modal' && (
          <BuiltWithModal claim={afterClaim.claim} onClose={close} />
        )}
      </Theme>
    </ConfigProvider>
  );
}
