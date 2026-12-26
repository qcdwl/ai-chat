import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Save } from 'lucide-react';

import { Button } from '@client/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Textarea } from '@client/src/components/ui/textarea';
import { useAdminSettings } from './useAdminSettings';
import type { SeoSettings } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

const SeoPage: React.FC = () => {
  const { query, save } = useAdminSettings();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState('');
  const [shareTitle, setShareTitle] = useState('');
  const [shareDescription, setShareDescription] = useState('');
  const [shareCover, setShareCover] = useState('');
  const [siteUrl, setSiteUrl] = useState('');

  useEffect(() => {
    const seo = query.data?.seo;
    if (!seo) return;
    setTitle(seo.title);
    setDescription(seo.description);
    setKeywords(seo.keywords);
    setShareTitle(seo.shareTitle);
    setShareDescription(seo.shareDescription);
    setShareCover(seo.shareCover);
    setSiteUrl(seo.siteUrl);
  }, [query.data]);

  const handleSave = (): void => {
    const payload: SeoSettings = {
      title: title.trim(),
      description: description.trim(),
      keywords: keywords.trim(),
      shareTitle: shareTitle.trim(),
      shareDescription: shareDescription.trim(),
      shareCover: shareCover.trim(),
      siteUrl: siteUrl.trim(),
    };
    save.mutate({ seo: payload });
  };

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  const basePath = process.env.CLIENT_BASE_PATH || '/';
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const robotsHref = `${origin}${normalizedBase}api/seo/robots.txt`;
  const sitemapHref = `${origin}${normalizedBase}api/seo/sitemap.xml`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">SEO 设置</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          配置搜索引擎标题、描述、关键词与分享信息。公开首页可被收录，个人中心、管理后台、私人对话与绘画历史页已设置为不收录。
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">搜索收录</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="seo-title">网站标题 Title</Label>
            <Input
              id="seo-title"
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seo-description">网站描述 Description</Label>
            <Textarea
              id="seo-description"
              value={description}
              rows={3}
              maxLength={300}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seo-keywords">网站关键词 Keywords</Label>
            <Input
              id="seo-keywords"
              value={keywords}
              maxLength={200}
              placeholder="多个关键词用英文逗号分隔"
              onChange={(event) => setKeywords(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seo-site-url">网站公开地址</Label>
            <Input
              id="seo-site-url"
              value={siteUrl}
              placeholder="https://your-domain.com（用于生成 sitemap 与 robots 中的绝对地址）"
              onChange={(event) => setSiteUrl(event.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">分享信息</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="seo-share-title">页面分享标题</Label>
              <Input
                id="seo-share-title"
                value={shareTitle}
                maxLength={120}
                onChange={(event) => setShareTitle(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seo-share-cover">页面分享封面地址</Label>
              <Input
                id="seo-share-cover"
                value={shareCover}
                placeholder="https://..."
                onChange={(event) => setShareCover(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seo-share-description">页面分享描述</Label>
            <Textarea
              id="seo-share-description"
              value={shareDescription}
              rows={2}
              maxLength={300}
              onChange={(event) => setShareDescription(event.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">爬虫文件</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-muted-foreground">
            动态版本由服务端根据上方配置实时生成，保存后立即生效；站点根目录同时提供默认静态 robots.txt 与 sitemap.xml 供爬虫读取。
          </p>
          <div className="flex flex-wrap gap-3">
            <UniversalLink
              to={robotsHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
            >
              robots.txt
              <ExternalLink className="size-3.5" />
            </UniversalLink>
            <UniversalLink
              to={sitemapHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
            >
              sitemap.xml
              <ExternalLink className="size-3.5" />
            </UniversalLink>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button disabled={save.isPending} onClick={handleSave}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          保存 SEO 设置
        </Button>
      </div>
    </div>
  );
};

export default SeoPage;
