import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import type { Request } from 'express';

import type { appUser } from '@server/database/schema';
import { AuthService } from './auth.service';

export type AuthedUser = typeof appUser.$inferSelect;

export interface AppAuthedRequest extends Request {
  appUser?: AuthedUser;
}

function extractToken(req: Request): string | null {
  const credential = req.headers['x-app-auth-token'];
  if (typeof credential !== 'string') return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(credential);
  return match ? match[1] : null;
}

@Injectable()
export class AppAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AppAuthedRequest>();
    const token = extractToken(req);
    if (!token) throw new UnauthorizedException('请先登录');
    const user = await this.authService.getUserByToken(token);
    if (!user) throw new UnauthorizedException('登录已失效，请重新登录');
    req.appUser = user;
    return true;
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AppAuthedRequest>();
    const token = extractToken(req);
    if (!token) throw new UnauthorizedException('请先登录');
    const user = await this.authService.getUserByToken(token);
    if (!user) throw new UnauthorizedException('登录已失效，请重新登录');
    if (user.role !== 'admin') throw new ForbiddenException('需要管理员权限');
    req.appUser = user;
    return true;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthedUser => {
    const req = context.switchToHttp().getRequest<AppAuthedRequest>();
    return req.appUser as AuthedUser;
  },
);
