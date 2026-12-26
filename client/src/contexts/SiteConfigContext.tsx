import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { getSiteConfig } from '@client/src/api/site';
import { useTheme } from './ThemeContext';
import type { PublicSiteConfig } from '@shared/api.interface';

interface SiteConfigContextValue {
  config: PublicSiteConfig | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

const SiteConfigContext = createContext<SiteConfigContextValue | null>(null);

function upsertMeta(attribute: 'name' | 'property', key: string, content: string): void {
  if (!content) return;
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${key}"]`,
  );
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

export function applySiteMeta(config: PublicSiteConfig): void {
  const seo = config.seo;
  document.title = seo.title || config.siteName || 'AI问答';
  upsertMeta('name', 'description', seo.description || config.siteDescription);
  upsertMeta('name', 'keywords', seo.keywords);
  upsertMeta('property', 'og:title', seo.shareTitle || seo.title || config.siteName);
  upsertMeta('property', 'og:description', seo.shareDescription || seo.description);
  upsertMeta('property', 'og:image', seo.shareCover);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  const iconHref = config.favicon || config.siteLogo;
  if (iconHref) {
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = iconHref;
  }
}

export const SiteConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<PublicSiteConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const { setTheme, hasStoredTheme } = useTheme();

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const next = await getSiteConfig();
      setConfig(next);
      applySiteMeta(next);
      if (!hasStoredTheme()) {
        setTheme(next.defaultTheme);
      }
    } catch {
      // 保留已有配置，页面按默认文案展示
    } finally {
      setLoading(false);
    }
  }, [hasStoredTheme, setTheme]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<SiteConfigContextValue>(
    () => ({ config, loading, refresh }),
    [config, loading, refresh],
  );

  return <SiteConfigContext.Provider value={value}>{children}</SiteConfigContext.Provider>;
};

export function useSiteConfig(): SiteConfigContextValue {
  const ctx = useContext(SiteConfigContext);
  if (!ctx) throw new Error('useSiteConfig 必须在 SiteConfigProvider 内使用');
  return ctx;
}
