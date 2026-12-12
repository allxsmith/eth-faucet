/** "just now", "5 min ago", "3 h ago" or "2 d ago": how long before `now` (both Unix seconds). */
export function timeAgo(timestamp: number, now: number): string {
  const seconds = Math.max(0, now - timestamp);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86_400)} d ago`;
}
