import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { SessionService } from './session.service';
import { SessionController } from './session.controller';
import { SessionCleanupJob } from './session-cleanup.job';

@Module({
  imports: [AuthModule],
  controllers: [SessionController],
  providers: [SessionService, SessionCleanupJob],
  exports: [SessionService],
})
export class SessionModule {}
