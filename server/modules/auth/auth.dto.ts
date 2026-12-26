import type {
  ChangePasswordRequest,
  DeleteAccountRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
  SendCodeRequest,
  UpdateProfileRequest,
} from '@shared/api.interface';
import type { AdminUpdateUserRequest } from '@shared/api.interface';

export class RegisterDto implements RegisterRequest {
  email!: string;
  nickname!: string;
  password!: string;
  confirmPassword!: string;
  code?: string;
}

export class LoginDto implements LoginRequest {
  email!: string;
  password!: string;
}

export class SendCodeDto implements SendCodeRequest {
  email!: string;
  purpose!: 'register' | 'reset';
}

export class ResetPasswordDto implements ResetPasswordRequest {
  email!: string;
  code!: string;
  password!: string;
  confirmPassword!: string;
}

export class UpdateProfileDto implements UpdateProfileRequest {
  nickname?: string;
  avatarUrl?: string | null;
}

export class ChangePasswordDto implements ChangePasswordRequest {
  currentPassword!: string;
  newPassword!: string;
  confirmPassword!: string;
}

export class DeleteAccountDto implements DeleteAccountRequest {
  password!: string;
}

export class AdminUpdateUserDto implements AdminUpdateUserRequest {
  nickname?: string;
  role?: 'user' | 'admin';
  disabled?: boolean;
  dailyChatLimit?: number | null;
  dailyImageLimit?: number | null;
}

export class AdminUserListQueryDto {
  page?: number;
  pageSize?: number;
  search?: string;
}
