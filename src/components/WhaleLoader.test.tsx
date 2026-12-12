import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WhaleLoader } from './WhaleLoader';

describe('WhaleLoader', () => {
  it('shows its label beside a whale that assistive tech skips', () => {
    const { container, getByText } = render(<WhaleLoader label="Sending your ETH…" />);
    expect(getByText('Sending your ETH…', { selector: '.whale-loader-label' })).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstChild).toHaveClass('whale-loader', 'is-small');
  });

  it('fits inside a button and leaves the announcing to the page', () => {
    const { container, getByRole } = render(
      <button type="button">
        <WhaleLoader size="inline" label="Sending your ETH…" />
      </button>
    );
    expect(getByRole('button', { name: 'Sending your ETH…' })).toBeInTheDocument();
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('div')).toBeNull();
  });

  it('is only decoration with no label', () => {
    const { container } = render(<WhaleLoader size="medium" />);
    expect(container.querySelector('.whale-loader-label')).toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.firstChild).toHaveClass('is-medium');
  });
});
