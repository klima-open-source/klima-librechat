import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import type {
  TAnnouncementsResponse,
  TAcknowledgeAnnouncementResponse,
} from 'librechat-data-provider';
import type { UseQueryOptions, UseMutationResult } from '@tanstack/react-query';

/** Announcements the signed-in user has not acknowledged yet, in display order. */
export const useAnnouncementsQuery = (config?: UseQueryOptions<TAnnouncementsResponse>) =>
  useQuery<TAnnouncementsResponse>(
    [QueryKeys.announcements],
    () => dataService.getAnnouncements(),
    {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
      retry: false,
      ...config,
    },
  );

export const useAcknowledgeAnnouncementMutation = (): UseMutationResult<
  TAcknowledgeAnnouncementResponse,
  unknown,
  string
> => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.acknowledgeAnnouncement],
    mutationFn: (id: string) => dataService.acknowledgeAnnouncement(id),
    onSuccess: (_data, id) => {
      queryClient.setQueryData<TAnnouncementsResponse>([QueryKeys.announcements], (current) =>
        current
          ? { announcements: current.announcements.filter((item) => item.id !== id) }
          : current,
      );
      /** The cache already holds the remaining cards, so it is marked stale without a refetch. */
      queryClient.invalidateQueries({ queryKey: [QueryKeys.announcements], refetchType: 'none' });
    },
  });
};
