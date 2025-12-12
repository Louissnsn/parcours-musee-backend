import { Test, TestingModule } from '@nestjs/testing';
import { HttpException, InternalServerErrorException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import { WorksService } from './works.service';
import { CachedWorkDto } from './dto/work.dto';

describe('WorksService', () => {
  let service: WorksService;
  let httpService: { axiosRef: { post: jest.Mock } };
  let configService: { get: jest.Mock };
  let cacheService: {
    getWorks: jest.Mock;
    setWorks: jest.Mock;
  };

  beforeEach(async () => {
    httpService = { axiosRef: { post: jest.fn() } };
    configService = { get: jest.fn() };
    cacheService = {
      getWorks: jest.fn(),
      setWorks: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorksService,
        { provide: HttpService, useValue: httpService },
        { provide: ConfigService, useValue: configService },
        { provide: CacheService, useValue: cacheService },
      ],
    }).compile();

    service = module.get<WorksService>(WorksService);
  });

  it('retourne les œuvres depuis le cache si disponible', async () => {
    const cachedWorks: CachedWorkDto[] = [
      {
        id: 'uuid-1',
        title: 'Sculpture',
        refAdlib: '5',
        museum: 'Musée Bourdelle',
        cachedAt: new Date(),
      },
    ];

    cacheService.getWorks.mockResolvedValue(cachedWorks);

    const works = await service.getAllWorksFromMuseum();

    expect(cacheService.getWorks).toHaveBeenCalledWith('5');
    expect(httpService.axiosRef.post).not.toHaveBeenCalled();
    expect(works).toEqual(cachedWorks);
  });

  it('appelle l\'API et met en cache si le cache est vide', async () => {
    cacheService.getWorks.mockResolvedValue(null);
    configService.get.mockReturnValue('token');
    httpService.axiosRef.post.mockResolvedValue({
      data: {
        data: {
          nodeQuery: {
            entities: [
              {
                entityUuid: 'uuid-1',
                title: 'Sculpture',
                fieldLrefAdlib: '5',
              },
            ],
          },
        },
      },
    });

    const works = await service.getAllWorksFromMuseum();

    expect(cacheService.getWorks).toHaveBeenCalledWith('5');
    expect(httpService.axiosRef.post).toHaveBeenCalled();
    expect(cacheService.setWorks).toHaveBeenCalledWith('5', expect.any(Array));
    expect(works.length).toBeGreaterThan(0);
    expect(works[0]).toHaveProperty('cachedAt');
  });

  it('lève une erreur si le token est manquant (cache miss)', async () => {
    cacheService.getWorks.mockResolvedValue(null);
    configService.get.mockReturnValue(undefined);

    await expect(service.getAllWorksFromMuseum()).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
    expect(httpService.axiosRef.post).not.toHaveBeenCalled();
  });

  it('remonte une HttpException si l’API échoue (cache miss)', async () => {
    cacheService.getWorks.mockResolvedValue(null);
    configService.get.mockReturnValue('token');
    httpService.axiosRef.post.mockRejectedValue(new Error('API KO'));

    await expect(service.getAllWorksFromMuseum()).rejects.toBeInstanceOf(
      HttpException,
    );
  });

  it('retourne la liste des musées', async () => {
    configService.get.mockReturnValue('token');
    httpService.axiosRef.post.mockResolvedValue({
      data: {
        data: {
          taxonomyTermQuery: {
            entities: [
              {
                entityUuid: 'uuid-1',
                entityLabel: 'Musée A',
                entityType: 'taxonomy_term--musee',
                fieldMuseeCode: 'A1',
                fieldMuseeTitreCourt: 'MA',
                fieldMuseeLogo: { url: 'https://example.com/logo.png' },
                fieldAdresse: {
                  countryCode: 'FR',
                  locality: 'Paris',
                  postalCode: '75001',
                  addressLine1: '1 rue du test',
                },
              },
            ],
          },
        },
      },
    });

    const museums = await service.getAllMuseums();

    expect(httpService.axiosRef.post).toHaveBeenCalledWith(
      '',
      expect.any(Object),
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(museums).toEqual([
      {
        entityUuid: 'uuid-1',
        entityLabel: 'Musée A',
        entityType: 'taxonomy_term--musee',
        code: 'A1',
        shortTitle: 'MA',
        logoUrl: 'https://example.com/logo.png',
        address: {
          countryCode: 'FR',
          locality: 'Paris',
          postalCode: '75001',
          addressLine1: '1 rue du test',
          addressLine2: undefined,
        },
      },
    ]);
  });

  it('remonte une HttpException si l’API musées échoue', async () => {
    configService.get.mockReturnValue('token');
    httpService.axiosRef.post.mockRejectedValue(new Error('API KO'));

    await expect(service.getAllMuseums()).rejects.toBeInstanceOf(HttpException);
  });
});
