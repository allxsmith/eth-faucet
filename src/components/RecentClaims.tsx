import {
  Container,
  CopyButton,
  DataTable,
  EmptyState,
  Section,
  Tag,
  type DataTableColumn,
} from '@allxsmith/bestax-bulma';
import type { RecentPayout } from '../api/faucet';
import { LINKS } from '../config';
import { shortAddress } from '../lib/address';
import { timeAgo } from '../lib/timeAgo';
import type { StatsState } from '../lib/useFaucetStats';
import { PAUSED_TEXT, SectionHeading, StatsUnavailable } from './LiveDataNote';

/** A payout as the table shows it. */
export interface ClaimRow {
  id: string;
  address: string;
  amountEth: number;
  when: string;
  status: RecentPayout['status'];
  txHash: string;
}

const columns: DataTableColumn<ClaimRow>[] = [
  {
    id: 'address',
    header: 'Address',
    accessor: 'address',
    cell: row => (
      <span className="is-flex is-align-items-center">
        <code className="mr-2" title={row.address}>
          {shortAddress(row.address)}
        </code>
        <CopyButton value={row.address} size="small" />
      </span>
    ),
  },
  {
    id: 'amount',
    header: 'Amount',
    accessor: 'amountEth',
    format: value => `${value} ETH`,
  },
  {
    id: 'when',
    header: 'When',
    accessor: 'when',
  },
  {
    id: 'status',
    header: 'Status',
    accessor: 'status',
    cell: row => (
      <Tag color={row.status === 'confirmed' ? 'success' : 'warning'} isLight>
        {row.status}
      </Tag>
    ),
  },
  {
    id: 'tx',
    header: 'Transaction',
    cell: row => (
      <a href={LINKS.etherscanTx(row.txHash)} target="_blank" rel="noopener">
        Etherscan
      </a>
    ),
  },
];

interface RecentClaimsProps {
  stats: StatsState;
  /** Unix seconds that "2 minutes ago" counts from. Defaults to when the page got the numbers. */
  now?: number;
}

/**
 * Section 6: the last 20 payouts, as anyone can see them on-chain. Only the
 * recipient, amount and time: never which account claimed.
 */
export function RecentClaims({ stats, now }: RecentClaimsProps) {
  const data = stats.status === 'ready' ? stats.data : null;
  const current = now ?? (stats.status === 'ready' ? stats.readAt : undefined) ?? data?.updatedAt ?? 0;
  const rows: ClaimRow[] =
    data?.recent?.map(payout => ({
      id: payout.hash,
      address: payout.to,
      amountEth: payout.amountEth,
      when: timeAgo(payout.timestamp, Math.max(current, payout.timestamp)),
      status: payout.status,
      txHash: payout.hash,
    })) ?? [];
  const unavailable = stats.status === 'error' || (data !== null && data.recent === null);

  return (
    <Section id="claims">
      <Container>
        <SectionHeading isDemo={stats.status === 'ready' && stats.isDemo}>Recent claims</SectionHeading>
        {unavailable ? (
          <StatsUnavailable>
            {data?.chainReadsPaused ? PAUSED_TEXT : "The recent payouts couldn't load just now."}{' '}
            {data?.faucetAddress && (
              <a href={LINKS.etherscanAddress(data.faucetAddress)} target="_blank" rel="noopener">
                See them on Etherscan
              </a>
            )}
          </StatsUnavailable>
        ) : (
          <DataTable<ClaimRow>
            caption="The last 20 payouts, as the chain shows them"
            columns={columns}
            data={rows}
            loading={stats.status === 'loading'}
            isStriped
            isHoverable
            isFullwidth
            isResponsive
            empty={<EmptyState title="No claims yet" description="Be the first to claim." />}
          />
        )}
      </Container>
    </Section>
  );
}
