import { Column, Columns, Container, Content, Message, Section, Title } from '@allxsmith/bestax-bulma';
import { SITE } from '../config';

/**
 * What the faucet keeps, and what it can't promise. Keep this in step with
 * worker/ (see docs/backend.md, "Privacy").
 */
export function PrivacySection() {
  return (
    <Section id="privacy">
      <Container>
        <Title as="h2" size="3">
          Privacy: what we keep
        </Title>
        <Message color="primary" title="The short version">
          We never store a link between your GitHub, X or ENS account and the
          wallet you claim to. To enforce one claim a day we keep a one-way
          fingerprint of the account and the time, and delete it after{' '}
          {SITE.cooldownHours} hours. Separately, and only for the rest of the
          day, we keep one-way hashes of the wallet that got ETH and of your
          internet connection, with no time and nothing that ties them to the
          account or to each other.
        </Message>
        <Columns>
          <Column>
            <Content>
              <h3>What we keep</h3>
              <ul>
                <li>
                  A fingerprint of the account: a keyed one-way hash of the
                  provider and the account's id (for ENS, the name). It can't
                  be turned back into the account without a secret that only
                  the faucet server holds.
                </li>
                <li>The time of the claim.</li>
                <li>
                  Both are deleted {SITE.cooldownHours} hours after the claim.
                </li>
                <li>
                  Daily totals, like how many ENS claims there were today, and
                  hourly totals of payouts for the charts (kept about a month), with
                  nothing about who.
                </li>
                <li>
                  For about a minute, a keyed hash of your IP address, to slow
                  down bots that hammer sign-in.
                </li>
                <li>
                  Until about an hour after the day ends (UTC), a keyed hash of
                  your IP address with a count of your X and ENS sign-in tries,
                  so one visitor can't use up the day for everyone. The hash
                  changes every day and isn't tied to your account or wallet.
                </li>
                <li>
                  Until the day ends (UTC), a keyed hash of each wallet that
                  got ETH and one of each internet connection (IPv4 address or
                  IPv6 /48) that claimed, so a wallet or a connection is paid
                  once a day. Each holds only the day: no time, account or
                  fingerprint, so they can't be matched to a claim or to each
                  other. The hashes change every day.
                </li>
                <li>
                  Until the day ends, a keyed hash of each ENS signing request
                  that was used, so a copy can't be used again.
                </li>
                <li>
                  In your own browser, for {SITE.cooldownHours} hours after a
                  claim, a signed cookie and a localStorage entry that say only
                  when that time runs out, so the same browser can't claim
                  again straight away. They hold no account, wallet or IP.
                </li>
                <li>The IP address itself isn't kept.</li>
              </ul>
              <h3>What we don't keep</h3>
              <ul>
                <li>
                  Your wallet address, ENS recipient or transaction hash. (Only
                  the day's keyed hash of the wallet, as above.)
                </li>
                <li>
                  Your username, email, account id, ENS name or the wallet you
                  signed with.
                </li>
                <li>
                  Your GitHub or X sign-in token. It's used once to check the
                  account is paid, then dropped.
                </li>
                <li>
                  Logs with any of the above. The server logs only short event
                  words like "payout_failed".
                </li>
                <li>
                  Request logs with your IP address. They're switched off on
                  our server.
                </li>
              </ul>
              <h3>What we check</h3>
              <ul>
                <li>
                  GitHub: your plan name, with the read:user permission (read
                  your profile). We can't see your repositories.
                </li>
                <li>
                  X: your subscription type, with the users.read and
                  tweet.read permissions. We can't post for you.
                </li>
                <li>
                  ENS: that the wallet you sign with owns the .eth name on
                  Ethereum mainnet. Signing is free and sends nothing.
                </li>
                <li>
                  GitHub and X: when the account was made, from the same
                  lookup. Accounts younger than {SITE.minAccountAgeDays} days
                  can't claim. The date isn't kept.
                </li>
                <li>
                  The wallet you claim to: that it holds at least{' '}
                  {SITE.minMainnetBalanceEth} ETH on Ethereum mainnet, read
                  through our RPC provider (Infura), which sees the address as it
                  does for the payout. Nothing is spent, and the balance isn't
                  kept.
                </li>
                <li>
                  Your network: Cloudflare tells our server which network your
                  connection belongs to, and whether it's a Tor exit. Claims from
                  cloud servers, some VPN providers and Tor are refused. This is
                  read and dropped, never kept.
                </li>
                <li>
                  A human check from Cloudflare Turnstile on the claim button.
                  Cloudflare runs it in your browser under its own privacy
                  policy; we send Cloudflare only the check's one-time answer,
                  not your IP.
                </li>
              </ul>
            </Content>
          </Column>
          <Column>
            <Content>
              <h3>What we can't promise</h3>
              <ul>
                <li>
                  The transfer itself is public. Anyone can see on Sepolia that
                  the faucet sent ETH to your address, and when. The Recent
                  claims table on this page shows the same thing for the last
                  payouts, read from the chain: address, amount, time and
                  transaction. It never shows which account claimed.
                </li>
                <li>
                  For a moment, while your claim is handled, the server holds
                  your fingerprint and your address together in memory. Someone
                  with access to the server or our host (Cloudflare) at that
                  time could in principle connect them, or line up the time of
                  a sign-in with the time of a transfer on-chain.
                </li>
                <li>
                  Anyone holding the server's secret could check whether a
                  particular account claimed in the last {SITE.cooldownHours}{' '}
                  hours, or whether a particular wallet or connection claimed
                  today.
                </li>
                <li>
                  ENS ownership is public. If you claim to the same wallet that
                  owns your .eth name, anyone can see that your name's wallet
                  received faucet ETH. Claim to a different address to avoid
                  that.
                </li>
                <li>
                  GitHub, X and your wallet see that you signed in to this
                  site, under their own privacy policies.
                </li>
              </ul>
            </Content>
          </Column>
        </Columns>
      </Container>
    </Section>
  );
}
