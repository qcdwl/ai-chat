import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';

import { AdminGuard } from '@server/modules/auth/app-auth.guard';
import { ModelsService } from '@server/modules/ai/models.service';
import { LogsService } from '@server/modules/ai/logs.service';
import { SettingsService } from '@server/modules/settings/settings.service';
import { MailService } from '@server/modules/mail/mail.service';
import { ModelDto, ProviderDto } from '@server/modules/ai/ai.dto';
import type {
  AdminModel,
  AdminModelSaveResult,
  AdminProvider,
  AdminSettingsResponse,
  AdminSettingsUpdateRequest,
  AdminStats,
  ApiCallLogListResponse,
  ConnectionTestResult,
  SystemErrorLogListResponse,
} from '@shared/api.interface';

class SettingsUpdateDto implements AdminSettingsUpdateRequest {
  site?: AdminSettingsUpdateRequest['site'];
  seo?: AdminSettingsUpdateRequest['seo'];
  quota?: AdminSettingsUpdateRequest['quota'];
  smtp?: AdminSettingsUpdateRequest['smtp'];
  security?: AdminSettingsUpdateRequest['security'];
}

class SmtpTestDto {
  to!: string;
}

@Controller('api/admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly modelsService: ModelsService,
    private readonly logsService: LogsService,
    private readonly settingsService: SettingsService,
    private readonly mailService: MailService,
  ) {}

  @Get('stats')
  async stats(): Promise<AdminStats> {
    return this.logsService.getAdminStats();
  }

  @Get('providers')
  async providers(): Promise<AdminProvider[]> {
    return this.modelsService.listAdminProviders();
  }

  @Post('providers')
  async createProvider(@Body() dto: ProviderDto): Promise<AdminProvider> {
    return this.modelsService.createProvider(dto);
  }

  @Patch('providers/:id')
  async updateProvider(
    @Param('id') id: string,
    @Body() dto: ProviderDto,
  ): Promise<AdminProvider> {
    return this.modelsService.updateProvider(id, dto);
  }

  @Delete('providers/:id')
  async deleteProvider(@Param('id') id: string): Promise<{ message: string }> {
    return this.modelsService.deleteProvider(id);
  }

  @Post('providers/:id/test')
  async testProvider(@Param('id') id: string): Promise<ConnectionTestResult> {
    return this.modelsService.testProvider(id);
  }

  @Get('models')
  async models(): Promise<AdminModel[]> {
    return this.modelsService.listAdminModels();
  }

  @Post('models')
  async createModel(@Body() dto: ModelDto): Promise<AdminModelSaveResult> {
    return this.modelsService.createModel(dto);
  }

  @Patch('models/:id')
  async updateModel(
    @Param('id') id: string,
    @Body() dto: ModelDto,
  ): Promise<AdminModelSaveResult> {
    return this.modelsService.updateModel(id, dto);
  }

  @Delete('models/:id')
  async deleteModel(@Param('id') id: string): Promise<{ message: string }> {
    return this.modelsService.deleteModel(id);
  }

  @Get('settings')
  async settings(): Promise<AdminSettingsResponse> {
    return this.settingsService.getAdminSettings();
  }

  @Put('settings')
  async updateSettings(@Body() dto: SettingsUpdateDto): Promise<AdminSettingsResponse> {
    return this.settingsService.updateAdminSettings(dto);
  }

  @Post('smtp/test')
  async testSmtp(@Body() dto: SmtpTestDto): Promise<ConnectionTestResult> {
    const to = (dto.to ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { ok: false, message: '请输入有效的收件邮箱地址' };
    }
    return this.mailService.sendTestEmail(to);
  }

  @Get('logs')
  async logs(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('kind') kind?: string,
    @Query('status') status?: string,
  ): Promise<ApiCallLogListResponse> {
    return this.logsService.listApiLogs(
      page ? Number(page) : undefined,
      pageSize ? Number(pageSize) : undefined,
      kind,
      status,
    );
  }

  @Get('errors')
  async errors(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ): Promise<SystemErrorLogListResponse> {
    return this.logsService.listErrorLogs(
      page ? Number(page) : undefined,
      pageSize ? Number(pageSize) : undefined,
    );
  }
}
