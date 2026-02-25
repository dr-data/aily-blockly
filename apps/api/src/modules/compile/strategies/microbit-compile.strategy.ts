import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { CompileStrategy, CompileResult } from './compile-strategy.interface';

/**
 * Compilation strategy for BBC micro:bit boards.
 *
 * Currently uses a MakeCode CLI placeholder. In production this will
 * invoke the MakeCode offline compiler or a MicroPython cross-compiler
 * to produce a .hex file that can be flashed via USB mass-storage.
 */
@Injectable()
export class MicrobitCompileStrategy implements CompileStrategy {
  private readonly logger = new Logger(MicrobitCompileStrategy.name);

  readonly boardType = 'microbit';

  readonly supportedBoards = ['microbit', 'microbit_v2'];

  getDefaultFqbn(boardName: string): string {
    // micro:bit does not use Arduino FQBNs; return a logical identifier
    const fqbnMap: Record<string, string> = {
      microbit: 'microbit:nrf51822',
      microbit_v2: 'microbit:nrf52833',
    };
    return fqbnMap[boardName.toLowerCase()] || 'microbit:nrf51822';
  }

  async compile(
    workDir: string,
    files: Array<{ filePath: string }>,
    boardName: string,
    boardFqbn?: string,
  ): Promise<CompileResult> {
    // Determine whether this is a MakeCode (TypeScript/Blocks) or MicroPython project
    const tsFile = files.find(
      (f) => f.filePath.endsWith('.ts') || f.filePath.endsWith('.blocks'),
    );
    const pyFile = files.find((f) => f.filePath.endsWith('.py'));

    if (tsFile) {
      return this.compileMakeCode(workDir, boardName);
    }

    if (pyFile) {
      return this.compileMicroPython(workDir, pyFile.filePath);
    }

    return {
      success: false,
      output:
        'No supported source file found for micro:bit. Expected .ts, .blocks, or .py file.',
    };
  }

  /**
   * Compile a MakeCode TypeScript / Blocks project.
   * Placeholder: invokes `makecode-cli` which must be installed on the worker.
   */
  private compileMakeCode(
    workDir: string,
    boardName: string,
  ): Promise<CompileResult> {
    const outputDir = join(workDir, 'output');
    const target = boardName === 'microbit_v2' ? 'microbit-v2' : 'microbit';

    return new Promise<CompileResult>((resolve) => {
      const logs: string[] = [];
      const proc = spawn('makecode', [
        'compile',
        '--target', target,
        '--output', outputDir,
        workDir,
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
        resolve({
          success: false,
          output: `MakeCode CLI not available: ${err.message}. Ensure makecode-cli is installed on this worker.`,
        });
      });
    });
  }

  /**
   * Compile a MicroPython project.
   * Placeholder: uses `python -m py_compile` for syntax validation,
   * then bundles into a micro:bit hex using `uflash` or similar tool.
   */
  private compileMicroPython(
    workDir: string,
    mainFile: string,
  ): Promise<CompileResult> {
    const outputDir = join(workDir, 'output');
    const sourcePath = join(workDir, mainFile);

    return new Promise<CompileResult>((resolve) => {
      const logs: string[] = [];
      // Use uflash to convert .py to .hex for micro:bit
      const proc = spawn('uflash', [sourcePath, outputDir]);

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
        resolve({
          success: false,
          output: `MicroPython toolchain not available: ${err.message}. Ensure uflash is installed on this worker.`,
        });
      });
    });
  }

  findBinaryFile(outputDir: string): string | null {
    if (!existsSync(outputDir)) return null;
    const files = readdirSync(outputDir);
    // micro:bit uses .hex files
    for (const file of files) {
      if (file.endsWith('.hex')) {
        return join(outputDir, file);
      }
    }
    return null;
  }
}
