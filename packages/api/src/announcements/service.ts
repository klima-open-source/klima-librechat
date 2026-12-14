import type { TAnnouncement, TCustomConfig } from 'librechat-data-provider';

export type ConfiguredAnnouncements = TCustomConfig['announcements'];

type Configured = NonNullable<ConfiguredAnnouncements>[number];

/** A configured entry the schema accepted: the loader validates, the partial type does not say so. */
function isComplete(
  item: Configured | undefined,
): item is Configured & Pick<TAnnouncement, 'id' | 'title' | 'content'> {
  return (
    typeof item?.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.content === 'string'
  );
}

function isWithin(item: Configured, now: number): boolean {
  if (item.startDate != null && Date.parse(item.startDate) > now) {
    return false;
  }
  return item.endDate == null || Date.parse(item.endDate) > now;
}

/** Whether `id` names an announcement in the configuration, whatever its date window. */
export function isConfiguredAnnouncement(configured: ConfiguredAnnouncements, id: string): boolean {
  return configured?.some((item) => isComplete(item) && item.id === id) ?? false;
}

/**
 * Announcements whose window contains `now`, in configuration order, reduced to what the
 * client renders. `startDate` is inclusive and `endDate` exclusive.
 */
export function getActiveAnnouncements(
  configured: ConfiguredAnnouncements,
  now: Date = new Date(),
): TAnnouncement[] {
  if (!configured?.length) {
    return [];
  }
  const time = now.getTime();
  const active: TAnnouncement[] = [];
  for (const item of configured) {
    if (!isComplete(item) || !isWithin(item, time)) {
      continue;
    }
    const { id, title, content, buttonText } = item;
    active.push(buttonText ? { id, title, content, buttonText } : { id, title, content });
  }
  return active;
}

/** Lets the startup config tell the client whether to ask for pending announcements at all. */
export function hasActiveAnnouncements(
  configured: ConfiguredAnnouncements,
  now: Date = new Date(),
): boolean {
  return getActiveAnnouncements(configured, now).length > 0;
}
