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
        <Title as="h2" textSize="3">
          Rules and limits
        </Title>
        <Message color="info" title="Why limits?">
          A daily cap keeps the faucet running for months instead of days, and
          asking for a paid account or a .eth name keeps bots from draining it.
        </Message>
        <Columns>
          <Column>
            <DescriptionList hasDividers>
              <DescriptionList.Item label="Drop size" value={`${SITE.dropEth} ETH`} />
              <DescriptionList.Item
                label="How often"
                value={`Once every ${SITE.cooldownHours} hours per GitHub, X or ENS account and per browser`}
              />
              <DescriptionList.Item
                label="Per wallet"
                value="One payout a day (UTC) to each wallet"
              />
              <DescriptionList.Item
                label="Linked accounts"
                value={
                  SITE.xRequestsEmail
                    ? 'GitHub and X accounts that share a verified email get one claim between them, and so do all the .eth names in one wallet'
                    : 'All the .eth names in one wallet get one claim between them'
                }
              />
              <DescriptionList.Item
                label="Who can claim"
                value="GitHub Pro accounts, X Premium accounts, and owners of a .eth name (not subnames)"
              />
              <DescriptionList.Item
                label="Account age"
                value={`GitHub and X accounts must be at least ${SITE.minAccountAgeDays} days old`}
              />
              {SITE.minMainnetBalanceEth > 0 && (
                <DescriptionList.Item
                  label="Wallet"
                  value={`The wallet you claim to must hold at least ${SITE.minMainnetBalanceEth} ETH on Ethereum mainnet`}
                />
              )}
              <DescriptionList.Item
                label="Connection"
                value="No claims from VPNs, Tor or cloud servers, and a quick human check before each claim and before X or ENS sign-in"
              />
              <DescriptionList.Item
                label="Daily cap"
                value={`${SITE.dailyCapEth} ETH for everyone together`}
              />
              <DescriptionList.Item
                label="ENS share"
                value={`Up to ${SITE.ensDailyCapEth} ETH of it a day for .eth sign-ins`}
              />
            </DescriptionList>
          </Column>
          <Column>
            <Timeline>
              <Timeline.Item title="Verify">
                Sign in with GitHub Pro or X Premium, or sign with the
                wallet that owns your .eth name.
              </Timeline.Item>
              <Timeline.Item title="Enter your address">
                Any Sepolia address, or a .eth name (looked up on Ethereum
                mainnet). It doesn't have to be the wallet you signed with.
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
