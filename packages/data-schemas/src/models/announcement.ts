import type { Model } from 'mongoose';
import type { IAnnouncementReceipt } from '~/types/announcement';
import { applyTenantIsolation } from '~/models/plugins/tenantIsolation';
import announcementReceiptSchema from '~/schema/announcement';

export function createAnnouncementReceiptModel(
  mongoose: typeof import('mongoose'),
): Model<IAnnouncementReceipt> {
  applyTenantIsolation(announcementReceiptSchema);
  return (
    mongoose.models.AnnouncementReceipt ||
    mongoose.model<IAnnouncementReceipt>('AnnouncementReceipt', announcementReceiptSchema)
  );
}
