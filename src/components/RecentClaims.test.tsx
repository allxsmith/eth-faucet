import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RecentClaims } from './RecentClaims';

describe('RecentClaims', () => {
  it('shows the placeholder payouts by default', () => {
    render(<RecentClaims />);
    expect(screen.getAllByRole('link', { name: /etherscan/i })).toHaveLength(20);
  });

  it('shows an empty state when there are no claims', () => {
    render(<RecentClaims claims={[]} />);
    expect(screen.getByText(/no claims yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /etherscan/i })).not.toBeInTheDocument();
  });
});
