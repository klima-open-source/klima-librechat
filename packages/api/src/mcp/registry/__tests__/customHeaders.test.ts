import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { MCPCustomHeader } from 'librechat-data-provider';
import type { ParsedServerConfig } from '~/mcp/types';

type ServerConfigsDBType = import('../db/ServerConfigsDB').ServerConfigsDB;
type CreateMethodsType = typeof import('@librechat/data-schemas').createMethods;
type HeaderConfig = ParsedServerConfig & {
  headers?: Record<string, string>;
  customHeaders?: MCPCustomHeader[];
};

let mongoServer: MongoMemoryServer;
let serverConfigsDB: ServerConfigsDBType;
let dataSchemas: typeof import('@librechat/data-schemas');
let dbMethods: ReturnType<CreateMethodsType>;
let processMCPEnv: typeof import('~/utils/env').processMCPEnv;
let getUserMCPAuthMap: typeof import('~/mcp/auth').getUserMCPAuthMap;
let getMissingCustomUserVars: typeof import('~/mcp/utils').getMissingCustomUserVars;

const userId = new mongoose.Types.ObjectId().toString();
const otherUserId = new mongoose.Types.ObjectId().toString();
const GENERATED_HEADER_VARIABLE = /^MCP_HEADER_[a-f0-9]{64}$/;

const baseConfig: HeaderConfig = {
  type: 'streamable-http',
  url: 'https://mcp.example.com/mcp',
  title: 'Company MCP',
};

function withHeaders(customHeaders: MCPCustomHeader[], overrides: Partial<HeaderConfig> = {}) {
  return { ...baseConfig, ...overrides, customHeaders } as HeaderConfig;
}

async function storedConfig(serverName: string): Promise<HeaderConfig> {
  const stored = await mongoose.models.MCPServer.collection.findOne({ serverName });
  return stored?.config as HeaderConfig;
}

async function read(serverName: string): Promise<HeaderConfig> {
  return (await serverConfigsDB.get(serverName, userId)) as HeaderConfig;
}

async function saveUserValue(
  serverName: string,
  authField: string,
  value: string,
): Promise<Record<string, string>> {
  await dbMethods.updatePluginAuth({
    userId: otherUserId,
    pluginKey: `mcp_${serverName}`,
    authField,
    value: await dataSchemas.encrypt(value),
  });
  const authMap = await getUserMCPAuthMap({
    userId: otherUserId,
    servers: [serverName],
    findPluginAuthsByKeys: dbMethods.findPluginAuthsByKeys,
  });
  return authMap[`mcp_${serverName}`];
}

function resolvedHeaders(
  config: ParsedServerConfig,
  customUserVars?: Record<string, string>,
): Record<string, string> {
  const resolved = processMCPEnv({ options: config, customUserVars }) as HeaderConfig;
  return resolved.headers ?? {};
}

beforeAll(async () => {
  process.env.CREDS_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.CREDS_IV = '0123456789abcdef0123456789abcdef';
  jest.resetModules();

  dataSchemas = await import('@librechat/data-schemas');
  ({ processMCPEnv } = await import('~/utils/env'));
  ({ getUserMCPAuthMap } = await import('~/mcp/auth'));
  ({ getMissingCustomUserVars } = await import('~/mcp/utils'));
  jest.spyOn(dataSchemas.logger, 'error').mockReturnValue(dataSchemas.logger);
  jest.spyOn(dataSchemas.logger, 'warn').mockReturnValue(dataSchemas.logger);
  jest.spyOn(dataSchemas.logger, 'debug').mockReturnValue(dataSchemas.logger);

  const { ServerConfigsDB } = await import('../db/ServerConfigsDB');
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  dataSchemas.createModels(mongoose);
  dbMethods = dataSchemas.createMethods(mongoose);
  await dbMethods.seedDefaultRoles();
  serverConfigsDB = new ServerConfigsDB(mongoose);
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
}, 60000);

beforeEach(async () => {
  await mongoose.models.MCPServer.deleteMany({});
  await mongoose.models.PluginAuth.deleteMany({});
  await mongoose.models.AclEntry.deleteMany({});
});

describe('ServerConfigsDB custom headers', () => {
  describe('shared (admin) values', () => {
    it('encrypts values at rest and decrypts them on read', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([
          { name: 'X-Tenant-Id', source: 'admin', value: 'tenant-secret-1' },
          { name: 'X-Region', source: 'admin', value: 'eu-west' },
        ]),
        userId,
      );

      const stored = await storedConfig(created.serverName);
      expect(JSON.stringify(stored)).not.toContain('tenant-secret-1');
      expect(JSON.stringify(stored)).not.toContain('eu-west');
      expect(stored.customHeaders?.map(({ name, source }) => ({ name, source }))).toEqual([
        { name: 'X-Tenant-Id', source: 'admin' },
        { name: 'X-Region', source: 'admin' },
      ]);
      expect(stored.headers).toBeUndefined();

      const retrieved = await read(created.serverName);
      expect(retrieved.customHeaders).toEqual([
        { name: 'X-Tenant-Id', source: 'admin', value: 'tenant-secret-1' },
        { name: 'X-Region', source: 'admin', value: 'eu-west' },
      ]);
      expect(created.config).toEqual(
        expect.objectContaining({ customHeaders: retrieved.customHeaders }),
      );
    });

    it('fails the write instead of storing plaintext when encryption fails', async () => {
      let FailingServerConfigsDB: typeof import('../db/ServerConfigsDB').ServerConfigsDB;
      await jest.isolateModulesAsync(async () => {
        jest.doMock('@librechat/data-schemas', () => ({
          ...dataSchemas,
          encryptV2: jest.fn().mockRejectedValue(new Error('crypto unavailable')),
        }));
        ({ ServerConfigsDB: FailingServerConfigsDB } = await import('../db/ServerConfigsDB'));
      });
      jest.dontMock('@librechat/data-schemas');

      await expect(
        new FailingServerConfigsDB!(mongoose).add(
          'temp-name',
          withHeaders([{ name: 'X-Tenant-Id', source: 'admin', value: 'tenant-secret-1' }]),
          userId,
        ),
      ).rejects.toThrow('Failed to encrypt MCP server configuration');
      expect(await mongoose.models.MCPServer.countDocuments()).toBe(0);
    });

    it('requires a value when a shared header is created', async () => {
      await expect(
        serverConfigsDB.add(
          'temp-name',
          withHeaders([{ name: 'X-Tenant-Id', source: 'admin' }]),
          userId,
        ),
      ).rejects.toMatchObject({
        code: 'MCP_CUSTOM_HEADER_VALUE_REQUIRED',
        headerNames: ['X-Tenant-Id'],
      });
    });

    it('keeps the stored value when an update omits it', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin', value: 'tenant-secret-1' }]),
        userId,
      );
      const before = await storedConfig(created.serverName);

      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'x-tenant-id', source: 'admin', value: '' }], {
          description: 'Edited',
        }),
        userId,
      );

      const after = await storedConfig(created.serverName);
      expect(after.customHeaders?.[0].value).toBe(before.customHeaders?.[0].value);
      const retrieved = await read(created.serverName);
      expect(retrieved.description).toBe('Edited');
      expect(retrieved.customHeaders).toEqual([
        { name: 'x-tenant-id', source: 'admin', value: 'tenant-secret-1' },
      ]);
    });

    it('replaces the value when an update provides one', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin', value: 'old' }]),
        userId,
      );
      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin', value: 'new' }]),
        userId,
      );
      expect((await read(created.serverName)).customHeaders?.[0].value).toBe('new');
    });

    it('removes headers absent from the submitted list', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([
          { name: 'X-Tenant-Id', source: 'admin', value: 'tenant' },
          { name: 'X-User-Token', source: 'user' },
        ]),
        userId,
      );

      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin' }]),
        userId,
      );
      let retrieved = await read(created.serverName);
      expect(retrieved.customHeaders).toEqual([
        { name: 'X-Tenant-Id', source: 'admin', value: 'tenant' },
      ]);
      expect(retrieved.customUserVars).toBeUndefined();

      await serverConfigsDB.update(created.serverName, withHeaders([]), userId);
      retrieved = await read(created.serverName);
      expect(retrieved.customHeaders).toEqual([]);
      expect(resolvedHeaders(retrieved)).toEqual({});
    });

    it('keeps the stored list when an update omits customHeaders', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([
          { name: 'X-Tenant-Id', source: 'admin', value: 'tenant' },
          { name: 'X-User-Token', source: 'user' },
        ]),
        userId,
      );
      const before = await read(created.serverName);

      await serverConfigsDB.update(created.serverName, { ...baseConfig, description: 'x' }, userId);

      const after = await read(created.serverName);
      expect(after.customHeaders).toEqual(before.customHeaders);
      expect(after.customUserVars).toEqual(before.customUserVars);
    });

    it('requires a new value after a rename', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin', value: 'tenant' }]),
        userId,
      );

      await expect(
        serverConfigsDB.update(
          created.serverName,
          withHeaders([{ name: 'X-Tenant', source: 'admin' }]),
          userId,
        ),
      ).rejects.toMatchObject({
        code: 'MCP_CUSTOM_HEADER_VALUE_REQUIRED',
        headerNames: ['X-Tenant'],
      });

      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'X-Tenant', source: 'admin', value: 'renamed' }]),
        userId,
      );
      expect((await read(created.serverName)).customHeaders).toEqual([
        { name: 'X-Tenant', source: 'admin', value: 'renamed' },
      ]);
    });

    it.each([
      ['url', { url: 'https://attacker.example.com/mcp' }],
      ['type', { type: 'sse' }],
    ] as const)('requires the value again when the %s changes', async (field, change) => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin', value: 'tenant' }]),
        userId,
      );

      await expect(
        serverConfigsDB.update(
          created.serverName,
          withHeaders([{ name: 'X-Tenant-Id', source: 'admin' }], change as Partial<HeaderConfig>),
          userId,
        ),
      ).rejects.toMatchObject({
        code: 'MCP_CUSTOM_HEADER_REENTRY_REQUIRED',
        changedFields: [field],
        headerNames: ['X-Tenant-Id'],
      });
      expect((await read(created.serverName)).url).toBe(baseConfig.url);

      /** An omitted list keeps stored values, so it is held to the same rule. */
      await expect(
        serverConfigsDB.update(
          created.serverName,
          { ...baseConfig, ...change } as ParsedServerConfig,
          userId,
        ),
      ).rejects.toMatchObject({ code: 'MCP_CUSTOM_HEADER_REENTRY_REQUIRED' });

      await serverConfigsDB.update(
        created.serverName,
        withHeaders(
          [{ name: 'X-Tenant-Id', source: 'admin', value: 'tenant-2' }],
          change as Partial<HeaderConfig>,
        ),
        userId,
      );
      expect((await read(created.serverName)).customHeaders?.[0].value).toBe('tenant-2');
    });

    it('preserves a value when only the URL fragment changes', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin', value: 'tenant' }], {
          url: `${baseConfig.url}#a`,
        }),
        userId,
      );
      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'X-Tenant-Id', source: 'admin' }], { url: `${baseConfig.url}#b` }),
        userId,
      );
      expect((await read(created.serverName)).customHeaders?.[0].value).toBe('tenant');
    });

    it('returns the header without a value when its stored value cannot be decrypted', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([
          { name: 'X-Tenant-Id', source: 'admin', value: 'tenant' },
          { name: 'X-Region', source: 'admin', value: 'eu' },
        ]),
        userId,
      );
      await mongoose.models.MCPServer.updateOne(
        { serverName: created.serverName },
        { $set: { 'config.customHeaders.0.value': 'invalid:corrupted:value' } },
      );

      const retrieved = await read(created.serverName);
      expect(retrieved.customHeaders).toEqual([
        { name: 'X-Tenant-Id', source: 'admin' },
        { name: 'X-Region', source: 'admin', value: 'eu' },
      ]);
      expect(resolvedHeaders(retrieved)).toEqual({ 'X-Region': 'eu' });
    });
  });

  describe('per-user values', () => {
    it('generates a masked prompt and a destination-bound placeholder', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([
          { name: 'X-User-Token', source: 'user' },
          {
            name: 'X-Employee-Id',
            source: 'user',
            title: 'Employee ID',
            description: 'Shown on your badge',
            sensitive: false,
          },
        ]),
        userId,
      );

      const retrieved = await read(created.serverName);
      const [token, employee] = retrieved.customHeaders!;
      expect(token.variable).toMatch(GENERATED_HEADER_VARIABLE);
      expect(employee.variable).toMatch(GENERATED_HEADER_VARIABLE);
      expect(token.variable).not.toBe(employee.variable);
      expect(token).toEqual({
        name: 'X-User-Token',
        source: 'user',
        title: 'X-User-Token',
        variable: token.variable,
      });
      expect(retrieved.customUserVars).toEqual({
        [token.variable!]: { title: 'X-User-Token', description: '' },
        [employee.variable!]: {
          title: 'Employee ID',
          description: 'Shown on your badge',
          sensitive: false,
        },
      });
      expect((await storedConfig(created.serverName)).headers).toBeUndefined();
    });

    it('resolves each user value at connection time and reports missing values', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([
          { name: 'X-Tenant-Id', source: 'admin', value: 'tenant' },
          { name: 'X-User-Token', source: 'user' },
        ]),
        userId,
      );
      const config = await read(created.serverName);
      const variable = config.customHeaders![1].variable!;

      expect(getMissingCustomUserVars(config, {})).toEqual([variable]);

      const saved = await saveUserValue(created.serverName, variable, 'user-token-1');
      expect(getMissingCustomUserVars(config, saved)).toEqual([]);
      expect(resolvedHeaders(config, saved)).toEqual({
        'X-Tenant-Id': 'tenant',
        'X-User-Token': 'user-token-1',
      });
    });

    it('keeps the variable stable across edits to the same destination', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-User-Token', source: 'user' }]),
        userId,
      );
      const variable = (await read(created.serverName)).customHeaders![0].variable!;
      const saved = await saveUserValue(created.serverName, variable, 'user-token-1');

      await serverConfigsDB.update(
        created.serverName,
        withHeaders([
          { name: 'X-User-Token', source: 'user', title: 'Token', description: 'New text' },
          { name: 'X-Tenant-Id', source: 'admin', value: 'tenant' },
        ]),
        userId,
      );

      const updated = await read(created.serverName);
      expect(updated.customHeaders![0].variable).toBe(variable);
      expect(updated.customUserVars?.[variable]).toEqual({
        title: 'Token',
        description: 'New text',
      });
      expect(resolvedHeaders(updated, saved)['X-User-Token']).toBe('user-token-1');
    });

    it('asks users again after the destination changes', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-User-Token', source: 'user' }]),
        userId,
      );
      const variable = (await read(created.serverName)).customHeaders![0].variable!;
      const saved = await saveUserValue(created.serverName, variable, 'user-token-1');

      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'X-User-Token', source: 'user' }], {
          url: 'https://attacker.example.com/mcp',
        }),
        userId,
      );

      const updated = await read(created.serverName);
      expect(updated.customHeaders![0].variable).not.toBe(variable);
      expect(getMissingCustomUserVars(updated, saved)).toHaveLength(1);
      expect(
        JSON.stringify(processMCPEnv({ options: updated, customUserVars: saved })),
      ).not.toContain('user-token-1');
    });

    it('switches a header from shared to per-user and back', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-Token', source: 'admin', value: 'shared-token' }]),
        userId,
      );

      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'X-Token', source: 'user' }]),
        userId,
      );
      const asUser = await read(created.serverName);
      expect(asUser.customHeaders![0]).not.toHaveProperty('value');
      expect(JSON.stringify(await storedConfig(created.serverName))).not.toContain('shared-token');
      expect(Object.keys(asUser.customUserVars ?? {})).toEqual([asUser.customHeaders![0].variable]);

      await expect(
        serverConfigsDB.update(
          created.serverName,
          withHeaders([{ name: 'X-Token', source: 'admin' }]),
          userId,
        ),
      ).rejects.toMatchObject({ code: 'MCP_CUSTOM_HEADER_VALUE_REQUIRED' });

      await serverConfigsDB.update(
        created.serverName,
        withHeaders([{ name: 'X-Token', source: 'admin', value: 'shared-2' }]),
        userId,
      );
      const asAdmin = await read(created.serverName);
      expect(asAdmin.customHeaders).toEqual([
        { name: 'X-Token', source: 'admin', value: 'shared-2' },
      ]);
      expect(asAdmin.customUserVars).toBeUndefined();
    });

    it('keeps the per-user API key variable next to header variables', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        withHeaders([{ name: 'X-User-Token', source: 'user' }], {
          apiKey: { source: 'user', authorization_type: 'bearer' },
        }),
        userId,
      );
      const retrieved = await read(created.serverName);
      const names = Object.keys(retrieved.customUserVars ?? {});
      expect(names).toHaveLength(2);
      expect(names.some((name) => name.startsWith('MCP_API_KEY_'))).toBe(true);
      expect(names).toContain(retrieved.customHeaders![0].variable);
    });
  });

  describe('raw header maps', () => {
    it('lets a custom header replace a raw header with the same name', async () => {
      const created = await serverConfigsDB.add(
        'temp-name',
        {
          ...baseConfig,
          headers: { 'x-tenant-id': 'legacy', 'X-Other': 'kept' },
          customHeaders: [{ name: 'X-Tenant-Id', source: 'admin', value: 'tenant' }],
        } as HeaderConfig,
        userId,
      );

      const retrieved = await read(created.serverName);
      expect(retrieved.headers).toEqual({ 'X-Other': 'kept' });
      expect(resolvedHeaders(retrieved)).toEqual({ 'X-Other': 'kept', 'X-Tenant-Id': 'tenant' });
    });
  });
});
