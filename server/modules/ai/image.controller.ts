import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { AppAuthGuard, CurrentUser, type AuthedUser } from '@server/modules/auth/app-auth.guard';
import { ImageService } from './image.service';
import { ModelsService } from './models.service';
import { UsageService } from './usage.service';
import { GenerateImageDto } from './ai.dto';
import type {
  ArtworkListResponse,
  ImageTaskItem,
  ModelKind,
  PublicModel,
  UsageToday,
} from '@shared/api.interface';

@Controller('api/models')
export class ModelsController {
  constructor(private readonly modelsService: ModelsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Query('kind') kind?: string): Promise<PublicModel[]> {
    if (kind === 'chat' || kind === 'image') {
      return this.modelsService.getPublicModels(kind as ModelKind);
    }
    return this.modelsService.getPublicModels();
  }
}

@Controller('api/usage')
@UseGuards(AppAuthGuard)
export class UsageController {
  constructor(private readonly usageService: UsageService) {}

  @Get('today')
  async today(@CurrentUser() user: AuthedUser): Promise<UsageToday> {
    return this.usageService.getUsageToday(user);
  }
}

@Controller('api/images')
@UseGuards(AppAuthGuard)
export class ImagesController {
  constructor(private readonly imageService: ImageService) {}

  @Post('generate')
  async generate(
    @CurrentUser() user: AuthedUser,
    @Body() dto: GenerateImageDto,
  ): Promise<ImageTaskItem> {
    return this.imageService.generate(user, dto);
  }

  @Get('tasks/:id')
  async task(
    @CurrentUser() user: AuthedUser,
    @Param('id') id: string,
  ): Promise<ImageTaskItem> {
    return this.imageService.getTask(user.id, id);
  }

  @Get('artworks')
  async artworks(
    @CurrentUser() user: AuthedUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ): Promise<ArtworkListResponse> {
    return this.imageService.listArtworks(
      user.id,
      page ? Number(page) : undefined,
      pageSize ? Number(pageSize) : undefined,
    );
  }

  @Delete('artworks/:id')
  async removeArtwork(
    @CurrentUser() user: AuthedUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    return this.imageService.deleteArtwork(user.id, id);
  }
}
