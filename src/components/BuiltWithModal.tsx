import { useEffect, useId, useState } from 'react';
import { CopyButton, Dialog, Divider, EmptyState, Icon, Tag } from '@allxsmith/bestax-bulma';
import type { ClaimResult } from '../api/faucet';
import { LINKS, SITE } from '../config';
import { shortAddress } from '../lib/address';
import { withUtm } from '../lib/utm';
import { SendBackNote } from './SendBackNote';
import { WhaleLoader } from './WhaleLoader';

interface BuiltWithModalProps {
  claim: ClaimResult;
  onClose: () => void;
  /** The faucet wallet's public address, for the send-back ask. None hides it. */
  faucetAddress?: string | null;
  /** Demo mode: the faucet address is made up. */
  isDemo?: boolean;
  /** How long until the demo marks the transaction confirmed. */
  confirmAfterMs?: number;
}

/**
 * Shown after a browser's first successful claim. It's built from bestax
 * parts: a Dialog for the shell and its one Done button, an EmptyState for
 * the centred check (the swimming whale while it sends), amount and status, a CopyButton beside the Etherscan
 * link, the ask to send unused ETH back (with the faucet's address), and a quiet one-line bestax credit under a Divider, with UTM-tagged
 * links to bestax.io and the bestax GitHub repo.
 */
export function BuiltWithModal({
  claim,
  onClose,
  faucetAddress = null,
  isDemo = false,
  confirmAfterMs = 4000,
}: BuiltWithModalProps) {
  const [confirmed, setConfirmed] = useState(false);
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;

  // Placeholder: the real client will watch the transaction receipt.
  useEffect(() => {
    const timer = setTimeout(() => setConfirmed(true), confirmAfterMs);
    return () => clearTimeout(timer);
  }, [confirmAfterMs]);

  const short = shortAddress(claim.txHash);

  return (
    <Dialog
      isOpen
      className="claim-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      showCancel={false}
      confirmText="Done"
      onConfirm={onClose}
      onCancel={onClose}
      message={
        <>
          <EmptyState color="primary" className="py-2">
            {/* One fixed box: the whale swims while it sends, then fades into
                the check in the same spot, so the dialog never changes size. */}
            <div className={`claim-dialog-mark${confirmed ? ' is-confirmed' : ''}`}>
              <WhaleLoader size="medium" className="claim-dialog-whale" />
              <EmptyState.Indicator className="claim-dialog-check">
                <Icon name="check" />
              </EmptyState.Indicator>
            </div>
            <EmptyState.Title id={titleId} className="is-size-3">
              {claim.amountEth} {SITE.network} ETH
            </EmptyState.Title>
            <EmptyState.Description id={descriptionId} className="has-text-grey mb-0">
              is on its way to your wallet
            </EmptyState.Description>
            <div role="status" className="claim-dialog-status">
              {confirmed ? (
                <Tag color="success" isLight isRounded>
                  Confirmed
                </Tag>
              ) : (
                <Tag isRounded>Sending…</Tag>
              )}
            </div>
          </EmptyState>
          <p
            className="is-flex is-align-items-center is-justify-content-center is-flex-wrap-wrap mt-3"
            style={{ gap: '0.5rem' }}
          >
            <span className="has-text-grey">Transaction</span>
            <a
              href={LINKS.etherscanTx(claim.txHash)}
              target="_blank"
              rel="noopener"
              title={`${claim.txHash} on Etherscan`}
              aria-label={`Transaction ${short} on Etherscan`}
            >
              <code>{short}</code>
            </a>
            <CopyButton
              value={claim.txHash}
              size="small"
              color="text"
              showLabel={false}
              labels={{ copy: 'Copy transaction hash' }}
            />
          </p>
          {faucetAddress && (
            <>
              <Divider className="my-4" />
              <SendBackNote address={faucetAddress} isDemo={isDemo} compact />
            </>
          )}
          <Divider className="my-4" />
          <p className="is-size-7 has-text-grey has-text-centered mb-0">
            Built with bestax, an open-source React library for Bulma.{' '}
            <a href={withUtm(LINKS.bestax, 'modal-site')} target="_blank" rel="noopener">
              See bestax.io
            </a>
            {' · '}
            <a href={withUtm(LINKS.bestaxGithub, 'modal-github')} target="_blank" rel="noopener">
              Star on GitHub
            </a>
          </p>
        </>
      }
    />
  );
}
