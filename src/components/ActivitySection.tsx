import { Container, EmptyState, Section, Skeleton, Tabs } from '@allxsmith/bestax-bulma';
import { AreaChart, Heatmap } from '@allxsmith/bestax-charts';
import type { StatsState } from '../lib/useFaucetStats';
import { SectionHeading, StatsUnavailable } from './LiveDataNote';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, h) => `${h}`.padStart(2, '0'));

interface ActivitySectionProps {
  stats: StatsState;
}

/** Section 5: activity charts from @allxsmith/bestax-charts, switched by Tabs. */
export function ActivitySection({ stats }: ActivitySectionProps) {
  return (
    <Section id="activity">
      <Container>
        <SectionHeading isDemo={stats.status === 'ready' && stats.isDemo}>Activity</SectionHeading>
        <ActivityBody stats={stats} />
      </Container>
    </Section>
  );
}

function ActivityBody({ stats }: ActivitySectionProps) {
  if (stats.status === 'loading') {
    return (
      <div role="status" aria-busy="true" aria-label="Loading activity">
        <Skeleton style={{ height: '18rem' }} />
      </div>
    );
  }
  if (stats.status === 'error') return <StatsUnavailable />;

  const { daily, byHour } = stats.data;
  const anyPayouts = daily.some(day => day.eth > 0) || byHour.some(cell => cell.payouts > 0);
  if (!anyPayouts) {
    return (
      <EmptyState
        title="No payouts in the last 30 days"
        description="The charts fill in as people claim."
      />
    );
  }

  const perDay = daily.map(({ day, eth }) => ({ day: day.slice(5), eth }));
  const perHour = byHour.map(cell => ({
    day: DAYS[cell.weekday],
    hour: HOURS[cell.hour],
    payouts: cell.payouts,
  }));
  return (
    <Tabs defaultValue={0}>
      <Tabs.List>
        <Tabs.Tab index={0}>ETH per day</Tabs.Tab>
        <Tabs.Tab index={1}>Claims by hour</Tabs.Tab>
      </Tabs.List>
      <Tabs.Content>
        <Tabs.Content.Item index={0}>
          <AreaChart
            label="ETH sent per day (UTC), last 30 days"
            data={perDay}
            dataKey="day"
            series={[{ name: 'eth', label: 'ETH sent', color: 'primary' }]}
            hasGradient
          />
        </Tabs.Content.Item>
        <Tabs.Content.Item index={1}>
          <Heatmap
            label="Payouts by weekday and hour (UTC), last 30 days"
            data={perHour}
            dataKey={{ x: 'hour', y: 'day', value: 'payouts' }}
            xCategories={HOURS}
            yCategories={DAYS}
            valueLabel="Payouts"
            hasLegend
          />
        </Tabs.Content.Item>
      </Tabs.Content>
    </Tabs>
  );
}
