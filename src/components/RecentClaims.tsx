import {
  Code,
  Container,
  CopyButton,
  DataTable,
  EmptyState,
  Group,
  Link,
  Paragraph,
  Section,
  Tag,
  type DataTableColumn,
} from '@allxsmith/bestax-bulma';
import type { RecentPayout } from '../api/faucet';
import { LINKS } from '../config';
import { shortAddress } from '../lib/address';
import { timeAgo } from '../lib/timeAgo';
import type { StatsState } from '../lib/useFaucetStats';
import { SectionHeading, StatsUnavailable } from './LiveDataNote';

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
      <Group gap="2">
        <Code title={row.address}>{shortAddress(row.address)}</Code>
        <CopyButton value={row.address} size="small" />
      </Group>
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
      <Link href={LINKS.etherscanTx(row.txHash)} target="_blank" rel="noopener">
        Etherscan
      </Link>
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
  // Etherscan's free plan asks for this credit wherever its data shows. Demo rows are made up.
  const showCredit = stats.status === 'ready' && !stats.isDemo && rows.length > 0;
  const unavailable = stats.status === 'error' || (data !== null && data.recent === null);

  return (
    <Section id="claims">
      <Container>
        <SectionHeading isDemo={stats.status === 'ready' && stats.isDemo}>Recent claims</SectionHeading>
        {unavailable ? (
          <StatsUnavailable>
            The recent payouts couldn't load just now.{' '}
            {data?.faucetAddress && (
              <Link href={LINKS.etherscanAddress(data.faucetAddress)} target="_blank" rel="noopener">
                See them on Etherscan
              </Link>
            )}
          </StatsUnavailable>
        ) : (
          <>
            <DataTable<ClaimRow>
              caption="The last 20 payouts, as the chain shows them"
              columns={columns}
              data={rows}
              loading={stats.status === 'loading'}
              isStriped
              isHoverable
              isFullwidth
              isResponsive
              className="recent-claims"
              empty={<EmptyState title="No claims yet" description="Be the first to claim." />}
            />
            {showCredit && (
              <Paragraph textSize="7" mt="3">
                <Link href={LINKS.etherscan} target="_blank" rel="noopener">
                  Powered by Etherscan.io APIs
                </Link>
              </Paragraph>
            )}
          </>
        )}
      </Container>
    </Section>
  );
}
