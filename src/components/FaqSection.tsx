import { Collapses, Container, Content, Section, Title } from '@allxsmith/bestax-bulma';
import { LINKS, SITE } from '../config';
import { withUtm } from '../lib/utm';

/** Section 8: FAQ as an accordion. */
export function FaqSection() {
  return (
    <Section id="faq">
      <Container>
        <Title as="h2" textSize="3">
          FAQ
        </Title>
        <Collapses>
          <Collapses.Collapse trigger="What is Sepolia ETH for?">
            <Content>
              Sepolia is an Ethereum test network. Its ETH has no market value;
              you use it to pay gas while you test contracts and apps.
            </Content>
          </Collapses.Collapse>
          <Collapses.Collapse trigger="Why are there limits?">
            <Content>
              So the faucet lasts. A daily cap of {SITE.dailyCapEth} ETH and one
              claim per account every {SITE.cooldownHours} hours keep it
              running for months.
            </Content>
          </Collapses.Collapse>
          <Collapses.Collapse trigger="Why do I need a paid account or a .eth name?">
            <Content>
              Free accounts cost nothing to make by the thousand, so bots would
              drain the faucet. GitHub Pro, X Premium or a
              registered .eth name each cost real money, which keeps it fair.
              ENS subnames don't count, because they're free to make.
            </Content>
          </Collapses.Collapse>
          <Collapses.Collapse trigger="Do you know which wallet I sent to?">
            <Content>
              We don't store it. We keep only one-way fingerprints of what you
              signed in with and the time, for 24 hours, and never next to the
              wallet you sent to. <a href="#privacy">What we keep, in full</a>.
            </Content>
          </Collapses.Collapse>
          <Collapses.Collapse trigger="Can I send ETH back?">
            <Content>
              Yes, please. Whatever you don't use can go straight back to the
              faucet's wallet, and every drop returned is another claim for
              someone else. The address is under{' '}
              <a href="#send-back">Done testing? Send the rest back</a> and in
              the footer.
            </Content>
          </Collapses.Collapse>
          <Collapses.Collapse trigger="What is this page built with?">
            <Content>
              Every button, table and chart here is{' '}
              <a href={withUtm(LINKS.bestax, 'faq')} target="_blank" rel="noopener">
                bestax
              </a>
              , an open-source React library for Bulma.
            </Content>
          </Collapses.Collapse>
        </Collapses>
      </Container>
    </Section>
  );
}
