import { Link, Notification } from '@allxsmith/bestax-bulma';
import type { ClaimResult } from '../api/faucet';
import { LINKS, SITE } from '../config';
import { withUtm } from '../lib/utm';

interface ClaimNotificationProps {
  claim: ClaimResult;
  onClose: () => void;
}

/** The quieter note after later claims, once a browser has seen the modal. */
export function ClaimNotification({ claim, onClose }: ClaimNotificationProps) {
  return (
    <Notification color="success" isLight hasDelete onDelete={onClose} mt="4">
      {claim.amountEth} {SITE.network} ETH is on its way.{' '}
      <Link href={LINKS.etherscanTx(claim.txHash)} target="_blank" rel="noopener">
        View on Etherscan
      </Link>
      . Built with{' '}
      <Link href={withUtm(LINKS.bestax, 'notification')} target="_blank" rel="noopener">
        bestax
      </Link>
      .
    </Notification>
  );
}
