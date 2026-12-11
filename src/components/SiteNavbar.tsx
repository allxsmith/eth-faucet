import { useState } from 'react';
import { Navbar, Switch, Tag } from '@allxsmith/bestax-bulma';
import { LINKS, SITE } from '../config';
import { withUtm } from '../lib/utm';
import { WhaleMark } from './CosmicWhale';

interface SiteNavbarProps {
  dark: boolean;
  onDarkChange: (dark: boolean) => void;
}

/** Section 1: Navbar with network badge, links, built-with tag and dark mode. */
export function SiteNavbar({ dark, onDarkChange }: SiteNavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <Navbar hasShadow aria-label="Main navigation">
      <Navbar.Brand>
        <Navbar.Item href="#top">
          <WhaleMark />
          <strong className="ml-2">{SITE.name}</strong>
        </Navbar.Item>
        <Navbar.Burger
          aria-label="Menu"
          aria-expanded={menuOpen}
          active={menuOpen}
          onClick={() => setMenuOpen(open => !open)}
        />
      </Navbar.Brand>
      <Navbar.Menu active={menuOpen}>
        <Navbar.Start>
          <Navbar.Item href="#stats">Stats</Navbar.Item>
          <Navbar.Item href="#rules">Rules</Navbar.Item>
          <Navbar.Item href="#faq">FAQ</Navbar.Item>
          <Navbar.Item href="#privacy">Privacy</Navbar.Item>
          <Navbar.Item href={SITE.repoUrl} target="_blank" rel="noopener">
            GitHub
          </Navbar.Item>
        </Navbar.Start>
        <Navbar.End>
          <Navbar.Item as="div">
            <Tag color="info" isRounded>
              {SITE.network}
            </Tag>
          </Navbar.Item>
          <Navbar.Item
            href={withUtm(LINKS.bestax, 'navbar-tag')}
            target="_blank"
            rel="noopener"
          >
            <Tag color="primary" isLight>
              Built with bestax
            </Tag>
          </Navbar.Item>
          <Navbar.Item as="div">
            <Switch
              color="primary"
              isRounded
              checked={dark}
              onChange={event => onDarkChange(event.target.checked)}
            >
              Dark mode
            </Switch>
          </Navbar.Item>
        </Navbar.End>
      </Navbar.Menu>
    </Navbar>
  );
}
