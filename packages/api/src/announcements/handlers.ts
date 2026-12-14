import { logger } from '@librechat/data-schemas';
import { ANNOUNCEMENT_NOT_FOUND_CODE } from 'librechat-data-provider';
import type { AnnouncementReceiptMethods } from '@librechat/data-schemas';
import type { Response } from 'express';
import type { ServerRequest } from '~/types';
import { getActiveAnnouncements, isConfiguredAnnouncement } from './service';
import { getSafeErrorMetadata } from '~/utils/errors';

export type AnnouncementHandlersDeps = Pick<
  AnnouncementReceiptMethods,
  'getSeenAnnouncementIds' | 'markAnnouncementSeen'
> & {
  /** Injected for tests; defaults to the wall clock. */
  now?: () => Date;
};

type AnnouncementRequest = {
  user?: { id?: string };
  config?: Pick<NonNullable<ServerRequest['config']>, 'announcements'>;
  params?: { id?: string };
};

type Handler = (req: AnnouncementRequest, res: Response) => Promise<Response>;

/**
 * Handlers behind `GET /api/user/announcements` and `POST /api/user/announcements/:id/acknowledge`.
 * Both read the announcements from the app config the request already carries; listing costs at
 * most one database query, and none when no announcement is active.
 */
export function createAnnouncementHandlers(deps: AnnouncementHandlersDeps): {
  list: Handler;
  acknowledge: Handler;
} {
  const now = deps.now ?? (() => new Date());

  const list: Handler = async (req, res) => {
    const userId = req.user?.id;
    if (!userId) return res.sendStatus(401);

    const active = getActiveAnnouncements(req.config?.announcements, now());
    if (active.length === 0) return res.json({ announcements: [] });

    try {
      const seen = new Set(
        await deps.getSeenAnnouncementIds(
          userId,
          active.map((item) => item.id),
        ),
      );
      return res.json({ announcements: active.filter((item) => !seen.has(item.id)) });
    } catch (error) {
      logger.error('[Announcements] Failed to read receipts', getSafeErrorMetadata(error));
      return res.sendStatus(500);
    }
  };

  const acknowledge: Handler = async (req, res) => {
    const userId = req.user?.id;
    if (!userId) return res.sendStatus(401);

    const id = req.params?.id;
    if (!id || !isConfiguredAnnouncement(req.config?.announcements, id)) {
      return res
        .status(404)
        .json({ code: ANNOUNCEMENT_NOT_FOUND_CODE, message: 'Announcement not found' });
    }

    try {
      await deps.markAnnouncementSeen(userId, id);
      return res.json({ id });
    } catch (error) {
      logger.error('[Announcements] Failed to record acknowledgement', getSafeErrorMetadata(error));
      return res.sendStatus(500);
    }
  };

  return { list, acknowledge };
}
