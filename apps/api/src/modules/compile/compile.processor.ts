import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CompileService } from './compile.service';
import { S3Service } from '../../s3/s3.service';
import { PrismaService } from '../../prisma/prisma.service';
import { execSync, spawn } from 'child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

interface CompileJobData {
  jobId: string;
  projectId: string;
  boardName: string;
  boardFqbn?: string;
}

@Processor('compile')
export class CompileProcessor extends WorkerHost {
  private readonly logger = new Logger(CompileProcessor.name);

  constructor(
    private compileService: CompileService,
    private s3: S3Service,
    private prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<CompileJobData>) {
    const { jobId, projectId, boardName, boardFqbn } = job.data;
    const workDir = join(tmpdir(), `aily-compile-${jobId}`);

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

      // Determine FQBN
      const fqbn = boardFqbn || this.getDefaultFqbn(boardName);

      // Find .ino file
      const inoFile = files.find((f) => f.filePath.endsWith('.ino'));
      if (!inoFile) {
        throw new Error('No .ino file found in project');
      }
      const sketchPath = join(workDir, inoFile.filePath);
      const sketchDir = sketchPath.substring(0, sketchPath.lastIndexOf('/'));

      // Run arduino-cli compile
      const logs: string[] = [];
      const compileResult = await new Promise<{ success: boolean; output: string }>(
        (resolve) => {
          const proc = spawn('arduino-cli', [
            'compile',
            '--fqbn', fqbn,
            '--output-dir', join(workDir, 'output'),
            sketchDir,
          ]);

          proc.stdout.on('data', (data) => {
            const line = data.toString();
            logs.push(line);
            // TODO: Emit via Redis pub/sub for WebSocket streaming
          });

          proc.stderr.on('data', (data) => {
            const line = data.toString();
            logs.push(line);
          });

          proc.on('close', (code) => {
            resolve({
              success: code === 0,
              output: logs.join(''),
            });
          });

          proc.on('error', (err) => {
            resolve({
              success: false,
              output: `Process error: ${err.message}`,
            });
          });
        },
      );

      if (!compileResult.success) {
        await this.compileService.updateJobStatus(jobId, 'FAILED', {
          log: compileResult.output,
          error: 'Compilation failed',
        });
        return;
      }

      // Upload binary to S3
      await this.compileService.updateJobStatus(jobId, 'UPLOADING');
      const outputDir = join(workDir, 'output');
      const binFile = this.findBinaryFile(outputDir);

      if (binFile) {
        const binary = readFileSync(binFile);
        const outputKey = this.s3.getBinaryKey(jobId, `firmware-${boardName}.bin`);
        await this.s3.uploadBinary(outputKey, binary);

        await this.compileService.updateJobStatus(jobId, 'COMPLETED', {
          log: compileResult.output,
          outputKey,
        });
      } else {
        await this.compileService.updateJobStatus(jobId, 'FAILED', {
          log: compileResult.output,
          error: 'No binary output found',
        });
      }
    } catch (error) {
      this.logger.error(`Compilation failed for job ${jobId}`, error);
      await this.compileService.updateJobStatus(jobId, 'FAILED', {
        error: error instanceof Error ? error.message : 'Unknown error',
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

  private getDefaultFqbn(boardName: string): string {
    const fqbnMap: Record<string, string> = {
      esp32: 'esp32:esp32:esp32',
      esp32s3: 'esp32:esp32:esp32s3',
      esp32c3: 'esp32:esp32:esp32c3',
      stm32: 'STMicroelectronics:stm32:GenF4',
      nrf52832: 'sandeepmistry:nRF5:Generic_nRF52832',
      nrf52840: 'sandeepmistry:nRF5:Generic_nRF52840',
    };
    return fqbnMap[boardName.toLowerCase()] || boardName;
  }

  private findBinaryFile(dir: string): string | null {
    if (!existsSync(dir)) return null;
    const { readdirSync } = require('fs');
    const files = readdirSync(dir) as string[];
    const binExtensions = ['.bin', '.hex', '.elf'];
    for (const file of files) {
      if (binExtensions.some((ext) => file.endsWith(ext))) {
        return join(dir, file);
      }
    }
    return null;
  }
}
