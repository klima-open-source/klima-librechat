import { values } from '@klima-ds/tokens';
import type { Mode, TokenPath } from '@klima-ds/tokens';
import type {
  IThemeRGB,
  ThemeDefinition,
  BundledThemeName,
  IThemeAppearance,
} from 'librechat-data-provider';

/**
 * Klima Design System theme, built from `@klima-ds/tokens` 0.1.0 with the `klima` brand applied.
 *
 * Each role names the token it is drawn from, per mode; roles Klima defines nothing for (syntax,
 * chart series, provider brands, media scrims) are omitted, so they resolve to LibreChat's
 * defaults, and the layering, pressed and focus roles the resolver derives follow the Klima
 * surfaces they were split from.
 *
 * The `klima` brand overrides `color.action.primary.*` in `@klima-ds/themes` CSS that targets
 * `--klima-*` variables LibreChat never reads, so the action roles are applied here from the brand
 * primitives instead, following the Figma "Brilliant Azure" scale.
 *
 * `surface-inverted` is the one fill LibreChat gives its primary controls: the send and stop
 * buttons, checked checkboxes and switches, the slider and progress fills, and selected calendar
 * and list items, some carrying a label and some only a mark. So it holds a blue that clears both
 * WCAG AA for its `text-inverted` label and the 3:1 mark floor on every panel: blue-600 under
 * white in light mode, and in dark mode blue-400 under the dark inverse ink, since blue-600 drops
 * to 2.86:1 against the dark panels.
 */

export const KLIMA_THEME_NAME: Extract<BundledThemeName, 'klima'> = 'klima';

const hexPattern = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/** Converts a resolved `#rrggbb` token into the `"R G B"` triplet `IThemeRGB` stores. */
function hexToChannels(hex: string): string {
  const match = hex.match(hexPattern);
  if (!match) {
    throw new TypeError(`Expected a #rrggbb color, received: ${hex}`);
  }
  return match
    .slice(1)
    .map((channel) => parseInt(channel, 16))
    .join(' ');
}

/** Per-mode token paths for a role; a single path applies to both modes. */
type RoleSource = TokenPath | Readonly<Record<Mode, TokenPath>>;

const perMode = (light: TokenPath, dark: TokenPath): Readonly<Record<Mode, TokenPath>> => ({
  light,
  dark,
});

/** The brand action foreground, `brand.klima.white.100`, the label on the status fills. */
const BRAND_FOREGROUND: TokenPath = 'brand.klima.white.100';

/** Klima blue for the primary controls and its hover, per mode (see the header). */
const accentFill = perMode('brand.klima.blue.600', 'brand.klima.blue.400');
const accentFillHover = perMode('brand.klima.blue.700', 'brand.klima.blue.300');

/** Klima blue as a keyboard focus indicator: blue-600 in light, blue-400 in dark. */
const focusBlue = perMode('brand.klima.blue.600', 'brand.klima.blue.400');

/** Klima blue tints for interactive surfaces, per mode. */
const blueTint = {
  hover: perMode('brand.klima.blue.50', 'brand.klima.blue.950'),
  selected: perMode('brand.klima.blue.100', 'brand.klima.blue.900'),
} as const;

const roleSources: Readonly<Partial<Record<keyof IThemeRGB, RoleSource>>> = {
  'rgb-text-primary': 'color.text.primary',
  'rgb-text-secondary': 'color.text.body',
  'rgb-text-secondary-alt': 'color.text.secondary',
  'rgb-text-tertiary': 'color.text.secondary',
  'rgb-text-muted': 'color.text.secondary',
  'rgb-text-warning': 'color.feedback.warning.text',
  'rgb-text-destructive': 'color.feedback.critical.text',
  'rgb-text-on-status': BRAND_FOREGROUND,
  'rgb-shimmer-base': 'color.text.primary',
  'rgb-shimmer-dip': perMode('color.neutral.400', 'color.neutral.500'),

  'rgb-link': perMode('brand.klima.blue.600', 'brand.klima.blue.400'),
  'rgb-link-hover': perMode('brand.klima.blue.700', 'brand.klima.blue.300'),
  'rgb-link-visited': perMode('color.lavender.600', 'color.lavender.300'),
  /** Accent ink (link-style actions, pressed pills): blue at WCAG AA on every canvas. */
  'rgb-accent-primary': perMode('brand.klima.blue.600', 'brand.klima.blue.400'),
  'rgb-accent-primary-hover': perMode('brand.klima.blue.700', 'brand.klima.blue.300'),
  'rgb-status-verified': perMode('brand.klima.blue.600', 'brand.klima.blue.500'),

  /** Keyboard focus: the shared primitives' ring, the global outline and a focused field's edge. */
  'rgb-ring-primary': 'color.border.focus',
  'rgb-focus-control': focusBlue,
  'rgb-focus-outline': focusBlue,
  'rgb-border-field-focus': perMode('brand.klima.blue.500', 'brand.klima.blue.400'),

  /**
   * Dark layering: the page is `#111827` (neutral-900, the DS dark `background.subtle`),
   * the sidebar sits one step darker on the DS canvas, and panels (composer, dialogs)
   * one step lighter.
   */
  'rgb-surface-primary': perMode('color.background.canvas', 'color.neutral.900'),
  'rgb-surface-chat': perMode('color.surface.default', 'color.surface.raised'),
  'rgb-surface-primary-alt': perMode('color.background.subtle', 'color.background.canvas'),
  'rgb-surface-primary-contrast': perMode('color.surface.inset', 'color.neutral.800'),
  'rgb-surface-secondary': perMode('color.background.subtle', 'color.background.canvas'),
  'rgb-surface-secondary-alt': perMode('color.neutral.200', 'color.neutral.800'),
  'rgb-surface-tertiary': perMode('color.surface.inset', 'color.surface.raised'),
  'rgb-surface-tertiary-alt': 'color.surface.raised',
  'rgb-surface-dialog': 'color.surface.raised',
  'rgb-surface-code': 'color.background.sunken',
  'rgb-surface-overlay': perMode('color.neutral.500', 'color.neutral.950'),
  'rgb-header-primary': perMode('color.background.canvas', 'color.neutral.900'),
  'rgb-header-hover': perMode('color.neutral.50', 'color.neutral.800'),
  'rgb-header-button-hover': perMode('color.neutral.50', 'color.neutral.800'),
  'rgb-chart-widget-surface': 'color.surface.raised',
  'rgb-chart-widget-stroke': perMode('color.border.default', 'color.neutral.600'),
  'rgb-presentation': perMode('color.background.canvas', 'color.neutral.900'),

  /**
   * Hover and selection read as Klima blue rather than grey: the lightest tint
   * (blue-50 / blue-950) for hover, one step deeper (blue-100 / blue-900) for
   * pressed and selected. The navigation hover follows `surface-active-alt`.
   */
  'rgb-surface-hover': blueTint.hover,
  'rgb-surface-hover-alt': blueTint.selected,
  'rgb-surface-composer-hover': blueTint.hover,
  'rgb-surface-active': blueTint.selected,
  'rgb-surface-active-alt': blueTint.hover,
  'rgb-surface-nav-selected': blueTint.selected,
  'rgb-surface-tab-selected': blueTint.selected,

  /** The primary controls (see the header) and the Button's primary fill. */
  'rgb-surface-inverted': accentFill,
  'rgb-surface-inverted-hover': accentFillHover,
  'rgb-button-primary': accentFill,
  'rgb-button-primary-hover': accentFillHover,
  'rgb-text-inverted': 'color.text.inverse',

  /** Submit actions carry the brand foreground label, so they sit on blue-600 to clear AA. */
  'rgb-surface-submit': 'brand.klima.blue.600',
  'rgb-surface-submit-hover': 'brand.klima.blue.700',
  'rgb-surface-destructive': perMode('color.red.500', 'color.red.600'),
  'rgb-surface-destructive-hover': perMode('color.red.600', 'color.red.700'),
  'rgb-switch-unchecked': perMode('color.neutral.400', 'color.neutral.500'),

  /**
   * Dark borders start at neutral-600 so they stay at least 1.9:1 against both the
   * page and the panels; the DS `border.subtle`/`default` (800/700) vanish there.
   */
  'rgb-border-light': perMode('color.border.default', 'color.neutral.600'),
  'rgb-border-medium': perMode('color.neutral.300', 'color.neutral.500'),
  'rgb-border-medium-alt': perMode('color.neutral.300', 'color.neutral.500'),
  'rgb-border-heavy': 'color.neutral.400',
  'rgb-border-xheavy': perMode('color.neutral.500', 'color.neutral.300'),
  'rgb-border-destructive': 'color.feedback.critical.border',

  'rgb-status-success': 'color.feedback.success.text',
  'rgb-status-success-subtle': 'color.feedback.success.background',
  'rgb-status-success-border': 'color.feedback.success.border',
  'rgb-status-success-strong': perMode('color.mint.600', 'color.mint.500'),
  'rgb-status-info': 'color.feedback.info.text',
  'rgb-status-info-subtle': 'color.feedback.info.background',
  'rgb-status-info-border': 'color.feedback.info.border',
  'rgb-status-info-strong': perMode('color.royal-blue.500', 'color.royal-blue.300'),
  'rgb-status-warning': 'color.feedback.warning.text',
  'rgb-status-warning-subtle': 'color.feedback.warning.background',
  'rgb-status-warning-border': 'color.feedback.warning.border',
  'rgb-status-warning-strong': perMode('color.yellow.600', 'color.yellow.800'),
  'rgb-status-error': 'color.feedback.critical.text',
  'rgb-status-error-subtle': 'color.feedback.critical.background',
  'rgb-status-error-border': 'color.feedback.critical.border',
  'rgb-status-error-strong': perMode('color.red.500', 'color.red.800'),
  'rgb-status-neutral': 'color.text.body',
  'rgb-status-neutral-subtle': perMode('color.surface.inset', 'color.neutral.800'),
  'rgb-status-neutral-border': perMode('color.border.default', 'color.neutral.600'),
};

/** Roles that stay the same across modes, taken from the light palette. */
const fixedSources: Readonly<Partial<Record<keyof IThemeRGB, TokenPath>>> = {
  'rgb-text-fixed': 'color.text.primary',
  'rgb-surface-fixed': 'color.neutral.0',
  'rgb-surface-fixed-hover': 'color.neutral.100',
};

function buildKlimaColors(mode: Mode): IThemeRGB {
  const colors: IThemeRGB = {};
  (Object.entries(roleSources) as Array<[keyof IThemeRGB, RoleSource]>).forEach(
    ([role, source]) => {
      const path = typeof source === 'string' ? source : source[mode];
      colors[role] = hexToChannels(values[mode][path]);
    },
  );
  (Object.entries(fixedSources) as Array<[keyof IThemeRGB, TokenPath]>).forEach(([role, path]) => {
    colors[role] = hexToChannels(values.light[path]);
  });
  return colors;
}

/**
 * Klima sets type in Be Vietnam Pro (display and dialog titles follow it) and code in the
 * platform's monospace face, favours visible borders over elevation, so surfaces carry only a
 * hairline shadow, swaps a focused field's and the composer's edge to Klima blue, and sets
 * tooltips in the DS body small size (12px).
 */
const klimaAppearance: Readonly<Partial<IThemeAppearance>> = Object.freeze({
  fontFamily: values.light['brand.klima.font.family.base'],
  monoFontFamily:
    "ui-monospace, SFMono-Regular, Menlo, 'Cascadia Mono', 'Liberation Mono', Consolas, monospace",
  elevationSurface: '0 1px 2px rgb(0 0 0 / 0.05)',
  fieldFocusStyle: 'border',
  tooltipTextSize: '0.75rem',
});

export const klimaLightTheme: IThemeRGB = Object.freeze(buildKlimaColors('light'));
export const klimaDarkTheme: IThemeRGB = Object.freeze(buildKlimaColors('dark'));

export const klimaTheme: ThemeDefinition = Object.freeze({
  version: 1,
  name: KLIMA_THEME_NAME,
  modes: {
    light: { colors: klimaLightTheme, appearance: klimaAppearance },
    dark: { colors: klimaDarkTheme, appearance: klimaAppearance },
  },
});
