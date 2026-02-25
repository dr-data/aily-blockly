import { Controller, Get, Put, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Public } from '../../auth/public.decorator';
import { ConfigApiService } from './config.service';

@ApiTags('config')
@Controller('config')
export class ConfigApiController {
  constructor(private readonly configService: ConfigApiService) {}

  @Public()
  @Get('boards')
  @ApiOperation({ summary: 'Get supported boards' })
  getBoards() {
    return this.configService.getBoards();
  }

  @Public()
  @Get('libraries')
  @ApiOperation({ summary: 'Get available libraries' })
  getLibraries() {
    return this.configService.getLibraries();
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get user preferences' })
  getPreferences() {
    return this.configService.getPreferences();
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Update user preferences' })
  updatePreferences(
    @Body()
    body: {
      theme?: string;
      locale?: string;
      blocklyRenderer?: string;
      serialConfig?: any;
      editorConfig?: any;
    },
  ) {
    return this.configService.updatePreferences(body);
  }
}
