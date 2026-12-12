import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDemoFaucet, type FaucetClient } from '../api/faucet';
import { storyStats } from '../stories/fakeFaucet';
import { useFaucetStats } from './useFaucetStats';

afterEach(() => vi.useRealTimers());

function client(stats: FaucetClient['stats'], isDemo = false): FaucetClient {
  return { ...createDemoFaucet(0), isDemo, stats };
}

describe('useFaucetStats', () => {
  it('loads the numbers, then reads them again every minute', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const stats = vi.fn(async () => storyStats('ready'));
    const faucet = client(stats);
    const { result } = renderHook(() => useFaucetStats(faucet));
    expect(result.current.stats.status).toBe('loading');
    await waitFor(() => expect(result.current.stats.status).toBe('ready'));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(stats).toHaveBeenCalledTimes(2);
  });

  it('keeps the last numbers when a refresh fails', async () => {
    const stats = vi.fn().mockResolvedValueOnce(storyStats('ready')).mockRejectedValue(new Error('down'));
    const faucet = client(stats);
    const { result } = renderHook(() => useFaucetStats(faucet, 0));
    await waitFor(() => expect(result.current.stats.status).toBe('ready'));
    await act(() => result.current.refresh());
    expect(result.current.stats.status).toBe('ready');
  });

  it('keeps the newer numbers when two reads cross', async () => {
    let finishOld: (value: ReturnType<typeof storyStats>) => void = () => {};
    const newer = storyStats('ready', 2_000_000_000);
    const stats = vi
      .fn()
      .mockReturnValueOnce(new Promise(resolve => (finishOld = resolve)))
      .mockResolvedValueOnce(newer);
    const faucet = client(stats);
    const { result } = renderHook(() => useFaucetStats(faucet, 0));
    await act(() => result.current.refresh());
    await act(async () => finishOld(storyStats('ready', 1_900_000_000)));
    expect(result.current.stats).toMatchObject({ status: 'ready', data: { updatedAt: 2_000_000_000 } });
  });

  it('reports an error when the first load fails', async () => {
    const faucet = client(() => Promise.reject(new Error('down')));
    const { result } = renderHook(() => useFaucetStats(faucet, 0));
    await waitFor(() => expect(result.current.stats.status).toBe('error'));
  });

  it('says when the numbers are made up', async () => {
    const faucet = createDemoFaucet(0);
    const { result } = renderHook(() => useFaucetStats(faucet, 0));
    await waitFor(() => expect(result.current.stats).toMatchObject({ status: 'ready', isDemo: true }));
  });

  it('stops reading when the page goes away', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const stats = vi.fn(async () => storyStats('ready'));
    const faucet = client(stats);
    const { unmount } = renderHook(() => useFaucetStats(faucet));
    await waitFor(() => expect(stats).toHaveBeenCalledTimes(1));
    unmount();
    await act(() => vi.advanceTimersByTimeAsync(180_000));
    expect(stats).toHaveBeenCalledTimes(1);
  });
});
