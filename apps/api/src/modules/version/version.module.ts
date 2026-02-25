import { Module } from '@nestjs/common';
import { VersionController } from './version.controller';
import { VersionService } from './version.service';
import { VersionCleanupJob } from './version-cleanup.job';

@Module({
  controllers: [VersionController],
  providers: [VersionService, VersionCleanupJob],
  exports: [VersionService],
})
export class VersionModule {}
