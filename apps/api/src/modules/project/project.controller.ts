import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ProjectService } from './project.service';

@ApiTags('projects')
@Controller('projects')
export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  @Get()
  @ApiOperation({ summary: 'List all projects' })
  findAll() {
    return this.projectService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get project by ID' })
  findOne(@Param('id') id: string) {
    return this.projectService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new project' })
  create(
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
    return this.projectService.create(body);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a project' })
  update(
    @Param('id') id: string,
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
    return this.projectService.update(id, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a project' })
  remove(@Param('id') id: string) {
    return this.projectService.remove(id);
  }
}
