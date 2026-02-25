import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { VersionService } from './version.service';
import { VersionTrigger } from '@prisma/client';

@ApiTags('versions')
@Controller('projects/:projectId/versions')
export class VersionController {
  constructor(private readonly versionService: VersionService) {}

  @Get()
  @ApiOperation({ summary: 'List all versions for a project' })
  listVersions(
    @Param('projectId') projectId: string,
    @Query('offset') offset: string,
    @Query('limit') limit: string,
    @Request() req: any,
  ) {
    return this.versionService.listVersions(
      projectId,
      req.user.userId,
      offset ? parseInt(offset, 10) : 0,
      limit ? parseInt(limit, 10) : 50,
    );
  }

  @Post()
  @ApiOperation({ summary: 'Create a new version snapshot' })
  createVersion(
    @Param('projectId') projectId: string,
    @Body() body: { label?: string; trigger?: VersionTrigger },
    @Request() req: any,
  ) {
    return this.versionService.createVersion(
      projectId,
      req.user.userId,
      body.trigger || VersionTrigger.MANUAL,
      body.label,
    );
  }

  @Post(':versionId/restore')
  @ApiOperation({ summary: 'Restore a project to a specific version' })
  restoreVersion(
    @Param('projectId') projectId: string,
    @Param('versionId') versionId: string,
    @Request() req: any,
  ) {
    return this.versionService.restoreVersion(versionId, req.user.userId);
  }

  @Delete(':versionId')
  @ApiOperation({ summary: 'Delete a version' })
  deleteVersion(
    @Param('projectId') projectId: string,
    @Param('versionId') versionId: string,
    @Request() req: any,
  ) {
    return this.versionService.deleteVersion(versionId, req.user.userId);
  }
}
