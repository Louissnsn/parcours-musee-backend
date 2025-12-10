import { Controller, Get } from '@nestjs/common';
import { WorksService } from './works.service';
import { WorkDto } from './dto/work.dto';

@Controller('works')
export class WorksController {
  constructor(private readonly worksService: WorksService) {}

  @Get('museum/guimet')
  async getAllWorksFromOneMuseum(): Promise<WorkDto[]> {
    return this.worksService.getAllWorksFromMuseum();
  }
}

