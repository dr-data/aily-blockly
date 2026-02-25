import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  CopyObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'stream';

@Injectable()
export class S3Service implements OnModuleInit {
  private client: S3Client;
  private projectsBucket: string;
  private binariesBucket: string;

  constructor(private configService: ConfigService) {}

  onModuleInit() {
    this.projectsBucket =
      this.configService.get('S3_BUCKET_PROJECTS') || 'aily-projects';
    this.binariesBucket =
      this.configService.get('S3_BUCKET_BINARIES') || 'aily-binaries';

    this.client = new S3Client({
      endpoint: this.configService.get('S3_ENDPOINT') || 'http://localhost:9000',
      region: this.configService.get('S3_REGION') || 'us-east-1',
      credentials: {
        accessKeyId:
          this.configService.get('S3_ACCESS_KEY') || 'aily_minio',
        secretAccessKey:
          this.configService.get('S3_SECRET_KEY') || 'aily_minio_secret',
      },
      forcePathStyle:
        this.configService.get('S3_FORCE_PATH_STYLE') === 'true',
    });
  }

  async uploadFile(
    key: string,
    body: Buffer | string | Readable,
    bucket?: string,
    contentType?: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket || this.projectsBucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async getFile(key: string, bucket?: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: bucket || this.projectsBucket,
        Key: key,
      }),
    );
    const stream = response.Body as Readable;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async getFileAsString(key: string, bucket?: string): Promise<string> {
    const buffer = await this.getFile(key, bucket);
    return buffer.toString('utf-8');
  }

  async deleteFile(key: string, bucket?: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: bucket || this.projectsBucket,
        Key: key,
      }),
    );
  }

  async listFiles(
    prefix: string,
    bucket?: string,
  ): Promise<{ key: string; size: number; lastModified: Date }[]> {
    const response = await this.client.send(
      new ListObjectsV2Command({
        Bucket: bucket || this.projectsBucket,
        Prefix: prefix,
      }),
    );
    return (response.Contents || []).map((obj) => ({
      key: obj.Key!,
      size: obj.Size || 0,
      lastModified: obj.LastModified || new Date(),
    }));
  }

  async fileExists(key: string, bucket?: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: bucket || this.projectsBucket,
          Key: key,
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  async getPresignedUrl(
    key: string,
    bucket?: string,
    expiresIn = 3600,
  ): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: bucket || this.projectsBucket,
        Key: key,
      }),
      { expiresIn },
    );
  }

  async uploadBinary(key: string, body: Buffer): Promise<void> {
    await this.uploadFile(key, body, this.binariesBucket, 'application/octet-stream');
  }

  async getBinaryPresignedUrl(key: string, expiresIn = 3600): Promise<string> {
    return this.getPresignedUrl(key, this.binariesBucket, expiresIn);
  }

  async copyFile(
    sourceKey: string,
    destKey: string,
    bucket?: string,
  ): Promise<void> {
    const targetBucket = bucket || this.projectsBucket;
    await this.client.send(
      new CopyObjectCommand({
        Bucket: targetBucket,
        CopySource: `${targetBucket}/${sourceKey}`,
        Key: destKey,
      }),
    );
  }

  getProjectFileKey(projectId: string, filePath: string): string {
    return `projects/${projectId}/${filePath}`;
  }

  getBinaryKey(jobId: string, fileName: string): string {
    return `binaries/${jobId}/${fileName}`;
  }
}
