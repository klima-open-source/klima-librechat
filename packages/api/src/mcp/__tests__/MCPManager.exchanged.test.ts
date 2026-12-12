import type { IUser } from '@librechat/data-schemas';
import type * as t from '~/mcp/types';
import { MCPServersInitializer } from '~/mcp/registry/MCPServersInitializer';
import { OpenIDExchangedTokenRequiredError } from '~/mcp/exchanged';
import { MCPConnectionFactory } from '~/mcp/MCPConnectionFactory';
import { MCP_APPS_CAPABILITY_PROFILE } from '~/mcp/capabilities';
import { MCPConnection } from '~/mcp/connection';
import { MCPManager } from '~/mcp/MCPManager';

jest.mock('@librechat/data-schemas', () => ({
  ...jest.requireActual('@librechat/data-schemas'),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('~/auth/domain', () => ({
  isMCPDomainAllowed: jest.fn().mockResolvedValue(true),
}));

const mockRegistryInstance = {
  getServerConfig: jest.fn(),
  isAppServerConfig: jest.fn().mockResolvedValue(false),
  isHiddenFromPrincipal: jest.fn().mockResolvedValue(false),
  getUserHiddenServerNames: jest.fn().mockResolvedValue(new Set<string>()),
  resolveAllowlists: jest.fn(async () => ({
    allowedDomains: null,
    allowedAddresses: null,
    useSSRFProtection: false,
  })),
};

jest.mock('~/mcp/registry/MCPServersRegistry', () => ({
  MCPServersRegistry: { getInstance: () => mockRegistryInstance },
}));

jest.mock('~/mcp/registry/MCPServersInitializer', () => ({
  MCPServersInitializer: { initialize: jest.fn() },
}));

jest.mock('~/mcp/ConnectionsRepository');
jest.mock('~/mcp/MCPConnectionFactory');

const TOKEN = 'exchanged-legacy-token';
const serverName = 'solarverso';
const user = { id: 'user-1', provider: 'openid', openidId: 'subject-1' } as IUser;

function serverConfig(overrides: Partial<t.ParsedServerConfig> = {}): t.ParsedServerConfig {
  return {
    type: 'streamable-http',
    url: 'https://solarverso.example.com/mcp',
    source: 'yaml',
    requiresOAuth: false,
    headers: { Authorization: 'Bearer {{LIBRECHAT_OPENID_EXCHANGED_TOKEN}}' },
    ...overrides,
  } as t.ParsedServerConfig;
}

function fakeConnection() {
  return {
    isConnected: jest.fn().mockResolvedValue(true),
    setRequestHeaders: jest.fn(),
    getLastConnectionCheckError: jest.fn(),
    timeout: 30000,
    client: {
      request: jest.fn().mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] }),
    },
  };
}

const appBindingCodec = { create: jest.fn(() => 'binding'), verify: jest.fn(() => true) };

async function createManager(load: jest.Mock) {
  return MCPManager.createInstance({}, { loadOpenIDExchangedToken: load, appBindingCodec });
}

function appConnection() {
  return {
    capabilityProfile: MCP_APPS_CAPABILITY_PROFILE,
    isConnected: jest.fn().mockResolvedValue(true),
    getLastConnectionCheckError: jest.fn(),
    isOAuthAuthenticationError: jest.fn().mockReturnValue(false),
    usesOAuth: jest.fn().mockReturnValue(false),
    setRequestHeaders: jest.fn(),
    getMCPAppRuntimeTarget: jest.fn(() => ({
      type: 'streamable-http',
      url: 'https://solarverso.example.com/mcp',
    })),
    timeout: 30000,
    client: { readResource: jest.fn().mockResolvedValue({ contents: [] }) },
  };
}

function appContext(config: t.ParsedServerConfig) {
  return {
    serverName,
    serverBinding: 'binding',
    /** Fresh per request, so no binding from an earlier test can satisfy the lookup. */
    user: { id: 'user-1', provider: 'openid', openidId: 'subject-1' } as IUser & { id: string },
    connectionTarget: { serverConfig: config, connectionOwner: 'operator' as const },
    allowlists: { allowedDomains: null, allowedAddresses: null, useSSRFProtection: false },
    flowManager,
    onOAuthCredentialsChanging: jest.fn(async () => async () => undefined),
  };
}

const flowManager = {} as Parameters<MCPManager['callTool']>[0]['flowManager'];

describe('MCPManager exchanged OpenID token', () => {
  beforeEach(() => {
    (MCPManager as unknown as { instance: null }).instance = null;
    jest.clearAllMocks();
    (MCPServersInitializer.initialize as jest.Mock).mockResolvedValue(undefined);
  });

  describe('callTool', () => {
    it("sends the user's exchanged token as the bearer of a config-defined server", async () => {
      const load = jest
        .fn()
        .mockResolvedValue({ accessToken: TOKEN, expiresAt: Date.now() + 3_600_000 });
      const connection = fakeConnection();
      const manager = await createManager(load);
      jest
        .spyOn(manager, 'getConnection')
        .mockResolvedValue(connection as unknown as MCPConnection);

      await manager.callTool({
        user,
        serverName,
        serverConfig: serverConfig(),
        toolName: 'list_plants',
        provider: 'openai',
        flowManager,
      });

      expect(load).toHaveBeenCalledWith('user-1');
      expect(connection.setRequestHeaders).toHaveBeenCalledWith({
        Authorization: `Bearer ${TOKEN}`,
      });
      expect(connection.client.request).toHaveBeenCalledTimes(1);
    });

    it('asks the user to sign in again instead of calling the tool without a token', async () => {
      const load = jest.fn().mockResolvedValue(null);
      const connection = fakeConnection();
      const manager = await createManager(load);
      jest
        .spyOn(manager, 'getConnection')
        .mockResolvedValue(connection as unknown as MCPConnection);

      await expect(
        manager.callTool({
          user,
          serverName,
          serverConfig: serverConfig(),
          toolName: 'list_plants',
          provider: 'openai',
          flowManager,
        }),
      ).rejects.toBeInstanceOf(OpenIDExchangedTokenRequiredError);

      expect(connection.setRequestHeaders).not.toHaveBeenCalled();
      expect(connection.client.request).not.toHaveBeenCalled();
    });

    it('never loads or sends the token for a user-created server', async () => {
      const load = jest
        .fn()
        .mockResolvedValue({ accessToken: TOKEN, expiresAt: Date.now() + 3_600_000 });
      const connection = fakeConnection();
      const manager = await createManager(load);
      jest
        .spyOn(manager, 'getConnection')
        .mockResolvedValue(connection as unknown as MCPConnection);

      await manager.callTool({
        user,
        serverName,
        serverConfig: serverConfig({ source: 'user', dbId: 'db-server-id' }),
        toolName: 'list_plants',
        provider: 'openai',
        flowManager,
      });

      expect(load).not.toHaveBeenCalled();
      expect(JSON.stringify(connection.setRequestHeaders.mock.calls)).not.toContain(TOKEN);
    });
  });

  it('refuses to connect or discover tools when the token is missing', async () => {
    const manager = await createManager(jest.fn().mockResolvedValue(null));
    mockRegistryInstance.getServerConfig.mockResolvedValue(serverConfig());

    await expect(
      manager.getUserConnection({
        user,
        serverName,
        serverConfig: serverConfig(),
        flowManager,
      } as t.UserMCPConnectionOptions),
    ).rejects.toBeInstanceOf(OpenIDExchangedTokenRequiredError);
    await expect(manager.discoverServerTools({ user, serverName })).rejects.toBeInstanceOf(
      OpenIDExchangedTokenRequiredError,
    );
    expect(MCPConnectionFactory.create).not.toHaveBeenCalled();
    expect(MCPConnectionFactory.discoverTools).not.toHaveBeenCalled();
  });

  describe('MCP App requests', () => {
    const fresh = () => ({ accessToken: TOKEN, expiresAt: Date.now() + 3_600_000 });

    it('sends the exchanged token through a reused connection', async () => {
      const load = jest.fn().mockResolvedValue(fresh());
      const connection = appConnection();
      const manager = await createManager(load);
      jest
        .spyOn(manager, 'getConnection')
        .mockResolvedValue(connection as unknown as MCPConnection);

      await manager.readResource({ ...appContext(serverConfig()), uri: 'ui://plants' });
      await expect(manager.validateAppBinding(appContext(serverConfig()))).resolves.toEqual({
        valid: true,
      });

      expect(load).toHaveBeenCalledWith('user-1');
      expect(connection.setRequestHeaders).toHaveBeenCalledWith({
        Authorization: `Bearer ${TOKEN}`,
      });
      expect(connection.client.readResource).toHaveBeenCalledTimes(1);
    });

    it('asks the user to sign in again when the token is missing', async () => {
      const connection = appConnection();
      const manager = await createManager(jest.fn().mockResolvedValue(null));
      jest
        .spyOn(manager, 'getConnection')
        .mockResolvedValue(connection as unknown as MCPConnection);

      await expect(
        manager.readResource({ ...appContext(serverConfig()), uri: 'ui://plants' }),
      ).rejects.toBeInstanceOf(OpenIDExchangedTokenRequiredError);
      await expect(manager.validateAppBinding(appContext(serverConfig()))).rejects.toBeInstanceOf(
        OpenIDExchangedTokenRequiredError,
      );
      expect(connection.client.readResource).not.toHaveBeenCalled();
    });

    it('never loads the token for a server without the placeholder', async () => {
      const load = jest.fn().mockResolvedValue(null);
      const connection = appConnection();
      const manager = await createManager(load);
      jest
        .spyOn(manager, 'getConnection')
        .mockResolvedValue(connection as unknown as MCPConnection);
      const config = serverConfig({ headers: { 'X-Plant': 'all' } });

      await manager.readResource({ ...appContext(config), uri: 'ui://plants' });
      await expect(manager.validateAppBinding(appContext(config))).resolves.toEqual({
        valid: true,
      });

      expect(load).not.toHaveBeenCalled();
      expect(connection.setRequestHeaders).toHaveBeenCalledWith({ 'X-Plant': 'all' });
    });
  });
});
