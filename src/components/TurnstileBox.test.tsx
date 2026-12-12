import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TurnstileBox } from './TurnstileBox';

afterEach(() => {
  delete window.turnstile;
});

describe('TurnstileBox', () => {
  it('renders the claim check, passes its token on, and resets for a new try', async () => {
    type Options = { sitekey: string; action: string; callback: (token: string) => void; 'expired-callback': () => void };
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
    const { rerender, unmount } = render(<TurnstileBox siteKey="site-key" onToken={onToken} resetKey={0} />);
    await vi.waitFor(() => expect(window.turnstile!.render).toHaveBeenCalled());
    expect(options).toMatchObject({ sitekey: 'site-key', action: 'claim' });

    options!.callback('token-1');
    expect(onToken).toHaveBeenLastCalledWith('token-1');
    options!['expired-callback']();
    expect(onToken).toHaveBeenLastCalledWith(null);

    rerender(<TurnstileBox siteKey="site-key" onToken={onToken} resetKey={1} />);
    expect(window.turnstile!.reset).toHaveBeenCalledWith('widget-1');
    unmount();
    expect(window.turnstile!.remove).toHaveBeenCalledWith('widget-1');
  });
});
