import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FaqSection } from './FaqSection';
import { PrivacySection } from './PrivacySection';
import { RulesSection } from './RulesSection';

// bestax's Title picks the heading level from `size` unless `as` is `p`, so
// these sections size their titles with `textSize` to stay level 2 under the
// hero's h1.
describe('section headings', () => {
  it.each([
    ['Rules and limits', RulesSection],
    ['FAQ', FaqSection],
    ['Privacy: what we keep', PrivacySection],
  ])('%s is a level 2 heading', (name, Section) => {
    render(<Section />);
    expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
  });
});
