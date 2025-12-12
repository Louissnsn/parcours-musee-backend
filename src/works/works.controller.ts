import { Controller, Get } from '@nestjs/common';
import { WorksService } from './works.service';
import { CachedWorkDto, MuseumDto } from './dto/work.dto';

@Controller('works')
export class WorksController {
  constructor(private readonly worksService: WorksService) {}

  @Get('museum/bourdelle')
  async getAllWorksFromOneMuseum(): Promise<CachedWorkDto[]> {
    return this.worksService.getAllWorksFromMuseum();
  }

  @Get('museums')
  async getAllMuseums(): Promise<MuseumDto[]> {
    return this.worksService.getAllMuseums();
  }
}
