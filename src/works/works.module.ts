import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { CacheModule } from '../cache/cache.module';
import { WorksService } from './works.service';
import { WorksController } from './works.controller';

@Module({
  imports: [
    ConfigModule,
    CacheModule,
    HttpModule.register({
      baseURL: 'https://apicollections.parismusees.paris.fr/graphql',
      timeout: 60000, // 60 secondes pour permettre la récupération de toutes les œuvres
    }),
  ],
  controllers: [WorksController],
  providers: [WorksService],
  exports: [WorksService],
})
export class WorksModule {}
