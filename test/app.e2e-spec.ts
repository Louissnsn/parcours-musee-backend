import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import nock from 'nock';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // Utiliser un cache séparé pour les tests
    process.env.PARISMUSEES_API_TOKEN = 'test-token';
    process.env.CACHE_DIR = 'cache-test';
    nock.disableNetConnect();
    nock.enableNetConnect('127.0.0.1');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(async () => {
    nock.enableNetConnect();
    await app.close();
    // Nettoyer le cache de test
    delete process.env.CACHE_DIR;
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('/works/museum/bourdelle (GET)', async () => {
    nock('https://apicollections.parismusees.paris.fr')
      .post('/graphql')
      .reply(200, {
        data: {
          nodeQuery: {
            entities: [
              {
                entityUuid: 'uuid-1',
                title: 'Oeuvre test',
                fieldLrefAdlib: '5',
                fieldOeuvreDate: '1920',
                fieldOeuvreAuteur: {
                  entity: {
                    name: 'Antoine Bourdelle',
                  },
                },
                fieldOeuvreTechnique: 'Bronze',
                fieldOeuvreSupport: 'Bronze',
                fieldOeuvreType: {
                  entity: {
                    name: 'Sculpture',
                  },
                },
                fieldOeuvreImage: {
                  url: 'https://example.com/image.jpg',
                },
              },
            ],
          },
        },
      });

    const response = await request(app.getHttpServer()).get(
      '/works/museum/bourdelle',
    );

    expect(response.status).toBe(200);
    expect(response.body).toBeInstanceOf(Array);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body[0]).toMatchObject({
      id: 'uuid-1',
      title: 'Oeuvre test',
      refAdlib: '5',
      museum: 'Musée Bourdelle',
    });
    expect(response.body[0]).toHaveProperty('cachedAt');
  });

  it('/works/museum/bourdelle (GET) - utilise le cache au deuxième appel', async () => {
    // Premier appel - API
    nock('https://apicollections.parismusees.paris.fr')
      .post('/graphql')
      .once()
      .reply(200, {
        data: {
          nodeQuery: {
            entities: [
              {
                entityUuid: 'uuid-1',
                title: 'Oeuvre test',
                fieldLrefAdlib: '5',
              },
            ],
          },
        },
      });

    const firstResponse = await request(app.getHttpServer()).get(
      '/works/museum/bourdelle',
    );
    expect(firstResponse.status).toBe(200);

    // Deuxième appel - devrait utiliser le cache (pas d'appel API)
    const secondResponse = await request(app.getHttpServer()).get(
      '/works/museum/bourdelle',
    );
    expect(secondResponse.status).toBe(200);
    expect(secondResponse.body).toEqual(firstResponse.body);
  });

  it('/works/museums (GET)', async () => {
    nock('https://apicollections.parismusees.paris.fr')
      .post('/graphql')
      .reply(200, {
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
                  addressLine2: null,
                },
              },
            ],
          },
        },
      });

    const response = await request(app.getHttpServer()).get('/works/museums');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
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

  it("DELETE /works/cache/:museumLref - vide le cache d'un musée", async () => {
    // D'abord, créer un cache en appelant l'API
    nock('https://apicollections.parismusees.paris.fr')
      .post('/graphql')
      .reply(200, {
        data: {
          nodeQuery: {
            entities: [
              {
                entityUuid: 'uuid-1',
                title: 'Oeuvre test',
                fieldLrefAdlib: '5',
              },
            ],
          },
        },
      });

    await request(app.getHttpServer()).get('/works/museum/bourdelle');

    // Vider le cache
    const response = await request(app.getHttpServer()).delete(
      '/works/cache/5',
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      message: 'Cache vidé pour le musée lref=5',
      museumLref: '5',
    });
  });

  it('DELETE /works/cache - vide tout le cache', async () => {
    const response = await request(app.getHttpServer()).delete('/works/cache');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      message: 'Tous les caches ont été vidés',
    });
  });
});
