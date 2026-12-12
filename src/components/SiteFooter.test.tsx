import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SiteFooter } from './SiteFooter';

const ADDRESS = '0x' + '2'.repeat(40);

describe('SiteFooter', () => {
  it('says the donate address is coming while there is none', () => {
    render(<SiteFooter />);
    expect(screen.getByText(/address coming when the faucet goes live/i)).toBeInTheDocument();
  });

  it('shows the donate address when one is given', () => {
    render(<SiteFooter donateAddress={ADDRESS} />);
    expect(screen.getByText(ADDRESS)).toBeInTheDocument();
    expect(screen.queryByText(/address coming/i)).not.toBeInTheDocument();
  });
});
