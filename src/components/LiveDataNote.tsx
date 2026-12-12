import { Notification, Tag, Title } from '@allxsmith/bestax-bulma';
import type { ReactNode } from 'react';

interface SectionHeadingProps {
  children: ReactNode;
  /** Demo mode: marks the section's numbers as made up. */
  isDemo?: boolean;
}

/** A live-data section's title, with an "Example data" tag in demo mode. */
export function SectionHeading({ children, isDemo = false }: SectionHeadingProps) {
  return (
    <div className="is-flex is-align-items-center is-flex-wrap-wrap mb-5">
      <Title as="h2" size="3" mb="0" mr="3">
        {children}
      </Title>
      {isDemo && (
        <Tag color="warning" isLight>
          Example data
        </Tag>
      )}
    </div>
  );
}

/** The worker's daily budget of chain reads is spent, so these wait for 00:00 UTC. */
export const PAUSED_TEXT =
  'Live chain reads are paused until 00:00 UTC, to keep the faucet within its daily budget.';

/** Says a section's live numbers couldn't load. Announced to screen readers. */
export function StatsUnavailable({ children }: { children?: ReactNode }) {
  return (
    <Notification color="warning" isLight role="status">
      {children ?? "These numbers couldn't load just now. The page tries again every minute."}
    </Notification>
  );
}
