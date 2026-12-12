import {
  composerControlClasses,
  composerSubmitClasses,
  composerSurfaceClasses,
  composerSurfaceShadow,
} from './composer';

describe('composerSurfaceClasses', () => {
  it('draws the composer surface from semantic roles', () => {
    const classes = composerSurfaceClasses();

    expect(classes).toContain('border-border-light');
    expect(classes).toContain('bg-surface-composer');
    expect(classes).toContain('text-text-primary');
    expect(classes).not.toContain('transition-all');
    expect(classes).toContain('motion-reduce:transition-none');
  });
});

describe('composerSurfaceShadow', () => {
  it('draws the focused border from the field focus role under a border focus style', () => {
    expect(composerSurfaceShadow.focused).toContain('theme-field-border:border-border-field-focus');
    expect(composerSurfaceShadow.within).toContain(
      'theme-field-border:focus-within:border-border-field-focus',
    );
    expect(composerSurfaceShadow.blurred).not.toContain('border-field-focus');
  });
});

describe('composerSubmitClasses', () => {
  it('owns the send/stop geometry from the shared tokens', () => {
    const classes = composerSubmitClasses();

    expect(classes).toContain('size-theme-control');
    expect(classes).toContain('rounded-theme-composer-action');
    expect(classes).toContain('p-theme-compact');
  });

  it('floors the tap target wherever touch is reachable, and centers the icon', () => {
    const classes = composerSubmitClasses();

    expect(classes).toContain('touch:size-theme-control-touch');
    expect(classes).toContain('items-center');
    expect(classes).toContain('justify-center');
  });

  it('draws its fill and disabled state from semantic roles', () => {
    const classes = composerSubmitClasses();

    expect(classes).toContain('bg-surface-inverted');
    expect(classes).toContain('text-text-inverted');
    expect(classes).not.toContain('bg-text-primary');
    expect(classes).toContain('disabled:text-text-secondary');
    expect(classes).not.toContain('transition-all');
    expect(classes).toContain('motion-reduce:transition-none');
    expect(classes).not.toMatch(/#[0-9a-f]{3,6}|rgb\(|hsl\(/i);
  });
});

describe('composerControlClasses', () => {
  it('draws its border and fills from semantic roles', () => {
    const classes = composerControlClasses();

    expect(classes).toContain('border-border-medium');
    expect(classes).toContain('text-text-primary');
    expect(classes).toContain('hover:bg-surface-hover');
    expect(classes).not.toContain('transition-all');
    expect(classes).toContain('motion-reduce:transition-none');
    expect(classes).not.toMatch(/#[0-9a-f]{3,6}|rgb\(|hsl\(/i);
  });
});
