import { Test, TestingModule } from '@nestjs/testing';
import { promises as fs } from 'fs';
import { join } from 'path';
import { CacheService } from './cache.service';
import { CachedWorkDto } from '../works/dto/work.dto';

describe('CacheService', () => {
  let service: CacheService;
  const cacheDir = join(process.cwd(), 'cache');

  beforeEach(async () => {
    // Nettoyer le cache avant chaque test
    try {
      await service?.clearCache();
    } catch (err) {
      // Ignorer si le service n'existe pas encore
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [CacheService],
    }).compile();

    service = module.get<CacheService>(CacheService);
  });

  afterEach(async () => {
    // Nettoyer le cache après chaque test
    try {
      await service.clearCache();
    } catch (err) {
      // Ignorer les erreurs de nettoyage
    }
  });

  it('devrait être défini', () => {
    expect(service).toBeDefined();
  });

  it('devrait retourner null si le cache est vide', async () => {
    const result = await service.getWorks('999');
    expect(result).toBeNull();
  });

  it('devrait stocker et récupérer des œuvres', async () => {
    const works: CachedWorkDto[] = [
      {
        id: '1',
        title: 'Test',
        refAdlib: '5',
        museum: 'Musée Test',
        cachedAt: new Date(),
      },
    ];

    await service.setWorks('5', works);
    const cached = await service.getWorks('5');

    expect(cached).toBeDefined();
    expect(cached?.length).toBe(1);
    expect(cached?.[0].id).toBe('1');
    expect(cached?.[0].title).toBe('Test');
  });

  it('devrait vider le cache pour un musée spécifique', async () => {
    const works: CachedWorkDto[] = [
      {
        id: '1',
        title: 'Test',
        refAdlib: '5',
        museum: 'Musée Test',
        cachedAt: new Date(),
      },
    ];

    await service.setWorks('5', works);
    await service.clearCache('5');

    const cached = await service.getWorks('5');
    expect(cached).toBeNull();
  });

  it('devrait vider tout le cache', async () => {
    const works1: CachedWorkDto[] = [
      {
        id: '1',
        title: 'Test 1',
        refAdlib: '5',
        museum: 'Musée Test',
        cachedAt: new Date(),
      },
    ];
    const works2: CachedWorkDto[] = [
      {
        id: '2',
        title: 'Test 2',
        refAdlib: '6',
        museum: 'Musée Test 2',
        cachedAt: new Date(),
      },
    ];

    await service.setWorks('5', works1);
    await service.setWorks('6', works2);
    await service.clearCache();

    expect(await service.getWorks('5')).toBeNull();
    expect(await service.getWorks('6')).toBeNull();
  });
});

