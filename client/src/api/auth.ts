import { apiDelete, apiGet, apiPatch, apiPost } from '@client/src/lib/api-client';
import type {
  AdminUpdateUserRequest,
  AdminUserListResponse,
  AuthResponse,
  AuthUser,
  ChangePasswordRequest,
  DeleteAccountRequest,
  EmailCodePurpose,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  SimpleMessageResponse,
  UpdateProfileRequest,
} from '@shared/api.interface';

export function fetchMe(): Promise<AuthUser> {
  return apiGet<AuthUser>('/api/account/me');
}

export function login(payload: LoginRequest): Promise<AuthResponse> {
  return apiPost<AuthResponse>('/api/auth/login', payload);
}

export function register(payload: RegisterRequest): Promise<RegisterResponse> {
  return apiPost<RegisterResponse>('/api/auth/register', payload);
}

export function sendCode(email: string, purpose: EmailCodePurpose): Promise<SimpleMessageResponse> {
  return apiPost<SimpleMessageResponse>('/api/auth/send-code', { email, purpose });
}

export function forgotPassword(email: string): Promise<SimpleMessageResponse> {
  return apiPost<SimpleMessageResponse>('/api/auth/forgot-password', { email, purpose: 'reset' });
}

export function resetPassword(payload: ResetPasswordRequest): Promise<SimpleMessageResponse> {
  return apiPost<SimpleMessageResponse>('/api/auth/reset-password', payload);
}

export function updateProfile(payload: UpdateProfileRequest): Promise<AuthUser> {
  return apiPatch<AuthUser>('/api/account/me', payload);
}

export function changePassword(payload: ChangePasswordRequest): Promise<SimpleMessageResponse> {
  return apiPost<SimpleMessageResponse>('/api/account/password', payload);
}

export function deleteAccount(payload: DeleteAccountRequest): Promise<SimpleMessageResponse> {
  return apiDelete<SimpleMessageResponse>('/api/account/me', payload);
}

export function adminListUsers(
  page: number,
  pageSize: number,
  search: string,
): Promise<AdminUserListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (search.trim()) params.set('search', search.trim());
  return apiGet<AdminUserListResponse>(`/api/admin/users?${params.toString()}`);
}

export function adminUpdateUser(id: string, payload: AdminUpdateUserRequest): Promise<AuthUser> {
  return apiPatch<AuthUser>(`/api/admin/users/${id}`, payload);
}

export function adminDeleteUser(id: string): Promise<SimpleMessageResponse> {
  return apiDelete<SimpleMessageResponse>(`/api/admin/users/${id}`);
}
