import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActivitySection } from './ActivitySection';

describe('ActivitySection', () => {
  it('announces that the charts are loading', () => {
    render(<ActivitySection stats={{ status: 'loading' }} />);
    const loading = screen.getByRole('status', { name: 'Loading activity' });
    expect(loading).toHaveAttribute('aria-busy', 'true');
  });
});
