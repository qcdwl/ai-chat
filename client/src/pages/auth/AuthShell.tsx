import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bot } from 'lucide-react';

import { useSiteConfig } from '@client/src/contexts/SiteConfigContext';
import { useNoIndex } from '@client/src/hooks/useNoIndex';
import { Image } from '@client/src/components/ui/image';

interface AuthShellProps {
  title: string;
  description?: string;
  children: React.ReactNode;
}

export const AuthShell: React.FC<AuthShellProps> = ({ title, description, children }) => {
  const { config } = useSiteConfig();
  const siteName = config?.siteName || 'AI问答';
  useNoIndex();

  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <div className="flex items-center justify-between px-4 py-4 md:px-8">
        <Link to="/" className="flex items-center gap-2" aria-label={`返回 ${siteName} 首页`}>
          {config?.siteLogo ? (
            <Image
              src={config.siteLogo}
              alt={siteName}
              width={32}
              height={32}
              className="size-8 rounded-lg object-cover"
            />
          ) : (
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Bot className="size-[18px]" />
            </span>
          )}
          <span className="text-[15px] font-semibold">{siteName}</span>
        </Link>
        <Link
          to="/"
          className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          返回首页
        </Link>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 pb-12">
        <div className="w-full max-w-md">
          <div className="rounded-2xl border bg-card p-6 shadow-sm md:p-8">
            <div className="mb-6 text-center">
              <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
              {description ? (
                <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
              ) : null}
            </div>
            {children}
          </div>
          <p className="mt-4 text-center text-xs text-muted-foreground">{siteName}</p>
        </div>
      </div>
    </div>
  );
};
