import { Schema } from 'mongoose';
import type { IAnnouncementReceipt } from '~/types/announcement';

const announcementReceiptSchema: Schema<IAnnouncementReceipt> = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  announcementId: {
    type: String,
    required: true,
    maxlength: 128,
  },
  seenAt: {
    type: Date,
    required: true,
  },
  tenantId: {
    type: String,
    index: true,
  },
});

/**
 * One receipt per (user, announcement), so acknowledging is idempotent under concurrent clicks.
 * `tenantId` is left out as on tool favorites: user ObjectIds are globally unique, and the
 * user-prefixed index still serves tenant-scoped reads.
 */
announcementReceiptSchema.index({ user: 1, announcementId: 1 }, { unique: true });

export default announcementReceiptSchema;
