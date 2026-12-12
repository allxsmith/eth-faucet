import { Container, Section, Stats } from '@allxsmith/bestax-bulma';
import { LINKS } from '../config';
import type { StatsState } from '../lib/useFaucetStats';
import { PAUSED_TEXT, SectionHeading, StatsUnavailable } from './LiveDataNote';

const eth = { maximumFractionDigits: 2 } satisfies Intl.NumberFormatOptions;

interface StatsSectionProps {
  stats: StatsState;
}

/** Section 4: the faucet's live numbers, from the worker's /api/stats. */
export function StatsSection({ stats }: StatsSectionProps) {
  const ready = stats.status === 'ready' ? stats.data : null;
  const loading = stats.status === 'loading';
  return (
    <Section id="stats">
      <Container>
        <SectionHeading isDemo={stats.status === 'ready' && stats.isDemo}>Faucet at a glance</SectionHeading>
        {stats.status === 'error' ? (
          <StatsUnavailable />
        ) : (
          <>
            <Stats minCol={4}>
              <Stats.Stat
                label="Faucet balance (ETH)"
                loading={loading}
                value={ready ? (ready.balanceEth ?? (ready.chainReadsPaused ? 'Paused' : 'Unavailable')) : undefined}
                format={eth}
                description={
                  ready?.faucetAddress ? (
                    <a href={LINKS.etherscanAddress(ready.faucetAddress)} target="_blank" rel="noopener">
                      Faucet wallet on Etherscan
                    </a>
                  ) : undefined
                }
              />
              <Stats.Stat
                label="Claimed, last 24 hours (ETH)"
                loading={loading}
                value={ready?.last24h.claimedEth}
                format={eth}
                description={ready ? plural(ready.last24h.claims, 'claim') : undefined}
              />
              <Stats.Stat
                label="Left in the 24-hour cap (ETH)"
                loading={loading}
                value={ready?.last24h.leftEth}
                format={eth}
                description={ready ? `of ${ready.last24h.capEth} ETH for everyone` : undefined}
              />
              <Stats.Stat
                label="ENS share left today (ETH)"
                loading={loading}
                value={ready ? (ready.ensToday?.leftEth ?? 'Off') : undefined}
                format={eth}
                description={
                  ready?.ensToday ? `of ${ready.ensToday.capEth} ETH for .eth sign-ins, UTC day` : undefined
                }
              />
            </Stats>
            {ready?.chainReadsPaused && <p className="has-text-grey is-size-7 mt-3">{PAUSED_TEXT}</p>}
            {ready && (
              <p className="has-text-grey is-size-7 mt-3">
                Updated {new Date(ready.updatedAt * 1000).toLocaleTimeString()}. The page checks for new ones
                every minute.
              </p>
            )}
          </>
        )}
      </Container>
    </Section>
  );
}

function plural(count: number, word: string) {
  return `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
}
