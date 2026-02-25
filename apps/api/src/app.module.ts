import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { S3Module } from './s3/s3.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { ProjectModule } from './modules/project/project.module';
import { FileModule } from './modules/file/file.module';
import { ConfigApiModule } from './modules/config/config.module';
import { CompileModule } from './modules/compile/compile.module';
import { TerminalModule } from './modules/terminal/terminal.module';
import { VersionModule } from './modules/version/version.module';
import { SessionModule } from './modules/session/session.module';
import { GalleryModule } from './modules/gallery/gallery.module';
import { ChatModule } from './modules/chat/chat.module';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.example'],
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{
      ttl: 60000,
      limit: 60,
    }]),
    BullModule.forRoot({
      connection: {
        host: process.env['REDIS_URL']
          ? new URL(process.env['REDIS_URL']).hostname
          : 'localhost',
        port: process.env['REDIS_URL']
          ? parseInt(new URL(process.env['REDIS_URL']).port || '6379')
          : 6379,
      },
    }),
    PrismaModule,
    S3Module,
    AuthModule,
    SessionModule,
    ProjectModule,
    FileModule,
    ConfigApiModule,
    CompileModule,
    TerminalModule,
    VersionModule,
    GalleryModule,
    ChatModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
