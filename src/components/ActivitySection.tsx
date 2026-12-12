import { Container, Section, Tabs, Title } from '@allxsmith/bestax-bulma';
import { AreaChart, Heatmap } from '@allxsmith/bestax-charts';
import {
  claimsByHour,
  dailyDrips,
  heatmapDays,
  heatmapHours,
} from '../data/placeholder';

/** Section 5: activity charts from @allxsmith/bestax-charts, switched by Tabs. */
export function ActivitySection() {
  return (
    <Section id="activity">
      <Container>
        <Title as="h2" size="3">
          Activity
        </Title>
        <Tabs defaultValue={0}>
          <Tabs.List>
            <Tabs.Tab index={0}>ETH per day</Tabs.Tab>
            <Tabs.Tab index={1}>Claims by hour</Tabs.Tab>
          </Tabs.List>
          <Tabs.Content>
            <Tabs.Content.Item index={0}>
              <AreaChart
                label="ETH sent per day, last 30 days"
                data={dailyDrips}
                dataKey="day"
                series={[{ name: 'eth', label: 'ETH sent', color: 'primary' }]}
                hasGradient
              />
            </Tabs.Content.Item>
            <Tabs.Content.Item index={1}>
              <Heatmap
                label="Claims by weekday and hour (UTC)"
                data={claimsByHour}
                dataKey={{ x: 'hour', y: 'day', value: 'claims' }}
                xCategories={heatmapHours}
                yCategories={heatmapDays}
                valueLabel="Claims"
                hasLegend
              />
            </Tabs.Content.Item>
          </Tabs.Content>
        </Tabs>
      </Container>
    </Section>
  );
}
