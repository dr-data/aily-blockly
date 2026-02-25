import {
  Controller,
  Post,
  Body,
  Res,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { ChatService, ChatRequest } from './chat.service';

@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post()
  async chat(@Body() body: ChatRequest) {
    try {
      return await this.chatService.chat(body);
    } catch (error) {
      throw new HttpException(
        error.message || 'AI service error',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('stream')
  async chatStream(@Body() body: ChatRequest, @Res() res: Response) {
    try {
      const stream = await this.chatService.chatStream(body);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const reader = stream.getReader();

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          res.write(value);
        }
      } finally {
        reader.releaseLock();
      }

      res.end();
    } catch (error) {
      throw new HttpException(
        error.message || 'AI service error',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
