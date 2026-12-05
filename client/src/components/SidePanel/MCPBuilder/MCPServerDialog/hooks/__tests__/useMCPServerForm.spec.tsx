import { FormProvider } from 'react-hook-form';
import userEvent from '@testing-library/user-event';
import { QueryKeys, dataService } from 'librechat-data-provider';
import { render, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MCPServerDBObjectResponse, MCPServerCreateParams } from 'librechat-data-provider';
import type { MCPServerDefinition } from '~/hooks';
import HeadersSection from '../../sections/HeadersSection';
import { useMCPServerForm } from '../useMCPServerForm';

jest.mock('librechat-data-provider', () => {
  const actual =
    jest.requireActual<typeof import('librechat-data-provider')>('librechat-data-provider');
  return { ...actual, dataService: { ...actual.dataService } };
});

const mockShowToast = jest.fn();

jest.mock('@librechat/client', () => ({
  ...jest.requireActual<typeof import('@librechat/client')>('@librechat/client'),
  useToastContext: () => ({ showToast: mockShowToast }),
}));

jest.mock('~/hooks', () => ({
  useHasAccess: () => true,
  useLocalize: () => (key: string, options?: Record<string, string>) =>
    options?.[0] ? `${key}:${options[0]}` : key,
}));

const storedResponse: MCPServerDBObjectResponse = {
  serverName: 'tenant-api',
  type: 'streamable-http',
  url: 'https://mcp.example.com/mcp',
  title: 'Tenant API',
  dbId: 'server-db-id',
  customHeaders: [
    { name: 'X-Tenant-Id', source: 'admin', hasValue: true },
    {
      name: 'X-User-Token',
      source: 'user',
      title: 'Your token',
      description: 'Find it in your profile',
      hasValue: false,
    },
  ],
  legacyHeaderNames: ['X-Legacy'],
};

function toDefinition(response: MCPServerDBObjectResponse): MCPServerDefinition {
  const { dbId, consumeOnly, requestScoped, ...config } = response;
  return {
    serverName: 'tenant-api',
    dbId,
    consumeOnly,
    requestScoped,
    effectivePermissions: 15,
    config,
  };
}

type AxiosLikeError = { response: { status: number; data: unknown } };

const rejection = (data: unknown): AxiosLikeError => ({ response: { status: 400, data } });

function Harness({ server }: { server?: MCPServerDefinition }) {
  const formHook = useMCPServerForm({ server });
  return (
    <FormProvider {...formHook.methods}>
      <label htmlFor="url">URL</label>
      <input id="url" {...formHook.methods.register('url')} />
      <HeadersSection context={formHook.headerContext} />
      <button type="button" aria-label="save" onClick={formHook.onSubmit} />
    </FormProvider>
  );
}

function renderForm(server?: MCPServerDefinition) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  render(
    <QueryClientProvider client={queryClient}>
      <Harness server={server} />
    </QueryClientProvider>,
  );
  return { invalidate, user: userEvent.setup() };
}

const row = (index: number) =>
  screen.getByRole('group', { name: `com_ui_mcp_custom_header_heading:${index}` });
const valueOf = (index: number) =>
  within(row(index)).getByLabelText(
    `com_ui_mcp_custom_header_heading:${index} com_ui_mcp_custom_header_value`,
  );
const nameOf = (index: number) =>
  within(row(index)).getByRole('textbox', {
    name: `com_ui_mcp_custom_header_heading:${index} com_ui_mcp_custom_header_name`,
  });

function lastConfig(spy: jest.SpyInstance): Record<string, unknown> {
  const call = spy.mock.calls[spy.mock.calls.length - 1];
  const params = (call.length === 2 ? call[1] : call[0]) as MCPServerCreateParams;
  return params.config as Record<string, unknown>;
}

describe('useMCPServerForm custom headers', () => {
  let updateSpy: jest.SpyInstance;
  let createSpy: jest.SpyInstance;

  beforeEach(() => {
    mockShowToast.mockReset();
    updateSpy = jest.spyOn(dataService, 'updateMCPServer').mockResolvedValue({
      ...storedResponse,
    });
    createSpy = jest.spyOn(dataService, 'createMCPServer').mockResolvedValue({
      ...storedResponse,
    });
  });

  it('loads stored headers and sends the full list without values when untouched', async () => {
    const { user, invalidate } = renderForm(toDefinition(storedResponse));

    expect(nameOf(1)).toHaveValue('X-Tenant-Id');
    expect(valueOf(1)).toHaveAttribute('placeholder', 'com_ui_mcp_custom_header_value_saved');
    expect(screen.getByText('com_ui_mcp_custom_headers_legacy:X-Legacy')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(1));
    expect(updateSpy.mock.calls[0][0]).toBe('tenant-api');
    const config = lastConfig(updateSpy);
    expect(config.customHeaders).toEqual([
      { name: 'X-Tenant-Id', source: 'admin' },
      {
        name: 'X-User-Token',
        source: 'user',
        title: 'Your token',
        description: 'Find it in your profile',
        sensitive: true,
      },
    ]);
    expect(config).not.toHaveProperty('headers');
    expect(config).not.toHaveProperty('requestHeaders');

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' })),
    );
    expect(invalidate).toHaveBeenCalledWith([QueryKeys.mcpServers]);
    expect(invalidate).toHaveBeenCalledWith([QueryKeys.mcpServer, 'tenant-api']);
    expect(invalidate).toHaveBeenCalledWith([QueryKeys.mcpTools]);
  });

  it('sends a shared value only when the editor types one', async () => {
    const { user } = renderForm(toDefinition(storedResponse));

    await user.type(valueOf(1), 'tenant-42');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(1));
    expect(lastConfig(updateSpy).customHeaders).toEqual([
      { name: 'X-Tenant-Id', source: 'admin', value: 'tenant-42' },
      expect.objectContaining({ name: 'X-User-Token', source: 'user' }),
    ]);
  });

  it('omits customHeaders when creating a server without headers', async () => {
    const { user } = renderForm();

    await user.type(screen.getByLabelText('URL'), 'https://mcp.example.com/mcp');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    const config = lastConfig(createSpy);
    expect(config).not.toHaveProperty('customHeaders');
    expect(config).not.toHaveProperty('headers');
    expect(config).not.toHaveProperty('requestHeaders');
  });

  it('maps backend validation issues onto the row and field they name', async () => {
    updateSpy.mockRejectedValueOnce(
      rejection({
        message: 'Invalid configuration',
        errors: [
          {
            code: 'custom',
            path: ['customHeaders', 1, 'name'],
            message: 'Header "X-User-Token" is already sent by authentication settings',
            params: { code: 'MCP_CUSTOM_HEADER_AUTH_CONFLICT' },
          },
        ],
      }),
    );
    const { user } = renderForm(toDefinition(storedResponse));

    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() =>
      expect(nameOf(2)).toHaveAccessibleDescription(
        'com_ui_mcp_custom_header_error_auth_conflict:X-User-Token',
      ),
    );
    expect(nameOf(2)).toHaveFocus();
    expect(nameOf(1)).toHaveAttribute('aria-invalid', 'false');
    expect(mockShowToast).toHaveBeenCalledWith({
      message: 'com_ui_mcp_custom_headers_invalid',
      status: 'error',
    });
  });

  it('asks to re-enter shared values the backend could not keep', async () => {
    updateSpy.mockRejectedValueOnce(
      rejection({
        error: 'MCP_CUSTOM_HEADER_REENTRY_REQUIRED',
        message: 'Re-enter the values of custom headers X-Tenant-Id when changing: url',
        headerNames: ['X-Tenant-Id'],
      }),
    );
    const { user } = renderForm(toDefinition(storedResponse));

    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        message: 'com_ui_mcp_custom_header_reentry_required:X-Tenant-Id',
        status: 'error',
      }),
    );
    expect(valueOf(1)).toHaveAccessibleDescription(
      expect.stringContaining('com_ui_mcp_custom_header_error_reentry'),
    );
    expect(valueOf(1)).toHaveFocus();
  });

  it('names shared headers that still need a value', async () => {
    updateSpy.mockRejectedValueOnce(
      rejection({
        error: 'MCP_CUSTOM_HEADER_VALUE_REQUIRED',
        message: 'Enter a value for custom headers: X-Tenant-Id',
        headerNames: ['X-Tenant-Id'],
      }),
    );
    const { user } = renderForm(toDefinition(storedResponse));

    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        message: 'com_ui_mcp_custom_header_value_required:X-Tenant-Id',
        status: 'error',
      }),
    );
    expect(valueOf(1)).toHaveAttribute('aria-invalid', 'true');
  });

  it('blocks saving after a URL change until the shared value is re-entered', async () => {
    const { user } = renderForm(toDefinition(storedResponse));

    const url = screen.getByLabelText('URL');
    await user.clear(url);
    await user.type(url, 'https://other.example.com/mcp');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(valueOf(1)).toHaveAttribute('aria-invalid', 'true'));
    expect(updateSpy).not.toHaveBeenCalled();

    await user.type(valueOf(1), 'tenant-42');
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(1));
    expect(lastConfig(updateSpy)).toMatchObject({
      url: 'https://other.example.com/mcp',
      customHeaders: [
        { name: 'X-Tenant-Id', source: 'admin', value: 'tenant-42' },
        expect.objectContaining({ name: 'X-User-Token' }),
      ],
    });
  });
});
