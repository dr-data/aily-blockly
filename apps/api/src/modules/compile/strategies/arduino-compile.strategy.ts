import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { CompileStrategy, CompileResult } from './compile-strategy.interface';

@Injectable()
export class ArduinoCompileStrategy implements CompileStrategy {
  private readonly logger = new Logger(ArduinoCompileStrategy.name);

  readonly boardType = 'arduino';

  readonly supportedBoards = [
    'arduino',
    'uno',
    'mega',
    'nano',
    'leonardo',
    'micro',
    'due',
    'mkr',
    'zero',
  ];

  getDefaultFqbn(boardName: string): string {
    const fqbnMap: Record<string, string> = {
      arduino: 'arduino:avr:uno',
      uno: 'arduino:avr:uno',
      mega: 'arduino:avr:mega',
      nano: 'arduino:avr:nano',
      leonardo: 'arduino:avr:leonardo',
      micro: 'arduino:avr:micro',
      due: 'arduino:sam:arduino_due_x_dbg',
      mkr: 'arduino:samd:mkrzero',
      zero: 'arduino:samd:arduino_zero_edbg',
    };
    return fqbnMap[boardName.toLowerCase()] || 'arduino:avr:uno';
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
    const binExtensions = ['.hex', '.bin', '.elf'];
    for (const file of files) {
      if (binExtensions.some((ext) => file.endsWith(ext))) {
        return join(outputDir, file);
      }
    }
    return null;
  }
}
