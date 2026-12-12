import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SectionHeading } from './LiveDataNote';

describe('SectionHeading', () => {
  it('marks made-up numbers in demo mode', () => {
    render(<SectionHeading isDemo>Activity</SectionHeading>);
    expect(screen.getByRole('heading', { level: 2, name: 'Activity' })).toBeInTheDocument();
    expect(screen.getByText('Example data')).toBeInTheDocument();
  });

  it('shows only the heading with live numbers', () => {
    render(<SectionHeading>Activity</SectionHeading>);
    expect(screen.getByRole('heading', { level: 2, name: 'Activity' })).toBeInTheDocument();
    expect(screen.queryByText('Example data')).not.toBeInTheDocument();
  });
});
