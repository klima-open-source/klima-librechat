import type { TModelSpec } from 'librechat-data-provider';
import { resolveEphemeralMCPServers, synthesizeToggleToolOptions } from './toggles';
import { TOOL_SELECTION_WILDCARD } from './selection';

const spec = (overrides: Partial<TModelSpec>): TModelSpec =>
  ({
    name: 'spec',
    label: 'Spec',
    preset: { endpoint: 'openai', model: 'gpt-4' },
    ...overrides,
  }) as TModelSpec;

describe('synthesizeToggleToolOptions', () => {
  it('composes the deferral selection with background and intent selections', () => {
    const toolOptions = synthesizeToggleToolOptions({
      modelSpec: spec({ deferLoading: ['web_search'], runInBackground: true }),
    });
    expect(toolOptions).toEqual({
      [TOOL_SELECTION_WILDCARD]: { run_in_background: true, defer_loading: false },
      web_search: { defer_loading: true },
    });
  });

  it('returns nothing when no selection applies', () => {
    expect(synthesizeToggleToolOptions({ modelSpec: spec({}) })).toBeUndefined();
  });
});

describe('resolveEphemeralMCPServers', () => {
  const catalog = {
    visible: { chatMenu: true },
    hidden: { chatMenu: false },
    other: {},
  };
  const resolve = (
    selected: string[] | undefined,
    specServers: string[],
    getAccessibleMCPServers: () => Promise<Record<string, { chatMenu?: boolean }>> = async () =>
      catalog,
  ) =>
    resolveEphemeralMCPServers({
      selected,
      specServers,
      userId: 'user123',
      getAccessibleMCPServers,
    });

  it('seeds an accessible, selectable spec server when no selection is sent', async () => {
    await expect(resolve(undefined, ['visible'])).resolves.toEqual(['visible']);
  });

  it('lets the user deselect an accessible, selectable spec server', async () => {
    await expect(resolve([], ['visible'])).resolves.toEqual([]);
  });

  it('keeps an accessible spec server the picker hides pinned', async () => {
    await expect(resolve([], ['hidden'])).resolves.toEqual(['hidden']);
  });

  it('drops a spec server outside the accessible catalog', async () => {
    await expect(resolve(undefined, ['visible', 'restricted'])).resolves.toEqual(['visible']);
    /** A selection a stale client seeded from the spec is dropped too. */
    await expect(resolve(['restricted', 'other'], ['restricted'])).resolves.toEqual(['other']);
  });

  it('drops an inaccessible spec server when the user has no servers at all', async () => {
    const empty = async () => ({});
    await expect(resolve(undefined, ['restricted'], empty)).resolves.toEqual([]);
    await expect(resolve(['restricted'], ['restricted'], empty)).resolves.toEqual([]);
  });

  it('keeps a request-tier selection that is not a spec server', async () => {
    await expect(resolve(['body-scoped'], ['restricted'])).resolves.toEqual(['body-scoped']);
  });

  it('keeps every spec server and the selection when the catalog lookup fails', async () => {
    const failing = async () => {
      throw new Error('registry unavailable');
    };
    await expect(resolve([], ['visible', 'restricted'], failing)).resolves.toEqual([
      'visible',
      'restricted',
    ]);
  });
});
