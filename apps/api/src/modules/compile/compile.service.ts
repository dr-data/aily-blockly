import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';
import { CompileStrategyFactory } from './strategies';

@Injectable()
export class CompileService {
  private readonly queueMap: Record<string, Queue>;

  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
    private strategyFactory: CompileStrategyFactory,
    @InjectQueue('compile-arduino') private arduinoQueue: Queue,
    @InjectQueue('compile-esp32') private esp32Queue: Queue,
    @InjectQueue('compile-microbit') private microbitQueue: Queue,
  ) {
    this.queueMap = {
      'compile-arduino': this.arduinoQueue,
      'compile-esp32': this.esp32Queue,
      'compile-microbit': this.microbitQueue,
    };
  }

  private async verifyProjectOwnership(projectId: string, userId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { userId: true },
    });
    if (!project) {
      throw new NotFoundException(`Project ${projectId} not found`);
    }
    if (project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
  }

  async createJob(
    userId: string,
    data: {
      projectId: string;
      boardName: string;
      boardFqbn?: string;
    },
  ) {
    await this.verifyProjectOwnership(data.projectId, userId);

    // Route to the appropriate board-specific queue
    const queueName = this.strategyFactory.getQueueName(data.boardName);

    const job = await this.prisma.compilationJob.create({
      data: {
        projectId: data.projectId,
        boardName: data.boardName,
        boardFqbn: data.boardFqbn,
        queueName,
        status: 'QUEUED',
      },
    });

    const queue = this.queueMap[queueName];
    await queue.add('compile', {
      jobId: job.id,
      projectId: data.projectId,
      boardName: data.boardName,
      boardFqbn: data.boardFqbn,
    });

    return job;
  }

  async getJob(jobId: string, userId: string) {
    const job = await this.prisma.compilationJob.findUnique({
      where: { id: jobId },
      include: { project: { select: { userId: true } } },
    });
    if (!job) throw new NotFoundException(`Compilation job ${jobId} not found`);
    if (job.project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    const { project, ...jobData } = job;
    return jobData;
  }

  async getJobBinary(jobId: string, userId: string) {
    const job = await this.getJob(jobId, userId);
    if (job.status !== 'COMPLETED' || !job.outputKey) {
      throw new NotFoundException(`Binary not available for job ${jobId}`);
    }

    // Determine file extension based on board type
    const ext = this.getBinaryExtension(job.boardName);
    return {
      downloadUrl: await this.s3.getBinaryPresignedUrl(job.outputKey),
      fileName: `firmware-${job.boardName}${ext}`,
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

  private getBinaryExtension(boardName: string): string {
    const lower = boardName.toLowerCase();
    if (lower.includes('microbit')) return '.hex';
    if (lower.includes('arduino') || lower.includes('uno') || lower.includes('mega') || lower.includes('nano') || lower.includes('leonardo')) return '.hex';
    return '.bin';
  }
}
