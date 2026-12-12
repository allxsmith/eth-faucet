import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TurnstileBox } from './TurnstileBox';

afterEach(() => {
  delete window.turnstile;
});

describe('TurnstileBox', () => {
  it('renders the claim check, passes its token on, and resets for a new try', async () => {
    type Options = {
      sitekey: string;
      action: string;
      appearance: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'before-interactive-callback': () => void;
      'after-interactive-callback': () => void;
    };
    let options: Options | undefined;
    window.turnstile = {
      render: vi.fn((_element: HTMLElement, given: Options) => {
        options = given;
        return 'widget-1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    const onToken = vi.fn();
    const onChecking = vi.fn();
    const { rerender, unmount, getByRole } = render(
      <TurnstileBox siteKey="site-key" onToken={onToken} resetKey={0} onChecking={onChecking} />
    );
    await vi.waitFor(() => expect(window.turnstile!.render).toHaveBeenCalled());
    // Silent unless Cloudflare needs the person to do something.
    expect(options).toMatchObject({ sitekey: 'site-key', action: 'claim', appearance: 'interaction-only' });
    const group = getByRole('group', { name: /human check/i });
    // The page hears the check is running while Cloudflare works out of sight.
    expect(onChecking).toHaveBeenLastCalledWith(true);
    expect(group).not.toHaveClass('mb-3');
    act(() => options!['before-interactive-callback']());
    expect(group).toHaveClass('mb-3');
    expect(onChecking).toHaveBeenLastCalledWith(false);
    act(() => options!['after-interactive-callback']());
    expect(group).not.toHaveClass('mb-3');

    act(() => options!.callback('token-1'));
    expect(onToken).toHaveBeenLastCalledWith('token-1');
    expect(onChecking).toHaveBeenLastCalledWith(false);
    act(() => options!['expired-callback']());
    expect(onToken).toHaveBeenLastCalledWith(null);
    expect(onChecking).toHaveBeenLastCalledWith(true);

    rerender(<TurnstileBox siteKey="site-key" onToken={onToken} resetKey={1} onChecking={onChecking} />);
    expect(window.turnstile!.reset).toHaveBeenCalledWith('widget-1');
    unmount();
    expect(window.turnstile!.remove).toHaveBeenCalledWith('widget-1');
  });
});
