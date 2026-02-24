import { Injectable, OnDestroy } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../environments/environment';

export interface TerminalSession {
  sessionId: string;
  pid: number;
  cols: number;
  rows: number;
}

@Injectable({
  providedIn: 'root',
})
export class WsTerminalService implements OnDestroy {
  private socket: Socket | null = null;
  private outputSubjects = new Map<string, Subject<string>>();
  private closeSubjects = new Map<string, Subject<number>>();

  connect() {
    if (this.socket?.connected) return;

    this.socket = io(`${environment.wsBaseUrl}/ws/terminal`, {
      transports: ['websocket'],
    });

    this.socket.on('terminal:output', (data: { sessionId: string; data: string }) => {
      const sub = this.outputSubjects.get(data.sessionId);
      if (sub) sub.next(data.data);
    });

    this.socket.on('terminal:close', (data: { sessionId: string; exitCode: number }) => {
      const sub = this.closeSubjects.get(data.sessionId);
      if (sub) {
        sub.next(data.exitCode);
        sub.complete();
      }
      this.outputSubjects.get(data.sessionId)?.complete();
      this.outputSubjects.delete(data.sessionId);
      this.closeSubjects.delete(data.sessionId);
    });
  }

  async create(cols: number, rows: number, cwd?: string): Promise<TerminalSession> {
    this.connect();
    return new Promise((resolve) => {
      this.socket!.once('terminal:created', (session: TerminalSession) => {
        this.outputSubjects.set(session.sessionId, new Subject<string>());
        this.closeSubjects.set(session.sessionId, new Subject<number>());
        resolve(session);
      });
      this.socket!.emit('terminal:create', { cols, rows, cwd });
    });
  }

  write(sessionId: string, data: string) {
    this.socket?.emit('terminal:input', { sessionId, data });
  }

  resize(sessionId: string, cols: number, rows: number) {
    this.socket?.emit('terminal:resize', { sessionId, cols, rows });
  }

  close(sessionId: string) {
    this.socket?.emit('terminal:close', { sessionId });
  }

  onOutput(sessionId: string): Observable<string> {
    if (!this.outputSubjects.has(sessionId)) {
      this.outputSubjects.set(sessionId, new Subject<string>());
    }
    return this.outputSubjects.get(sessionId)!.asObservable();
  }

  onClose(sessionId: string): Observable<number> {
    if (!this.closeSubjects.has(sessionId)) {
      this.closeSubjects.set(sessionId, new Subject<number>());
    }
    return this.closeSubjects.get(sessionId)!.asObservable();
  }

  ngOnDestroy() {
    this.socket?.disconnect();
    this.outputSubjects.forEach((s) => s.complete());
    this.closeSubjects.forEach((s) => s.complete());
  }
}
