import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, Observable, Subject, firstValueFrom } from 'rxjs';
import { LogService } from './log.service';
import { WsCompileService, CompileOutput } from './ws-compile.service';
import { environment } from '../../environments/environment';

export interface CmdOutput {
  type: 'stdout' | 'stderr' | 'close' | 'error';
  data?: string;
  code?: number;
  signal?: string;
  error?: string;
  streamId: string;
}

export interface CmdOptions {
  command?: string;
  args?: string[];
  cwd?: string;
  env?: { [key: string]: string };
  streamId?: string;
}

interface QueuedTask {
  command: string;
  cwd?: string;
  resolve: (value: CmdOutput) => void;
  reject: (reason?: any) => void;
  subject: Subject<CmdOutput>;
}

@Injectable({
  providedIn: 'root'
})
export class CmdService {
  private subjects = new Map<string, Subject<CmdOutput>>();
  private taskQueue: QueuedTask[] = [];
  private isProcessingQueue = false;
  private apiBase = environment.apiBaseUrl;

  constructor(
    private logService: LogService,
    private http: HttpClient,
    private wsCompileService: WsCompileService
  ) { }

  /**
   * Execute a command and return an Observable that streams output.
   * Submits a compile/exec request via HTTP, then subscribes to
   * WebSocket output for real-time streaming.
   */
  spawn(command: string, args?: string[], options?: Partial<CmdOptions>): Observable<CmdOutput> {
    const streamId = `cmd_${Date.now()}_${Math.random()}`;
    const subject = new Subject<CmdOutput>();
    this.subjects.set(streamId, subject);

    const cmdOptions: CmdOptions = {
      command,
      args: args || [],
      ...options,
      streamId
    };

    // Submit the command execution request via HTTP
    firstValueFrom(
      this.http.post<{ success: boolean; jobId: string; error?: string }>(
        `${this.apiBase}/cmd/exec`,
        cmdOptions
      )
    ).then((result) => {
      if (!result.success) {
        subject.error(new Error(result.error || 'Command execution failed'));
        subject.complete();
        this.subjects.delete(streamId);
        return;
      }

      const jobId = result.jobId;

      // Subscribe to WebSocket output stream for this job
      this.wsCompileService.subscribe(jobId);

      const outputSub = this.wsCompileService.onOutput(jobId).subscribe({
        next: (output: CompileOutput) => {
          const cmdOutput: CmdOutput = {
            type: output.type === 'status' ? 'stdout' : output.type,
            data: output.data,
            streamId
          };
          subject.next(cmdOutput);
        },
        error: (err) => {
          subject.error(err);
          this.subjects.delete(streamId);
        }
      });

      this.wsCompileService.onComplete(jobId).subscribe({
        next: (complete) => {
          const closeOutput: CmdOutput = {
            type: complete.success ? 'close' : 'error',
            data: complete.error || '',
            code: complete.success ? 0 : 1,
            streamId
          };
          subject.next(closeOutput);
          subject.complete();
          this.subjects.delete(streamId);
          outputSub.unsubscribe();
        },
        error: (err) => {
          subject.error(err);
          this.subjects.delete(streamId);
          outputSub.unsubscribe();
        }
      });
    }).catch((error) => {
      subject.error(error);
      this.subjects.delete(streamId);
    });

    return subject.asObservable();
  }

  /**
   * Quick command execution with optional queue support.
   */
  run(command: string, cwd?: string, useQueue: boolean = true): Observable<CmdOutput> {
    if (!useQueue) {
      return this.executeCommand(command, cwd);
    }

    return new Observable<CmdOutput>((observer) => {
      const subject = new Subject<CmdOutput>();
      const task: QueuedTask = {
        command,
        cwd,
        resolve: (value: CmdOutput) => {
          observer.next(value);
          if (value.type === 'close' || value.type === 'error') {
            observer.complete();
          }
        },
        reject: (reason: any) => {
          observer.error(reason);
        },
        subject
      };

      this.taskQueue.push(task);
      this.processQueue();
    });
  }

  private executeCommand(command: string, cwd?: string): Observable<CmdOutput> {
    this.logService.update({
      title: '执行命令',
      detail: command,
      state: 'info'
    });
    const parts = parseCommand(command);
    const cmd = parts[0];
    const args = parts.slice(1);
    return this.spawn(cmd, args, { cwd });
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessingQueue || this.taskQueue.length === 0) {
      return;
    }

    this.isProcessingQueue = true;

    try {
      while (this.taskQueue.length > 0) {
        const task = this.taskQueue.shift()!;

        try {
          const observable = this.executeCommand(task.command, task.cwd);

          await new Promise<void>((resolve, reject) => {
            observable.subscribe({
              next: (output) => {
                task.resolve(output);
              },
              error: (error) => {
                task.reject(error);
                reject(error);
              },
              complete: () => {
                resolve();
              }
            });
          });

        } catch (error) {
          console.error(`Error processing queued command: ${task.command}`, error);
          task.reject(error);
        }
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  /**
   * Execute a command asynchronously and wait for completion.
   */
  async runAsync(command: string, cwd?: string, useQueue: boolean = true): Promise<CmdOutput> {
    return lastValueFrom(this.run(command, cwd, useQueue))
  }

  /**
   * Kill a running command by stream ID via HTTP API.
   */
  async kill(streamId: string): Promise<boolean> {
    const subject = this.subjects.get(streamId);
    if (subject) {
      try {
        const result = await firstValueFrom(
          this.http.post<{ success: boolean }>(`${this.apiBase}/cmd/kill`, { streamId })
        );
        if (result.success) {
          subject.complete();
          this.subjects.delete(streamId);
        }
        return result.success;
      } catch {
        return false;
      }
    }
    return false;
  }

  /**
   * Kill a process by name via HTTP API.
   */
  async killByName(processName: string): Promise<boolean> {
    try {
      const result = await firstValueFrom(
        this.http.post<{ success: boolean }>(`${this.apiBase}/cmd/kill-by-name`, { processName })
      );
      return result.success;
    } catch {
      return false;
    }
  }

  clearQueue(): void {
    this.taskQueue.forEach(task => {
      task.reject(new Error('Queue cleared'));
    });
    this.taskQueue = [];
  }

  getQueueLength(): number {
    return this.taskQueue.length;
  }

  isProcessing(): boolean {
    return this.isProcessingQueue;
  }

  /**
   * Send input to a running process via HTTP API.
   */
  async sendInput(streamId: string, input: string): Promise<boolean> {
    try {
      const result = await firstValueFrom(
        this.http.post<{ success: boolean }>(`${this.apiBase}/cmd/input`, { streamId, input })
      );
      return result.success;
    } catch {
      return false;
    }
  }
}


function parseCommand(command: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';

  for (let i = 0; i < command.length; i++) {
    const char = command[i];

    if ((char === '"' || char === "'") && !inQuotes) {
      inQuotes = true;
      quoteChar = char;
      current += char;
    } else if (char === quoteChar && inQuotes) {
      inQuotes = false;
      quoteChar = '';
      current += char;
    } else if (char === ' ' && !inQuotes) {
      if (current.length > 0) {
        result.push(current);
        current = '';
      }
    } else {
      current += char;
    }
  }

  if (current.length > 0) {
    result.push(current);
  }
  return result;
}
