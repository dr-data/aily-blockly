import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

const SESSION_TTL_DAYS = 90;

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /**
   * Generate a URL-safe random identifier of the given byte length.
   * Default produces a 16-character base64url string.
   */
  private generateId(bytes = 12): string {
    return randomBytes(bytes).toString('base64url').slice(0, 16);
  }

  /**
   * Generate a short ID suitable for project sharing URLs.
   * Produces an 8-character base64url string.
   */
  generateShortId(): string {
    return randomBytes(6).toString('base64url').slice(0, 8);
  }

  /**
   * Create a new anonymous session.
   * Returns a signed JWT, the anonymous identifier, and the session expiry.
   */
  async createAnonymousSession(
    ip?: string,
    userAgent?: string,
  ): Promise<{ token: string; anonId: string; expiresAt: Date }> {
    const anonId = `anon_${this.generateId()}`;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + SESSION_TTL_DAYS);

    const session = await this.prisma.session.create({
      data: {
        anonId,
        type: 'ANONYMOUS',
        expiresAt,
        ipAddress: ip ?? null,
        userAgent: userAgent ?? null,
      },
    });

    const token = this.jwt.sign({
      sub: anonId,
      type: 'anonymous',
    });

    this.logger.log(`Anonymous session created: ${anonId}`);

    return { token, anonId: session.anonId, expiresAt: session.expiresAt };
  }

  /**
   * Claim an anonymous session for an authenticated user.
   * Updates the session record, transfers orphaned projects, and returns a
   * fresh JWT bound to the user identity.
   */
  async claimSession(
    anonId: string,
    userId: string,
    email?: string,
  ): Promise<{ token: string }> {
    // Update session to authenticated
    await this.prisma.session.update({
      where: { anonId },
      data: {
        userId,
        type: 'AUTHENTICATED',
        lastActiveAt: new Date(),
      },
    });

    // Transfer projects created under the anonymous identity
    await this.prisma.project.updateMany({
      where: { userId: anonId },
      data: { userId },
    });

    const token = this.jwt.sign({
      sub: userId,
      type: 'authenticated',
      email,
    });

    this.logger.log(`Session claimed: ${anonId} -> user ${userId}`);

    return { token };
  }

  /**
   * Refresh the last-active timestamp on a session.
   */
  async touchSession(anonId: string): Promise<void> {
    await this.prisma.session.update({
      where: { anonId },
      data: { lastActiveAt: new Date() },
    });
  }

  /**
   * Look up a session by its anonymous identifier.
   */
  async findByAnonId(anonId: string) {
    return this.prisma.session.findUnique({
      where: { anonId },
      include: { user: true },
    });
  }
}
