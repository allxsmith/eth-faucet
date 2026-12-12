import {
  Column,
  Columns,
  Container,
  DescriptionList,
  Message,
  Section,
  Timeline,
  Title,
} from '@allxsmith/bestax-bulma';
import { SITE } from '../config';

/** Section 7: rules and limits, and how a claim flows. */
export function RulesSection() {
  return (
    <Section id="rules">
      <Container>
        <Title as="h2" size="3">
          Rules and limits
        </Title>
        <Message color="info" title="Why limits?">
          A daily cap keeps the faucet running for months instead of days, and
          the per-address limit keeps bots from draining it.
        </Message>
        <Columns>
          <Column>
            <DescriptionList hasDividers>
              <DescriptionList.Item label="Drop size" value={`${SITE.dropEth} ETH`} />
              <DescriptionList.Item
                label="How often"
                value={`Once every ${SITE.cooldownHours} hours per address and per IP`}
              />
              <DescriptionList.Item
                label="Daily cap"
                value={`${SITE.dailyCapEth} ETH for everyone together`}
              />
              <DescriptionList.Item
                label="Blocked"
                value="VPNs and hosting IPs, contract addresses, wallets that already hold a lot of Sepolia ETH"
              />
            </DescriptionList>
          </Column>
          <Column>
            <Timeline>
              <Timeline.Item title="Enter your address">
                A Sepolia address or an ENS name.
              </Timeline.Item>
              <Timeline.Item title="Pass the check">
                A quick captcha so the faucet knows you're a person.
              </Timeline.Item>
              <Timeline.Item title="Get your ETH">
                The faucet sends it and links the transaction on Etherscan.
              </Timeline.Item>
            </Timeline>
          </Column>
        </Columns>
      </Container>
    </Section>
  );
}
