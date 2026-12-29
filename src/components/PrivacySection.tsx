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
        <Title as="h2" textSize="3">
          Privacy: what we keep
        </Title>
        <Message color="primary" title="The short version">
          We never store a link between your GitHub, X or ENS account and the
          wallet you claim to. To enforce one claim a day we keep a one-way
          fingerprint of the account and the time, and delete it after{' '}
          {SITE.cooldownHours} hours. We read your verified emails from{' '}
          {SITE.xRequestsEmail ? 'GitHub and X' : 'GitHub'} only to stop the
          same person claiming twice a day, and keep just a one-way fingerprint
          of each, also for {SITE.cooldownHours} hours, never the emails
          themselves. For ENS we do the same with the wallet you sign with.
          Separately, and only for the rest of the day, we keep a one-way hash
          of the wallet that got ETH, with no time and nothing that ties it to
          the account. Our analytics are cookieless and count visits and
          sign-in steps, never who.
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
                  When you sign in with{' '}
                  {SITE.xRequestsEmail ? 'GitHub or X' : 'GitHub'}, a fingerprint
                  of each verified email on the account (a keyed one-way hash,
                  the same from GitHub and X) and the time of the claim, so an
                  email gets one claim a day however you sign in. They're used
                  only for that, and deleted {SITE.cooldownHours} hours after
                  the claim. The emails themselves are read, hashed and dropped.
                </li>
                <li>
                  When you sign in with ENS, a fingerprint of the wallet you
                  sign with (a keyed one-way hash) and the time of the claim, so
                  a wallet with several .eth names gets one claim a day. It's
                  deleted {SITE.cooldownHours} hours after the claim. It says
                  nothing about where the ETH went, and it's hashed differently
                  from the wallets that got ETH, so the two never match.
                </li>
                <li>
                  Daily totals, like how many ENS claims there were today, and
                  hourly totals of payouts for the charts (kept about a month), with
                  nothing about who.
                </li>
                <li>
                  Two running totals since the faucet opened: how many claims
                  it has paid and how much ETH they got, everyone together.
                  Nothing about who, and no wallet or transaction.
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
                  got ETH, so a wallet is paid once a day. It holds only the
                  day: no time, account or fingerprint, so it can't be matched
                  to a claim. The hashes change every day.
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
                <li>
                  Visit counts from Cloudflare Web Analytics: page views,
                  pages, referrers, country, device type and page speed. It
                  sets no cookie, doesn't keep your IP and doesn't follow you
                  to other sites.
                </li>
                <li>
                  A count of each sign-in and claim step: the step, GitHub, X
                  or ENS, and whether it worked or why not. Claims are counted
                  without GitHub, X or ENS. No country, IP or anything about
                  who. Kept about three months.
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
                  Your username, emails, account id, ENS name or the wallet you
                  signed with. (Only the fingerprints, as above.)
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
                  your profile), and your verified emails, with the user:email
                  permission. We can't see your repositories.
                </li>
                <li>
                  X: your subscription type, with the users.read and
                  tweet.read permissions
                  {SITE.xRequestsEmail
                    ? ', and your confirmed email, with the users.email permission'
                    : ''}
                  . We can't post for you.
                </li>
                <li>
                  ENS: that the wallet you sign with owns the .eth name on
                  Ethereum mainnet, and that it hasn't claimed with another
                  name in the last {SITE.cooldownHours} hours. Signing is free and sends nothing.
                </li>
                <li>
                  GitHub and X: when the account was made, from the same
                  lookup. Accounts younger than {SITE.minAccountAgeDays} days
                  can't claim. The date isn't kept.
                </li>
                {SITE.minMainnetBalanceEth > 0 && (
                  <li>
                    The wallet you claim to: that it holds at least{' '}
                    {SITE.minMainnetBalanceEth} ETH on Ethereum mainnet, read
                    through our RPC provider (Infura), which sees the address as
                    it does for the payout. Nothing is spent, and the balance
                    isn't kept.
                  </li>
                )}
                <li>
                  Your network: Cloudflare tells our server which network your
                  connection belongs to, and whether it's a Tor exit. Claims from
                  cloud servers, some VPN providers and Tor are refused. This is
                  read and dropped, never kept.
                </li>
                <li>
                  A human check from Cloudflare Turnstile on the claim button,
                  and before X and ENS sign-in. Cloudflare runs it in your browser under its own privacy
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
                  payouts, read from the chain through Etherscan: address,
                  amount, time and transaction. It never shows which account
                  claimed. Our server asks Etherscan about the faucet's own
                  wallet, and sends it nothing about you.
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
                  particular account, email or ENS signing wallet claimed in
                  the last {SITE.cooldownHours} hours, or whether a particular
                  wallet got ETH today.
                </li>
                <li>
                  The fingerprints kept for one claim (the account, its emails
                  or the ENS wallet that signed) share the same time. Someone
                  with access to our database could tell they belong together
                  and how many emails the account has, though not whose they
                  are, and could line that time up with a transfer on-chain.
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
                <li>
                  Each sign-in and claim count has a time. On a quiet day,
                  the time of a sign-in count could be lined up with a
                  transfer on-chain to show whether that wallet signed in with
                  GitHub, X or ENS, though never which account.
                </li>
              </ul>
            </Content>
          </Column>
        </Columns>
      </Container>
    </Section>
  );
}
