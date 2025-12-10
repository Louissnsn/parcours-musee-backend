import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { WorksService } from './works.service';
import { WorksController } from './works.controller';

@Module({
  imports: [
    ConfigModule,
    HttpModule.register({
      baseURL: 'https://apicollections.parismusees.paris.fr/graphql',
      timeout: 8000,
    }),
  ],
  controllers: [WorksController],
  providers: [WorksService],
  exports: [WorksService],
})
export class WorksModule {}

