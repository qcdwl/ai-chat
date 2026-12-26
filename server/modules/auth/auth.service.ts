import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';

import {
  appUser,
  artwork,
  conversation,
  emailCode,
  imageTask,
  usageDaily,
} from '@server/database/schema';
import {
  generateEmailCode,
  hashPassword,
  passwordVersion,
  signJwt,
  verifyJwt,
  verifyPassword,
} from '@server/common/utils/crypto.util';
import { getBusinessDate } from '@server/common/utils/date.util';
import { isUniqueViolation } from '@server/common/utils/postgres-error.util';
import { SettingsService } from '@server/modules/settings/settings.service';
import { MailService } from '@server/modules/mail/mail.service';
import type {
  AdminUpdateUserRequest,
  AdminUserItem,
  AdminUserListResponse,
  AuthResponse,
  AuthUser,
  ChangePasswordRequest,
  DeleteAccountRequest,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  SimpleMessageResponse,
  UpdateProfileRequest,
  UserRole,
} from '@shared/api.interface';
import { USER_ROLES } from '@shared/api.interface';

type AppUserRow = typeof appUser.$inferSelect;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

function normalizeEmail(value: string): string {
  return (value ?? '').trim().toLowerCase();
}

function assertPassword(password: string, fieldName = '密码'): void {
  if (typeof password !== 'string' || password.length < 8 || password.length > 64) {
    throw new BadRequestException(`${fieldName}长度需为 8-64 位`);
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new BadRequestException(`${fieldName}需同时包含字母和数字`);
  }
}

@Injectable()
export class AuthService {
  private readonly loginAttempts = new Map<string, { count: number; lockedUntil: number }>();

  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly settingsService: SettingsService,
    private readonly mailService: MailService,
  ) {}

  toAuthUser(row: AppUserRow): AuthUser {
    return {
      id: row.id,
      email: row.email,
      nickname: row.nickname,
      avatarUrl: row.avatarUrl ?? null,
      role: (USER_ROLES as readonly string[]).includes(row.role)
        ? (row.role as UserRole)
        : 'user',
      disabled: row.disabled,
      createdAt: row.createdAt.toISOString(),
      lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      dailyChatLimit: row.dailyChatLimit ?? null,
      dailyImageLimit: row.dailyImageLimit ?? null,
    };
  }

  async getUserById(id: string): Promise<AppUserRow | null> {
    const rows = await this.db.select().from(appUser).where(eq(appUser.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async signTokenFor(user: AppUserRow): Promise<string> {
    const secret = await this.settingsService.getJwtSecret();
    return signJwt(
      {
        sub: user.id,
        role: user.role,
        pv: passwordVersion(user.passwordHash),
      },
      secret,
      TOKEN_TTL_SECONDS,
    );
  }

  async getUserByToken(token: string): Promise<AppUserRow | null> {
    const secret = await this.settingsService.getJwtSecret();
    const payload = verifyJwt(token, secret);
    if (!payload) return null;
    const user = await this.getUserById(payload.sub);
    if (!user || user.disabled) return null;
    if (payload.pv !== passwordVersion(user.passwordHash)) return null;
    return user;
  }

  private async verifyCode(email: string, purpose: 'register' | 'reset', code: string): Promise<void> {
    const rows = await this.db
      .select()
      .from(emailCode)
      .where(
        and(
          eq(emailCode.email, email),
          eq(emailCode.purpose, purpose),
          isNull(emailCode.usedAt),
        ),
      )
      .orderBy(desc(emailCode.createdAt))
      .limit(1);
    if (rows.length === 0) {
      throw new BadRequestException('验证码无效或已过期，请重新获取');
    }
    const record = rows[0];
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('验证码已过期，请重新获取');
    }
    if (record.attemptCount >= 5) {
      throw new BadRequestException('验证码错误次数过多，请重新获取');
    }
    if (record.code !== code) {
      await this.db
        .update(emailCode)
        .set({ attemptCount: record.attemptCount + 1, updatedAt: new Date() })
        .where(eq(emailCode.id, record.id));
      throw new BadRequestException('验证码不正确');
    }
    await this.db
      .update(emailCode)
      .set({ usedAt: new Date(), updatedAt: new Date() })
      .where(eq(emailCode.id, record.id));
  }

  async sendCode(emailInput: string, purpose: 'register' | 'reset'): Promise<SimpleMessageResponse> {
    const email = normalizeEmail(emailInput);
    if (!EMAIL_PATTERN.test(email)) {
      throw new BadRequestException('请输入有效的邮箱地址');
    }
    if (purpose !== 'register' && purpose !== 'reset') {
      throw new BadRequestException('不支持的验证码用途');
    }
    const site = await this.settingsService.getSiteSettings();
    const existing = await this.db
      .select({ id: appUser.id })
      .from(appUser)
      .where(eq(appUser.email, email))
      .limit(1);

    if (purpose === 'register') {
      if (!site.registrationOpen) {
        throw new BadRequestException('当前暂未开放注册');
      }
      if (existing.length > 0) {
        throw new ConflictException('该邮箱已注册，请直接登录');
      }
    } else if (existing.length === 0) {
      throw new BadRequestException('该邮箱尚未注册');
    }

    const smtp = await this.settingsService.getSmtpConfig();
    if (!smtp.configured) {
      throw new BadRequestException('邮件服务尚未配置，请联系管理员在后台完成 SMTP 设置');
    }

    const recent = await this.db
      .select({ createdAt: emailCode.createdAt })
      .from(emailCode)
      .where(and(eq(emailCode.email, email), eq(emailCode.purpose, purpose)))
      .orderBy(desc(emailCode.createdAt))
      .limit(1);
    if (recent.length > 0 && Date.now() - recent[0].createdAt.getTime() < 60_000) {
      throw new BadRequestException('验证码发送过于频繁，请 60 秒后再试');
    }

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const countRows = await this.db
      .select({ total: count() })
      .from(emailCode)
      .where(
        and(
          eq(emailCode.email, email),
          eq(emailCode.purpose, purpose),
          gte(emailCode.createdAt, hourAgo),
        ),
      );
    if (Number(countRows[0]?.total ?? 0) >= 5) {
      throw new BadRequestException('验证码发送次数过多，请稍后再试');
    }

    const code = generateEmailCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const inserted = await this.db
      .insert(emailCode)
      .values({ email, code, purpose, expiresAt })
      .returning({ id: emailCode.id });
    try {
      await this.mailService.sendVerificationCode(email, code, purpose);
    } catch (error) {
      if (inserted[0]?.id) {
        await this.db.delete(emailCode).where(eq(emailCode.id, inserted[0].id));
      }
      throw error;
    }
    return { message: '验证码已发送，请查收邮箱' };
  }

  async register(dto: RegisterRequest): Promise<RegisterResponse> {
    const email = normalizeEmail(dto.email);
    if (!EMAIL_PATTERN.test(email)) {
      throw new BadRequestException('请输入有效的邮箱地址');
    }
    const nickname = (dto.nickname ?? '').trim();
    if (nickname.length < 1 || nickname.length > 30) {
      throw new BadRequestException('昵称长度需为 1-30 个字符');
    }
    assertPassword(dto.password);
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('两次输入的密码不一致');
    }

    const site = await this.settingsService.getSiteSettings();
    if (!site.registrationOpen) {
      throw new BadRequestException('当前暂未开放注册');
    }

    const existing = await this.db
      .select({ id: appUser.id })
      .from(appUser)
      .where(eq(appUser.email, email))
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictException('该邮箱已注册，请直接登录');
    }

    const anyUser = await this.settingsService.hasAnyUser();
    if (site.requireEmailVerification) {
      const smtp = await this.settingsService.getSmtpConfig();
      if (smtp.configured) {
        const code = (dto.code ?? '').trim();
        if (!code) {
          throw new BadRequestException('请输入邮箱验证码');
        }
        await this.verifyCode(email, 'register', code);
      } else if (anyUser) {
        throw new BadRequestException('邮箱验证服务尚未配置，暂时无法注册，请联系管理员');
      }
    }

    const role: UserRole = anyUser ? 'user' : 'admin';
    const passwordHash = hashPassword(dto.password);
    let created: AppUserRow;
    try {
      const rows = await this.db
        .insert(appUser)
        .values({
          email,
          nickname,
          passwordHash,
          role,
          lastLoginAt: new Date(),
        })
        .returning();
      created = rows[0];
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('该邮箱已注册，请直接登录');
      }
      throw error;
    }

    const token = await this.signTokenFor(created);
    return {
      token,
      user: this.toAuthUser(created),
      isFirstAdmin: role === 'admin',
    };
  }

  async login(dto: LoginRequest): Promise<AuthResponse> {
    const email = normalizeEmail(dto.email);
    if (!EMAIL_PATTERN.test(email) || !dto.password) {
      throw new BadRequestException('请输入邮箱和密码');
    }
    const security = await this.settingsService.getSecuritySettings();
    const now = Date.now();
    const attempt = this.loginAttempts.get(email);
    if (attempt && attempt.lockedUntil > now) {
      throw new HttpException(
        `登录尝试过于频繁，请 ${Math.ceil((attempt.lockedUntil - now) / 60000)} 分钟后重试`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const rows = await this.db.select().from(appUser).where(eq(appUser.email, email)).limit(1);
    const user = rows[0];
    if (!user || !verifyPassword(dto.password, user.passwordHash)) {
      const countValue = (attempt && attempt.lockedUntil <= now ? 0 : attempt?.count ?? 0) + 1;
      if (countValue >= security.maxLoginAttempts) {
        this.loginAttempts.set(email, {
          count: countValue,
          lockedUntil: now + security.loginLockMinutes * 60 * 1000,
        });
      } else {
        this.loginAttempts.set(email, { count: countValue, lockedUntil: 0 });
      }
      throw new UnauthorizedException('邮箱或密码不正确');
    }
    if (user.disabled) {
      throw new ForbiddenException('账号已被禁用，请联系管理员');
    }
    this.loginAttempts.delete(email);
    const updatedAt = new Date();
    await this.db
      .update(appUser)
      .set({ lastLoginAt: updatedAt, updatedAt })
      .where(eq(appUser.id, user.id));
    const token = await this.signTokenFor(user);
    return { token, user: this.toAuthUser({ ...user, lastLoginAt: updatedAt }) };
  }

  async resetPassword(dto: ResetPasswordRequest): Promise<SimpleMessageResponse> {
    const email = normalizeEmail(dto.email);
    if (!EMAIL_PATTERN.test(email)) {
      throw new BadRequestException('请输入有效的邮箱地址');
    }
    assertPassword(dto.password, '新密码');
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('两次输入的密码不一致');
    }
    const code = (dto.code ?? '').trim();
    if (!code) throw new BadRequestException('请输入邮箱验证码');
    await this.verifyCode(email, 'reset', code);
    const rows = await this.db.select().from(appUser).where(eq(appUser.email, email)).limit(1);
    if (rows.length === 0) throw new BadRequestException('该邮箱尚未注册');
    await this.db
      .update(appUser)
      .set({ passwordHash: hashPassword(dto.password), updatedAt: new Date() })
      .where(eq(appUser.id, rows[0].id));
    return { message: '密码已重置，请使用新密码登录' };
  }

  async updateProfile(userId: string, dto: UpdateProfileRequest): Promise<AuthUser> {
    const user = await this.getUserById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const patch: Partial<typeof appUser.$inferInsert> = { updatedAt: new Date() };
    if (dto.nickname !== undefined) {
      const nickname = String(dto.nickname).trim();
      if (nickname.length < 1 || nickname.length > 30) {
        throw new BadRequestException('昵称长度需为 1-30 个字符');
      }
      patch.nickname = nickname;
    }
    if (dto.avatarUrl !== undefined) {
      if (dto.avatarUrl === null || dto.avatarUrl === '') {
        patch.avatarUrl = null;
      } else {
        const url = String(dto.avatarUrl).trim();
        if (url.length > 1000 || !/^https?:\/\//i.test(url)) {
          throw new BadRequestException('头像地址不合法');
        }
        patch.avatarUrl = url;
      }
    }
    const rows = await this.db
      .update(appUser)
      .set(patch)
      .where(eq(appUser.id, userId))
      .returning();
    if (rows.length === 0) throw new UnauthorizedException('用户不存在');
    return this.toAuthUser(rows[0]);
  }

  async changePassword(userId: string, dto: ChangePasswordRequest): Promise<SimpleMessageResponse> {
    const user = await this.getUserById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (!verifyPassword(dto.currentPassword ?? '', user.passwordHash)) {
      throw new BadRequestException('当前密码不正确');
    }
    assertPassword(dto.newPassword, '新密码');
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('两次输入的新密码不一致');
    }
    await this.db
      .update(appUser)
      .set({ passwordHash: hashPassword(dto.newPassword), updatedAt: new Date() })
      .where(eq(appUser.id, userId));
    return { message: '密码修改成功，请重新登录' };
  }

  private async countAdmins(): Promise<number> {
    const rows = await this.db
      .select({ total: count() })
      .from(appUser)
      .where(eq(appUser.role, 'admin'));
    return Number(rows[0]?.total ?? 0);
  }

  private async deleteUserData(user: AppUserRow): Promise<void> {
    await this.db.delete(conversation).where(eq(conversation.userId, user.id));
    await this.db.delete(artwork).where(eq(artwork.userId, user.id));
    await this.db.delete(imageTask).where(eq(imageTask.userId, user.id));
    await this.db.delete(usageDaily).where(eq(usageDaily.userId, user.id));
    await this.db.delete(emailCode).where(eq(emailCode.email, user.email));
    await this.db.delete(appUser).where(eq(appUser.id, user.id));
  }

  async deleteOwnAccount(userId: string, dto: DeleteAccountRequest): Promise<SimpleMessageResponse> {
    const user = await this.getUserById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (!verifyPassword(dto.password ?? '', user.passwordHash)) {
      throw new BadRequestException('密码不正确');
    }
    if (user.role === 'admin' && (await this.countAdmins()) <= 1) {
      throw new BadRequestException('至少需要保留一名管理员账号，无法注销');
    }
    await this.deleteUserData(user);
    return { message: '账号已注销' };
  }

  async adminListUsers(
    pageInput?: number,
    pageSizeInput?: number,
    searchInput?: string,
  ): Promise<AdminUserListResponse> {
    const page = Math.max(1, Math.floor(Number(pageInput) || 1));
    const pageSize = Math.min(50, Math.max(1, Math.floor(Number(pageSizeInput) || 10)));
    const search = (searchInput ?? '').trim();
    const where = search
      ? or(ilike(appUser.email, `%${search}%`), ilike(appUser.nickname, `%${search}%`))
      : undefined;

    const rows = await this.db
      .select()
      .from(appUser)
      .where(where)
      .orderBy(desc(appUser.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const totalRows = await this.db.select({ total: count() }).from(appUser).where(where);
    const total = Number(totalRows[0]?.total ?? 0);

    const ids = rows.map((row) => row.id);
    const today = getBusinessDate();
    const totalMap = new Map<string, { chat: number; image: number }>();
    const todayMap = new Map<string, { chat: number; image: number }>();

    if (ids.length > 0) {
      const totals = await this.db
        .select({
          userId: usageDaily.userId,
          chat: sql<number>`coalesce(sum(${usageDaily.chatCount}), 0)::int`,
          image: sql<number>`coalesce(sum(${usageDaily.imageCount}), 0)::int`,
        })
        .from(usageDaily)
        .where(inArray(usageDaily.userId, ids))
        .groupBy(usageDaily.userId);
      for (const item of totals) {
        totalMap.set(item.userId, { chat: Number(item.chat), image: Number(item.image) });
      }
      const todayRows = await this.db
        .select({
          userId: usageDaily.userId,
          chat: usageDaily.chatCount,
          image: usageDaily.imageCount,
        })
        .from(usageDaily)
        .where(and(inArray(usageDaily.userId, ids), eq(usageDaily.usageDate, today)));
      for (const item of todayRows) {
        todayMap.set(item.userId, { chat: item.chat, image: item.image });
      }
    }

    const items: AdminUserItem[] = rows.map((row) => {
      const base = this.toAuthUser(row);
      const totalUsage = totalMap.get(row.id) ?? { chat: 0, image: 0 };
      const todayUsage = todayMap.get(row.id) ?? { chat: 0, image: 0 };
      return {
        ...base,
        todayChatCount: todayUsage.chat,
        todayImageCount: todayUsage.image,
        totalChatCount: totalUsage.chat,
        totalImageCount: totalUsage.image,
      };
    });

    return { items, total, page, pageSize };
  }

  async adminUpdateUser(id: string, dto: AdminUpdateUserRequest): Promise<AuthUser> {
    const target = await this.getUserById(id);
    if (!target) throw new BadRequestException('用户不存在');
    const patch: Partial<typeof appUser.$inferInsert> = { updatedAt: new Date() };
    if (dto.nickname !== undefined) {
      const nickname = String(dto.nickname).trim();
      if (nickname.length < 1 || nickname.length > 30) {
        throw new BadRequestException('昵称长度需为 1-30 个字符');
      }
      patch.nickname = nickname;
    }
    if (dto.role !== undefined) {
      if (!(USER_ROLES as readonly string[]).includes(dto.role)) {
        throw new BadRequestException('角色不合法');
      }
      if (target.role === 'admin' && dto.role !== 'admin' && (await this.countAdmins()) <= 1) {
        throw new BadRequestException('至少需要保留一名管理员账号');
      }
      patch.role = dto.role;
    }
    if (dto.disabled !== undefined) {
      if (dto.disabled && target.role === 'admin' && (await this.countAdmins()) <= 1) {
        throw new BadRequestException('不能禁用唯一的管理员账号');
      }
      patch.disabled = Boolean(dto.disabled);
    }
    if (dto.dailyChatLimit !== undefined) {
      patch.dailyChatLimit = dto.dailyChatLimit === null ? null : Math.max(0, Math.floor(Number(dto.dailyChatLimit)));
      if (patch.dailyChatLimit !== null && !Number.isFinite(patch.dailyChatLimit)) {
        throw new BadRequestException('每日问答额度不合法');
      }
    }
    if (dto.dailyImageLimit !== undefined) {
      patch.dailyImageLimit = dto.dailyImageLimit === null ? null : Math.max(0, Math.floor(Number(dto.dailyImageLimit)));
      if (patch.dailyImageLimit !== null && !Number.isFinite(patch.dailyImageLimit)) {
        throw new BadRequestException('每日绘画额度不合法');
      }
    }
    const rows = await this.db
      .update(appUser)
      .set(patch)
      .where(eq(appUser.id, id))
      .returning();
    if (rows.length === 0) throw new BadRequestException('用户不存在');
    return this.toAuthUser(rows[0]);
  }

  async adminDeleteUser(id: string): Promise<SimpleMessageResponse> {
    const target = await this.getUserById(id);
    if (!target) throw new BadRequestException('用户不存在');
    if (target.role === 'admin' && (await this.countAdmins()) <= 1) {
      throw new BadRequestException('至少需要保留一名管理员账号');
    }
    await this.deleteUserData(target);
    return { message: '用户已删除' };
  }
}
