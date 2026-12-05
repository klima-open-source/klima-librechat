import {
  getMCPAuthHeaderNames,
  MCPCustomHeaderErrorCodes,
  isReservedMCPCustomHeaderName,
  MCP_CUSTOM_HEADER_MAX_NAME_LENGTH,
  MCP_CUSTOM_HEADER_MAX_TITLE_LENGTH,
  MCP_CUSTOM_HEADER_DEFAULT_MAX_VALUE_LENGTH,
  MCP_CUSTOM_HEADER_MAX_DESCRIPTION_LENGTH,
} from 'librechat-data-provider';
import type { MCPOptions, MCPCustomHeaderInput } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import { normalizeUrl } from './urlUtils';
import { getOAuthConfig } from './oauth';

export type CustomHeaderSource = 'admin' | 'user';

/** One editable row of the custom headers list. */
export interface CustomHeaderFormValue {
  name: string;
  source: CustomHeaderSource;
  /** Shared value (admin source). Never pre-filled: stored values are not returned. */
  value: string;
  /** Prompt title shown to users (user source). */
  title: string;
  /** Prompt description shown to users (user source). */
  description: string;
  /** Whether users' values are masked (user source). */
  sensitive: boolean;
}

export type CustomHeaderField = 'name' | 'value' | 'title' | 'description';

/** What the edited server stored, read once when the form loads. */
export interface CustomHeaderContext {
  /** Lower-cased names of shared headers with a stored value. */
  storedSharedNames: ReadonlySet<string>;
  /** Headers set outside the MCP Builder, which it keeps but cannot edit. */
  legacyHeaderNames: string[];
  /** Whether the server read data carried a custom header list (editors only). */
  hasStoredList: boolean;
  /** URL and transport the stored shared values are bound to; undefined when creating. */
  initialDestination?: { url: string; type: string };
}

/** Codes for checks only the client runs; backend codes come from `MCPCustomHeaderErrorCodes`. */
export const CustomHeaderClientErrorCodes = {
  NAME_REQUIRED: 'MCP_CUSTOM_HEADER_NAME_REQUIRED',
  TOO_LONG: 'MCP_CUSTOM_HEADER_TOO_LONG',
  VALUE_REQUIRED: 'MCP_CUSTOM_HEADER_VALUE_REQUIRED',
  REENTRY_REQUIRED: 'MCP_CUSTOM_HEADER_REENTRY_REQUIRED',
} as const;

/** Response `error` codes for shared values the backend could not keep. */
export const CustomHeaderResponseErrorCodes = {
  VALUE_REQUIRED: 'MCP_CUSTOM_HEADER_VALUE_REQUIRED',
  REENTRY_REQUIRED: 'MCP_CUSTOM_HEADER_REENTRY_REQUIRED',
} as const;

const HTTP_TOKEN_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
// eslint-disable-next-line no-control-regex
const HEADER_VALUE_CONTROL_PATTERN = /[\u0000-\u0008\u000A-\u001F\u007F]/;
const TEMPLATE_PLACEHOLDER_PATTERN = /\$\{|\{\{/;

const ERROR_MESSAGE_KEYS: Record<string, TranslationKeys> = {
  [CustomHeaderClientErrorCodes.NAME_REQUIRED]: 'com_ui_field_required',
  [CustomHeaderClientErrorCodes.TOO_LONG]: 'com_ui_mcp_custom_header_error_too_long',
  [CustomHeaderClientErrorCodes.VALUE_REQUIRED]: 'com_ui_mcp_custom_header_error_value_required',
  [CustomHeaderClientErrorCodes.REENTRY_REQUIRED]: 'com_ui_mcp_custom_header_error_reentry',
  [MCPCustomHeaderErrorCodes.INVALID_NAME]: 'com_ui_mcp_custom_header_error_invalid_name',
  [MCPCustomHeaderErrorCodes.RESERVED_NAME]: 'com_ui_mcp_custom_header_error_reserved_name',
  [MCPCustomHeaderErrorCodes.DUPLICATE_NAME]: 'com_ui_mcp_custom_header_error_duplicate_name',
  [MCPCustomHeaderErrorCodes.AUTH_CONFLICT]: 'com_ui_mcp_custom_header_error_auth_conflict',
  [MCPCustomHeaderErrorCodes.TOO_MANY]: 'com_ui_mcp_custom_headers_error_too_many',
  [MCPCustomHeaderErrorCodes.VALUE_TOO_LONG]: 'com_ui_mcp_custom_header_error_too_long',
  [MCPCustomHeaderErrorCodes.INVALID_VALUE]: 'com_ui_mcp_custom_header_error_invalid_value',
  [MCPCustomHeaderErrorCodes.PLACEHOLDER_NOT_ALLOWED]: 'com_ui_mcp_custom_header_error_placeholder',
  [MCPCustomHeaderErrorCodes.VALUE_NOT_ALLOWED]: 'com_ui_mcp_custom_header_error_value_not_allowed',
};

type Localize = (key: TranslationKeys, options?: Record<string, string>) => string;

/** Localized, actionable copy for a custom header error code; `name` fills messages that cite it. */
export function getCustomHeaderErrorMessage(
  code: string,
  localize: Localize,
  name?: string,
): string {
  const key = ERROR_MESSAGE_KEYS[code] ?? 'com_ui_mcp_custom_header_error_invalid';
  return localize(key, { 0: name ?? '' });
}

export function createCustomHeaderRow(): CustomHeaderFormValue {
  return { name: '', source: 'admin', value: '', title: '', description: '', sensitive: true };
}

type HeaderViewCandidate = {
  name?: unknown;
  source?: unknown;
  title?: unknown;
  description?: unknown;
  sensitive?: unknown;
  hasValue?: unknown;
};

/** Reads the editor view (`MCPCustomHeaderView[]`) the list and detail responses carry. */
function readHeaderViews(config?: MCPOptions | null): HeaderViewCandidate[] | undefined {
  if (!config || !('customHeaders' in config) || !Array.isArray(config.customHeaders)) {
    return undefined;
  }
  return config.customHeaders;
}

export function toCustomHeaderRows(config?: MCPOptions | null): CustomHeaderFormValue[] {
  return (readHeaderViews(config) ?? []).map((header) => ({
    name: typeof header.name === 'string' ? header.name : '',
    source: header.source === 'user' ? 'user' : 'admin',
    value: '',
    title: typeof header.title === 'string' ? header.title : '',
    description: typeof header.description === 'string' ? header.description : '',
    sensitive: header.sensitive !== false,
  }));
}

export function getCustomHeaderContext(config?: MCPOptions | null): CustomHeaderContext {
  const views = readHeaderViews(config);
  const storedSharedNames = new Set<string>();
  for (const header of views ?? []) {
    if (header.source === 'admin' && header.hasValue === true && typeof header.name === 'string') {
      storedSharedNames.add(header.name.toLowerCase());
    }
  }

  const legacy =
    config && 'legacyHeaderNames' in config && Array.isArray(config.legacyHeaderNames)
      ? config.legacyHeaderNames
      : [];

  return {
    storedSharedNames,
    hasStoredList: views !== undefined,
    legacyHeaderNames: legacy.filter((name): name is string => typeof name === 'string'),
    initialDestination: config
      ? { url: 'url' in config ? config.url : '', type: config.type ?? '' }
      : undefined,
  };
}

function normalizeDestinationUrl(url: string): string {
  const normalized = normalizeUrl(url);
  try {
    const parsed = new URL(normalized);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return normalized;
  }
}

function normalizeTransport(type: string): string {
  return type === 'http' ? 'streamable-http' : type;
}

/** Mirrors the backend rule: stored shared values stay bound to the URL and transport. */
export function hasDestinationChanged(
  context: CustomHeaderContext,
  current: { url: string; type: string },
): boolean {
  const initial = context.initialDestination;
  if (!initial) {
    return false;
  }
  return (
    normalizeDestinationUrl(initial.url) !== normalizeDestinationUrl(current.url) ||
    normalizeTransport(initial.type) !== normalizeTransport(current.type)
  );
}

/** Whether the backend would keep the stored value when this row is submitted without one. */
export function hasStoredSharedValue(
  row: Pick<CustomHeaderFormValue, 'name' | 'source'>,
  context: CustomHeaderContext,
): boolean {
  return row.source === 'admin' && context.storedSharedNames.has(row.name.trim().toLowerCase());
}

type AuthFormValues = {
  auth_type: string;
  api_key_authorization_type?: string;
  api_key_custom_header?: string;
  oauth_client_id?: string;
  oauth_client_secret?: string;
  oauth_authorization_url?: string;
  oauth_token_url?: string;
  oauth_scope?: string;
  obo_scopes?: string;
};

/** Header names the submitted auth settings already send, as the backend derives them. */
export function getFormAuthHeaderNames(auth: AuthFormValues): Set<string> {
  return getMCPAuthHeaderNames({
    apiKey:
      auth.auth_type === 'service_http'
        ? {
            authorization_type: auth.api_key_authorization_type || 'bearer',
            custom_header: auth.api_key_custom_header,
          }
        : undefined,
    oauth: getOAuthConfig(auth),
    obo: auth.auth_type === 'obo' && auth.obo_scopes ? { scopes: auth.obo_scopes } : undefined,
  });
}

/** Returns the first error code for the row's name, or null. */
export function validateCustomHeaderName(
  rows: CustomHeaderFormValue[],
  index: number,
  authHeaderNames: ReadonlySet<string>,
): string | null {
  const name = rows[index]?.name.trim() ?? '';
  if (!name) {
    return CustomHeaderClientErrorCodes.NAME_REQUIRED;
  }
  if (name.length > MCP_CUSTOM_HEADER_MAX_NAME_LENGTH || !HTTP_TOKEN_PATTERN.test(name)) {
    return MCPCustomHeaderErrorCodes.INVALID_NAME;
  }
  if (isReservedMCPCustomHeaderName(name)) {
    return MCPCustomHeaderErrorCodes.RESERVED_NAME;
  }
  const lower = name.toLowerCase();
  if (authHeaderNames.has(lower)) {
    return MCPCustomHeaderErrorCodes.AUTH_CONFLICT;
  }
  const isDuplicate = rows.slice(0, index).some((row) => row.name.trim().toLowerCase() === lower);
  return isDuplicate ? MCPCustomHeaderErrorCodes.DUPLICATE_NAME : null;
}

/** Returns the first error code for a shared value, or null. User-sourced rows carry none. */
export function validateCustomHeaderValue(
  row: CustomHeaderFormValue | undefined,
  context: CustomHeaderContext,
  destinationChanged: boolean,
  maxValueLength = MCP_CUSTOM_HEADER_DEFAULT_MAX_VALUE_LENGTH,
): string | null {
  if (!row || row.source !== 'admin') {
    return null;
  }
  const { value } = row;
  if (!value) {
    if (!hasStoredSharedValue(row, context)) {
      return CustomHeaderClientErrorCodes.VALUE_REQUIRED;
    }
    return destinationChanged ? CustomHeaderClientErrorCodes.REENTRY_REQUIRED : null;
  }
  if (value.length > maxValueLength) {
    return MCPCustomHeaderErrorCodes.VALUE_TOO_LONG;
  }
  if (HEADER_VALUE_CONTROL_PATTERN.test(value)) {
    return MCPCustomHeaderErrorCodes.INVALID_VALUE;
  }
  if (TEMPLATE_PLACEHOLDER_PATTERN.test(value)) {
    return MCPCustomHeaderErrorCodes.PLACEHOLDER_NOT_ALLOWED;
  }
  return null;
}

/** Validates a user prompt's title or description length. */
export function validateCustomHeaderText(
  field: 'title' | 'description',
  value: string | undefined,
): string | null {
  const max =
    field === 'title'
      ? MCP_CUSTOM_HEADER_MAX_TITLE_LENGTH
      : MCP_CUSTOM_HEADER_MAX_DESCRIPTION_LENGTH;
  return (value ?? '').trim().length > max ? CustomHeaderClientErrorCodes.TOO_LONG : null;
}

/**
 * The `customHeaders` payload: the full desired list. Shared rows left blank carry no value,
 * which tells the backend to keep the stored one; prompts are only sent for user rows.
 */
export function toCustomHeadersPayload(rows: CustomHeaderFormValue[]): MCPCustomHeaderInput[] {
  return rows.map((row): MCPCustomHeaderInput => {
    const name = row.name.trim();
    if (row.source === 'admin') {
      return { name, source: 'admin', ...(row.value && { value: row.value }) };
    }
    const title = row.title.trim();
    const description = row.description.trim();
    return {
      name,
      source: 'user',
      ...(title && { title }),
      ...(description && { description }),
      sensitive: row.sensitive,
    };
  });
}

export interface CustomHeaderIssue {
  /** Row index; undefined for list-level issues such as too many headers. */
  index?: number;
  field: CustomHeaderField;
  code: string;
}

const ROW_FIELDS: ReadonlySet<unknown> = new Set(['name', 'value', 'title', 'description']);

function isRowField(value: unknown): value is CustomHeaderField {
  return ROW_FIELDS.has(value);
}

type ValidationIssue = { path?: unknown; code?: unknown; params?: unknown };

function getIssueCode(issue: ValidationIssue, field: CustomHeaderField): string {
  const params = issue.params;
  if (params && typeof params === 'object' && 'code' in params && typeof params.code === 'string') {
    return params.code;
  }
  if (issue.code === 'too_big') {
    return CustomHeaderClientErrorCodes.TOO_LONG;
  }
  if (field === 'name' && issue.code === 'too_small') {
    return CustomHeaderClientErrorCodes.NAME_REQUIRED;
  }
  return '';
}

/** Extracts the `customHeaders` issues of a 400 `{ errors: ZodIssue[] }` response body. */
export function getCustomHeaderIssues(data: unknown): CustomHeaderIssue[] {
  if (!data || typeof data !== 'object' || !('errors' in data) || !Array.isArray(data.errors)) {
    return [];
  }
  const issues: CustomHeaderIssue[] = [];
  for (const issue of data.errors as ValidationIssue[]) {
    const path = Array.isArray(issue?.path) ? issue.path : [];
    if (path[0] !== 'customHeaders') {
      continue;
    }
    const index = typeof path[1] === 'number' ? path[1] : undefined;
    const field: CustomHeaderField = isRowField(path[2]) ? path[2] : 'name';
    issues.push({ index, field, code: getIssueCode(issue, field) });
  }
  return issues;
}

/** Reads a `{ error, headerNames }` response naming shared headers whose value must be typed. */
export function getCustomHeaderValueError(
  data: unknown,
): { code: string; headerNames: string[] } | null {
  if (!data || typeof data !== 'object' || !('error' in data)) {
    return null;
  }
  const { error, headerNames } = data as { error?: unknown; headerNames?: unknown };
  if (
    error !== CustomHeaderResponseErrorCodes.VALUE_REQUIRED &&
    error !== CustomHeaderResponseErrorCodes.REENTRY_REQUIRED
  ) {
    return null;
  }
  const names = Array.isArray(headerNames)
    ? headerNames.filter((name): name is string => typeof name === 'string')
    : [];
  return { code: error, headerNames: names };
}
