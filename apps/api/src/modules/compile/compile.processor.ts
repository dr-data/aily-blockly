import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CompileService } from './compile.service';
import { CompileGateway } from './compile.gateway';
import { S3Service } from '../../s3/s3.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CompileStrategyFactory } from './strategies';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { rmSync } from 'fs';

interface CompileJobData {
  jobId: string;
  projectId: string;
  boardName: string;
  boardFqbn?: string;
}

/**
 * Base compile processor with shared orchestration logic.
 * The actual compilation is delegated to the appropriate CompileStrategy
 * resolved by the CompileStrategyFactory.
 */
abstract class BaseCompileProcessor extends WorkerHost {
  protected abstract readonly logger: Logger;

  constructor(
    protected compileService: CompileService,
    protected compileGateway: CompileGateway,
    protected s3: S3Service,
    protected prisma: PrismaService,
    protected strategyFactory: CompileStrategyFactory,
  ) {
    super();
  }

  async process(job: Job<CompileJobData>) {
    const { jobId, projectId, boardName, boardFqbn } = job.data;
    const workDir = join(tmpdir(), `aily-compile-${jobId}`);
    const startTime = Date.now();

    try {
      await this.compileService.updateJobStatus(jobId, 'STARTED');

      // Create working directory
      mkdirSync(workDir, { recursive: true });

      // Sync project files from S3
      const files = await this.prisma.projectFile.findMany({
        where: { projectId },
      });

      for (const file of files) {
        const content = await this.s3.getFile(file.s3Key);
        const filePath = join(workDir, file.filePath);
        const dir = filePath.substring(0, filePath.lastIndexOf('/'));
        mkdirSync(dir, { recursive: true });
        writeFileSync(filePath, content);
      }

      await this.compileService.updateJobStatus(jobId, 'COMPILING');

      // Resolve the compile strategy for this board
      const strategy = this.strategyFactory.getStrategy(boardName);
      this.logger.log(
        `Using "${strategy.boardType}" strategy for board "${boardName}" (job ${jobId})`,
      );

      // Delegate compilation to the strategy
      const compileResult = await strategy.compile(
        workDir,
        files.map((f) => ({ filePath: f.filePath })),
        boardName,
        boardFqbn,
      );

      // Emit compile output via WebSocket
      if (compileResult.output) {
        this.compileGateway.emitProgress(jobId, {
          type: 'stdout',
          message: compileResult.output,
        });
      }

      if (!compileResult.success) {
        await this.compileService.updateJobStatus(jobId, 'FAILED', {
          log: compileResult.output,
          error: 'Compilation failed',
        });
        this.compileGateway.emitComplete(jobId, {
          success: false,
          error: 'Compilation failed',
          duration: Date.now() - startTime,
        });
        return;
      }

      // Upload binary to S3
      await this.compileService.updateJobStatus(jobId, 'UPLOADING');

      const binaryPath =
        compileResult.binaryPath ||
        strategy.findBinaryFile(join(workDir, 'output'));

      if (binaryPath) {
        const binary = readFileSync(binaryPath);
        const ext = binaryPath.substring(binaryPath.lastIndexOf('.'));
        const outputKey = this.s3.getBinaryKey(
          jobId,
          `firmware-${boardName}${ext}`,
        );
        await this.s3.uploadBinary(outputKey, binary);

        await this.compileService.updateJobStatus(jobId, 'COMPLETED', {
          log: compileResult.output,
          outputKey,
        });
        const binaryUrl = await this.s3.getBinaryPresignedUrl(outputKey);
        this.compileGateway.emitComplete(jobId, {
          success: true,
          binaryUrl,
          duration: Date.now() - startTime,
        });
      } else {
        await this.compileService.updateJobStatus(jobId, 'FAILED', {
          log: compileResult.output,
          error: 'No binary output found',
        });
        this.compileGateway.emitComplete(jobId, {
          success: false,
          error: 'No binary output found',
          duration: Date.now() - startTime,
        });
      }
    } catch (error) {
      this.logger.error(`Compilation failed for job ${jobId}`, error);
      const errorMsg =
        error instanceof Error ? error.message : 'Unknown error';
      await this.compileService.updateJobStatus(jobId, 'FAILED', {
        error: errorMsg,
      });
      this.compileGateway.emitComplete(jobId, {
        success: false,
        error: errorMsg,
        duration: Date.now() - startTime,
      });
    } finally {
      // Cleanup working directory
      try {
        rmSync(workDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

@Processor('compile-arduino')
export class ArduinoCompileProcessor extends BaseCompileProcessor {
  protected readonly logger = new Logger(ArduinoCompileProcessor.name);

  constructor(
    compileService: CompileService,
    compileGateway: CompileGateway,
    s3: S3Service,
    prisma: PrismaService,
    strategyFactory: CompileStrategyFactory,
  ) {
    super(compileService, compileGateway, s3, prisma, strategyFactory);
  }
}

@Processor('compile-esp32')
export class Esp32CompileProcessor extends BaseCompileProcessor {
  protected readonly logger = new Logger(Esp32CompileProcessor.name);

  constructor(
    compileService: CompileService,
    compileGateway: CompileGateway,
    s3: S3Service,
    prisma: PrismaService,
    strategyFactory: CompileStrategyFactory,
  ) {
    super(compileService, compileGateway, s3, prisma, strategyFactory);
  }
}

@Processor('compile-microbit')
export class MicrobitCompileProcessor extends BaseCompileProcessor {
  protected readonly logger = new Logger(MicrobitCompileProcessor.name);

  constructor(
    compileService: CompileService,
    compileGateway: CompileGateway,
    s3: S3Service,
    prisma: PrismaService,
    strategyFactory: CompileStrategyFactory,
  ) {
    super(compileService, compileGateway, s3, prisma, strategyFactory);
  }
}

/**
 * @deprecated Use ArduinoCompileProcessor, Esp32CompileProcessor, or MicrobitCompileProcessor.
 * Kept for backward compatibility during migration.
 */
export const CompileProcessor = ArduinoCompileProcessor;
