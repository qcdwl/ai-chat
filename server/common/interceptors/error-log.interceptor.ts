import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, catchError, throwError } from 'rxjs';

import { LogsService } from '@server/modules/ai/logs.service';

@Injectable()
export class ErrorLogInterceptor implements NestInterceptor {
  constructor(private readonly logsService: LogsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ url?: string }>();
    return next.handle().pipe(
      catchError((error: unknown) => {
        const status = error instanceof HttpException ? error.getStatus() : 500;
        if (status >= 500) {
          const message = error instanceof Error ? error.message : String(error);
          const stack = error instanceof Error ? error.stack ?? '' : '';
          void this.logsService.logError('http', message, stack, req.url);
        }
        return throwError(() => error);
      }),
    );
  }
}
