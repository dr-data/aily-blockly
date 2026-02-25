import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CompileController } from './compile.controller';
import { CompileService } from './compile.service';
import {
  ArduinoCompileProcessor,
  Esp32CompileProcessor,
  MicrobitCompileProcessor,
} from './compile.processor';
import { CompileGateway } from './compile.gateway';
import {
  ArduinoCompileStrategy,
  Esp32CompileStrategy,
  MicrobitCompileStrategy,
  CompileStrategyFactory,
} from './strategies';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: 'compile-arduino' },
      { name: 'compile-esp32' },
      { name: 'compile-microbit' },
    ),
  ],
  controllers: [CompileController],
  providers: [
    CompileService,
    ArduinoCompileProcessor,
    Esp32CompileProcessor,
    MicrobitCompileProcessor,
    CompileGateway,
    ArduinoCompileStrategy,
    Esp32CompileStrategy,
    MicrobitCompileStrategy,
    CompileStrategyFactory,
  ],
  exports: [CompileService],
})
export class CompileModule {}
