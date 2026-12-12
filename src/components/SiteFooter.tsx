import {
  Code,
  Column,
  Columns,
  Container,
  CopyButton,
  Footer,
  Group,
  Link,
  Paragraph,
  UnorderedList,
} from '@allxsmith/bestax-bulma';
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
            <Paragraph textWeight="semibold">Send leftover ETH back</Paragraph>
            {donateAddress ? (
              <Group gap="2">
                <Code>{donateAddress}</Code>
                <CopyButton value={donateAddress} size="small" />
              </Group>
            ) : (
              <Paragraph textColor="grey">Address coming when the faucet goes live.</Paragraph>
            )}
          </Column>
          <Column>
            <UnorderedList>
              <UnorderedList.Item>
                <Link href={SITE.repoUrl} target="_blank" rel="noopener">
                  Faucet source on GitHub
                </Link>
              </UnorderedList.Item>
              <UnorderedList.Item>
                <Link href={withUtm(LINKS.bestax, 'footer')} target="_blank" rel="noopener">
                  bestax.io
                </Link>
              </UnorderedList.Item>
              <UnorderedList.Item>
                <Link href={LINKS.bestaxNpm} target="_blank" rel="noopener">
                  bestax on npm
                </Link>
              </UnorderedList.Item>
            </UnorderedList>
          </Column>
          <Column>
            <Paragraph>
              Built with{' '}
              <Link
                href={withUtm(LINKS.bestax, 'footer-built-with')}
                target="_blank"
                rel="noopener"
                textTransform="underlined"
              >
                bestax
              </Link>
              .
            </Paragraph>
            <Paragraph textColor="grey" textSize="7">
              Privacy: we keep a one-way account fingerprint for 24 hours and
              never store your wallet address.{' '}
              <Link href="#privacy" textTransform="underlined">
                Details
              </Link>
            </Paragraph>
          </Column>
        </Columns>
      </Container>
    </Footer>
  );
}
