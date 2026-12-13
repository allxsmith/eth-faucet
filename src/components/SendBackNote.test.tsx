import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SendBackNote } from './SendBackNote';

const ADDRESS = '0x' + '3'.repeat(40);

describe('SendBackNote', () => {
  it('shows nothing until the faucet address is known', () => {
    const { container } = render(<SendBackNote address={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks for unused ETH back, with the whole address, a copy button and an Etherscan link', () => {
    render(<SendBackNote address={ADDRESS} />);
    expect(screen.getByText(/done testing\? send the rest back/i)).toBeInTheDocument();
    expect(screen.getByText(/whatever sepolia eth you don.t use/i)).toBeInTheDocument();
    expect(screen.getByText('0x3333…3333')).toBeInTheDocument();
    expect(screen.queryByText(ADDRESS)).not.toBeInTheDocument();
    expect(screen.getByLabelText(`Faucet address ${ADDRESS}`)).toHaveAttribute('title', ADDRESS);
    expect(screen.getByRole('button', { name: /copy the faucet address/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view on etherscan/i })).toHaveAttribute(
      'href',
      `https://sepolia.etherscan.io/address/${ADDRESS}`
    );
    expect(screen.queryByText('Example address')).not.toBeInTheDocument();
  });

  it('marks a demo address as an example', () => {
    render(<SendBackNote address={ADDRESS} isDemo />);
    expect(screen.getByText('Example address')).toBeInTheDocument();
  });

  it('shortens the address in the compact form but still copies the whole thing', () => {
    render(<SendBackNote address={ADDRESS} compact />);
    expect(screen.getByText('0x3333…3333')).toBeInTheDocument();
    expect(screen.getByLabelText(`Faucet address ${ADDRESS}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy the faucet address/i })).toBeInTheDocument();
  });
});
