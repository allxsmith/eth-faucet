import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { STORY_FAUCET_ADDRESS, storyStats, storyStatsState } from '../stories/fakeFaucet';
import { StatsSection } from './StatsSection';

/** The figure shown for a stat, found by its label. */
function figure(label: RegExp) {
  return screen.getByText(label).closest('div')!.querySelector('dd')!.textContent;
}

describe('StatsSection', () => {
  it('shows the balance, what was claimed and what is left under both caps', () => {
    const data = {
      ...storyStats('ready'),
      balanceEth: 48.25,
      last24h: { claims: 3, claimedEth: 7.5, capEth: 250, leftEth: 242.5 },
      ensToday: { capEth: 25, leftEth: 22.5 },
    };
    render(<StatsSection stats={{ status: 'ready', data, isDemo: false }} />);
    expect(figure(/faucet balance/i)).toContain('48.25');
    expect(figure(/claimed, last 24h/i)).toContain('7.5');
    expect(screen.getByText('3 claims')).toBeInTheDocument();
    expect(figure(/left in 24h cap/i)).toContain('242.5');
    expect(screen.getByText(/of 250 eth for everyone/i)).toBeInTheDocument();
    expect(figure(/ens share left/i)).toContain('22.5');
    expect(screen.getByRole('link', { name: /faucet wallet on etherscan/i })).toHaveAttribute(
      'href',
      `https://sepolia.etherscan.io/address/${STORY_FAUCET_ADDRESS}`
    );
  });

  it('shows the ETH paid out and the number of claims since the start', () => {
    const data = { ...storyStats('ready'), allTime: { claims: 1048, paidEth: 2612.5 } };
    render(<StatsSection stats={{ status: 'ready', data, isDemo: false }} />);
    expect(figure(/paid out, all time/i)).toContain('2,612.5');
    expect(screen.getByText(/since dec 13, 2026/i)).toBeInTheDocument();
    expect(figure(/claims, all time/i)).toContain('1,048');
    expect(screen.getByText(/test sends not counted/i)).toBeInTheDocument();
  });

  it('says the all-time numbers are unavailable when the answer has none', () => {
    const data = { ...storyStats('ready'), allTime: null };
    render(<StatsSection stats={{ status: 'ready', data, isDemo: false }} />);
    expect(figure(/paid out, all time/i)).toBe('Unavailable');
    expect(figure(/claims, all time/i)).toBe('Unavailable');
    expect(screen.queryByText(/test sends not counted/i)).not.toBeInTheDocument();
  });

  it('says the balance is unavailable when the RPC did not answer, and keeps the counts', () => {
    render(<StatsSection stats={storyStatsState('partial')} />);
    expect(figure(/faucet balance/i)).toBe('Unavailable');
    expect(figure(/left in 24h cap/i)).toContain('67.5');
  });

  it('keeps the labels short enough to sit on one line beside each other', () => {
    render(<StatsSection stats={storyStatsState('ready')} />);
    for (const label of screen.getAllByRole('term')) expect(label.textContent!.length).toBeLessThanOrEqual(24);
  });

  it('says when ENS sign-in is off', () => {
    const data = { ...storyStats('ready'), ensToday: null };
    render(<StatsSection stats={{ status: 'ready', data, isDemo: false }} />);
    expect(figure(/ens share left/i)).toBe('Off');
  });

  it('marks the numbers as busy while they load', () => {
    const { container } = render(<StatsSection stats={{ status: 'loading' }} />);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBeGreaterThanOrEqual(6);
  });

  it('says when the numbers could not load', () => {
    render(<StatsSection stats={{ status: 'error' }} />);
    expect(screen.getByRole('status')).toHaveTextContent(/couldn.t load/i);
  });

  it('tags made-up numbers in demo mode', () => {
    render(<StatsSection stats={storyStatsState('ready', true)} />);
    expect(screen.getByText(/example data/i)).toBeInTheDocument();
  });
});
