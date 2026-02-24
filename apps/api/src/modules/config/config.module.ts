import { Module } from '@nestjs/common';
import { ConfigApiController } from './config.controller';
import { ConfigApiService } from './config.service';

@Module({
  controllers: [ConfigApiController],
  providers: [ConfigApiService],
  exports: [ConfigApiService],
})
export class ConfigApiModule {}
