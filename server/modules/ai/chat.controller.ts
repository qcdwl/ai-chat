import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { AppAuthGuard, CurrentUser, type AuthedUser } from '@server/modules/auth/app-auth.guard';
import { ChatService } from './chat.service';
import { ChatDto, UpdateConversationDto } from './ai.dto';
import type { ConversationDetail, ConversationItem } from '@shared/api.interface';

@Controller('api/conversations')
@UseGuards(AppAuthGuard)
export class ConversationsController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthedUser,
    @Query('search') search?: string,
  ): Promise<ConversationItem[]> {
    return this.chatService.listConversations(user.id, search);
  }

  @Get(':id')
  async detail(
    @CurrentUser() user: AuthedUser,
    @Param('id') id: string,
  ): Promise<ConversationDetail> {
    return this.chatService.getConversationDetail(user.id, id);
  }

  @Patch(':id')
  async rename(
    @CurrentUser() user: AuthedUser,
    @Param('id') id: string,
    @Body() dto: UpdateConversationDto,
  ): Promise<ConversationItem> {
    return this.chatService.updateTitle(user.id, id, dto.title);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthedUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    return this.chatService.deleteConversation(user.id, id);
  }
}

@Controller('api/chat')
@UseGuards(AppAuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('completions')
  async completions(
    @CurrentUser() user: AuthedUser,
    @Body() dto: ChatDto,
    @Res() res: Response,
  ): Promise<void> {
    await this.chatService.streamChat(user, dto, res);
  }
}
