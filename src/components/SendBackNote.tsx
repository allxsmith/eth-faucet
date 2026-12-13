import {
  Code,
  CopyButton,
  Group,
  Link,
  Message,
  Paragraph,
  Tag,
} from "@allxsmith/bestax-bulma";
import { LINKS, SITE } from "../config";
import { shortAddress } from "../lib/address";

interface SendBackNoteProps {
  /** The faucet wallet's public address, from /api/stats. Nothing shows without one. */
  address: string | null | undefined;
  /** Demo mode: the address is made up, and the note says so. */
  isDemo?: boolean;
  /**
   * The short form for the success pop-up: one line and a shortened address,
   * no Message box around it.
   */
  compact?: boolean;
}

/**
 * Asks people to send back the Sepolia ETH they don't use, with the faucet
 * wallet's address (shortened like Etherscan's, 0x1234…abcd, with the full
 * address in its title and for screen readers), a CopyButton that copies the
 * whole address and an Etherscan link. The full form sits
 * under "Faucet at a glance" (id `send-back`, which the FAQ links); the
 * compact form goes in the success pop-up after a claim.
 */
export function SendBackNote({
  address,
  isDemo = false,
  compact = false,
}: SendBackNoteProps) {
  if (!address) return null;

  const demoTag = isDemo && (
    <Tag color="warning" isLight>
      Example address
    </Tag>
  );
  const copy = (
    <CopyButton
      value={address}
      size="small"
      color="text"
      showLabel={false}
      labels={{ copy: "Copy the faucet address" }}
    />
  );
  const etherscan = (
    <Link href={LINKS.etherscanAddress(address)} target="_blank" rel="noopener">
      View on Etherscan
    </Link>
  );

  if (compact) {
    return (
      <div className="send-back-compact has-text-centered">
        <Paragraph textSize="6" mb="2">
          Done testing? Send any {SITE.network} ETH you don't need back to the
          faucet, so it lasts longer for the next person.
        </Paragraph>
        <Group
          gap="2"
          className="is-justify-content-center is-align-items-center"
        >
          <Code
            className="send-back-address"
            title={address}
            aria-label={`Faucet address ${address}`}
          >
            {shortAddress(address)}
          </Code>
          {copy}
          {etherscan}
          {demoTag}
        </Group>
      </div>
    );
  }

  return (
    <Message
      id="send-back"
      color="primary"
      title="Done testing? Send the rest back"
      mt="5"
      className="send-back-note"
    >
      <Paragraph mb="3">
        Keep what you need. Whatever {SITE.network} ETH you don't use, send it
        back to the faucet's wallet below and the whale keeps swimming for the
        next developer. Every drop returned is another claim for someone else.
      </Paragraph>
      <Group gap="2" className="is-align-items-center">
        <Code
          className="send-back-address"
          title={address}
          aria-label={`Faucet address ${address}`}
        >
          {shortAddress(address)}
        </Code>
        {copy}
        {etherscan}
        {demoTag}
      </Group>
    </Message>
  );
}
