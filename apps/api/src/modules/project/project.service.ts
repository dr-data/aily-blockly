import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Prisma, ProjectVisibility } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';
import { v4 as uuidv4 } from 'uuid';
import { randomBytes } from 'crypto';

@Injectable()
export class ProjectService {
  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
  ) {}

  async findAll(userId: string) {
    return this.prisma.project.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findOne(id: string, userId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: { files: true },
    });
    if (!project) throw new NotFoundException(`Project ${id} not found`);
    if (project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return project;
  }

  async create(
    userId: string,
    data: {
      name: string;
      nickname?: string;
      boardName: string;
      devMode?: string;
      framework?: string;
      packageJson?: Record<string, unknown>;
    },
  ) {
    const storageKey = `projects/${uuidv4()}`;
    return this.prisma.project.create({
      data: {
        ...data,
        userId,
        packageJson: data.packageJson as Prisma.InputJsonValue ?? undefined,
        storageKey,
      },
    });
  }

  async update(
    id: string,
    userId: string,
    data: {
      name?: string;
      nickname?: string;
      boardName?: string;
      devMode?: string;
      framework?: string;
      packageJson?: Record<string, unknown>;
    },
  ) {
    await this.findOne(id, userId); // throws if not found or not owned
    return this.prisma.project.update({
      where: { id },
      data: {
        ...data,
        packageJson: data.packageJson as Prisma.InputJsonValue ?? undefined,
      },
    });
  }

  async remove(id: string, userId: string) {
    const project = await this.findOne(id, userId);
    // Delete all files from S3
    const files = await this.s3.listFiles(project.storageKey);
    for (const file of files) {
      await this.s3.deleteFile(file.key);
    }
    return this.prisma.project.delete({ where: { id } });
  }

  async findByShortId(shortId: string, requestingUserId?: string) {
    const project = await this.prisma.project.findUnique({
      where: { shortId },
      include: { files: true, user: { select: { id: true, nickname: true, avatarUrl: true } } },
    });
    if (!project) {
      throw new NotFoundException(`Project not found`);
    }

    // Visibility check: PRIVATE only accessible by owner
    if (project.visibility === ProjectVisibility.PRIVATE) {
      if (!requestingUserId || project.userId !== requestingUserId) {
        throw new NotFoundException(`Project not found`);
      }
    }

    // Increment view count (fire-and-forget)
    this.prisma.project.update({
      where: { id: project.id },
      data: { viewCount: { increment: 1 } },
    }).catch(() => { /* non-critical */ });

    return project;
  }

  async fork(sourceProjectId: string, userId: string) {
    const source = await this.prisma.project.findUnique({
      where: { id: sourceProjectId },
      include: { files: true },
    });
    if (!source) {
      throw new NotFoundException(`Source project not found`);
    }

    // Only PUBLIC or UNLISTED projects can be forked
    if (source.visibility === ProjectVisibility.PRIVATE) {
      throw new ForbiddenException('Cannot fork a private project');
    }

    const newProjectId = uuidv4();
    const newStorageKey = `projects/${newProjectId}`;
    const shortId = await this.generateShortId();

    // Create new project
    const newProject = await this.prisma.project.create({
      data: {
        id: newProjectId,
        userId,
        name: source.name,
        boardName: source.boardName,
        devMode: source.devMode,
        framework: source.framework,
        packageJson: source.packageJson ?? undefined,
        storageKey: newStorageKey,
        description: source.description,
        shortId,
        forkedFromId: source.id,
      },
    });

    // Copy all files
    for (const file of source.files) {
      const newS3Key = this.s3.getProjectFileKey(newProjectId, file.filePath);
      try {
        await this.s3.copyFile(file.s3Key, newS3Key);
      } catch {
        continue;
      }

      await this.prisma.projectFile.create({
        data: {
          projectId: newProjectId,
          filePath: file.filePath,
          s3Key: newS3Key,
          contentHash: file.contentHash,
          size: file.size,
        },
      });
    }

    // Increment fork count on source (fire-and-forget)
    this.prisma.project.update({
      where: { id: source.id },
      data: { forkCount: { increment: 1 } },
    }).catch(() => { /* non-critical */ });

    return this.prisma.project.findUnique({
      where: { id: newProjectId },
      include: { files: true },
    });
  }

  async findPublic(filters?: { boardName?: string }) {
    const where: Record<string, unknown> = {
      visibility: ProjectVisibility.PUBLIC,
    };
    if (filters?.boardName) where['boardName'] = filters.boardName;

    return this.prisma.project.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        user: { select: { id: true, nickname: true, avatarUrl: true } },
      },
    });
  }

  async updateVisibility(
    id: string,
    userId: string,
    visibility: ProjectVisibility,
  ) {
    await this.findOne(id, userId); // ownership check

    const data: Record<string, unknown> = { visibility };

    // Generate shortId if making project shareable and none exists
    if (
      visibility !== ProjectVisibility.PRIVATE
    ) {
      const existing = await this.prisma.project.findUnique({ where: { id } });
      if (!existing?.shortId) {
        data['shortId'] = await this.generateShortId();
      }
    }

    return this.prisma.project.update({
      where: { id },
      data,
    });
  }

  private async generateShortId(): Promise<string> {
    const maxAttempts = 10;
    for (let i = 0; i < maxAttempts; i++) {
      const shortId = randomBytes(6).toString('base64url').slice(0, 8);
      const existing = await this.prisma.project.findUnique({
        where: { shortId },
      });
      if (!existing) return shortId;
    }
    // Extremely unlikely fallback
    return randomBytes(8).toString('base64url').slice(0, 10);
  }
}
