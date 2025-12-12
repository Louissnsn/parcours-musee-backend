import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { CacheService } from './cache.service';
import { CachedWorkDto } from '../works/dto/work.dto';

describe('CacheService', () => {
  let service: CacheService;
  let configService: ConfigService;

  beforeEach(async () => {
    // Utiliser un cache séparé pour les tests unitaires
    process.env.CACHE_DIR = 'cache-test-unit';

    const module: TestingModule = await Test.createTestingModule({
      imports: [ConfigModule.forRoot()],
      providers: [CacheService],
    }).compile();

    service = module.get<CacheService>(CacheService);
    configService = module.get<ConfigService>(ConfigService);
  });

  afterEach(async () => {
    // Nettoyer le cache après chaque test
    try {
      await service.clearCache();
    } catch (err) {
      // Ignorer les erreurs de nettoyage
    }
  });

  afterAll(() => {
    // Nettoyer la variable d'environnement
    delete process.env.CACHE_DIR;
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
