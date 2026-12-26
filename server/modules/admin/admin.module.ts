import { Module } from '@nestjs/common';

import { AuthModule } from '@server/modules/auth/auth.module';
import { AiModule } from '@server/modules/ai/ai.module';
import { MailModule } from '@server/modules/mail/mail.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [AuthModule, AiModule, MailModule],
  controllers: [AdminController],
})
export class AdminModule {}
