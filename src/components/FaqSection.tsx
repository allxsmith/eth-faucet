import { Collapses, Container, Content, Section, Title } from '@allxsmith/bestax-bulma';
import { LINKS, SITE } from '../config';
import { withUtm } from '../lib/utm';

/** Section 8: FAQ as an accordion. */
export function FaqSection() {
  return (
    <Section id="faq">
      <Container>
        <Title as="h2" size="3">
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
              claim per address every {SITE.cooldownHours} hours keep it
              running for months.
            </Content>
          </Collapses.Collapse>
          <Collapses.Collapse trigger="Can I send ETH back?">
            <Content>
              Yes, please. The donate-back address is in the footer once the
              faucet is live.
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
