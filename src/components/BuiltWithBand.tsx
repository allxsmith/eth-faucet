import {
  Box,
  Column,
  Columns,
  Container,
  IconText,
  LinkButton,
  Section,
} from '@allxsmith/bestax-bulma';
import { LINKS } from '../config';
import { withUtm } from '../lib/utm';

/** Section 9: the built-with band. */
export function BuiltWithBand() {
  return (
    <Section id="built-with">
      <Container>
        <Box>
          <Columns isVCentered>
            <Column>
              <IconText iconProps={{ name: 'cubes', 'aria-hidden': 'true' }}>
                This whole page is bestax-bulma + bestax-charts, over 120 React
                components for Bulma.
              </IconText>
            </Column>
            <Column isNarrow>
              <LinkButton
                as="a"
                color="primary"
                href={withUtm(LINKS.bestax, 'built-with-band')}
                target="_blank"
                rel="noopener"
              >
                See bestax.io
              </LinkButton>
            </Column>
          </Columns>
        </Box>
      </Container>
    </Section>
  );
}
