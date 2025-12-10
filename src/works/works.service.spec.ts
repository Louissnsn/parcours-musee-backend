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
          search: {
            results: [
              {
                id: '1',
                title: 'Sculpture',
                absolutePath: '/oeuvre/1',
                museum: 'Musée Guimet',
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
        id: '1',
        title: 'Sculpture',
        absolutePath: '/oeuvre/1',
        museum: 'Musée Guimet',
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
});

