import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { Public } from '../../auth/public.decorator';
import { GalleryService } from './gallery.service';

@ApiTags('gallery')
@Controller('gallery')
export class GalleryController {
  constructor(private readonly galleryService: GalleryService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List examples with optional filters' })
  @ApiQuery({ name: 'board', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'difficulty', required: false })
  @ApiQuery({ name: 'featured', required: false })
  listExamples(
    @Query('board') board?: string,
    @Query('category') category?: string,
    @Query('difficulty') difficulty?: string,
    @Query('featured') featured?: string,
  ) {
    return this.galleryService.listExamples({
      boardName: board,
      category,
      difficulty,
      featured: featured !== undefined ? featured === 'true' : undefined,
    });
  }

  @Public()
  @Get('featured')
  @ApiOperation({ summary: 'Get featured examples' })
  getFeatured() {
    return this.galleryService.getFeatured();
  }

  @Public()
  @Get(':slug')
  @ApiOperation({ summary: 'Get example by slug' })
  getExample(@Param('slug') slug: string) {
    return this.galleryService.getExample(slug);
  }

  @Post(':slug/clone')
  @ApiOperation({ summary: 'Clone example to user projects (requires auth)' })
  cloneExample(@Param('slug') slug: string, @Request() req: any) {
    return this.galleryService.cloneExample(slug, req.user.userId);
  }
}
