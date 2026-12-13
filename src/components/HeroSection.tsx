import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Button, Column, Columns, Container, Hero, Icon, Reveal, SubTitle, Title } from '@allxsmith/bestax-bulma';
import { SITE } from '../config';
import { arrivedAtClaim, goToClaim } from '../lib/keepInView';
import { useRevealed } from '../lib/useRevealed';
import { HeroStars } from './HeroStars';
import { WhaleButton } from './WhaleButton';
import { WhaleArt } from './WhaleLoader';

interface HeroSectionProps {
  /** The claim card (section 3) sits inside the hero. */
  children: ReactNode;
}

/** The bestax Reveal that holds the claim card. */
const CLAIM_REVEAL_ID = 'claim-reveal';

/**
 * How much of the card has to be in view to reveal it. Until the visitor
 * scrolls or taps, all of it: on a tall phone the top of the card already
 * peeks in under the whale, and that peek shouldn't reveal it and take the
 * button away before they've done anything. A card too tall for the screen
 * can never be all in view, so Reveal falls back to any of it, but on a
 * screen that short the card starts well below the fold. After that, the
 * usual share, so it fades up as they scroll to it.
 */
const SHARE_BEFORE_SCROLL = 1;
const SHARE_AFTER_SCROLL = 0.15;

/**
 * On a phone the card sits below the headline and the whale, so a new
 * visitor would see only the top of its steps. Instead the card stays hidden
 * until it's wanted: this button takes them down to it, and the card fades up
 * as it comes into view (scrolling there does the same). It's a link to
 * #claim, so the browser's own jump is the fallback when the card isn't
 * found, and a modified or middle click still opens it the browser's way (a
 * new tab or window).
 */
function jumpToClaim(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (goToClaim()) event.preventDefault();
}

/**
 * Section 2: Hero with the cosmic whale (click it for a trick), the promise
 * and the claim card, under a sky with hidden stars.
 */
export function HeroSection({ children }: HeroSectionProps) {
  // Opened at the card (back from GitHub or X, or a #claim link): it shows
  // from the start, with no reveal and no button. Read once, before the claim
  // card clears the sign-in result from the address.
  const [openAtStart] = useState(() => typeof window !== 'undefined' && arrivedAtClaim(window.location));
  // Once the card has been revealed it stays, and the button goes. The
  // button keeps its place as it fades, so the page doesn't jump.
  const revealed = useRevealed(CLAIM_REVEAL_ID, !openAtStart) || openAtStart;
  // Whether the visitor has scrolled yet (the button's jump scrolls too).
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (openAtStart || scrolled) return undefined;
    const onScroll = () => setScrolled(true);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [openAtStart, scrolled]);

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
                onClick={event => {
                  setScrolled(true);
                  jumpToClaim(event);
                }}
                color="primary"
                size="medium"
                isFullwidth
                visibility="hidden"
                viewport="tablet"
                className={revealed ? 'claim-jump is-spent' : 'claim-jump'}
              >
                <span className="icon">
                  <WhaleArt />
                </span>
                <span>
                  Claim {SITE.dropEth} {SITE.network} ETH
                </span>
                <Icon name="arrow-down" />
              </Button>
              <WhaleButton />
            </Column>
            <Column size="5">
              {openAtStart ? (
                children
              ) : (
                // Hidden on phones until they scroll or tap down to it; tablets
                // and desktops show it beside the headline as before (index.css).
                <Reveal
                  id={CLAIM_REVEAL_ID}
                  className="claim-reveal"
                  animation="fade-up"
                  threshold={scrolled ? SHARE_AFTER_SCROLL : SHARE_BEFORE_SCROLL}
                >
                  {children}
                </Reveal>
              )}
            </Column>
          </Columns>
        </Container>
      </Hero.Body>
      <HeroStars />
    </Hero>
  );
}
