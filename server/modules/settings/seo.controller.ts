import { Controller, Get, Header, Req } from '@nestjs/common';
import type { Request } from 'express';

import { SettingsService } from './settings.service';
import {
  buildRobotsText,
  buildSitemapXml,
  resolveSiteUrl,
} from './seo-content.util';

@Controller('api/seo')
export class SeoApiController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('robots.txt')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  async robots(): Promise<string> {
    const seo = await this.settingsService.getSeoSettings();
    return buildRobotsText(seo);
  }

  @Get('sitemap.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  async sitemap(@Req() req: Request): Promise<string> {
    const seo = await this.settingsService.getSeoSettings();
    return buildSitemapXml(resolveSiteUrl(req, seo.siteUrl));
  }
}
