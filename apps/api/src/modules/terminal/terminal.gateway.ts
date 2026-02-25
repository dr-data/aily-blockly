import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import * as pty from 'node-pty';

interface PtySession {
  pty: pty.IPty;
  clientId: string;
}

@WebSocketGateway({
  namespace: '/ws/terminal',
  cors: {
    origin: process.env['CORS_ORIGINS']?.split(',') || ['http://localhost:4200'],
    credentials: true,
  },
})
export class TerminalGateway implements OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(TerminalGateway.name);
  private sessions = new Map<string, PtySession>();

  handleDisconnect(client: Socket) {
    // Clean up all sessions for this client
    for (const [sessionId, session] of this.sessions) {
      if (session.clientId === client.id) {
        session.pty.kill();
        this.sessions.delete(sessionId);
        this.logger.log(`Cleaned up terminal session ${sessionId}`);
      }
    }
  }

  @SubscribeMessage('terminal:create')
  handleCreate(
    @MessageBody() data: { cols: number; rows: number; cwd?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const sessionId = `term_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const shell = process.platform === 'win32' ? 'powershell.exe' : 'bash';

    const ptyProcess = pty.spawn(shell, [], {
      name: 'xterm-256color',
      cols: data.cols || 80,
      rows: data.rows || 24,
      cwd: data.cwd || process.env['HOME'] || '/',
      env: process.env as Record<string, string>,
    });

    this.sessions.set(sessionId, {
      pty: ptyProcess,
      clientId: client.id,
    });

    ptyProcess.onData((output) => {
      client.emit('terminal:output', { sessionId, data: output });
    });

    ptyProcess.onExit(({ exitCode }) => {
      client.emit('terminal:close', { sessionId, exitCode });
      this.sessions.delete(sessionId);
    });

    client.emit('terminal:created', {
      sessionId,
      pid: ptyProcess.pid,
      cols: data.cols,
      rows: data.rows,
    });

    this.logger.log(`Created terminal session ${sessionId} (PID: ${ptyProcess.pid})`);
  }

  @SubscribeMessage('terminal:input')
  handleInput(
    @MessageBody() data: { sessionId: string; data: string },
    @ConnectedSocket() client: Socket,
  ) {
    const session = this.sessions.get(data.sessionId);
    if (session && session.clientId === client.id) {
      session.pty.write(data.data);
    }
  }

  @SubscribeMessage('terminal:resize')
  handleResize(
    @MessageBody() data: { sessionId: string; cols: number; rows: number },
    @ConnectedSocket() client: Socket,
  ) {
    const session = this.sessions.get(data.sessionId);
    if (session && session.clientId === client.id) {
      session.pty.resize(data.cols, data.rows);
    }
  }

  @SubscribeMessage('terminal:close')
  handleClose(
    @MessageBody() data: { sessionId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const session = this.sessions.get(data.sessionId);
    if (session && session.clientId === client.id) {
      session.pty.kill();
      this.sessions.delete(data.sessionId);
      this.logger.log(`Closed terminal session ${data.sessionId}`);
    }
  }
}
