import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box, Button, Buttons, Notification, Tag, Tags, Title } from '@allxsmith/bestax-bulma';
import { SiteTheme } from './SiteTheme';

/** A few bestax pieces in each of the site's colors, to check the palette. */
function Palette() {
  return (
    <Box m="5">
      <Title as="h2" size="4">
        Cosmic whale palette
      </Title>
      <Buttons>
        <Button color="primary">Primary</Button>
        <Button color="link">Link</Button>
        <Button color="info">Info</Button>
        <Button color="success">Success</Button>
        <Button color="warning">Warning</Button>
        <Button color="danger">Danger</Button>
        <Button>Default</Button>
      </Buttons>
      <Tags>
        <Tag color="primary" isLight>
          Built with bestax
        </Tag>
        <Tag color="info" isRounded>
          Sepolia
        </Tag>
        <Tag color="success" isLight>
          Verified with GitHub Pro
        </Tag>
        <Tag color="warning" isLight>
          Demo mode
        </Tag>
      </Tags>
      <Notification color="primary" isLight>
        2.5 Sepolia ETH is on its way.
      </Notification>
    </Box>
  );
}

const meta = {
  title: 'Brand/SiteTheme',
  component: SiteTheme,
  args: { mode: 'dark', children: <Palette /> },
  // This story is the theme, so the preview's own theme wrapper steps aside.
  parameters: { fullPage: true },
} satisfies Meta<typeof SiteTheme>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Dark: Story = {};

export const Light: Story = { args: { mode: 'light' }, globals: { theme: 'light' } };
