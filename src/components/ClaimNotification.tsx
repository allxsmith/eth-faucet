import { CopyButton, Link, Notification, Tag } from "@allxsmith/bestax-bulma";
import type { ClaimResult } from "../api/faucet";
import { LINKS, SITE } from "../config";
import { shortAddress } from "../lib/address";
import { withUtm } from "../lib/utm";

interface ClaimNotificationProps {
  claim: ClaimResult;
  onClose: () => void;
  /** The faucet wallet's public address, for the send-back ask. None hides it. */
  faucetAddress?: string | null;
  /** Demo mode: the faucet address is made up, and the note says so. */
  isDemo?: boolean;
}

/**
 * The quieter note after later claims, once a browser has seen the modal,
 * with the same ask to send unused ETH back to the faucet.
 */
export function ClaimNotification({
  claim,
  onClose,
  faucetAddress = null,
  isDemo = false,
}: ClaimNotificationProps) {
  return (
    <Notification color="success" isLight hasDelete onDelete={onClose} mt="4">
      {claim.amountEth} {SITE.network} ETH is on its way.{" "}
      <Link
        href={LINKS.etherscanTx(claim.txHash)}
        target="_blank"
        rel="noopener"
      >
        View on Etherscan
      </Link>
      . Built with{" "}
      <Link
        href={withUtm(LINKS.bestax, "notification")}
        target="_blank"
        rel="noopener"
      >
        bestax
      </Link>
      .
      {faucetAddress && (
        <>
          {" "}
          Done with it? Send what's left back to{" "}
          <Link
            href={LINKS.etherscanAddress(faucetAddress)}
            target="_blank"
            rel="noopener"
            title={faucetAddress}
            aria-label={`Faucet address ${faucetAddress} on Etherscan`}
          >
            <code className="send-back-address">
              {shortAddress(faucetAddress)}
            </code>
          </Link>{" "}
          <CopyButton
            value={faucetAddress}
            size="small"
            color="text"
            showLabel={false}
            labels={{ copy: "Copy the faucet address" }}
          />{" "}
          so the faucet lasts longer.
          {isDemo && (
            <>
              {" "}
              <Tag color="warning" isLight>
                Example address
              </Tag>
            </>
          )}
        </>
      )}
    </Notification>
  );
}
