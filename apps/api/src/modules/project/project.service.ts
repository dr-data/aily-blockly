import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class ProjectService {
  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
  ) {}

  async findAll() {
    return this.prisma.project.findMany({
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: { files: true },
    });
    if (!project) throw new NotFoundException(`Project ${id} not found`);
    return project;
  }

  async create(data: {
    name: string;
    nickname?: string;
    boardName: string;
    devMode?: string;
    framework?: string;
    packageJson?: Record<string, unknown>;
  }) {
    const storageKey = `projects/${uuidv4()}`;
    return this.prisma.project.create({
      data: {
        ...data,
        packageJson: data.packageJson as Prisma.InputJsonValue ?? undefined,
        storageKey,
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      nickname?: string;
      boardName?: string;
      devMode?: string;
      framework?: string;
      packageJson?: Record<string, unknown>;
    },
  ) {
    await this.findOne(id); // throws if not found
    return this.prisma.project.update({
      where: { id },
      data: {
        ...data,
        packageJson: data.packageJson as Prisma.InputJsonValue ?? undefined,
      },
    });
  }

  async remove(id: string) {
    const project = await this.findOne(id);
    // Delete all files from S3
    const files = await this.s3.listFiles(project.storageKey);
    for (const file of files) {
      await this.s3.deleteFile(file.key);
    }
    return this.prisma.project.delete({ where: { id } });
  }
}
