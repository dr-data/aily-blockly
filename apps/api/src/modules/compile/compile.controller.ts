import { Controller, Get, Post, Param, Body, Request, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CompileService } from './compile.service';
import { RateLimitGuard, RateLimit } from '../../guards/rate-limit.guard';

@ApiTags('compile')
@Controller('compile')
export class CompileController {
  constructor(private readonly compileService: CompileService) {}

  @Post()
  @ApiOperation({ summary: 'Queue a compilation job' })
  @UseGuards(RateLimitGuard)
  @RateLimit({ type: 'compile' })
  createJob(
    @Request() req: any,
    @Body()
    body: {
      projectId: string;
      boardName: string;
      boardFqbn?: string;
    },
  ) {
    return this.compileService.createJob(req.user.userId, body);
  }

  @Get(':jobId')
  @ApiOperation({ summary: 'Get compilation job status' })
  getJob(@Param('jobId') jobId: string, @Request() req: any) {
    return this.compileService.getJob(jobId, req.user.userId);
  }

  @Get(':jobId/binary')
  @ApiOperation({ summary: 'Get compilation binary download URL' })
  getJobBinary(@Param('jobId') jobId: string, @Request() req: any) {
    return this.compileService.getJobBinary(jobId, req.user.userId);
  }
}
