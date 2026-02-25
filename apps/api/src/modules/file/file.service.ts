import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';
import { createHash } from 'crypto';

@Injectable()
export class FileService {
  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
  ) {}

  private async verifyProjectOwnership(projectId: string, userId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { userId: true },
    });
    if (!project) {
      throw new NotFoundException(`Project ${projectId} not found`);
    }
    if (project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
  }

  async listFiles(projectId: string, userId: string) {
    await this.verifyProjectOwnership(projectId, userId);
    return this.prisma.projectFile.findMany({
      where: { projectId },
      orderBy: { filePath: 'asc' },
    });
  }

  async getFile(projectId: string, filePath: string, userId: string) {
    await this.verifyProjectOwnership(projectId, userId);
    const file = await this.prisma.projectFile.findUnique({
      where: { projectId_filePath: { projectId, filePath } },
    });
    if (!file) {
      throw new NotFoundException(
        `File ${filePath} not found in project ${projectId}`,
      );
    }
    const content = await this.s3.getFileAsString(file.s3Key);
    return { ...file, content };
  }

  async putFile(projectId: string, filePath: string, content: string, userId: string) {
    await this.verifyProjectOwnership(projectId, userId);
    const s3Key = this.s3.getProjectFileKey(projectId, filePath);
    const contentHash = createHash('sha256').update(content).digest('hex');
    const size = Buffer.byteLength(content, 'utf-8');

    await this.s3.uploadFile(s3Key, content);

    return this.prisma.projectFile.upsert({
      where: { projectId_filePath: { projectId, filePath } },
      create: { projectId, filePath, s3Key, contentHash, size },
      update: { s3Key, contentHash, size },
    });
  }

  async deleteFile(projectId: string, filePath: string, userId: string) {
    await this.verifyProjectOwnership(projectId, userId);
    const file = await this.prisma.projectFile.findUnique({
      where: { projectId_filePath: { projectId, filePath } },
    });
    if (!file) {
      throw new NotFoundException(
        `File ${filePath} not found in project ${projectId}`,
      );
    }
    await this.s3.deleteFile(file.s3Key);
    return this.prisma.projectFile.delete({
      where: { id: file.id },
    });
  }

  async getFileTree(projectId: string, userId: string) {
    const files = await this.listFiles(projectId, userId);
    return this.buildFileTree(files.map((f) => f.filePath));
  }

  private buildFileTree(paths: string[]) {
    const root: any = { name: '/', path: '/', type: 'directory', children: [] };
    for (const path of paths) {
      const parts = path.split('/').filter(Boolean);
      let current = root;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const isFile = i === parts.length - 1;
        const fullPath = parts.slice(0, i + 1).join('/');

        if (isFile) {
          current.children.push({ name: part, path: fullPath, type: 'file' });
        } else {
          let dir = current.children.find(
            (c: any) => c.name === part && c.type === 'directory',
          );
          if (!dir) {
            dir = { name: part, path: fullPath, type: 'directory', children: [] };
            current.children.push(dir);
          }
          current = dir;
        }
      }
    }
    return root;
  }
}
