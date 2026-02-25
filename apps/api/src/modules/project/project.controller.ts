import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ProjectVisibility } from '@prisma/client';
import { Public } from '../../auth/public.decorator';
import { ProjectService } from './project.service';

@ApiTags('projects')
@Controller('projects')
export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  @Public()
  @Get('public')
  @ApiOperation({ summary: 'List public projects' })
  @ApiQuery({ name: 'board', required: false })
  findPublic(@Query('board') board?: string) {
    return this.projectService.findPublic({ boardName: board });
  }

  @Public()
  @Get('s/:shortId')
  @ApiOperation({ summary: 'Get project by short ID (for sharing)' })
  findByShortId(@Param('shortId') shortId: string, @Request() req: any) {
    // req.user may be undefined for unauthenticated requests
    const userId = req.user?.userId;
    return this.projectService.findByShortId(shortId, userId);
  }

  @Get()
  @ApiOperation({ summary: 'List all projects for the authenticated user' })
  findAll(@Request() req: any) {
    return this.projectService.findAll(req.user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get project by ID' })
  findOne(@Param('id') id: string, @Request() req: any) {
    return this.projectService.findOne(id, req.user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new project' })
  create(
    @Request() req: any,
    @Body()
    body: {
      name: string;
      nickname?: string;
      boardName: string;
      devMode?: string;
      framework?: string;
      packageJson?: Record<string, unknown>;
    },
  ) {
    return this.projectService.create(req.user.userId, body);
  }

  @Post(':id/fork')
  @ApiOperation({ summary: 'Fork a project to your account' })
  fork(@Param('id') id: string, @Request() req: any) {
    return this.projectService.fork(id, req.user.userId);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a project' })
  update(
    @Param('id') id: string,
    @Request() req: any,
    @Body()
    body: {
      name?: string;
      nickname?: string;
      boardName?: string;
      devMode?: string;
      framework?: string;
      packageJson?: Record<string, unknown>;
    },
  ) {
    return this.projectService.update(id, req.user.userId, body);
  }

  @Patch(':id/visibility')
  @ApiOperation({ summary: 'Update project visibility' })
  updateVisibility(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { visibility: ProjectVisibility },
  ) {
    return this.projectService.updateVisibility(
      id,
      req.user.userId,
      body.visibility,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a project' })
  remove(@Param('id') id: string, @Request() req: any) {
    return this.projectService.remove(id, req.user.userId);
  }
}
