import { useEffect, useState } from 'react';
import {
  Button,
  Buttons,
  Content,
  CopyButton,
  LinkButton,
  Loader,
  Modal,
  Tag,
} from '@allxsmith/bestax-bulma';
import type { ClaimResult } from '../api/faucet';
import { CREATE_COMMAND, LINKS, SITE } from '../config';
import { shortAddress } from '../lib/address';
import { withUtm } from '../lib/utm';

interface BuiltWithModalProps {
  claim: ClaimResult;
  onClose: () => void;
  /** How long until the demo marks the transaction confirmed. */
  confirmAfterMs?: number;
}

/**
 * Shown after a browser's first successful claim: the payout, then the pitch
 * for bestax, with UTM-tagged links to bestax.io and the bestax GitHub repo.
 */
export function BuiltWithModal({
  claim,
  onClose,
  confirmAfterMs = 4000,
}: BuiltWithModalProps) {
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
        <Buttons>
          <Button
            as="a"
            color="primary"
            href={withUtm(LINKS.bestax, 'modal-site')}
            target="_blank"
            rel="noopener"
          >
            See bestax.io
          </Button>
          <Button
            as="a"
            href={withUtm(LINKS.bestaxGithub, 'modal-github')}
            target="_blank"
            rel="noopener"
          >
            Star it on GitHub
          </Button>
          <LinkButton onClick={onClose}>Close</LinkButton>
        </Buttons>
      }
    >
      <Content>
        <p>
          Transaction <code title={claim.txHash}>{shortAddress(claim.txHash)}</code>{' '}
          <CopyButton value={claim.txHash} size="small" />{' '}
          <a href={LINKS.etherscanTx(claim.txHash)} target="_blank" rel="noopener">
            View on Etherscan
          </a>{' '}
          {confirmed ? (
            <Tag color="success">Confirmed</Tag>
          ) : (
            <Loader aria-label="Waiting for confirmation" />
          )}
        </p>
        <p>
          <strong>Liked this page?</strong> Every button, table and chart on it
          is bestax, an open-source React library for Bulma.
        </p>
        <p>
          Start your own: <code>{CREATE_COMMAND}</code>{' '}
          <CopyButton value={CREATE_COMMAND} size="small" />
        </p>
      </Content>
    </Modal>
  );
}
