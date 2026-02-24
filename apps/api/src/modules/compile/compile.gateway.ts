import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/ws/compile',
  cors: {
    origin: '*',
  },
})
export class CompileGateway {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(CompileGateway.name);

  @SubscribeMessage('compile:subscribe')
  handleSubscribe(
    @MessageBody() data: { jobId: string },
    @ConnectedSocket() client: Socket,
  ) {
    client.join(`compile:${data.jobId}`);
    this.logger.log(`Client ${client.id} subscribed to job ${data.jobId}`);
  }

  emitProgress(jobId: string, data: { type: string; message: string }) {
    this.server.to(`compile:${jobId}`).emit('compile:output', {
      jobId,
      ...data,
      timestamp: new Date().toISOString(),
    });
  }

  emitComplete(
    jobId: string,
    data: { success: boolean; binaryUrl?: string; error?: string; duration: number },
  ) {
    this.server.to(`compile:${jobId}`).emit('compile:complete', {
      jobId,
      ...data,
    });
  }
}
