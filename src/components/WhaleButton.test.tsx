import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRICK_MS } from '../lib/whaleTricks';
import { WhaleButton } from './WhaleButton';

describe('WhaleButton', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const whale = () => screen.getByRole('button', { name: /make the whale do a trick/i });

  it('does the next trick on each click and says what it did', () => {
    render(<WhaleButton />);
    expect(whale()).not.toHaveAttribute('data-trick');

    fireEvent.click(whale());
    expect(whale()).toHaveAttribute('data-trick', 'spout');
    expect(whale()).toHaveClass('is-glowing');
    expect(screen.getByRole('status')).toHaveTextContent(/spouts/i);

    act(() => {
      vi.advanceTimersByTime(TRICK_MS);
    });
    expect(whale()).not.toHaveAttribute('data-trick');
    expect(whale()).not.toHaveClass('is-glowing');

    fireEvent.click(whale());
    expect(whale()).toHaveAttribute('data-trick', 'flap');
    expect(screen.getByRole('status')).toHaveTextContent(/tail/i);
    act(() => {
      vi.advanceTimersByTime(TRICK_MS);
    });
    fireEvent.click(whale());
    expect(whale()).toHaveAttribute('data-trick', 'spout');
  });

  it('lets a trick finish before the next one starts', () => {
    render(<WhaleButton />);
    fireEvent.click(whale());
    fireEvent.click(whale());
    expect(whale()).toHaveAttribute('data-trick', 'spout');
    act(() => {
      vi.advanceTimersByTime(TRICK_MS);
    });
    fireEvent.click(whale());
    expect(whale()).toHaveAttribute('data-trick', 'flap');
  });

  it('never flips or leaps: the tricks are a diamond burst and a tail flap', () => {
    render(<WhaleButton />);
    expect(whale().querySelector('.whale-tail')).not.toBeNull();
    expect(whale().querySelectorAll('polygon.whale-burst-drop').length).toBeGreaterThan(4);
  });

  it('keeps the whale picture inside the button', () => {
    render(<WhaleButton />);
    expect(whale().querySelector('svg')).not.toBeNull();
  });
});
