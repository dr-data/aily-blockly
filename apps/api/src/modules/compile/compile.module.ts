import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CompileController } from './compile.controller';
import { CompileService } from './compile.service';
import { CompileProcessor } from './compile.processor';
import { CompileGateway } from './compile.gateway';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'compile',
    }),
  ],
  controllers: [CompileController],
  providers: [CompileService, CompileProcessor, CompileGateway],
  exports: [CompileService],
})
export class CompileModule {}
