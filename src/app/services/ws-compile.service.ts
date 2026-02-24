import { Injectable, OnDestroy } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../environments/environment';

export interface CompileOutput {
  jobId: string;
  type: 'stdout' | 'stderr' | 'status';
  data: string;
  timestamp: string;
}

export interface CompileComplete {
  jobId: string;
  success: boolean;
  binaryUrl?: string;
  error?: string;
  duration: number;
}

@Injectable({
  providedIn: 'root',
})
export class WsCompileService implements OnDestroy {
  private socket: Socket | null = null;
  private outputSubjects = new Map<string, Subject<CompileOutput>>();
  private completeSubjects = new Map<string, Subject<CompileComplete>>();

  connect() {
    if (this.socket?.connected) return;

    this.socket = io(`${environment.wsBaseUrl}/ws/compile`, {
      transports: ['websocket'],
    });

    this.socket.on('compile:output', (data: CompileOutput) => {
      const sub = this.outputSubjects.get(data.jobId);
      if (sub) sub.next(data);
    });

    this.socket.on('compile:complete', (data: CompileComplete) => {
      const sub = this.completeSubjects.get(data.jobId);
      if (sub) {
        sub.next(data);
        sub.complete();
      }
      this.outputSubjects.get(data.jobId)?.complete();
      this.outputSubjects.delete(data.jobId);
      this.completeSubjects.delete(data.jobId);
    });
  }

  subscribe(jobId: string) {
    this.connect();
    this.outputSubjects.set(jobId, new Subject<CompileOutput>());
    this.completeSubjects.set(jobId, new Subject<CompileComplete>());
    this.socket!.emit('compile:subscribe', { jobId });
  }

  onOutput(jobId: string): Observable<CompileOutput> {
    if (!this.outputSubjects.has(jobId)) {
      this.outputSubjects.set(jobId, new Subject<CompileOutput>());
    }
    return this.outputSubjects.get(jobId)!.asObservable();
  }

  onComplete(jobId: string): Observable<CompileComplete> {
    if (!this.completeSubjects.has(jobId)) {
      this.completeSubjects.set(jobId, new Subject<CompileComplete>());
    }
    return this.completeSubjects.get(jobId)!.asObservable();
  }

  ngOnDestroy() {
    this.socket?.disconnect();
    this.outputSubjects.forEach((s) => s.complete());
    this.completeSubjects.forEach((s) => s.complete());
  }
}
