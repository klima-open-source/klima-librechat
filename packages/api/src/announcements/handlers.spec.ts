import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { ANNOUNCEMENT_NOT_FOUND_CODE } from 'librechat-data-provider';
import { createMethods, createModels, logger } from '@librechat/data-schemas';
import type { Response } from 'express';
import { createAnnouncementHandlers } from './handlers';

let mongo: MongoMemoryServer;
let methods: ReturnType<typeof createMethods>;
let handlers: ReturnType<typeof createAnnouncementHandlers>;

const now = new Date('2026-12-14T12:00:00Z');
const user = { id: new mongoose.Types.ObjectId().toString() };
const announcements = [
  { id: 'first', title: 'First', content: 'one', buttonText: 'Got it' },
  { id: 'second', title: 'Second', content: 'two' },
  { id: 'later', title: 'Later', content: 'soon', startDate: '2027-01-01' },
  { id: 'over', title: 'Over', content: 'gone', endDate: '2026-12-01' },
];
const config = { announcements };

type MockResponse = {
  statusCode: number;
  body: unknown;
  status: jest.Mock<MockResponse, [number]>;
  json: jest.Mock<MockResponse, [unknown]>;
  sendStatus: jest.Mock<MockResponse, [number]>;
};

function createResponse(): MockResponse {
  const res: MockResponse = {
    statusCode: 200,
    body: undefined,
    status: jest.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: jest.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
    sendStatus: jest.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
  };
  return res;
}

const call = async (
  handler: keyof ReturnType<typeof createAnnouncementHandlers>,
  req: Parameters<ReturnType<typeof createAnnouncementHandlers>['list']>[0],
) => {
  const res = createResponse();
  await handlers[handler](req, res as unknown as Response);
  return res;
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  createModels(mongoose);
  await mongoose.models.AnnouncementReceipt.syncIndexes();
  methods = createMethods(mongoose);
});

beforeEach(async () => {
  jest.restoreAllMocks();
  await mongoose.models.AnnouncementReceipt.deleteMany({});
  handlers = createAnnouncementHandlers({
    getSeenAnnouncementIds: methods.getSeenAnnouncementIds,
    markAnnouncementSeen: methods.markAnnouncementSeen,
    now: () => now,
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('list', () => {
  it('returns active, unseen announcements in config order', async () => {
    const res = await call('list', { user, config });
    expect(res.body).toEqual({
      announcements: [
        { id: 'first', title: 'First', content: 'one', buttonText: 'Got it' },
        { id: 'second', title: 'Second', content: 'two' },
      ],
    });
  });

  it('filters out what the user acknowledged', async () => {
    await methods.markAnnouncementSeen(user.id, 'first');
    const res = await call('list', { user, config });
    expect(res.body).toEqual({
      announcements: [{ id: 'second', title: 'Second', content: 'two' }],
    });
  });

  it('answers an empty list without reading the database when the feature is off', async () => {
    const read = jest.fn();
    handlers = createAnnouncementHandlers({
      getSeenAnnouncementIds: read,
      markAnnouncementSeen: jest.fn(),
    });
    expect((await call('list', { user, config: {} })).body).toEqual({ announcements: [] });
    expect((await call('list', { user, config: { announcements: [] } })).body).toEqual({
      announcements: [],
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('rejects an unauthenticated request', async () => {
    expect((await call('list', { config })).statusCode).toBe(401);
  });

  it('answers 500 without leaking the failure when the read fails', async () => {
    jest.spyOn(logger, 'error').mockImplementation(() => logger);
    handlers = createAnnouncementHandlers({
      getSeenAnnouncementIds: () => Promise.reject(new Error('mongodb://secret@host')),
      markAnnouncementSeen: jest.fn(),
      now: () => now,
    });
    const res = await call('list', { user, config });
    expect(res.sendStatus).toHaveBeenCalledWith(500);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('acknowledge', () => {
  it('records the receipt and is idempotent', async () => {
    const first = await call('acknowledge', { user, config, params: { id: 'first' } });
    const again = await call('acknowledge', { user, config, params: { id: 'first' } });
    expect(first.body).toEqual({ id: 'first' });
    expect(again.body).toEqual({ id: 'first' });
    expect(await mongoose.models.AnnouncementReceipt.countDocuments({ user: user.id })).toBe(1);
    expect((await call('list', { user, config })).body).toEqual({
      announcements: [{ id: 'second', title: 'Second', content: 'two' }],
    });
  });

  it('accepts a configured id whose window has closed', async () => {
    const res = await call('acknowledge', { user, config, params: { id: 'over' } });
    expect(res.body).toEqual({ id: 'over' });
  });

  it('answers 404 with a stable code for an id not in the config', async () => {
    const res = await call('acknowledge', { user, config, params: { id: 'unknown' } });
    expect(res.statusCode).toBe(404);
    expect(res.body).toMatchObject({ code: ANNOUNCEMENT_NOT_FOUND_CODE });
    expect(await mongoose.models.AnnouncementReceipt.countDocuments({})).toBe(0);
  });

  it('answers 404 when announcements are off', async () => {
    const res = await call('acknowledge', { user, config: {}, params: { id: 'first' } });
    expect(res.statusCode).toBe(404);
  });

  it('rejects an unauthenticated request', async () => {
    const res = await call('acknowledge', { config, params: { id: 'first' } });
    expect(res.statusCode).toBe(401);
  });
});
