import { Group, Notification, Tag, Title } from '@allxsmith/bestax-bulma';
import type { ReactNode } from 'react';

interface SectionHeadingProps {
  children: ReactNode;
  /** Demo mode: marks the section's numbers as made up. */
  isDemo?: boolean;
}

/** A live-data section's title, with an "Example data" tag in demo mode. */
export function SectionHeading({ children, isDemo = false }: SectionHeadingProps) {
  return (
    <Group mb="5">
      <Title as="h2" textSize="3">
        {children}
      </Title>
      {isDemo && (
        <Tag color="warning" isLight>
          Example data
        </Tag>
      )}
    </Group>
  );
}

/** Says a section's live numbers couldn't load. Announced to screen readers. */
export function StatsUnavailable({ children }: { children?: ReactNode }) {
  return (
    <Notification color="warning" isLight role="status">
      {children ?? "These numbers couldn't load just now. The page tries again every minute."}
    </Notification>
  );
}
