import type { MouseEvent, ReactNode } from 'react';
import { Button, Column, Columns, Container, Hero, Icon, SubTitle, Title } from '@allxsmith/bestax-bulma';
import { SITE } from '../config';
import { goToClaim } from '../lib/keepInView';
import { CosmicWhale } from './CosmicWhale';
import { WhaleArt } from './WhaleLoader';

interface HeroSectionProps {
  /** The claim card (section 3) sits inside the hero. */
  children: ReactNode;
}

/**
 * On a phone the card sits below the headline and the whale, so a new
 * visitor sees only the top of its steps. This button takes them straight
 * there. It's a link to #claim, so the browser's own jump is the fallback
 * when the card isn't found, and a modified or middle click still opens it
 * the browser's way (a new tab or window).
 */
function jumpToClaim(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (goToClaim()) event.preventDefault();
}

/** Section 2: Hero with the cosmic whale, the promise and the claim card. */
export function HeroSection({ children }: HeroSectionProps) {
  return (
    <Hero size="medium" id="top" className="cosmic-hero">
      <Hero.Body>
        <Container>
          <Columns isVCentered>
            <Column>
              <Title as="h1" size="1" isSpaced>
                {SITE.network} ETH, spouted from the deep
              </Title>
              <SubTitle as="p" size="4">
                The cosmic whale surfaces with {SITE.dropEth} ETH a claim, every{' '}
                {SITE.cooldownHours} hours, for GitHub Pro and X Premium accounts and
                .eth name owners.
              </SubTitle>
              <Button
                as="a"
                href="#claim"
                onClick={jumpToClaim}
                color="primary"
                size="medium"
                isFullwidth
                visibility="hidden"
                viewport="tablet"
                className="claim-jump"
              >
                <span className="icon">
                  <WhaleArt />
                </span>
                <span>
                  Claim {SITE.dropEth} {SITE.network} ETH
                </span>
                <Icon name="arrow-down" />
              </Button>
              <CosmicWhale className="cosmic-whale" />
            </Column>
            <Column size="5">{children}</Column>
          </Columns>
        </Container>
      </Hero.Body>
    </Hero>
  );
}
