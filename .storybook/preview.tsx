import type { Preview } from '@storybook/react-vite';
import { INITIAL_VIEWPORTS } from 'storybook/viewport';

// Same stylesheet order as src/main.tsx: bestax first, then the app's own CSS.
import '@allxsmith/bestax-bulma/bestax.css';
import '@fortawesome/fontawesome-free/css/all.min.css';
import '../src/index.css';
import { SiteTheme } from '../src/components/SiteTheme';
import { clearClaimed } from '../src/lib/claimedStamp';
import type { ColorMode } from '../src/lib/theme';

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Color mode',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'dark', title: 'Dark' },
          { value: 'light', title: 'Light' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'dark' },
  // A claim in one story marks the browser for 24 hours (localStorage); start
  // every story without that mark.
  beforeEach: () => {
    clearClaimed();
  },
  decorators: [
    (Story, context) => {
      const mode: ColorMode = context.globals.theme === 'light' ? 'light' : 'dark';
      // The page sets data-theme on <html> the same way (src/lib/theme.ts).
      document.documentElement.setAttribute('data-theme', mode);
      // Full-page stories render <App />, which brings its own theme.
      if (context.parameters.fullPage) return <Story />;
      return (
        <SiteTheme mode={mode}>
          <div style={{ padding: '1.5rem' }}>
            <Story />
          </div>
        </SiteTheme>
      );
    },
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
    viewport: { options: INITIAL_VIEWPORTS },
  },
};

export default preview;
