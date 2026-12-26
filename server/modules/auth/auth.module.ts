import { Module } from '@nestjs/common';

import { MailModule } from '@server/modules/mail/mail.module';
import { AuthService } from './auth.service';
import {
  AuthController,
  AccountController,
  AdminUsersController,
} from './auth.controller';
import { AppAuthGuard, AdminGuard } from './app-auth.guard';

@Module({
  imports: [MailModule],
  controllers: [AuthController, AccountController, AdminUsersController],
  providers: [AuthService, AppAuthGuard, AdminGuard],
  exports: [AuthService, AppAuthGuard, AdminGuard],
})
export class AuthModule {}
