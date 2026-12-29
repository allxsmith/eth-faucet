import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { STORY_FAUCET_ADDRESS, STORY_NOW, storyStats, storyStatsState } from '../stories/fakeFaucet';
import { RecentClaims } from './RecentClaims';

describe('RecentClaims', () => {
  it('lists the recent payouts with Etherscan links and how long ago they went out', () => {
    const data = storyStats('ready');
    const [first] = data.recent!;
    render(<RecentClaims stats={{ status: 'ready', data, isDemo: false }} now={STORY_NOW} />);
    const links = screen.getAllByRole('link', { name: /^etherscan$/i });
    expect(links).toHaveLength(20);
    expect(links[0]).toHaveAttribute('href', `https://sepolia.etherscan.io/tx/${first.hash}`);
    const firstRow = screen.getAllByRole('row')[1];
    expect(within(firstRow).getByText('1 min ago')).toBeInTheDocument();
    expect(within(firstRow).getByText('pending')).toBeInTheDocument();
    expect(screen.queryByText(/example data/i)).not.toBeInTheDocument();
  });

  it('tags made-up payouts in demo mode', () => {
    render(<RecentClaims stats={storyStatsState('ready', true)} />);
    expect(screen.getByText(/example data/i)).toBeInTheDocument();
    // Made-up rows aren't Etherscan's data.
    expect(screen.queryByRole('link', { name: /powered by etherscan/i })).not.toBeInTheDocument();
  });

  it('credits Etherscan under the payouts it supplied', () => {
    render(<RecentClaims stats={storyStatsState('ready')} now={STORY_NOW} />);
    const credit = screen.getByRole('link', { name: 'Powered by Etherscan.io APIs' });
    expect(credit).toHaveAttribute('href', 'https://etherscan.io');
    expect(credit).toHaveAttribute('rel', 'noopener');
  });

  it('shows an empty state when there are no payouts', () => {
    render(<RecentClaims stats={storyStatsState('empty')} />);
    expect(screen.getByText(/no claims yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /etherscan/i })).not.toBeInTheDocument();
  });

  it('says when the payouts could not load, and links the wallet instead', () => {
    render(<RecentClaims stats={storyStatsState('partial')} />);
    expect(screen.getByRole('status')).toHaveTextContent(/couldn.t load/i);
    expect(screen.getByRole('link', { name: /see them on etherscan/i })).toHaveAttribute(
      'href',
      `https://sepolia.etherscan.io/address/${STORY_FAUCET_ADDRESS}`
    );
  });

  it('counts "ago" from now, not from when the numbers were read', () => {
    const data = storyStats('ready');
    render(<RecentClaims stats={{ status: 'ready', data, isDemo: false }} now={STORY_NOW + 600} />);
    expect(within(screen.getAllByRole('row')[1]).getByText('11 min ago')).toBeInTheDocument();
  });

  it('says so when the stats call failed', () => {
    render(<RecentClaims stats={{ status: 'error' }} />);
    expect(screen.getByRole('status')).toHaveTextContent(/couldn.t load/i);
  });
});
