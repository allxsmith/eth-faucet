import type { ReactNode } from 'react';
import { Column, Columns, Container, Hero, SubTitle, Title } from '@allxsmith/bestax-bulma';
import { SITE } from '../config';
import { CosmicWhale } from './CosmicWhale';

interface HeroSectionProps {
  /** The claim card (section 3) sits inside the hero. */
  children: ReactNode;
}

/** Section 2: Hero with the cosmic whale, the promise and the claim card. */
export function HeroSection({ children }: HeroSectionProps) {
  return (
    <Hero size="medium" id="top" className="cosmic-hero">
      <Hero.Body>
        <Container>
          <Columns isVCentered>
            <Column>
              <Title as="h1" size="1" textColor="white-bis">
                {SITE.network} ETH, spouted from the deep
              </Title>
              <SubTitle as="p" size="4" textColor="grey-lighter">
                The cosmic whale surfaces with {SITE.dropEth} ETH a claim, every{' '}
                {SITE.cooldownHours} hours, for GitHub Pro and X Premium accounts and
                .eth name owners.
              </SubTitle>
              <CosmicWhale className="cosmic-whale" />
            </Column>
            <Column size="5">{children}</Column>
          </Columns>
        </Container>
      </Hero.Body>
    </Hero>
  );
}
