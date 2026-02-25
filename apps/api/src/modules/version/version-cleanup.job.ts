import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';

/**
 * Scheduled job that runs daily at 4 AM to prune old auto-save
 * project versions (older than 30 days). Manual and pre-compile
 * versions are retained indefinitely.
 */
@Injectable()
export class VersionCleanupJob {
  private readonly logger = new Logger(VersionCleanupJob.name);

  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async cleanupOldVersions() {
    this.logger.log('Starting version cleanup...');

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const oldVersions = await this.prisma.projectVersion.findMany({
      where: {
        trigger: 'AUTO_SAVE',
        createdAt: { lt: thirtyDaysAgo },
      },
      select: { id: true, snapshotKey: true },
    });

    this.logger.log(
      `Found ${oldVersions.length} old auto-save versions to clean up`,
    );

    let cleaned = 0;
    for (const version of oldVersions) {
      try {
        // Delete S3 snapshot if it exists
        if (version.snapshotKey) {
          await this.s3.deleteFile(version.snapshotKey);
        }
        // Delete DB record
        await this.prisma.projectVersion.delete({
          where: { id: version.id },
        });
        cleaned++;
      } catch (error) {
        this.logger.error(
          `Failed to cleanup version ${version.id}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    this.logger.log(
      `Version cleanup complete: ${cleaned}/${oldVersions.length} cleaned`,
    );
  }
}
