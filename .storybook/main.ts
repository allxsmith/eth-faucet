import type { StorybookConfig } from '@storybook/react-vite';

// Stories sit next to their components as *.stories.tsx. Storybook reuses
// vite.config.ts, so the page and its stories build the same way.
const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  framework: '@storybook/react-vite',
  core: { disableTelemetry: true },
};

export default config;
