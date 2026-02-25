import { Controller, Post, Req, HttpCode, HttpStatus, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../../auth/public.decorator';
import { SessionService } from './session.service';

@ApiTags('session')
@Controller('session')
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an anonymous session and receive a JWT' })
  @ApiResponse({ status: 201, description: 'Session created successfully' })
  async createSession(@Req() req: Request) {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ??
      req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await this.sessionService.createAnonymousSession(
      ip,
      userAgent,
    );

    return {
      token: result.token,
      anonId: result.anonId,
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  @Post('claim')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Claim anonymous session for an authenticated user (stub)' })
  @ApiResponse({ status: 200, description: 'Session claimed successfully' })
  async claimSession(
    @Body() body: { anonId: string; userId: string; email?: string },
  ) {
    // This endpoint will be fully implemented when OAuth login is wired up.
    // For now it validates the contract and delegates to the service.
    const result = await this.sessionService.claimSession(
      body.anonId,
      body.userId,
      body.email,
    );

    return { token: result.token };
  }
}
