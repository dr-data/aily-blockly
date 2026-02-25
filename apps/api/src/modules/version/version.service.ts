import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../s3/s3.service';
import { VersionTrigger } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { gzipSync, gunzipSync } from 'zlib';

interface SnapshotFile {
  path: string;
  content: string;
  contentHash: string | null;
}

interface Snapshot {
  projectId: string;
  createdAt: string;
  files: SnapshotFile[];
}

@Injectable()
export class VersionService {
  private readonly logger = new Logger(VersionService.name);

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

  async createVersion(
    projectId: string,
    userId: string,
    trigger: VersionTrigger = VersionTrigger.MANUAL,
    label?: string,
  ) {
    await this.verifyProjectOwnership(projectId, userId);

    // Get all project files
    const files = await this.prisma.projectFile.findMany({
      where: { projectId },
    });

    // Download file contents from S3 and build snapshot
    const snapshotFiles: SnapshotFile[] = [];
    for (const file of files) {
      try {
        const content = await this.s3.getFileAsString(file.s3Key);
        snapshotFiles.push({
          path: file.filePath,
          content,
          contentHash: file.contentHash,
        });
      } catch (error) {
        this.logger.warn(
          `Failed to read file ${file.filePath} for snapshot, skipping: ${error.message}`,
        );
      }
    }

    const snapshot: Snapshot = {
      projectId,
      createdAt: new Date().toISOString(),
      files: snapshotFiles,
    };

    // Compress the JSON snapshot with gzip
    const snapshotJson = JSON.stringify(snapshot);
    const compressed = gzipSync(Buffer.from(snapshotJson, 'utf-8'));

    // Upload to S3
    const versionId = uuidv4();
    const snapshotKey = `versions/${projectId}/${versionId}.json.gz`;

    await this.s3.uploadFile(snapshotKey, compressed, undefined, 'application/gzip');

    // Create the version record
    const version = await this.prisma.projectVersion.create({
      data: {
        id: versionId,
        projectId,
        label: label || null,
        trigger,
        snapshotKey,
        size: compressed.length,
      },
    });

    this.logger.log(
      `Created version ${version.id} for project ${projectId} (${snapshotFiles.length} files, ${compressed.length} bytes)`,
    );

    return version;
  }

  async listVersions(
    projectId: string,
    userId: string,
    offset = 0,
    limit = 50,
  ) {
    await this.verifyProjectOwnership(projectId, userId);

    const [versions, total] = await Promise.all([
      this.prisma.projectVersion.findMany({
        where: { projectId },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.projectVersion.count({
        where: { projectId },
      }),
    ]);

    return { versions, total };
  }

  async getVersion(versionId: string, userId: string) {
    const version = await this.prisma.projectVersion.findUnique({
      where: { id: versionId },
      include: { project: { select: { userId: true } } },
    });

    if (!version) {
      throw new NotFoundException(`Version ${versionId} not found`);
    }

    if (version.project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const { project, ...versionData } = version;
    return versionData;
  }

  async restoreVersion(versionId: string, userId: string) {
    const version = await this.prisma.projectVersion.findUnique({
      where: { id: versionId },
      include: { project: { select: { userId: true, id: true } } },
    });

    if (!version) {
      throw new NotFoundException(`Version ${versionId} not found`);
    }

    if (version.project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const projectId = version.projectId;

    // Download and decompress the snapshot
    let snapshot: Snapshot;
    try {
      const compressed = await this.s3.getFile(version.snapshotKey);
      const decompressed = gunzipSync(compressed);
      snapshot = JSON.parse(decompressed.toString('utf-8'));
    } catch (error) {
      this.logger.error(
        `Failed to read snapshot for version ${versionId}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Failed to read version snapshot',
      );
    }

    // Use a transaction to ensure atomicity
    await this.prisma.$transaction(async (tx) => {
      // Get existing files to delete from S3
      const existingFiles = await tx.projectFile.findMany({
        where: { projectId },
        select: { s3Key: true },
      });

      // Delete existing project files from DB
      await tx.projectFile.deleteMany({
        where: { projectId },
      });

      // Recreate files from snapshot
      for (const file of snapshot.files) {
        const s3Key = this.s3.getProjectFileKey(projectId, file.path);
        const size = Buffer.byteLength(file.content, 'utf-8');

        // Upload file content to S3
        await this.s3.uploadFile(s3Key, file.content);

        // Create file record
        await tx.projectFile.create({
          data: {
            projectId,
            filePath: file.path,
            s3Key,
            contentHash: file.contentHash,
            size,
          },
        });
      }

      // Clean up old S3 files that are no longer in the snapshot
      const restoredKeys = new Set(
        snapshot.files.map((f) =>
          this.s3.getProjectFileKey(projectId, f.path),
        ),
      );
      for (const existing of existingFiles) {
        if (!restoredKeys.has(existing.s3Key)) {
          try {
            await this.s3.deleteFile(existing.s3Key);
          } catch (error) {
            this.logger.warn(
              `Failed to delete orphaned S3 file ${existing.s3Key}: ${error.message}`,
            );
          }
        }
      }

      // Update the project's updatedAt timestamp
      await tx.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      });
    });

    this.logger.log(
      `Restored version ${versionId} for project ${projectId} (${snapshot.files.length} files)`,
    );

    return { restored: true, fileCount: snapshot.files.length };
  }

  async deleteVersion(versionId: string, userId: string) {
    const version = await this.prisma.projectVersion.findUnique({
      where: { id: versionId },
      include: { project: { select: { userId: true } } },
    });

    if (!version) {
      throw new NotFoundException(`Version ${versionId} not found`);
    }

    if (version.project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    // Delete snapshot from S3
    try {
      await this.s3.deleteFile(version.snapshotKey);
    } catch (error) {
      this.logger.warn(
        `Failed to delete S3 snapshot ${version.snapshotKey}: ${error.message}`,
      );
    }

    // Delete DB record
    await this.prisma.projectVersion.delete({
      where: { id: versionId },
    });

    return { deleted: true };
  }
}
