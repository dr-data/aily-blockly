import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class GalleryService {
  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
  ) {}

  async listExamples(filters?: {
    boardName?: string;
    category?: string;
    difficulty?: string;
    featured?: boolean;
  }) {
    const where: Record<string, unknown> = {};
    if (filters?.boardName) where['boardName'] = filters.boardName;
    if (filters?.category) where['category'] = filters.category;
    if (filters?.difficulty) where['difficulty'] = filters.difficulty;
    if (filters?.featured !== undefined) where['featured'] = filters.featured;

    return this.prisma.example.findMany({
      where,
      orderBy: { sortOrder: 'asc' },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            boardName: true,
            devMode: true,
            framework: true,
          },
        },
      },
    });
  }

  async getExample(slug: string) {
    const example = await this.prisma.example.findUnique({
      where: { slug },
      include: {
        project: {
          include: { files: true },
        },
      },
    });
    if (!example) {
      throw new NotFoundException(`Example "${slug}" not found`);
    }
    return example;
  }

  async getFeatured() {
    return this.prisma.example.findMany({
      where: { featured: true },
      orderBy: { sortOrder: 'asc' },
      take: 6,
      include: {
        project: {
          select: {
            id: true,
            name: true,
            boardName: true,
            devMode: true,
            framework: true,
          },
        },
      },
    });
  }

  async cloneExample(slug: string, userId: string) {
    const example = await this.prisma.example.findUnique({
      where: { slug },
      include: {
        project: {
          include: { files: true },
        },
      },
    });
    if (!example) {
      throw new NotFoundException(`Example "${slug}" not found`);
    }

    const sourceProject = example.project;
    const newProjectId = uuidv4();
    const newStorageKey = `projects/${newProjectId}`;

    // Create the new project for the user
    const newProject = await this.prisma.project.create({
      data: {
        id: newProjectId,
        userId,
        name: sourceProject.name,
        boardName: sourceProject.boardName,
        devMode: sourceProject.devMode,
        framework: sourceProject.framework,
        packageJson: sourceProject.packageJson ?? undefined,
        storageKey: newStorageKey,
        description: example.description,
      },
    });

    // Copy all project files (DB records + S3 objects)
    for (const file of sourceProject.files) {
      const newS3Key = this.s3.getProjectFileKey(newProjectId, file.filePath);
      try {
        await this.s3.copyFile(file.s3Key, newS3Key);
      } catch {
        // If S3 copy fails (e.g. source doesn't exist), skip this file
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

    return this.prisma.project.findUnique({
      where: { id: newProjectId },
      include: { files: true },
    });
  }
}
