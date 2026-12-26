import { Module } from '@nestjs/common';

import { AuthModule } from '@server/modules/auth/auth.module';
import { ModelsService } from './models.service';
import { UpstreamService } from './upstream.service';
import { UsageService } from './usage.service';
import { LogsService } from './logs.service';
import { ChatService } from './chat.service';
import { ImageService } from './image.service';
import {
  ModelsController,
  UsageController,
  ImagesController,
} from './image.controller';
import { ConversationsController, ChatController } from './chat.controller';

@Module({
  imports: [AuthModule],
  controllers: [
    ModelsController,
    UsageController,
    ImagesController,
    ConversationsController,
    ChatController,
  ],
  providers: [
    ModelsService,
    UpstreamService,
    UsageService,
    LogsService,
    ChatService,
    ImageService,
  ],
  exports: [ModelsService, UsageService, LogsService],
})
export class AiModule {}
