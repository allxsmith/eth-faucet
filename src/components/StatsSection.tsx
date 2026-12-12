import { Container, Section, Stats, Title } from '@allxsmith/bestax-bulma';
import { stats } from '../data/placeholder';

const eth = { maximumFractionDigits: 2 } satisfies Intl.NumberFormatOptions;

/** Section 4: live stats. Placeholder numbers for now. */
export function StatsSection() {
  return (
    <Section id="stats">
      <Container>
        <Title as="h2" size="3">
          Faucet at a glance
        </Title>
        <Stats minCol={4}>
          <Stats.Stat label="Faucet balance (ETH)" value={stats.balanceEth} format={eth} />
          <Stats.Stat label="Sent today (ETH)" value={stats.sentTodayEth} format={eth} />
          <Stats.Stat label="Claims today" value={stats.claimsToday} />
          <Stats.Stat label="Average drop (ETH)" value={stats.averageDropEth} format={eth} />
        </Stats>
      </Container>
    </Section>
  );
}
