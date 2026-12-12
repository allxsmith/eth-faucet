import type { Preview } from '@storybook/react-vite';

// Same stylesheet order as src/main.tsx: bestax first, then the app's own CSS.
import '@allxsmith/bestax-bulma/bestax.css';
import '@fortawesome/fontawesome-free/css/all.min.css';
import '../src/index.css';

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
  decorators: [
    (Story, context) => {
      // The page sets data-theme on <html> the same way (src/lib/theme.ts).
      document.documentElement.setAttribute('data-theme', String(context.globals.theme ?? 'dark'));
      return (
        <div style={{ padding: '1.5rem' }}>
          <Story />
        </div>
      );
    },
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
  },
};

export default preview;
