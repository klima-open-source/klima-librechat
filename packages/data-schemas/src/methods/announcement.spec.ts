import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createAnnouncementReceiptModel } from '~/models/announcement';
import { createAnnouncementReceiptMethods } from './announcement';
import { tenantStorage } from '~/config/tenantContext';

const instance = new mongoose.Mongoose();
const Receipt = createAnnouncementReceiptModel(instance);
const methods = createAnnouncementReceiptMethods(instance);
const user = new mongoose.Types.ObjectId().toString();
const other = new mongoose.Types.ObjectId().toString();
let server: MongoMemoryServer;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await instance.connect(server.getUri());
  await Receipt.syncIndexes();
});

afterAll(async () => {
  await instance.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  jest.restoreAllMocks();
  await Receipt.deleteMany({});
});

describe('getSeenAnnouncementIds', () => {
  it('returns only the requested ids this user acknowledged', async () => {
    await methods.markAnnouncementSeen(user, 'a');
    await methods.markAnnouncementSeen(user, 'old');
    await methods.markAnnouncementSeen(other, 'b');

    const seen = await methods.getSeenAnnouncementIds(user, ['a', 'b', 'c']);
    expect(seen).toEqual(['a']);
  });

  it('answers an empty list without querying', async () => {
    const find = jest.spyOn(Receipt, 'find');
    await expect(methods.getSeenAnnouncementIds(user, [])).resolves.toEqual([]);
    expect(find).not.toHaveBeenCalled();
  });

  it('reads with a single query', async () => {
    const find = jest.spyOn(Receipt, 'find');
    await methods.getSeenAnnouncementIds(user, ['a', 'b']);
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('propagates a query failure instead of reporting nothing seen', async () => {
    jest.spyOn(Receipt, 'find').mockImplementationOnce(() => {
      throw new Error('db down');
    });
    await expect(methods.getSeenAnnouncementIds(user, ['a'])).rejects.toThrow('db down');
  });
});

describe('markAnnouncementSeen', () => {
  it('is idempotent and keeps the first seenAt', async () => {
    await methods.markAnnouncementSeen(user, 'a');
    const [first] = await Receipt.find({ user }).lean();
    await methods.markAnnouncementSeen(user, 'a');

    const receipts = await Receipt.find({ user }).lean();
    expect(receipts).toHaveLength(1);
    expect(receipts[0].seenAt).toEqual(first.seenAt);
  });

  it('settles concurrent acknowledgements into one receipt', async () => {
    await Promise.all(Array.from({ length: 5 }, () => methods.markAnnouncementSeen(user, 'a')));
    expect(await Receipt.countDocuments({ user, announcementId: 'a' })).toBe(1);
  });

  it('enforces uniqueness in the database', async () => {
    const record = { user, announcementId: 'a', seenAt: new Date() };
    await Receipt.create(record);
    await expect(Receipt.create(record)).rejects.toMatchObject({ code: 11000 });
  });

  it('rethrows failures other than a duplicate key', async () => {
    jest.spyOn(Receipt, 'updateOne').mockImplementationOnce(() => {
      throw new Error('db down');
    });
    await expect(methods.markAnnouncementSeen(user, 'a')).rejects.toThrow('db down');
  });

  it('stamps and scopes receipts to the active tenant', async () => {
    await tenantStorage.run({ tenantId: 'acme' }, () => methods.markAnnouncementSeen(user, 'a'));

    const [stored] = await Receipt.find({ user }).lean();
    expect(stored.tenantId).toBe('acme');
    await expect(
      tenantStorage.run({ tenantId: 'acme' }, () => methods.getSeenAnnouncementIds(user, ['a'])),
    ).resolves.toEqual(['a']);
    await expect(
      tenantStorage.run({ tenantId: 'other' }, () => methods.getSeenAnnouncementIds(user, ['a'])),
    ).resolves.toEqual([]);
  });
});
