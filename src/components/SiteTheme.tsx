import type { ReactNode } from 'react';
import { ConfigProvider, Theme } from '@allxsmith/bestax-bulma';
import type { ColorMode } from '../lib/theme';

interface SiteThemeProps {
  mode: ColorMode;
  children: ReactNode;
}

/**
 * The cosmic whale colors and Font Awesome icons for bestax. The page wraps
 * everything in this, and so does Storybook, so stories look like the site.
 */
export function SiteTheme({ mode, children }: SiteThemeProps) {
  return (
    <ConfigProvider iconLibrary="fa">
      <Theme
        isRoot
        colorMode={mode}
        primaryH="176"
        primaryS="70%"
        primaryL="45%"
        linkH="226"
        linkS="88%"
        linkL="66%"
        schemeH="228"
        schemeS="38%"
      >
        {children}
      </Theme>
    </ConfigProvider>
  );
}
