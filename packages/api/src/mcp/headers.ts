import type { MCPOptions, MCPCustomHeader, MCPCustomHeaderView } from 'librechat-data-provider';

type ApiKeyConfig = Partial<NonNullable<MCPOptions['apiKey']>> | null | undefined;

const userApiKeyName = 'MCP_API_KEY(?:_[a-f0-9]{64})?';
const userApiKeyVariable = new RegExp(`^${userApiKeyName}$`);
const userApiKeyReference = new RegExp(`\\{\\{(${userApiKeyName})\\}\\}`);

/** Recognizes only server-generated API key fields, not similarly named explicit variables. */
export function isGeneratedUserApiKeyVariable(name: string): boolean {
  return userApiKeyVariable.test(name);
}

export function getUserApiKeyReference(value: string): string | undefined {
  return userApiKeyReference.exec(value)?.[1];
}

/** Removes a whole header when any generated reference is outside the allowed binding. */
export function filterUserApiKeyHeaders(
  headers: Record<string, string>,
  allowed?: { name: string; value: string },
): Record<string, string> {
  let filtered: Record<string, string> | undefined;
  for (const [name, value] of Object.entries(headers)) {
    if (
      userApiKeyReference.test(value) &&
      !(name.toLowerCase() === allowed?.name && value === allowed.value)
    ) {
      filtered ??= { ...headers };
      delete filtered[name];
    }
  }
  return filtered ?? headers;
}

export function getApiKeyHeaderName(apiKey: ApiKeyConfig): string {
  return apiKey?.authorization_type === 'custom'
    ? apiKey.custom_header || 'X-Api-Key'
    : 'Authorization';
}

/** The header injected by an operator-provided API key, before placeholder resolution. */
export function getAdminApiKeyHeader(
  apiKey: ApiKeyConfig,
): { name: string; value: string } | undefined {
  if (apiKey?.source !== 'admin' || !apiKey.key) {
    return;
  }
  const { key, authorization_type } = apiKey;
  const name = getApiKeyHeaderName(apiKey);
  const prefixes = { basic: 'Basic ', bearer: 'Bearer ', custom: '' };
  const prefix = prefixes[authorization_type ?? 'custom'];
  return { name, value: `${prefix}${key}` };
}

/** A shadowed catalog credential must not be injected or required by a chat connection. */
export function isApiKeyHeaderOverridden(
  apiKey: ApiKeyConfig,
  requestHeaders?: Record<string, string | undefined>,
): boolean {
  const injected = apiKey?.source === 'user' || getAdminApiKeyHeader(apiKey) != null;
  return (
    injected &&
    requestHeaders != null &&
    Object.keys(requestHeaders).some(
      (name) => name.toLowerCase() === getApiKeyHeaderName(apiKey).toLowerCase(),
    )
  );
}

type CustomHeaderCarrier = {
  customHeaders?: MCPCustomHeader[] | null;
  customUserVars?: Record<string, unknown> | null;
};

/** Recognizes only server-generated custom header fields, not similarly named explicit variables. */
export function isGeneratedCustomHeaderVariable(name: string): boolean {
  return /^MCP_HEADER_[a-f0-9]{64}$/.test(name);
}

/** Whether any custom header needs a per-user value, which no catalog probe can supply. */
export function hasUserCustomHeaders(config: CustomHeaderCarrier): boolean {
  return config.customHeaders?.some((header) => header.source === 'user') ?? false;
}

/**
 * The header map custom headers contribute before placeholder resolution: a shared value
 * as stored (decrypted), or the `{{variable}}` placeholder of a per-user value. A user
 * header whose variable the config does not declare is skipped rather than sent as a
 * literal placeholder; an admin header without a value (for example one whose stored
 * value could not be decrypted) is skipped too.
 */
export function getCustomHeaderMap(config: CustomHeaderCarrier): Record<string, string> {
  const map: Record<string, string> = {};
  for (const header of config.customHeaders ?? []) {
    if (header.source === 'admin') {
      if (header.value) {
        map[header.name] = header.value;
      }
      continue;
    }
    const { variable } = header;
    if (variable && Object.prototype.hasOwnProperty.call(config.customUserVars ?? {}, variable)) {
      map[header.name] = `{{${variable}}}`;
    }
  }
  return map;
}

/** Whether a stored header value is the placeholder the per-user API key transform generates. */
export function isGeneratedApiKeyHeaderValue(value: string): boolean {
  return /\{\{MCP_API_KEY(?:_[a-f0-9]{64})?\}\}/.test(value);
}

/** What an editor reads back for each custom header: names and prompts, never a value. */
export function getCustomHeaderViews(
  config: CustomHeaderCarrier,
): MCPCustomHeaderView[] | undefined {
  return config.customHeaders?.map(({ name, source, title, description, sensitive, value }) => ({
    name,
    source,
    ...(title && { title }),
    ...(description && { description }),
    ...(sensitive != null && { sensitive }),
    hasValue: source === 'admin' && !!value,
  }));
}

/**
 * Names in the raw `headers`/`requestHeaders` maps that neither the API key transform nor a
 * custom header produced: headers set through the API, which the MCP Builder cannot edit.
 */
export function getLegacyHeaderNames(
  config: CustomHeaderCarrier & {
    headers?: Record<string, string> | null;
    requestHeaders?: Record<string, string> | null;
  },
): string[] {
  const names = new Map<string, string>();
  for (const map of [config.headers, config.requestHeaders]) {
    for (const [name, value] of Object.entries(map ?? {})) {
      if (!isGeneratedApiKeyHeaderValue(value) && !names.has(name.toLowerCase())) {
        names.set(name.toLowerCase(), name);
      }
    }
  }
  for (const header of config.customHeaders ?? []) {
    names.delete(header.name.toLowerCase());
  }
  return [...names.values()];
}
