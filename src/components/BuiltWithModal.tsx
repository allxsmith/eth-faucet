import { useEffect, useState } from 'react';
import { Button, Buttons, Content, CopyButton, Loader, Modal, Tag } from '@allxsmith/bestax-bulma';
import type { ClaimResult } from '../api/faucet';
import { LINKS, SITE } from '../config';
import { shortAddress } from '../lib/address';
import { withUtm } from '../lib/utm';

interface BuiltWithModalProps {
  claim: ClaimResult;
  onClose: () => void;
  /** How long until the demo marks the transaction confirmed. */
  confirmAfterMs?: number;
}

/**
 * Shown after a browser's first successful claim: the payout on one quiet
 * line, then one short line about bestax, with UTM-tagged links to bestax.io
 * and the bestax GitHub repo.
 */
export function BuiltWithModal({ claim, onClose, confirmAfterMs = 4000 }: BuiltWithModalProps) {
  const [confirmed, setConfirmed] = useState(false);

  // Placeholder: the real client will watch the transaction receipt.
  useEffect(() => {
    const timer = setTimeout(() => setConfirmed(true), confirmAfterMs);
    return () => clearTimeout(timer);
  }, [confirmAfterMs]);

  return (
    <Modal
      active
      type="card"
      onClose={onClose}
      modalCardTitle={`${claim.amountEth} ${SITE.network} ETH is on its way`}
      modalCardFoot={
        <Buttons isRight className="is-flex-grow-1">
          <Button color="primary" onClick={onClose}>
            Done
          </Button>
        </Buttons>
      }
    >
      <Content>
        <p className="is-flex is-align-items-center is-flex-wrap-wrap" style={{ gap: '0.5rem' }}>
          <span className="has-text-grey">Transaction</span>
          <a
            href={LINKS.etherscanTx(claim.txHash)}
            target="_blank"
            rel="noopener"
            title={`${claim.txHash} on Etherscan`}
            aria-label={`Transaction ${shortAddress(claim.txHash)} on Etherscan`}
          >
            <code>{shortAddress(claim.txHash)}</code>
          </a>
          <CopyButton
            value={claim.txHash}
            size="small"
            color="text"
            showLabel={false}
            labels={{ copy: 'Copy transaction hash' }}
          />
          {confirmed ? (
            <Tag color="success" isLight>
              Confirmed
            </Tag>
          ) : (
            <Loader aria-label="Waiting for confirmation" />
          )}
        </p>
        <p className="is-size-7 has-text-grey mb-0">
          Built with bestax, an open-source React library for Bulma.{' '}
          <a href={withUtm(LINKS.bestax, 'modal-site')} target="_blank" rel="noopener">
            See bestax.io
          </a>
          {' · '}
          <a href={withUtm(LINKS.bestaxGithub, 'modal-github')} target="_blank" rel="noopener">
            Star on GitHub
          </a>
        </p>
      </Content>
    </Modal>
  );
}
