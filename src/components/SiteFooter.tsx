import { Column, Columns, Container, CopyButton, Footer } from '@allxsmith/bestax-bulma';
import { LINKS, SITE } from '../config';
import { withUtm } from '../lib/utm';

/** Section 10: footer with donate-back address and links. */
export function SiteFooter() {
  return (
    <Footer>
      <Container>
        <Columns>
          <Column>
            <p className="has-text-weight-semibold">Send leftover ETH back</p>
            {SITE.donateAddress ? (
              <p>
                <code className="mr-2">{SITE.donateAddress}</code>
                <CopyButton value={SITE.donateAddress} size="small" />
              </p>
            ) : (
              <p className="has-text-grey">Address coming when the faucet goes live.</p>
            )}
          </Column>
          <Column>
            <ul>
              <li>
                <a href={SITE.repoUrl} target="_blank" rel="noopener">
                  Faucet source on GitHub
                </a>
              </li>
              <li>
                <a href={withUtm(LINKS.bestax, 'footer')} target="_blank" rel="noopener">
                  bestax.io
                </a>
              </li>
              <li>
                <a href={LINKS.bestaxNpm} target="_blank" rel="noopener">
                  bestax on npm
                </a>
              </li>
            </ul>
          </Column>
          <Column>
            <p>
              Built with{' '}
              <a href={withUtm(LINKS.bestax, 'footer-built-with')} target="_blank" rel="noopener">
                bestax
              </a>
              .
            </p>
            {/* Placeholder wording: match it to the backend's real retention once chosen. */}
            <p className="has-text-grey is-size-7">
              Privacy: the faucet keeps your address and IP only as long as it
              needs to enforce the claim limits.
            </p>
          </Column>
        </Columns>
      </Container>
    </Footer>
  );
}
