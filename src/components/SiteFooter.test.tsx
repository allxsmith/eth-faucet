import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { SiteFooter } from './SiteFooter';

const ADDRESS = '0x' + '2'.repeat(40);

describe('SiteFooter', () => {
  it('says the address shows once the numbers load while there is none', () => {
    render(<SiteFooter />);
    expect(screen.getByText(/address shows here once the page.s numbers load/i)).toBeInTheDocument();
  });

  it('shows the donate address when one is given', () => {
    render(<SiteFooter donateAddress={ADDRESS} />);
    // Shortened like Etherscan so it stays on one line; the full address is
    // still there for screen readers and on hover.
    expect(screen.getByText('0x2222…2222')).toBeInTheDocument();
    expect(screen.queryByText(ADDRESS)).not.toBeInTheDocument();
    expect(screen.getByLabelText(`Faucet address ${ADDRESS}`)).toHaveAttribute('title', ADDRESS);
    expect(screen.getByRole('button', { name: /copy the faucet address/i })).toBeInTheDocument();
    expect(screen.queryByText(/once the page.s numbers load/i)).not.toBeInTheDocument();
  });

  it('lists the project links as a list screen readers announce', () => {
    render(<SiteFooter />);
    const list = screen.getByRole('list');
    // Safari drops a <ul>'s list role once Bulma hides its bullets; bestax's
    // UnorderedList puts it back.
    expect(list).toHaveAttribute('role', 'list');
    const links = within(list).getAllByRole('listitem');
    expect(links.map(item => item.textContent)).toEqual([
      'Faucet source on GitHub',
      'bestax.io',
      'bestax on npm',
    ]);
  });

  it('marks a demo address as an example', () => {
    render(<SiteFooter donateAddress={ADDRESS} isDemo />);
    expect(screen.getByText('Example address')).toBeInTheDocument();
  });
});
