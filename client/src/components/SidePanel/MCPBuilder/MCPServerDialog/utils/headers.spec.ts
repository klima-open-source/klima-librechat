import { MCPCustomHeaderErrorCodes } from 'librechat-data-provider';
import type { CustomHeaderContext } from './headers';
import {
  createCustomHeaderRow,
  getCustomHeaderIssues,
  hasDestinationChanged,
  getFormAuthHeaderNames,
  toCustomHeadersPayload,
  validateCustomHeaderName,
} from './headers';

const context = (url: string, type: string): CustomHeaderContext => ({
  storedSharedNames: new Set(),
  legacyHeaderNames: [],
  hasStoredList: true,
  initialDestination: { url, type },
});

describe('custom header helpers', () => {
  it.each([
    [{ auth_type: 'service_http' }, 'authorization'],
    [{ auth_type: 'service_http', api_key_authorization_type: 'custom' }, 'x-api-key'],
    [
      {
        auth_type: 'service_http',
        api_key_authorization_type: 'custom',
        api_key_custom_header: 'X-Key',
      },
      'x-key',
    ],
    [{ auth_type: 'oauth', oauth_client_id: 'id' }, 'authorization'],
    [{ auth_type: 'obo', obo_scopes: 'api://x/.default' }, 'authorization'],
  ])('flags the header the auth settings already send: %j', (auth, conflicting) => {
    const authNames = getFormAuthHeaderNames(auth);
    const rows = [{ ...createCustomHeaderRow(), name: conflicting.toUpperCase() }];
    expect(validateCustomHeaderName(rows, 0, authNames)).toBe(
      MCPCustomHeaderErrorCodes.AUTH_CONFLICT,
    );
  });

  it('does not reserve Authorization when no auth is configured', () => {
    const rows = [{ ...createCustomHeaderRow(), name: 'Authorization' }];
    expect(validateCustomHeaderName(rows, 0, getFormAuthHeaderNames({ auth_type: 'none' }))).toBe(
      null,
    );
  });

  it('compares destinations the way the backend binds stored values', () => {
    const initial = context('https://mcp.example.com/mcp', 'http');
    expect(
      hasDestinationChanged(initial, {
        url: 'https://mcp.example.com/mcp#fragment',
        type: 'streamable-http',
      }),
    ).toBe(false);
    expect(
      hasDestinationChanged(initial, { url: 'https://mcp.example.com/v2', type: 'http' }),
    ).toBe(true);
    expect(
      hasDestinationChanged(initial, { url: 'https://mcp.example.com/mcp', type: 'sse' }),
    ).toBe(true);
  });

  it('trims names and prompts and drops empty optional fields from the payload', () => {
    expect(
      toCustomHeadersPayload([
        { ...createCustomHeaderRow(), name: ' X-Shared ', title: 'ignored', value: '' },
        {
          ...createCustomHeaderRow(),
          name: 'X-Personal',
          source: 'user',
          value: 'ignored',
          title: '  ',
          description: ' Your id ',
          sensitive: false,
        },
      ]),
    ).toEqual([
      { name: 'X-Shared', source: 'admin' },
      { name: 'X-Personal', source: 'user', description: 'Your id', sensitive: false },
    ]);
  });

  it('reads row and list-level issues from a validation response', () => {
    expect(
      getCustomHeaderIssues({
        message: 'Invalid configuration',
        errors: [
          { path: ['url'], code: 'invalid_string' },
          { path: ['customHeaders'], params: { code: MCPCustomHeaderErrorCodes.TOO_MANY } },
          { path: ['customHeaders', 2, 'title'], code: 'too_big' },
          { path: ['customHeaders', 0, 'source'], code: 'invalid_enum_value' },
        ],
      }),
    ).toEqual([
      { index: undefined, field: 'name', code: MCPCustomHeaderErrorCodes.TOO_MANY },
      { index: 2, field: 'title', code: 'MCP_CUSTOM_HEADER_TOO_LONG' },
      { index: 0, field: 'name', code: '' },
    ]);
    expect(getCustomHeaderIssues({ error: 'MCP_INSPECTION_FAILED' })).toEqual([]);
  });
});
