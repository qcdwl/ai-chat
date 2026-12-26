import { useEffect } from 'react';

export function useNoIndex(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    let meta = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const existed = Boolean(meta);
    const previous = meta?.getAttribute('content') ?? '';
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');
    return () => {
      if (!meta) return;
      if (existed) meta.setAttribute('content', previous);
      else meta.remove();
    };
  }, [enabled]);
}
