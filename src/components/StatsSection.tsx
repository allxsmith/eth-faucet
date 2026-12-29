import { Container, Link, Paragraph, Section, Stats } from '@allxsmith/bestax-bulma';
import { LINKS } from '../config';
import type { StatsState } from '../lib/useFaucetStats';
import { SectionHeading, StatsUnavailable } from './LiveDataNote';
import { SendBackNote } from './SendBackNote';

const eth = { maximumFractionDigits: 2 } satisfies Intl.NumberFormatOptions;

/** The day (UTC) of the first real claim, where the all-time numbers start. */
const FIRST_CLAIM = 'Dec 13, 2026';

interface StatsSectionProps {
  stats: StatsState;
}

/**
 * Section 4: the faucet's live numbers, from the worker's /api/stats, and the
 * ask to send unused ETH back to the faucet wallet.
 */
export function StatsSection({ stats }: StatsSectionProps) {
  const ready = stats.status === 'ready' ? stats.data : null;
  const loading = stats.status === 'loading';
  return (
    <Section id="stats">
      {/* faucet-stats lays the stats out 3 across, then 2, then 1, by
          this container's width, labels and figures on shared lines. */}
      <Container className="faucet-stats">
        <SectionHeading isDemo={stats.status === 'ready' && stats.isDemo}>Faucet at a glance</SectionHeading>
        {stats.status === 'error' ? (
          <StatsUnavailable />
        ) : (
          <>
            <Stats>
              <Stats.Stat
                label="Faucet balance (ETH)"
                loading={loading}
                value={ready ? (ready.balanceEth ?? 'Unavailable') : undefined}
                format={eth}
                description={
                  ready?.faucetAddress ? (
                    <Link href={LINKS.etherscanAddress(ready.faucetAddress)} target="_blank" rel="noopener">
                      Faucet wallet on Etherscan
                    </Link>
                  ) : undefined
                }
              />
              <Stats.Stat
                label="Paid out, all time (ETH)"
                loading={loading}
                value={ready ? (ready.allTime?.paidEth ?? 'Unavailable') : undefined}
                format={eth}
                description={ready?.allTime ? `since ${FIRST_CLAIM}` : undefined}
              />
              <Stats.Stat
                label="Claims, all time"
                loading={loading}
                value={ready ? (ready.allTime?.claims ?? 'Unavailable') : undefined}
                format={eth}
                description={ready?.allTime ? 'test sends not counted' : undefined}
              />
              <Stats.Stat
                label="Claimed, last 24h (ETH)"
                loading={loading}
                value={ready?.last24h.claimedEth}
                format={eth}
                description={ready ? plural(ready.last24h.claims, 'claim') : undefined}
              />
              <Stats.Stat
                label="Left in 24h cap (ETH)"
                loading={loading}
                value={ready?.last24h.leftEth}
                format={eth}
                description={ready ? `of ${ready.last24h.capEth} ETH for everyone` : undefined}
              />
              <Stats.Stat
                label="ENS share left (ETH)"
                loading={loading}
                value={ready ? (ready.ensToday?.leftEth ?? 'Off') : undefined}
                format={eth}
                description={
                  ready?.ensToday ? `of ${ready.ensToday.capEth} ETH a UTC day for .eth names` : undefined
                }
              />
            </Stats>
            {ready && (
              <Paragraph textColor="grey" textSize="7" mt="3">
                Updated {new Date(ready.updatedAt * 1000).toLocaleTimeString()}. The page checks for new ones
                every minute.
              </Paragraph>
            )}
            <SendBackNote address={ready?.faucetAddress} isDemo={stats.status === 'ready' && stats.isDemo} />
          </>
        )}
      </Container>
    </Section>
  );
}

function plural(count: number, word: string) {
  return `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
}
