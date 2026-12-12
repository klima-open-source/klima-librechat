import {
  THEME_VERSION,
  resolveTheme,
  themeColorTokens,
  isBundledThemeName,
  validateThemeDefinition,
} from 'librechat-data-provider';
import type { IThemeRGB, ThemeMode } from 'librechat-data-provider';
import { KLIMA_THEME_NAME, klimaDarkTheme, klimaLightTheme, klimaTheme } from './klima';
import { bundledThemes, resolveDeploymentTheme } from './deployment';

type Rgb = [number, number, number];

/** A brand theme, not an accessibility mode: WCAG AA rather than AAA. */
const WCAG_AA_NORMAL = 4.5;
/** WCAG 1.4.11 non-text contrast, for rings, outlines, checked fills and marks. */
const WCAG_NON_TEXT = 3;

const KLIMA_BLUE_50 = '239 246 255';
const KLIMA_BLUE_100 = '219 234 254';
const KLIMA_BLUE_300 = '148 197 252';
const KLIMA_BLUE_400 = '98 165 248';
const KLIMA_BLUE_500 = '65 133 244';
const KLIMA_BLUE_600 = '39 100 233';
const KLIMA_BLUE_700 = '31 79 214';
const KLIMA_BLUE_900 = '31 59 137';
const KLIMA_BLUE_950 = '24 37 83';
/** brand.klima.white.100, the brand action foreground. */
const KLIMA_WHITE_100 = '245 245 245';
const modes: ThemeMode[] = ['light', 'dark'];

/** Surfaces a ring, an outline or a checked control is drawn against. */
const canvases: Array<keyof IThemeRGB> = [
  'rgb-surface-primary',
  'rgb-surface-primary-alt',
  'rgb-surface-chat',
  'rgb-surface-dialog',
];

const colorsFor = (mode: ThemeMode): IThemeRGB =>
  mode === 'dark' ? klimaDarkTheme : klimaLightTheme;
const resolvedFor = (mode: ThemeMode) => resolveTheme(klimaTheme, mode).colors;

const toRgb = (colors: IThemeRGB, token: keyof IThemeRGB): Rgb =>
  (colors[token] ?? '').split(' ').map(Number) as Rgb;

function luminance([r, g, b]: Rgb): number {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Every `fg on bg` pair below `floor`, so a failure names the pairs that miss it. */
function below(
  colors: IThemeRGB,
  inks: Array<keyof IThemeRGB>,
  surfaces: Array<keyof IThemeRGB>,
  floor: number,
): string[] {
  return inks.flatMap((ink) =>
    surfaces.flatMap((surface) => {
      const ratio = contrast(toRgb(colors, ink), toRgb(colors, surface));
      return ratio < floor ? [`${ink} on ${surface}: ${ratio.toFixed(2)}:1`] : [];
    }),
  );
}

describe('klimaTheme', () => {
  it('is a valid versioned theme definition', () => {
    expect(validateThemeDefinition(klimaTheme)).toEqual([]);
    expect(klimaTheme.name).toBe(KLIMA_THEME_NAME);
    expect(klimaTheme.name).toBe('klima');
    expect(klimaTheme.version).toBe(THEME_VERSION);
  });

  it('is a bundled theme a deployment selects by name', () => {
    expect(isBundledThemeName('klima')).toBe(true);
    expect(bundledThemes.klima).toBe(klimaTheme);
    expect(resolveDeploymentTheme('klima')).toBe(klimaTheme);
  });

  it.each(modes)('names only registered color roles, as "R G B" triplets, in %s mode', (mode) => {
    const colors = colorsFor(mode);
    const known = new Set<string>(themeColorTokens);

    expect(Object.keys(colors).filter((token) => !known.has(token))).toEqual([]);
    Object.values(colors).forEach((value) => expect(value).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/));
  });

  it('paints the primary controls and the Button in Klima blue', () => {
    const light = colorsFor('light');
    const dark = colorsFor('dark');

    expect(light['rgb-surface-inverted']).toBe(KLIMA_BLUE_600);
    expect(light['rgb-surface-inverted-hover']).toBe(KLIMA_BLUE_700);
    expect(light['rgb-button-primary']).toBe(KLIMA_BLUE_600);
    expect(light['rgb-button-primary-hover']).toBe(KLIMA_BLUE_700);
    /** color.text.inverse: white in light. */
    expect(light['rgb-text-inverted']).toBe('255 255 255');

    /** blue-600 measures 2.86:1 on the dark panels, so dark mode lifts the fill to blue-400 and
     *  inks it in the dark inverse text (color.text.inverse, neutral-900). */
    expect(dark['rgb-surface-inverted']).toBe(KLIMA_BLUE_400);
    expect(dark['rgb-surface-inverted-hover']).toBe(KLIMA_BLUE_300);
    expect(dark['rgb-button-primary']).toBe(KLIMA_BLUE_400);
    expect(dark['rgb-button-primary-hover']).toBe(KLIMA_BLUE_300);
    expect(dark['rgb-text-inverted']).toBe('17 24 39');
  });

  it.each(modes)(
    'keeps submit actions on blue-600 under the brand foreground in %s mode',
    (mode) => {
      const colors = colorsFor(mode);

      expect(colors['rgb-surface-submit']).toBe(KLIMA_BLUE_600);
      expect(colors['rgb-surface-submit-hover']).toBe(KLIMA_BLUE_700);
      expect(colors['rgb-text-on-status']).toBe(KLIMA_WHITE_100);
    },
  );

  it('draws keyboard focus and the focused field edge in Klima blue', () => {
    const light = colorsFor('light');
    const dark = colorsFor('dark');

    expect(light['rgb-focus-control']).toBe(KLIMA_BLUE_600);
    expect(light['rgb-focus-outline']).toBe(KLIMA_BLUE_600);
    expect(light['rgb-border-field-focus']).toBe(KLIMA_BLUE_500);
    expect(dark['rgb-focus-control']).toBe(KLIMA_BLUE_400);
    expect(dark['rgb-focus-outline']).toBe(KLIMA_BLUE_400);
    expect(dark['rgb-border-field-focus']).toBe(KLIMA_BLUE_400);
  });

  it('maps text and surfaces to the Klima tokens, dark page on neutral-900', () => {
    const light = colorsFor('light');
    const dark = colorsFor('dark');

    /** color.text.primary: neutral-900 in light, neutral-50 in dark. */
    expect(light['rgb-text-primary']).toBe('17 24 39');
    expect(dark['rgb-text-primary']).toBe('249 250 251');
    /** color.background.canvas in light, neutral-900 in dark. */
    expect(light['rgb-surface-primary']).toBe('255 255 255');
    expect(dark['rgb-surface-primary']).toBe('17 24 39');
    expect(light['rgb-link']).toBe(KLIMA_BLUE_600);
    expect(dark['rgb-link']).toBe(KLIMA_BLUE_400);
    /** text-fixed stays the light text colour in both modes. */
    expect(dark['rgb-text-fixed']).toBe(light['rgb-text-primary']);
  });

  it('keeps borders visible against the surfaces they separate', () => {
    const light = colorsFor('light');
    const dark = colorsFor('dark');

    expect(light['rgb-border-light']).toBe('229 231 235');
    expect(light['rgb-border-medium']).toBe('209 213 219');
    expect(light['rgb-border-heavy']).toBe('156 163 175');
    expect(dark['rgb-border-light']).toBe('75 85 99');
    expect(dark['rgb-border-medium']).toBe('107 114 128');
    expect(dark['rgb-border-heavy']).toBe('156 163 175');

    /** Dark layers must differ from each other and from the border, or the composer vanishes. */
    expect(dark['rgb-presentation']).toBe('17 24 39');
    expect(dark['rgb-surface-chat']).toBe('31 41 55');
    expect(dark['rgb-border-light']).not.toBe(dark['rgb-surface-chat']);
    expect(dark['rgb-border-light']).not.toBe(dark['rgb-presentation']);
    expect(light['rgb-border-light']).not.toBe(light['rgb-presentation']);
  });

  it('tints hover and selected surfaces blue', () => {
    const light = resolvedFor('light');
    const dark = resolvedFor('dark');

    expect(light['rgb-surface-hover']).toBe(KLIMA_BLUE_50);
    expect(light['rgb-surface-active']).toBe(KLIMA_BLUE_100);
    /** The navigation hover follows `surface-active-alt`, the blue hover tint. */
    expect(light['rgb-surface-nav-hover']).toBe(KLIMA_BLUE_50);
    expect(light['rgb-surface-nav-selected']).toBe(KLIMA_BLUE_100);
    expect(light['rgb-surface-tab-selected']).toBe(KLIMA_BLUE_100);

    expect(dark['rgb-surface-hover']).toBe(KLIMA_BLUE_950);
    expect(dark['rgb-surface-active']).toBe(KLIMA_BLUE_900);
    expect(dark['rgb-surface-nav-hover']).toBe(KLIMA_BLUE_950);
    expect(dark['rgb-surface-nav-selected']).toBe(KLIMA_BLUE_900);
    expect(dark['rgb-surface-tab-selected']).toBe(KLIMA_BLUE_900);
    expect(dark['rgb-presentation']).toBe('17 24 39');
  });

  it.each(modes)('sets Be Vietnam Pro, platform code and Klima shapes in %s mode', (mode) => {
    const { appearance } = resolveTheme(klimaTheme, mode);

    expect(appearance.fontFamily).toBe('"Be Vietnam Pro", system-ui, sans-serif');
    /** Headings and dialog titles follow the UI family when a theme names no display family. */
    expect(appearance.displayFontFamily).toBe(appearance.fontFamily);
    expect(appearance.dialogTitleFontFamily).toBe(appearance.fontFamily);
    expect(appearance.monoFontFamily).toMatch(/^ui-monospace, /);
    expect(appearance.monoFontFamily).not.toContain('Roboto Mono');
    expect(appearance.elevationSurface).toBe('0 1px 2px rgb(0 0 0 / 0.05)');
    expect(appearance.fieldFocusStyle).toBe('border');
    /** Klima body small: tooltips at 12px. */
    expect(appearance.tooltipTextSize).toBe('0.75rem');
  });
});

describe.each(modes)('klimaTheme %s contrast', (mode) => {
  const colors = resolvedFor(mode);

  it('keeps the primary label at WCAG AA on the Button and primary control fills', () => {
    expect(
      below(
        colors,
        ['rgb-text-inverted'],
        [
          'rgb-button-primary',
          'rgb-button-primary-hover',
          'rgb-surface-inverted',
          'rgb-surface-inverted-hover',
        ],
        WCAG_AA_NORMAL,
      ),
    ).toEqual([]);
  });

  it('keeps the brand foreground at WCAG AA on the submit fill and its hover', () => {
    expect(
      below(
        colors,
        ['rgb-text-on-status'],
        ['rgb-surface-submit', 'rgb-surface-submit-hover'],
        WCAG_AA_NORMAL,
      ),
    ).toEqual([]);
  });

  it('keeps focus indicators and checked controls at the 3:1 mark floor on the canvases', () => {
    expect(
      below(
        colors,
        [
          'rgb-focus-control',
          'rgb-focus-outline',
          'rgb-border-field-focus',
          'rgb-surface-inverted',
        ],
        canvases,
        WCAG_NON_TEXT,
      ),
    ).toEqual([]);
  });

  it('keeps links and accent ink at WCAG AA on the canvases', () => {
    expect(below(colors, ['rgb-link', 'rgb-accent-primary'], canvases, WCAG_AA_NORMAL)).toEqual([]);
  });

  it('keeps primary and secondary text at WCAG AA on hover and selected tints', () => {
    expect(
      below(
        colors,
        ['rgb-text-primary', 'rgb-text-secondary'],
        [
          'rgb-surface-hover',
          'rgb-surface-active',
          'rgb-surface-nav-hover',
          'rgb-surface-nav-selected',
          'rgb-surface-tab-selected',
        ],
        WCAG_AA_NORMAL,
      ),
    ).toEqual([]);
  });
});

/** Guardrails the approved Klima mapping does not meet yet. Each is marked `failing` so the suite
 *  tracks the gap: once the mapping is corrected the test passes, Jest reports it, and the check
 *  belongs in the suite above instead. */
describe('klimaTheme contrast gaps', () => {
  /** color.text.secondary (neutral-500) on the neutral-100 inset surface: 4.39:1. */
  it.failing('keeps light tertiary text at WCAG AA on the tertiary surface', () => {
    expect(
      below(resolvedFor('light'), ['rgb-text-tertiary'], ['rgb-surface-tertiary'], WCAG_AA_NORMAL),
    ).toEqual([]);
  });

  /** neutral-400 on the white thumb: 2.54:1. */
  it.failing('keeps the light switch track at the 3:1 mark floor on the thumb', () => {
    expect(
      below(resolvedFor('light'), ['rgb-switch-unchecked'], ['rgb-switch-thumb'], WCAG_NON_TEXT),
    ).toEqual([]);
  });
});
