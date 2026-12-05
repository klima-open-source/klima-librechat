import { logger } from '@librechat/data-schemas';
import type { MCPCustomHeader } from 'librechat-data-provider';
import type { ParsedServerConfig } from '~/mcp/types';
import {
  MCPCustomHeaderValueRequiredError,
  MCPCustomHeaderReentryRequiredError,
} from '~/mcp/errors';
import { getChangedDestinationFields, getCustomHeaderVariable } from '~/mcp/registry/binding';
import { isGeneratedApiKeyHeaderValue, isGeneratedCustomHeaderVariable } from '~/mcp/headers';

type HeaderMap = Record<string, string>;

/** The header-bearing fields of a remote transport, read off any config variant. */
type HeaderCarrier = {
  headers?: HeaderMap;
  requestHeaders?: HeaderMap;
  customHeaders?: MCPCustomHeader[];
};

function carrier(config: ParsedServerConfig): HeaderCarrier {
  return config as ParsedServerConfig & HeaderCarrier;
}

export interface CustomHeaderUpdate {
  /** The list to store, or undefined when neither side declares one. Retained admin entries carry no value. */
  customHeaders?: MCPCustomHeader[];
  /** Stored values kept for admin headers submitted without one, keyed by lower-cased name. */
  retained: Map<string, string>;
}

/**
 * Resolves the custom headers a save stores, merging with what is stored instead of wiping it:
 * - a submitted list is the full desired state: omitted entries are removed;
 * - an admin entry submitted without a value keeps the value stored under the same name
 *   (case-insensitive) and source, or fails with `MCP_CUSTOM_HEADER_VALUE_REQUIRED`; a source
 *   switch or a rename therefore needs a new value;
 * - an omitted list keeps the stored list as it is;
 * - a kept value may not follow a change of URL, transport or proxy
 *   (`MCP_CUSTOM_HEADER_REENTRY_REQUIRED`), mirroring the admin API key rule.
 *
 * `existing` may hold stored ciphertext or decrypted values; retained values are returned as-is.
 */
export function resolveCustomHeaderUpdate(
  updated: ParsedServerConfig,
  existing?: ParsedServerConfig,
): CustomHeaderUpdate {
  const submitted = carrier(updated).customHeaders;
  const stored = existing ? carrier(existing).customHeaders : undefined;
  const retained = new Map<string, string>();
  const entries = submitted ?? stored;
  if (!entries) {
    return { retained };
  }

  const storedValues = new Map<string, string>();
  for (const header of stored ?? []) {
    if (header.source === 'admin' && header.value) {
      storedValues.set(header.name.toLowerCase(), header.value);
    }
  }

  const missing: string[] = [];
  const kept: string[] = [];
  const customHeaders = entries.map((header): MCPCustomHeader => {
    const { value, variable: _variable, ...entry } = header;
    if (header.source === 'user') {
      return { ...entry, title: entry.title || entry.name };
    }
    if (submitted && value) {
      return { ...entry, value };
    }
    const lower = header.name.toLowerCase();
    const storedValue = storedValues.get(lower);
    if (storedValue) {
      retained.set(lower, storedValue);
      kept.push(header.name);
    } else {
      missing.push(header.name);
    }
    return entry;
  });

  if (missing.length > 0) {
    throw new MCPCustomHeaderValueRequiredError(missing);
  }
  if (existing && kept.length > 0) {
    const changedFields = getChangedDestinationFields(existing, updated);
    if (changedFields.length > 0) {
      throw new MCPCustomHeaderReentryRequiredError(changedFields, kept);
    }
  }
  return { customHeaders, retained };
}

/** Puts retained stored values back on the admin entries that were submitted without one. */
export function withRetainedValues(
  customHeaders: MCPCustomHeader[],
  retained: ReadonlyMap<string, string>,
): MCPCustomHeader[] {
  if (retained.size === 0) {
    return customHeaders;
  }
  return customHeaders.map((header) => {
    const value =
      header.source === 'admin' && !header.value
        ? retained.get(header.name.toLowerCase())
        : undefined;
    return value ? { ...header, value } : header;
  });
}

/** Sets `customHeaders`, omitting the field rather than storing an explicit undefined. */
export function withCustomHeaders(
  config: ParsedServerConfig,
  customHeaders: MCPCustomHeader[] | undefined,
): ParsedServerConfig {
  const { customHeaders: _previous, ...rest } = carrier(config) as ParsedServerConfig &
    HeaderCarrier;
  return (customHeaders ? { ...rest, customHeaders } : rest) as ParsedServerConfig;
}

/**
 * Generates the per-user prompt of every `source: 'user'` header: a destination- and
 * name-bound `customUserVars` key (masked unless `sensitive: false`), recorded on the entry
 * as `variable`. Previously generated header variables are dropped first, so a removed
 * header no longer asks users for a value and an old saved value cannot be re-targeted.
 */
export function applyCustomHeaderVariables(config: ParsedServerConfig): ParsedServerConfig {
  const customUserVars: NonNullable<ParsedServerConfig['customUserVars']> = {
    ...config.customUserVars,
  };
  for (const name of Object.keys(customUserVars)) {
    if (isGeneratedCustomHeaderVariable(name)) {
      delete customUserVars[name];
    }
  }

  const headers = carrier(config).customHeaders;
  const customHeaders = headers?.map((header): MCPCustomHeader => {
    const { value: _value, variable: _variable, ...entry } = header;
    if (header.source !== 'user') {
      return { ...entry, ...(header.value && { value: header.value }) };
    }
    const variable = getCustomHeaderVariable(config, header.name);
    const title = header.title || header.name;
    customUserVars[variable] = {
      title,
      description: header.description ?? '',
      ...(header.sensitive === false && { sensitive: false }),
    };
    return { ...entry, title, variable };
  });

  const { customUserVars: _previous, ...rest } = withCustomHeaders(config, customHeaders);
  return (
    Object.keys(customUserVars).length > 0 ? { ...rest, customUserVars } : rest
  ) as ParsedServerConfig;
}

function withoutNames(map: HeaderMap | undefined, names: ReadonlySet<string>): HeaderMap {
  const result: HeaderMap = {};
  for (const [name, value] of Object.entries(map ?? {})) {
    if (!names.has(name.toLowerCase())) {
      result[name] = value;
    }
  }
  return result;
}

function withoutGeneratedApiKeyHeaders(map: HeaderMap | undefined): HeaderMap | undefined {
  if (!map) {
    return map;
  }
  return Object.fromEntries(
    Object.entries(map).filter(([, value]) => !isGeneratedApiKeyHeaderValue(value)),
  );
}

/**
 * Keeps the raw `headers`/`requestHeaders` maps a server stored before `customHeaders`
 * existed (set through the API) across an MCP Builder save, whose input cannot carry them.
 * A config that carries either map keeps what it carries. Otherwise the stored maps are
 * kept, minus the entries the API key transform generates (they are derived again from
 * `apiKey`), as long as the URL, transport and proxy are unchanged. A change of destination
 * drops them: an editor cannot see or re-enter them, so they must not follow the server
 * elsewhere.
 */
export function preserveLegacyHeaderMaps(
  config: ParsedServerConfig,
  existing?: ParsedServerConfig,
): ParsedServerConfig {
  const current = carrier(config);
  const previous = existing ? carrier(existing) : undefined;
  if (current.headers != null || current.requestHeaders != null || !existing || !previous) {
    return config;
  }
  if (previous.headers == null && previous.requestHeaders == null) {
    return config;
  }

  const changedFields = getChangedDestinationFields(existing, config);
  if (changedFields.length > 0) {
    logger.warn(
      `[MCP] Dropping stored raw headers after a change of ${changedFields.join(', ')}: ${[
        ...Object.keys(previous.headers ?? {}),
        ...Object.keys(previous.requestHeaders ?? {}),
      ].join(', ')}`,
    );
    return config;
  }

  const headers = withoutGeneratedApiKeyHeaders(previous.headers);
  const requestHeaders = withoutGeneratedApiKeyHeaders(previous.requestHeaders);
  return {
    ...config,
    ...(headers != null && Object.keys(headers).length > 0 && { headers }),
    ...(requestHeaders != null && Object.keys(requestHeaders).length > 0 && { requestHeaders }),
  } as ParsedServerConfig;
}

/** A custom header replaces a raw `headers`/`requestHeaders` entry with the same name (case-insensitive). */
export function withoutShadowedRawHeaders(config: ParsedServerConfig): ParsedServerConfig {
  const current = carrier(config);
  const customNames = new Set(
    (current.customHeaders ?? []).map((header) => header.name.toLowerCase()),
  );
  if (customNames.size === 0) {
    return config;
  }
  return {
    ...config,
    ...(current.headers != null && { headers: withoutNames(current.headers, customNames) }),
    ...(current.requestHeaders != null && {
      requestHeaders: withoutNames(current.requestHeaders, customNames),
    }),
  } as ParsedServerConfig;
}
