import { Global, Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';

import { SettingsService } from './settings.service';
import { SiteController } from './settings.controller';
import { SeoApiController } from './seo.controller';
import { SeoFilesMiddleware } from './seo-files.middleware';

@Global()
@Module({
  controllers: [SiteController, SeoApiController],
  providers: [SettingsService, SeoFilesMiddleware],
  exports: [SettingsService],
})
export class SettingsModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(SeoFilesMiddleware).forRoutes('*');
  }
}
