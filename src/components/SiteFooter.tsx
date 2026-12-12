import { Column, Columns, Container, CopyButton, Footer } from '@allxsmith/bestax-bulma';
import { LINKS, SITE } from '../config';
import { withUtm } from '../lib/utm';

interface SiteFooterProps {
  /** Where people can send leftover ETH. Empty hides the address. */
  donateAddress?: string;
}

/** Section 10: footer with donate-back address and links. */
export function SiteFooter({ donateAddress = SITE.donateAddress }: SiteFooterProps) {
  return (
    <Footer>
      <Container>
        <Columns>
          <Column>
            <p className="has-text-weight-semibold">Send leftover ETH back</p>
            {donateAddress ? (
              <p>
                <code className="mr-2">{donateAddress}</code>
                <CopyButton value={donateAddress} size="small" />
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
            <p className="has-text-grey is-size-7">
              Privacy: we keep a one-way account fingerprint for 24 hours and
              never store your wallet address. <a href="#privacy">Details</a>
            </p>
          </Column>
        </Columns>
      </Container>
    </Footer>
  );
}
