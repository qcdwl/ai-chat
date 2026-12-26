import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

import { SettingsService } from '@server/modules/settings/settings.service';
import type { ConnectionTestResult, EmailCodePurpose } from '@shared/api.interface';

interface SmtpRuntimeConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly settingsService: SettingsService) {}

  private async getRuntimeConfig(): Promise<SmtpRuntimeConfig> {
    const cfg = await this.settingsService.getSmtpConfig();
    if (!cfg.configured) {
      throw new BadRequestException('邮件服务尚未配置，请联系管理员在后台完成 SMTP 设置');
    }
    return {
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      user: cfg.user,
      pass: cfg.pass,
      fromEmail: cfg.fromEmail,
      fromName: cfg.fromName,
    };
  }

  private createTransport(cfg: SmtpRuntimeConfig): Transporter {
    return nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.user, pass: cfg.pass },
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }

  async sendMail(to: string, subject: string, html: string, text: string): Promise<void> {
    const cfg = await this.getRuntimeConfig();
    const transporter = this.createTransport(cfg);
    try {
      await transporter.sendMail({
        from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
        to,
        subject,
        html,
        text,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`发送邮件失败: ${message}`);
      throw new BadRequestException('邮件发送失败，请检查 SMTP 配置或稍后重试');
    } finally {
      transporter.close();
    }
  }

  async sendVerificationCode(to: string, code: string, purpose: EmailCodePurpose): Promise<void> {
    const site = await this.settingsService.getSiteSettings();
    const actionText = purpose === 'register' ? '注册账号' : '重置密码';
    const subject = `【${site.siteName}】${actionText}验证码`;
    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;color:#1f2329;">
        <h2 style="margin:0 0 12px;">${site.siteName}</h2>
        <p>您正在${actionText}，本次验证码为：</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:16px 0;">${code}</p>
        <p>验证码 10 分钟内有效，请勿泄露给他人。如非本人操作，请忽略本邮件。</p>
      </div>
    `;
    const text = `您正在${actionText}，验证码：${code}，10 分钟内有效。`;
    await this.sendMail(to, subject, html, text);
  }

  async sendTestEmail(to: string): Promise<ConnectionTestResult> {
    const cfg = await this.getRuntimeConfig();
    const transporter = this.createTransport(cfg);
    try {
      await transporter.verify();
      await transporter.sendMail({
        from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
        to,
        subject: 'SMTP 配置测试邮件',
        html: '<p>这是一封来自 AI问答 管理后台的 SMTP 配置测试邮件，收到即表示配置可用。</p>',
        text: '这是一封来自 AI问答 管理后台的 SMTP 配置测试邮件，收到即表示配置可用。',
      });
      return { ok: true, message: '测试邮件已发送，请查收' };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`SMTP 测试失败: ${message}`);
      return { ok: false, message: `SMTP 连接或发送失败：${message.slice(0, 200)}` };
    } finally {
      transporter.close();
    }
  }
}
