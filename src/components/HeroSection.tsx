import type { ReactNode } from 'react';
import { Column, Columns, Container, Hero, SubTitle, Title } from '@allxsmith/bestax-bulma';
import { SITE } from '../config';

interface HeroSectionProps {
  /** The claim card (section 3) sits inside the hero. */
  children: ReactNode;
}

/** Section 2: Hero with the headline, the promise and the claim card. */
export function HeroSection({ children }: HeroSectionProps) {
  return (
    <Hero color="primary" size="medium" id="top">
      <Hero.Body>
        <Container>
          <Columns isVCentered>
            <Column>
              <Title as="h1" size="1">
                Real-sized {SITE.network} drops
              </Title>
              <SubTitle as="p" size="4">
                {SITE.dropEth} ETH a claim, every {SITE.cooldownHours} hours. No
                mainnet balance needed.
              </SubTitle>
            </Column>
            <Column size="5">{children}</Column>
          </Columns>
        </Container>
      </Hero.Body>
    </Hero>
  );
}
