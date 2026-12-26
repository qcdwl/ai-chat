import { apiGet } from '@client/src/lib/api-client';
import type { PublicSiteConfig } from '@shared/api.interface';

export function getSiteConfig(): Promise<PublicSiteConfig> {
  return apiGet<PublicSiteConfig>('/api/site/config');
}
