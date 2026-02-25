import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { CompileStrategy, CompileResult } from './compile-strategy.interface';

@Injectable()
export class Esp32CompileStrategy implements CompileStrategy {
  private readonly logger = new Logger(Esp32CompileStrategy.name);

  readonly boardType = 'esp32';

  readonly supportedBoards = [
    'esp32',
    'esp32s2',
    'esp32s3',
    'esp32c3',
    'esp32c6',
    'esp32h2',
  ];

  getDefaultFqbn(boardName: string): string {
    const fqbnMap: Record<string, string> = {
      esp32: 'esp32:esp32:esp32',
      esp32s2: 'esp32:esp32:esp32s2',
      esp32s3: 'esp32:esp32:esp32s3',
      esp32c3: 'esp32:esp32:esp32c3',
      esp32c6: 'esp32:esp32:esp32c6',
      esp32h2: 'esp32:esp32:esp32h2',
    };
    return fqbnMap[boardName.toLowerCase()] || 'esp32:esp32:esp32';
  }

  async compile(
    workDir: string,
    files: Array<{ filePath: string }>,
    boardName: string,
    boardFqbn?: string,
  ): Promise<CompileResult> {
    const fqbn = boardFqbn || this.getDefaultFqbn(boardName);

    const inoFile = files.find((f) => f.filePath.endsWith('.ino'));
    if (!inoFile) {
      return { success: false, output: 'No .ino file found in project' };
    }

    const sketchPath = join(workDir, inoFile.filePath);
    const sketchDir = sketchPath.substring(0, sketchPath.lastIndexOf('/'));
    const outputDir = join(workDir, 'output');

    return new Promise<CompileResult>((resolve) => {
      const logs: string[] = [];
      const proc = spawn('arduino-cli', [
        'compile',
        '--fqbn', fqbn,
        '--output-dir', outputDir,
        sketchDir,
      ]);

      proc.stdout.on('data', (data) => logs.push(data.toString()));
      proc.stderr.on('data', (data) => logs.push(data.toString()));

      proc.on('close', (code) => {
        const output = logs.join('');
        if (code === 0) {
          const binaryPath = this.findBinaryFile(outputDir);
          resolve({ success: true, output, binaryPath: binaryPath || undefined });
        } else {
          resolve({ success: false, output });
        }
      });

      proc.on('error', (err) => {
        resolve({ success: false, output: `Process error: ${err.message}` });
      });
    });
  }

  findBinaryFile(outputDir: string): string | null {
    if (!existsSync(outputDir)) return null;
    const files = readdirSync(outputDir);
    // ESP32 produces .bin files (bootloader, partitions, firmware)
    // Prefer the main firmware .bin (usually the largest or named after sketch)
    const binExtensions = ['.bin', '.elf'];
    for (const file of files) {
      if (binExtensions.some((ext) => file.endsWith(ext))) {
        return join(outputDir, file);
      }
    }
    return null;
  }
}
