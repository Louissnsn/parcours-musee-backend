import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import nock from 'nock';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.PARISMUSEES_API_TOKEN = 'test-token';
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
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('/works/museum/guimet (GET)', async () => {
    nock('https://apicollections.parismusees.paris.fr')
      .post('/graphql')
      .reply(200, {
        data: {
          search: {
            results: [
              {
                id: '1',
                title: 'Oeuvre test',
                absolutePath: '/oeuvre/1',
                museum: 'Musée Guimet',
              },
            ],
          },
        },
      });

    const response = await request(app.getHttpServer()).get(
      '/works/museum/guimet',
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        id: '1',
        title: 'Oeuvre test',
        absolutePath: '/oeuvre/1',
        museum: 'Musée Guimet',
      },
    ]);
  });
});
