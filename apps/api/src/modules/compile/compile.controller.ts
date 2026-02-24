import { Controller, Get, Post, Param, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CompileService } from './compile.service';

@ApiTags('compile')
@Controller('compile')
export class CompileController {
  constructor(private readonly compileService: CompileService) {}

  @Post()
  @ApiOperation({ summary: 'Queue a compilation job' })
  createJob(
    @Body()
    body: {
      projectId: string;
      boardName: string;
      boardFqbn?: string;
    },
  ) {
    return this.compileService.createJob(body);
  }

  @Get(':jobId')
  @ApiOperation({ summary: 'Get compilation job status' })
  getJob(@Param('jobId') jobId: string) {
    return this.compileService.getJob(jobId);
  }

  @Get(':jobId/binary')
  @ApiOperation({ summary: 'Get compilation binary download URL' })
  getJobBinary(@Param('jobId') jobId: string) {
    return this.compileService.getJobBinary(jobId);
  }
}
