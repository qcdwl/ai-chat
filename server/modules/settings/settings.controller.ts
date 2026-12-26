import { Controller, Get } from '@nestjs/common';

import { SettingsService } from './settings.service';
import type { PublicSiteConfig } from '@shared/api.interface';

@Controller('api/site')
export class SiteController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('config')
  async getConfig(): Promise<PublicSiteConfig> {
    return this.settingsService.getPublicSiteConfig();
  }
}
