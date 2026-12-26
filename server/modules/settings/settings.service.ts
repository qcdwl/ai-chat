import { Inject, Injectable } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { eq, count } from 'drizzle-orm';
import { randomBytes } from 'crypto';

import { systemSetting, appUser } from '@server/database/schema';
import {
  decryptText,
  encryptText,
} from '@server/common/utils/crypto.util';
import type {
  AdminSettingsResponse,
  AdminSettingsUpdateRequest,
  PublicSiteConfig,
  QuotaSettings,
  SecuritySettings,
  SeoSettings,
  SiteSettings,
  SmtpSettingsInput,
  SmtpSettingsView,
  ThemeMode,
} from '@shared/api.interface';
import { isThemeMode } from '@shared/api.interface';
import {
  DEFAULT_QUOTA_SETTINGS,
  DEFAULT_SECURITY_SETTINGS,
  DEFAULT_SEO_SETTINGS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_SMTP_SETTINGS,
} from './settings.defaults';

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeDeep<T extends PlainObject>(base: T, patch: unknown): T {
  if (!isPlainObject(patch)) return base;
  const result: PlainObject = { ...base };
  for (const key of Object.keys(patch)) {
    const next = patch[key];
    const current = result[key];
    if (isPlainObject(current) && isPlainObject(next)) {
      result[key] = mergeDeep(current, next);
    } else if (next !== undefined) {
      result[key] = next;
    }
  }
  return result as T;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

@Injectable()
export class SettingsService {
  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  private async readRaw(key: string): Promise<PlainObject | null> {
    const rows = await this.db
      .select({ value: systemSetting.value })
      .from(systemSetting)
      .where(eq(systemSetting.settingKey, key))
      .limit(1);
    if (rows.length === 0) return null;
    const value = rows[0].value;
    return isPlainObject(value) ? value : null;
  }

  private async writeRaw(key: string, value: PlainObject): Promise<void> {
    const now = new Date();
    await this.db
      .insert(systemSetting)
      .values({ settingKey: key, value, updatedAt: now })
      .onConflictDoUpdate({
        target: systemSetting.settingKey,
        set: { value, updatedAt: now },
      });
  }

  private async ensureSecrets(): Promise<{ jwt: string; enc: string }> {
    let raw = await this.readRaw('_secret');
    if (!raw || typeof raw.jwt !== 'string' || typeof raw.enc !== 'string') {
      const generated = {
        jwt: randomBytes(32).toString('hex'),
        enc: randomBytes(32).toString('hex'),
      };
      await this.db
        .insert(systemSetting)
        .values({ settingKey: '_secret', value: generated })
        .onConflictDoNothing();
      raw = await this.readRaw('_secret');
    }
    return {
      jwt: String(raw?.jwt ?? ''),
      enc: String(raw?.enc ?? ''),
    };
  }

  async getJwtSecret(): Promise<string> {
    const secrets = await this.ensureSecrets();
    return secrets.jwt;
  }

  async encryptSecret(plain: string): Promise<string> {
    if (!plain) return '';
    const secrets = await this.ensureSecrets();
    return encryptText(plain, secrets.enc);
  }

  async decryptSecret(cipher: string | null | undefined): Promise<string> {
    if (!cipher) return '';
    const secrets = await this.ensureSecrets();
    return decryptText(cipher, secrets.enc);
  }

  async getSiteSettings(): Promise<SiteSettings> {
    const raw = await this.readRaw('site');
    const merged = mergeDeep(
      DEFAULT_SITE_SETTINGS as unknown as PlainObject,
      raw,
    ) as unknown as SiteSettings;
    if (!isThemeMode(merged.defaultTheme)) {
      merged.defaultTheme = DEFAULT_SITE_SETTINGS.defaultTheme;
    }
    if (!Array.isArray(merged.quickPrompts)) {
      merged.quickPrompts = DEFAULT_SITE_SETTINGS.quickPrompts;
    }
    return merged;
  }

  async getSeoSettings(): Promise<SeoSettings> {
    const raw = await this.readRaw('seo');
    return mergeDeep(
      DEFAULT_SEO_SETTINGS as unknown as PlainObject,
      raw,
    ) as unknown as SeoSettings;
  }

  async getQuotaSettings(): Promise<QuotaSettings> {
    const raw = await this.readRaw('quota');
    const merged = mergeDeep(
      DEFAULT_QUOTA_SETTINGS as unknown as PlainObject,
      raw,
    ) as unknown as QuotaSettings;
    merged.dailyChatLimit = clampNumber(merged.dailyChatLimit, 0, 100000, 20);
    merged.dailyImageLimit = clampNumber(merged.dailyImageLimit, 0, 100000, 2);
    merged.globalDailyApiLimit = clampNumber(merged.globalDailyApiLimit, 0, 10000000, 2000);
    merged.globalDailyCostLimit = Math.max(0, Number(merged.globalDailyCostLimit) || 0);
    merged.maxConcurrentRequests = clampNumber(merged.maxConcurrentRequests, 1, 1000, 3);
    if (!isPlainObject(merged.modelDailyLimits)) merged.modelDailyLimits = {};
    return merged;
  }

  async getSecuritySettings(): Promise<SecuritySettings> {
    const raw = await this.readRaw('security');
    const merged = mergeDeep(
      DEFAULT_SECURITY_SETTINGS as unknown as PlainObject,
      raw,
    ) as unknown as SecuritySettings;
    merged.maxLoginAttempts = clampNumber(merged.maxLoginAttempts, 3, 100, 10);
    merged.loginLockMinutes = clampNumber(merged.loginLockMinutes, 1, 1440, 15);
    merged.maxUploadSizeMb = clampNumber(merged.maxUploadSizeMb, 1, 50, 10);
    return merged;
  }

  private async getStoredSmtp(): Promise<{
    host: string;
    port: number;
    secure: boolean;
    user: string;
    passEnc: string;
    fromEmail: string;
    fromName: string;
    enabled: boolean;
  }> {
    const raw = await this.readRaw('smtp');
    const merged = mergeDeep(
      { ...DEFAULT_SMTP_SETTINGS, passEnc: '' } as unknown as PlainObject,
      raw,
    );
    return {
      host: String(merged.host ?? ''),
      port: clampNumber(merged.port, 1, 65535, 465),
      secure: Boolean(merged.secure),
      user: String(merged.user ?? ''),
      passEnc: String(merged.passEnc ?? ''),
      fromEmail: String(merged.fromEmail ?? ''),
      fromName: String(merged.fromName ?? DEFAULT_SMTP_SETTINGS.fromName),
      enabled: Boolean(merged.enabled),
    };
  }

  async getSmtpConfig(): Promise<{
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    fromEmail: string;
    fromName: string;
    enabled: boolean;
    configured: boolean;
  }> {
    const stored = await this.getStoredSmtp();
    const pass = await this.decryptSecret(stored.passEnc);
    const configured = Boolean(
      stored.enabled && stored.host && stored.user && pass && stored.fromEmail,
    );
    return {
      host: stored.host,
      port: stored.port,
      secure: stored.secure,
      user: stored.user,
      pass,
      fromEmail: stored.fromEmail,
      fromName: stored.fromName,
      enabled: stored.enabled,
      configured,
    };
  }

  async getSmtpView(): Promise<SmtpSettingsView> {
    const stored = await this.getStoredSmtp();
    const config = await this.getSmtpConfig();
    return {
      host: stored.host,
      port: stored.port,
      secure: stored.secure,
      user: stored.user,
      fromEmail: stored.fromEmail,
      fromName: stored.fromName,
      hasPassword: Boolean(stored.passEnc),
      enabled: stored.enabled,
      configured: config.configured,
    };
  }

  async hasAnyUser(): Promise<boolean> {
    const rows = await this.db.select({ total: count() }).from(appUser);
    return Number(rows[0]?.total ?? 0) > 0;
  }

  async getPublicSiteConfig(): Promise<PublicSiteConfig> {
    const [site, seo, smtpConfigured, hasAdmin] = await Promise.all([
      this.getSiteSettings(),
      this.getSeoSettings(),
      this.getSmtpConfig().then((c) => c.configured),
      this.hasAnyUser(),
    ]);
    return {
      ...site,
      seo,
      smtpConfigured,
      hasAdmin,
    };
  }

  async getAdminSettings(): Promise<AdminSettingsResponse> {
    const [site, seo, quota, smtp, security] = await Promise.all([
      this.getSiteSettings(),
      this.getSeoSettings(),
      this.getQuotaSettings(),
      this.getSmtpView(),
      this.getSecuritySettings(),
    ]);
    return { site, seo, quota, smtp, security };
  }

  async updateAdminSettings(dto: AdminSettingsUpdateRequest): Promise<AdminSettingsResponse> {
    if (dto.site) {
      const current = await this.getSiteSettings();
      const merged = mergeDeep(
        current as unknown as PlainObject,
        dto.site,
      ) as unknown as SiteSettings;
      if (!isThemeMode(merged.defaultTheme)) {
        merged.defaultTheme = current.defaultTheme;
      }
      if (!Array.isArray(merged.quickPrompts)) {
        merged.quickPrompts = current.quickPrompts;
      }
      merged.quickPrompts = merged.quickPrompts
        .filter((item) => item && typeof item.label === 'string')
        .map((item) => ({
          label: String(item.label).slice(0, 30),
          prompt: String(item.prompt ?? '').slice(0, 1000),
        }));
      await this.writeRaw('site', merged as unknown as PlainObject);
    }
    if (dto.seo) {
      const current = await this.getSeoSettings();
      const merged = mergeDeep(
        current as unknown as PlainObject,
        dto.seo,
      ) as unknown as SeoSettings;
      await this.writeRaw('seo', merged as unknown as PlainObject);
    }
    if (dto.quota) {
      const current = await this.getQuotaSettings();
      const merged = mergeDeep(
        current as unknown as PlainObject,
        dto.quota,
      ) as unknown as QuotaSettings;
      merged.dailyChatLimit = clampNumber(merged.dailyChatLimit, 0, 100000, 20);
      merged.dailyImageLimit = clampNumber(merged.dailyImageLimit, 0, 100000, 2);
      merged.globalDailyApiLimit = clampNumber(merged.globalDailyApiLimit, 0, 10000000, 2000);
      merged.globalDailyCostLimit = Math.max(0, Number(merged.globalDailyCostLimit) || 0);
      merged.maxConcurrentRequests = clampNumber(merged.maxConcurrentRequests, 1, 1000, 3);
      if (!isPlainObject(merged.modelDailyLimits)) merged.modelDailyLimits = {};
      await this.writeRaw('quota', merged as unknown as PlainObject);
    }
    if (dto.security) {
      const current = await this.getSecuritySettings();
      const merged = mergeDeep(
        current as unknown as PlainObject,
        dto.security,
      ) as unknown as SecuritySettings;
      merged.maxLoginAttempts = clampNumber(merged.maxLoginAttempts, 3, 100, 10);
      merged.loginLockMinutes = clampNumber(merged.loginLockMinutes, 1, 1440, 15);
      merged.maxUploadSizeMb = clampNumber(merged.maxUploadSizeMb, 1, 50, 10);
      await this.writeRaw('security', merged as unknown as PlainObject);
    }
    if (dto.smtp) {
      const stored = await this.getStoredSmtp();
      const input = dto.smtp;
      const next = { ...stored };
      if (typeof input.host === 'string') next.host = input.host.trim().slice(0, 200);
      if (typeof input.port !== 'undefined') next.port = clampNumber(input.port, 1, 65535, 465);
      if (typeof input.secure === 'boolean') next.secure = input.secure;
      if (typeof input.user === 'string') next.user = input.user.trim().slice(0, 200);
      if (typeof input.fromEmail === 'string') next.fromEmail = input.fromEmail.trim().slice(0, 200);
      if (typeof input.fromName === 'string') next.fromName = input.fromName.trim().slice(0, 100);
      if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
      if (typeof input.pass === 'string' && input.pass.trim().length > 0) {
        next.passEnc = await this.encryptSecret(input.pass.trim());
      }
      await this.writeRaw('smtp', next as unknown as PlainObject);
    }
    return this.getAdminSettings();
  }

  isMaintenanceBlocked(config: PublicSiteConfig): boolean {
    return config.maintenanceMode;
  }

  resolveTheme(value: string | undefined): ThemeMode {
    if (value && isThemeMode(value)) return value;
    return DEFAULT_SITE_SETTINGS.defaultTheme;
  }
}
