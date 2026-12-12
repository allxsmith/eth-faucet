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
          {SITE.cooldownHours} hours.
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
                <li>The IP address itself isn't kept.</li>
              </ul>
              <h3>What we don't keep</h3>
              <ul>
                <li>Your wallet address, ENS recipient or transaction hash.</li>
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
                  hours.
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
