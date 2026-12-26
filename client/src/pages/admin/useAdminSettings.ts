import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { getSettings, updateSettings } from '@client/src/api/admin';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useSiteConfig } from '@client/src/contexts/SiteConfigContext';
import type {
  AdminSettingsResponse,
  AdminSettingsUpdateRequest,
} from '@shared/api.interface';

export function useAdminSettings(): {
  query: ReturnType<typeof useQuery<AdminSettingsResponse>>;
  save: ReturnType<typeof useMutation<AdminSettingsResponse, Error, AdminSettingsUpdateRequest>>;
} {
  const queryClient = useQueryClient();
  const { refresh: refreshSite } = useSiteConfig();

  const query = useQuery<AdminSettingsResponse>({
    queryKey: ['admin', 'settings'],
    queryFn: getSettings,
    retry: false,
  });

  const save = useMutation<AdminSettingsResponse, Error, AdminSettingsUpdateRequest>({
    mutationFn: updateSettings,
    retry: false,
    onSuccess: (data) => {
      queryClient.setQueryData(['admin', 'settings'], data);
      toast.success('设置已保存');
      void refreshSite();
      void queryClient.invalidateQueries({ queryKey: ['usage-today'] });
      void queryClient.invalidateQueries({ queryKey: ['models'] });
    },
    onError: (error) => toast.error(extractErrorMessage(error, '保存设置失败')),
  });

  return { query, save };
}
