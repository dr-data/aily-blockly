import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';

@Injectable()
export class CompileService {
  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
    @InjectQueue('compile') private compileQueue: Queue,
  ) {}

  async createJob(data: {
    projectId: string;
    boardName: string;
    boardFqbn?: string;
  }) {
    const job = await this.prisma.compilationJob.create({
      data: {
        projectId: data.projectId,
        boardName: data.boardName,
        boardFqbn: data.boardFqbn,
        status: 'QUEUED',
      },
    });

    await this.compileQueue.add('compile', {
      jobId: job.id,
      projectId: data.projectId,
      boardName: data.boardName,
      boardFqbn: data.boardFqbn,
    });

    return job;
  }

  async getJob(jobId: string) {
    const job = await this.prisma.compilationJob.findUnique({
      where: { id: jobId },
    });
    if (!job) throw new NotFoundException(`Compilation job ${jobId} not found`);
    return job;
  }

  async getJobBinary(jobId: string) {
    const job = await this.getJob(jobId);
    if (job.status !== 'COMPLETED' || !job.outputKey) {
      throw new NotFoundException(`Binary not available for job ${jobId}`);
    }
    return {
      downloadUrl: await this.s3.getBinaryPresignedUrl(job.outputKey),
      fileName: `firmware-${job.boardName}.bin`,
    };
  }

  async updateJobStatus(
    jobId: string,
    status: string,
    extra?: { log?: string; error?: string; outputKey?: string },
  ) {
    const data: any = { status };
    if (status === 'STARTED') data.startedAt = new Date();
    if (status === 'COMPLETED' || status === 'FAILED') data.endedAt = new Date();
    if (extra?.log) data.log = extra.log;
    if (extra?.error) data.error = extra.error;
    if (extra?.outputKey) data.outputKey = extra.outputKey;

    return this.prisma.compilationJob.update({
      where: { id: jobId },
      data,
    });
  }
}
