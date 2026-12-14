import type { Model } from 'mongoose';
import type { AnnouncementReceiptMethods, IAnnouncementReceipt } from '~/types/announcement';

const DUPLICATE_KEY_ERROR = 11000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === DUPLICATE_KEY_ERROR
  );
}

export function createAnnouncementReceiptMethods(
  mongoose: typeof import('mongoose'),
): AnnouncementReceiptMethods {
  const model = () => mongoose.models.AnnouncementReceipt as Model<IAnnouncementReceipt>;

  async function getSeenAnnouncementIds(userId: string, ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const receipts = await model()
      .find({ user: userId, announcementId: { $in: [...ids] } })
      .select('announcementId -_id')
      .lean<Pick<IAnnouncementReceipt, 'announcementId'>[]>();
    return receipts.map((receipt) => receipt.announcementId);
  }

  /**
   * Upserts with `$setOnInsert`, so a repeat keeps the original `seenAt`. The unique
   * `{ user, announcementId }` index settles a race between two upserts: the loser's
   * duplicate-key rejection means the receipt exists, which is the outcome asked for.
   */
  async function markAnnouncementSeen(userId: string, announcementId: string): Promise<void> {
    const filter = { user: userId, announcementId };
    try {
      await model().updateOne(
        filter,
        { $setOnInsert: { ...filter, seenAt: new Date() } },
        { upsert: true, runValidators: true },
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }
  }

  return { getSeenAnnouncementIds, markAnnouncementSeen };
}
