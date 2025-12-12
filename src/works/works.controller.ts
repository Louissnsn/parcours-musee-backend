import { Controller, Delete, Get, Param } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { WorksService } from './works.service';
import { CachedWorkDto, MuseumDto, WorkTypeDto } from './dto/work.dto';

@Controller('works')
export class WorksController {
  constructor(
    private readonly worksService: WorksService,
    private readonly cacheService: CacheService,
  ) {}

  @Get('museum/bourdelle')
  async getAllWorksFromOneMuseum(): Promise<CachedWorkDto[]> {
    return this.worksService.getAllWorksFromMuseum();
  }

  @Get('museums')
  async getAllMuseums(): Promise<MuseumDto[]> {
    return this.worksService.getAllMuseums();
  }

  @Get('types')
  async getAllWorkTypes(): Promise<WorkTypeDto[]> {
    return this.worksService.getAllWorkTypes();
  }

  @Delete('cache/:museumLref')
  async clearCache(@Param('museumLref') museumLref: string): Promise<{
    message: string;
    museumLref: string;
  }> {
    await this.cacheService.clearCache(museumLref);
    return {
      message: `Cache vidé pour le musée lref=${museumLref}`,
      museumLref,
    };
  }

  @Delete('cache')
  async clearAllCache(): Promise<{ message: string }> {
    await this.cacheService.clearCache();
    return {
      message: 'Tous les caches ont été vidés',
    };
  }
}
