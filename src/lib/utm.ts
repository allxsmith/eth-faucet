/**
 * Tags a link to bestax with UTM parameters, so bestax.io analytics can show
 * how many faucet claims turn into visits and stars.
 *
 * @param url - The link to tag.
 * @param content - Which button or link on the page it came from.
 */
export function withUtm(url: string, content: string): string {
  const tagged = new URL(url);
  tagged.searchParams.set('utm_source', 'faucet');
  tagged.searchParams.set('utm_medium', 'referral');
  tagged.searchParams.set('utm_campaign', 'built-with-bestax');
  tagged.searchParams.set('utm_content', content);
  return tagged.toString();
}
