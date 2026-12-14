import type { Types, Document } from 'mongoose';

/** A user's acknowledgement of one configured announcement. */
export interface IAnnouncementReceipt extends Document {
  user: Types.ObjectId;
  announcementId: string;
  seenAt: Date;
  tenantId?: string;
}

export interface AnnouncementReceiptMethods {
  /** Ids among `ids` the user has acknowledged, in one query. */
  getSeenAnnouncementIds(userId: string, ids: readonly string[]): Promise<string[]>;
  /** Records the acknowledgement; repeating it keeps the first `seenAt`. */
  markAnnouncementSeen(userId: string, announcementId: string): Promise<void>;
}
