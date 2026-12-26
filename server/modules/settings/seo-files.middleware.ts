import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { SettingsService } from './settings.service';
import {
  buildRobotsText,
  buildSitemapXml,
  resolveSiteUrl,
} from './seo-content.util';

@Injectable()
export class SeoFilesMiddleware implements NestMiddleware {
  constructor(private readonly settingsService: SettingsService) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    const path = (req.path || '').replace(/\/+$/, '');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const isRobots = path === '/robots.txt' || path.endsWith('/robots.txt');
    const isSitemap = path === '/sitemap.xml' || path.endsWith('/sitemap.xml');
    if (isRobots) {
      const seo = await this.settingsService.getSeoSettings();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(200).send(buildRobotsText(seo));
      return;
    }
    if (isSitemap) {
      const seo = await this.settingsService.getSeoSettings();
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.status(200).send(buildSitemapXml(resolveSiteUrl(req, seo.siteUrl)));
      return;
    }
    next();
  }
}
