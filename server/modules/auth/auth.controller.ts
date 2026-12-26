import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { AuthService } from './auth.service';
import {
  AdminGuard,
  AppAuthGuard,
  CurrentUser,
  type AuthedUser,
} from './app-auth.guard';
import {
  AdminUpdateUserDto,
  ChangePasswordDto,
  DeleteAccountDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  SendCodeDto,
  UpdateProfileDto,
} from './auth.dto';
import type {
  AdminUserListResponse,
  AuthResponse,
  AuthUser,
  RegisterResponse,
  SimpleMessageResponse,
} from '@shared/api.interface';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('send-code')
  async sendCode(@Body() dto: SendCodeDto): Promise<SimpleMessageResponse> {
    return this.authService.sendCode(dto.email, dto.purpose);
  }

  @Post('register')
  async register(@Body() dto: RegisterDto): Promise<RegisterResponse> {
    return this.authService.register(dto);
  }

  @Post('login')
  async login(@Body() dto: LoginDto): Promise<AuthResponse> {
    return this.authService.login(dto);
  }

  @Post('forgot-password')
  async forgotPassword(@Body() dto: SendCodeDto): Promise<SimpleMessageResponse> {
    return this.authService.sendCode(dto.email, 'reset');
  }

  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<SimpleMessageResponse> {
    return this.authService.resetPassword(dto);
  }
}

@Controller('api/account')
@UseGuards(AppAuthGuard)
export class AccountController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  async me(@CurrentUser() user: AuthedUser): Promise<AuthUser> {
    return this.authService.toAuthUser(user);
  }

  @Patch('me')
  async updateMe(
    @CurrentUser() user: AuthedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<AuthUser> {
    return this.authService.updateProfile(user.id, dto);
  }

  @Post('password')
  async changePassword(
    @CurrentUser() user: AuthedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<SimpleMessageResponse> {
    return this.authService.changePassword(user.id, dto);
  }

  @Delete('me')
  async deleteMe(
    @CurrentUser() user: AuthedUser,
    @Body() dto: DeleteAccountDto,
  ): Promise<SimpleMessageResponse> {
    return this.authService.deleteOwnAccount(user.id, dto);
  }
}

@Controller('api/admin/users')
@UseGuards(AdminGuard)
export class AdminUsersController {
  constructor(private readonly authService: AuthService) {}

  @Get()
  async list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('search') search?: string,
  ): Promise<AdminUserListResponse> {
    return this.authService.adminListUsers(
      page ? Number(page) : undefined,
      pageSize ? Number(pageSize) : undefined,
      search,
    );
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: AdminUpdateUserDto,
  ): Promise<AuthUser> {
    return this.authService.adminUpdateUser(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<SimpleMessageResponse> {
    return this.authService.adminDeleteUser(id);
  }
}
