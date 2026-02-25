import {
  Controller,
  Get,
  Put,
  Delete,
  Param,
  Body,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { FileService } from './file.service';

@ApiTags('files')
@Controller('projects/:projectId/files')
export class FileController {
  constructor(private readonly fileService: FileService) {}

  @Get()
  @ApiOperation({ summary: 'List all files in a project' })
  listFiles(@Param('projectId') projectId: string, @Request() req: any) {
    return this.fileService.listFiles(projectId, req.user.userId);
  }

  @Get('tree')
  @ApiOperation({ summary: 'Get file tree structure' })
  getFileTree(@Param('projectId') projectId: string, @Request() req: any) {
    return this.fileService.getFileTree(projectId, req.user.userId);
  }

  @Get('*path')
  @ApiOperation({ summary: 'Get file content by path' })
  getFile(
    @Param('projectId') projectId: string,
    @Param('path') filePath: string,
    @Request() req: any,
  ) {
    return this.fileService.getFile(projectId, filePath, req.user.userId);
  }

  @Put('*path')
  @ApiOperation({ summary: 'Create or update a file' })
  putFile(
    @Param('projectId') projectId: string,
    @Param('path') filePath: string,
    @Body() body: { content: string },
    @Request() req: any,
  ) {
    return this.fileService.putFile(projectId, filePath, body.content, req.user.userId);
  }

  @Delete('*path')
  @ApiOperation({ summary: 'Delete a file' })
  deleteFile(
    @Param('projectId') projectId: string,
    @Param('path') filePath: string,
    @Request() req: any,
  ) {
    return this.fileService.deleteFile(projectId, filePath, req.user.userId);
  }
}
