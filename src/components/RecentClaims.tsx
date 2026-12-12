import {
  Container,
  CopyButton,
  DataTable,
  EmptyState,
  Section,
  Tag,
  Title,
  type DataTableColumn,
} from '@allxsmith/bestax-bulma';
import { LINKS } from '../config';
import { recentClaims, type ClaimRow } from '../data/placeholder';
import { shortAddress } from '../lib/address';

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
    accessor: 'minutesAgo',
    format: value => `${value} min ago`,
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
  /** The rows to show. Placeholder rows until the backend serves real ones. */
  claims?: ClaimRow[];
}

/** Section 6: the last 20 payouts. Placeholder rows for now. */
export function RecentClaims({ claims = recentClaims }: RecentClaimsProps) {
  return (
    <Section id="claims">
      <Container>
        <Title as="h2" size="3">
          Recent claims
        </Title>
        <DataTable<ClaimRow>
          caption="The last 20 payouts"
          columns={columns}
          data={claims}
          isStriped
          isHoverable
          isFullwidth
          isResponsive
          empty={
            <EmptyState
              title="No claims yet"
              description="Be the first to claim."
            />
          }
        />
      </Container>
    </Section>
  );
}
