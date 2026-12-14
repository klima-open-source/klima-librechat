import { useState, useCallback } from 'react';
import { useAnnouncementsQuery, useAcknowledgeAnnouncementMutation } from '~/data-provider';
import AnnouncementDialog from './Dialog';

/**
 * Shows the user's pending announcements one at a time. The button hides the card at once and
 * records the acknowledgement in the background: a failed load renders nothing, and a failed
 * acknowledgement leaves the card hidden for this session, to return on the next one.
 */
export default function Announcements({ enabled }: { enabled: boolean }) {
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const { data } = useAnnouncementsQuery({ enabled });
  const { mutate } = useAcknowledgeAnnouncementMutation();

  const acknowledge = useCallback(
    (id: string) => {
      setDismissed((previous) => new Set(previous).add(id));
      mutate(id);
    },
    [mutate],
  );

  const current = enabled ? data?.announcements.find((item) => !dismissed.has(item.id)) : undefined;
  if (current == null) {
    return null;
  }
  return <AnnouncementDialog key={current.id} announcement={current} onAcknowledge={acknowledge} />;
}
