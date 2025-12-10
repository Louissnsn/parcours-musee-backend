import { Test, TestingModule } from '@nestjs/testing';
import { HttpException, InternalServerErrorException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { WorksService } from './works.service';

describe('WorksService', () => {
  let service: WorksService;
  let httpService: { axiosRef: { post: jest.Mock } };
  let configService: { get: jest.Mock };

  beforeEach(async () => {
    httpService = { axiosRef: { post: jest.fn() } };
    configService = { get: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorksService,
        { provide: HttpService, useValue: httpService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<WorksService>(WorksService);
  });

  it('retourne les œuvres du musée', async () => {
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

    expect(httpService.axiosRef.post).toHaveBeenCalledWith(
      '',
      expect.any(Object),
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(works).toEqual([
      {
        id: 'uuid-1',
        title: 'Sculpture',
        refAdlib: '5',
        museum: 'Musée Bourdelle',
        absolutePath: undefined,
      },
    ]);
  });

  it('lève une erreur si le token est manquant', async () => {
    configService.get.mockReturnValue(undefined);

    await expect(service.getAllWorksFromMuseum()).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
    expect(httpService.axiosRef.post).not.toHaveBeenCalled();
  });

  it('remonte une HttpException si l’API échoue', async () => {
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
