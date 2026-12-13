import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createDemoFaucet } from '../api/faucet';
import { SignInPanel } from './SignInPanel';

function renderPanel(providers: Parameters<typeof SignInPanel>[0]['providers']) {
  render(
    <SignInPanel
      client={createDemoFaucet()}
      providers={providers}
      signedIn={null}
      onChange={vi.fn()}
      onError={vi.fn()}
    />
  );
}

describe('SignInPanel', () => {
  it('offers one full-width button per sign-in, in order', () => {
    renderPanel(['github', 'x', 'ens']);
    const names = screen.getAllByRole('button').map(button => button.textContent);
    expect(names).toEqual(['GitHub Pro', 'X Premium', 'ENS name']);
    // Full width so a stacked button never sits shorter than the row above it.
    for (const button of screen.getAllByRole('button')) expect(button).toHaveClass('is-fullwidth');
  });

  it('leaves X out when it is off', () => {
    renderPanel(['github', 'ens']);
    expect(screen.queryByRole('button', { name: /x premium/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('keeps the prompt and the small grey privacy note with its link', () => {
    renderPanel(['github', 'x', 'ens']);
    expect(screen.getByText('Verify with one of these to claim:')).toHaveClass('mb-2');
    const link = screen.getByRole('link', { name: 'What we keep' });
    expect(link).toHaveAttribute('href', '#privacy');
    const note = link.closest('p');
    expect(note).toHaveClass('is-size-7', 'has-text-grey');
  });
});
