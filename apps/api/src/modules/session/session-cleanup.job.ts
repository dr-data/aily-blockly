import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';

/**
 * Scheduled job that runs daily at 3 AM to clean up expired anonymous
 * sessions and all associated project data (files in S3, DB records).
 * Designed to be idempotent and error-tolerant per session.
 */
@Injectable()
export class SessionCleanupJob {
  private readonly logger = new Logger(SessionCleanupJob.name);

  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanupExpiredSessions() {
    this.logger.log('Starting expired session cleanup...');

    const now = new Date();

    const expiredSessions = await this.prisma.session.findMany({
      where: {
        type: 'ANONYMOUS',
        expiresAt: { lt: now },
      },
      select: { id: true, anonId: true },
    });

    this.logger.log(`Found ${expiredSessions.length} expired sessions`);

    let cleaned = 0;
    for (const session of expiredSessions) {
      try {
        // Find projects owned by this anonymous user
        const projects = await this.prisma.project.findMany({
          where: { userId: session.anonId },
          select: { id: true, storageKey: true },
        });

        for (const project of projects) {
          // Delete S3 files for the project
          const files = await this.s3.listFiles(project.storageKey);
          for (const file of files) {
            await this.s3.deleteFile(file.key);
          }
          // Delete project record (cascades to ProjectFile, CompilationJob, ProjectVersion)
          await this.prisma.project.delete({ where: { id: project.id } });
        }

        // Delete the session record
        await this.prisma.session.delete({ where: { id: session.id } });
        cleaned++;

        this.logger.log(
          `Cleaned up session ${session.anonId} with ${projects.length} projects`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to cleanup session ${session.id}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    this.logger.log(
      `Session cleanup complete: ${cleaned}/${expiredSessions.length} cleaned`,
    );
  }
}
