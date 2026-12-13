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
  Tag,
  UnorderedList,
} from "@allxsmith/bestax-bulma";
import { LINKS, SITE } from "../config";
import { shortAddress } from "../lib/address";
import { withUtm } from "../lib/utm";

interface SiteFooterProps {
  /**
   * Where people can send leftover ETH: the faucet wallet's public address
   * from /api/stats. Empty (before the numbers load) hides it.
   */
  donateAddress?: string;
  /** Demo mode: the address is made up, and the footer says so. */
  isDemo?: boolean;
}

/** Section 10: footer with the faucet's send-back address and links. */
export function SiteFooter({
  donateAddress = "",
  isDemo = false,
}: SiteFooterProps) {
  return (
    <Footer>
      <Container>
        <Columns>
          <Column>
            <Paragraph textWeight="semibold">Send leftover ETH back</Paragraph>
            {donateAddress ? (
              <Group gap="2">
                <Code
                  className="send-back-address"
                  title={donateAddress}
                  aria-label={`Faucet address ${donateAddress}`}
                >
                  {shortAddress(donateAddress)}
                </Code>
                <CopyButton
                  value={donateAddress}
                  size="small"
                  labels={{ copy: "Copy the faucet address" }}
                />
                {isDemo && (
                  <Tag color="warning" isLight>
                    Example address
                  </Tag>
                )}
              </Group>
            ) : (
              <Paragraph textColor="grey">
                The faucet's address shows here once the page's numbers load.
              </Paragraph>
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
                <Link
                  href={withUtm(LINKS.bestax, "footer")}
                  target="_blank"
                  rel="noopener"
                >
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
              Built with{" "}
              <Link
                href={withUtm(LINKS.bestax, "footer-built-with")}
                target="_blank"
                rel="noopener"
              >
                bestax
              </Link>
              .
            </Paragraph>
            <Paragraph textColor="grey" textSize="7">
              Privacy: we keep a one-way account fingerprint for 24 hours and
              never store your wallet address.{" "}
              <Link href="#privacy">Details</Link>
            </Paragraph>
          </Column>
        </Columns>
      </Container>
    </Footer>
  );
}
