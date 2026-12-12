import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HeroSection } from './HeroSection';

describe('HeroSection', () => {
  it('keeps a gap between the title and the subtitle when the title wraps', () => {
    render(<HeroSection>card</HeroSection>);
    // Bulma pulls a subtitle up under a title unless the title is spaced.
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('is-spaced');
  });
});
