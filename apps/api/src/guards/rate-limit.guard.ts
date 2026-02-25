import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';

export const RATE_LIMIT_KEY = 'rate-limit';

export interface RateLimitOptions {
  type: 'compile' | 'project' | 'storage';
  limit?: number;
}

/**
 * Decorator to apply per-user rate limiting on specific endpoints.
 * Works alongside the global ThrottlerGuard (60 req/min) to enforce
 * resource-specific quotas per authenticated user.
 */
export const RateLimit = (options: RateLimitOptions) => {
  return (target: any, key: string, descriptor: PropertyDescriptor) => {
    Reflect.defineMetadata(RATE_LIMIT_KEY, options, descriptor.value);
    return descriptor;
  };
};

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly LIMITS = {
    compile: { perHour: 30 },
    project: { max: 20 },
    storage: { maxBytes: 50 * 1024 * 1024 }, // 50 MB
  };

  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.get<RateLimitOptions>(
      RATE_LIMIT_KEY,
      context.getHandler(),
    );
    if (!options) return true;

    const request = context.switchToHttp().getRequest();
    const userId = request.user?.userId;
    if (!userId) return true;

    let quota = await this.prisma.usageQuota.findUnique({
      where: { userId },
    });
    if (!quota) {
      quota = await this.prisma.usageQuota.create({
        data: {
          userId,
          compilesUsed: 0,
          projectCount: 0,
          storageUsedBytes: BigInt(0),
        },
      });
    }

    switch (options.type) {
      case 'compile': {
        const resetAt = new Date(quota.compilesResetAt);
        const now = new Date();
        if (now.getTime() - resetAt.getTime() > 3600000) {
          await this.prisma.usageQuota.update({
            where: { userId },
            data: { compilesUsed: 0, compilesResetAt: now },
          });
          return true;
        }
        const limit = options.limit ?? this.LIMITS.compile.perHour;
        if (quota.compilesUsed >= limit) {
          throw new HttpException(
            `Compile rate limit exceeded (${limit}/hour)`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        await this.prisma.usageQuota.update({
          where: { userId },
          data: { compilesUsed: { increment: 1 } },
        });
        return true;
      }

      case 'project': {
        const limit = options.limit ?? this.LIMITS.project.max;
        if (quota.projectCount >= limit) {
          throw new HttpException(
            `Project limit exceeded (${limit} projects)`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        return true;
      }

      case 'storage': {
        const limit = options.limit ?? this.LIMITS.storage.maxBytes;
        if (Number(quota.storageUsedBytes) >= limit) {
          throw new HttpException(
            `Storage limit exceeded (${Math.round(limit / 1024 / 1024)}MB)`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        return true;
      }
    }

    return true;
  }
}
