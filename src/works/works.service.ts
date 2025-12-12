import {
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import { CachedWorkDto, MuseumDto, WorkDto } from './dto/work.dto';

@Injectable()
export class WorksService {
  private readonly museumName = 'Musée Bourdelle';
  private readonly museumLrefAdlib = '5';
  private readonly logger = new Logger(WorksService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly cacheService: CacheService,
  ) {}

  async getAllWorksFromMuseum(): Promise<CachedWorkDto[]> {
    this.logger.debug(
      `getAllWorksFromMuseum: musée="${this.museumName}", lref="${this.museumLrefAdlib}"`,
    );

    // Vérifier le cache
    const cached = await this.cacheService.getWorks(this.museumLrefAdlib);
    if (cached) {
      this.logger.debug(
        `Retour depuis le cache: ${cached.length} œuvres pour musée lref=${this.museumLrefAdlib}`,
      );
      return cached;
    }

    // Cache miss - appeler l'API
    const token = this.configService.get<string>('PARISMUSEES_API_TOKEN');

    if (!token) {
      throw new InternalServerErrorException(
        'PARISMUSEES_API_TOKEN manquant pour appeler Paris Musées',
      );
    }

    const query = `
      {
        nodeQuery(
          filter: { conditions: [
            { field: "field_musee.entity.field_lref_adlib", value: "${this.museumLrefAdlib}" },
            { field: "type", value: "oeuvre" }
          ] }
          sort: [
            { field: "created", direction: ASC }
          ]
          limit: 20
        ) {
          count
          entities {
            entityUuid
            ... on NodeOeuvre {
              title
              fieldLrefAdlib
              fieldOeuvreDate
              fieldOeuvreAuteur {
                entity {
                  name
                }
              }
              fieldOeuvreTechnique
              fieldOeuvreSupport
              fieldOeuvreType {
                entity {
                  name
                }
              }
              fieldOeuvreImage {
                url
              }
            }
          }
        }
      }
    `;

    try {
      const response = await this.httpService.axiosRef.post(
        '',
        { query },
        {
          headers: {
            'Content-Type': 'application/json',
            'auth-token': token,
          },
        },
      );

      const rawResults = response.data?.data?.nodeQuery?.entities ?? [];
      this.logger.debug(
        `getAllWorksFromMuseum: résultats=${rawResults.length}`,
      );

      const works = rawResults
        .map((raw: unknown) => this.mapCachedWork(raw))
        .filter((work): work is CachedWorkDto => Boolean(work));

      // Stocker dans le cache
      await this.cacheService.setWorks(this.museumLrefAdlib, works);

      return works;
    } catch (error) {
      throw new HttpException(
        'Erreur lors de l’appel à l’API Paris Musées',
        HttpStatus.BAD_GATEWAY,
        { cause: error instanceof Error ? error : undefined },
      );
    }
  }

  async getAllMuseums(): Promise<MuseumDto[]> {
    const token = this.configService.get<string>('PARISMUSEES_API_TOKEN');

    if (!token) {
      throw new InternalServerErrorException(
        'PARISMUSEES_API_TOKEN manquant pour appeler Paris Musées',
      );
    }

    const query = `
      {
        taxonomyTermQuery(
          filter: { conditions: [{ field: "vid", value: "musee" }] }
          limit: 20
        ) {
          count
          entities {
            entityUuid
            entityLabel
            entityType
            ... on TaxonomyTermMusee {
              fieldLrefAdlib
              fieldMuseeCode
              fieldMuseeLogo {
                url
              }
              fieldMuseeTitreCourt
              fieldAdresse {
                countryCode
                locality
                postalCode
                addressLine1
                addressLine2
              }
            }
          }
        }
      }
    `;

    try {
      const response = await this.httpService.axiosRef.post(
        '',
        { query },
        {
          headers: {
            'Content-Type': 'application/json',
            'auth-token': token,
          },
        },
      );

      const entities = response.data?.data?.taxonomyTermQuery?.entities ?? [];

      return entities
        .map((raw: unknown) => this.mapMuseum(raw))
        .filter((museum): museum is MuseumDto => Boolean(museum));
    } catch (error) {
      throw new HttpException(
        'Erreur lors de l’appel à l’API Paris Musées',
        HttpStatus.BAD_GATEWAY,
        { cause: error instanceof Error ? error : undefined },
      );
    }
  }

  private mapWork(raw: unknown): WorkDto | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const candidate = raw as Record<string, unknown>;
    const id =
      typeof candidate.entityUuid === 'string'
        ? candidate.entityUuid
        : (candidate.id?.toString() ?? '');
    const title = typeof candidate.title === 'string' ? candidate.title : '';
    const refAdlib =
      typeof candidate.fieldLrefAdlib === 'string'
        ? candidate.fieldLrefAdlib
        : '';
    const museum = this.museumName;
    const absolutePath =
      typeof candidate.absolutePath === 'string'
        ? candidate.absolutePath
        : undefined;

    if (!title || !id || !refAdlib) {
      return null;
    }

    return {
      id,
      title,
      refAdlib,
      museum,
      absolutePath,
    };
  }

  private mapCachedWork(raw: unknown): CachedWorkDto | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const candidate = raw as Record<string, unknown>;
    const baseWork = this.mapWork(raw);
    if (!baseWork) {
      return null;
    }

    // Normaliser les métadonnées
    const normalized = this.normalizeMetadata(candidate);

    return {
      ...baseWork,
      ...normalized,
      cachedAt: new Date(),
    };
  }

  private normalizeMetadata(
    candidate: Record<string, unknown>,
  ): Partial<CachedWorkDto> {
    // Type (peinture/sculpture/autre)
    let type: 'peinture' | 'sculpture' | 'autre' | undefined;
    if (candidate.fieldOeuvreType) {
      const typeObj = candidate.fieldOeuvreType as Record<string, unknown>;
      const typeEntity = typeObj?.entity as Record<string, unknown> | undefined;
      const typeName =
        typeof typeEntity?.name === 'string'
          ? typeEntity.name.toLowerCase()
          : '';
      if (typeName.includes('peinture') || typeName.includes('tableau')) {
        type = 'peinture';
      } else if (typeName.includes('sculpture')) {
        type = 'sculpture';
      } else {
        type = 'autre';
      }
    }

    // Date
    const date =
      typeof candidate.fieldOeuvreDate === 'string'
        ? candidate.fieldOeuvreDate
        : undefined;

    // Auteur
    let author: string | undefined;
    if (candidate.fieldOeuvreAuteur) {
      const auteurObj = candidate.fieldOeuvreAuteur as Record<string, unknown>;
      const auteurEntity = auteurObj?.entity as
        | Record<string, unknown>
        | undefined;
      author =
        typeof auteurEntity?.name === 'string' ? auteurEntity.name : undefined;
    }

    // Technique
    const technique =
      typeof candidate.fieldOeuvreTechnique === 'string'
        ? candidate.fieldOeuvreTechnique.trim()
        : undefined;

    // Support
    const support =
      typeof candidate.fieldOeuvreSupport === 'string'
        ? candidate.fieldOeuvreSupport.trim()
        : undefined;

    // Image URL
    let imageUrl: string | undefined;
    if (candidate.fieldOeuvreImage) {
      const imageObj = candidate.fieldOeuvreImage as Record<string, unknown>;
      imageUrl = typeof imageObj?.url === 'string' ? imageObj.url : undefined;
    }

    return {
      type,
      date,
      author,
      technique,
      support,
      imageUrl,
    };
  }

  private mapMuseum(raw: unknown): MuseumDto | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const entity = raw as Record<string, unknown>;
    const entityUuid =
      typeof entity.entityUuid === 'string' ? entity.entityUuid : '';
    const entityLabel =
      typeof entity.entityLabel === 'string' ? entity.entityLabel : '';
    const entityType =
      typeof entity.entityType === 'string' ? entity.entityType : '';
    const code =
      typeof entity.fieldMuseeCode === 'string'
        ? entity.fieldMuseeCode
        : undefined;
    const shortTitle =
      typeof entity.fieldMuseeTitreCourt === 'string'
        ? entity.fieldMuseeTitreCourt
        : undefined;
    const logoUrl =
      entity.fieldMuseeLogo &&
      typeof entity.fieldMuseeLogo === 'object' &&
      typeof (entity.fieldMuseeLogo as Record<string, unknown>).url === 'string'
        ? ((entity.fieldMuseeLogo as Record<string, unknown>).url as string)
        : undefined;

    const addressObj =
      entity.fieldAdresse && typeof entity.fieldAdresse === 'object'
        ? (entity.fieldAdresse as Record<string, unknown>)
        : undefined;

    const address = addressObj
      ? {
          countryCode:
            typeof addressObj.countryCode === 'string'
              ? addressObj.countryCode
              : undefined,
          locality:
            typeof addressObj.locality === 'string'
              ? addressObj.locality
              : undefined,
          postalCode:
            typeof addressObj.postalCode === 'string'
              ? addressObj.postalCode
              : undefined,
          addressLine1:
            typeof addressObj.addressLine1 === 'string'
              ? addressObj.addressLine1
              : undefined,
          addressLine2:
            typeof addressObj.addressLine2 === 'string'
              ? addressObj.addressLine2
              : undefined,
        }
      : undefined;

    if (!entityUuid || !entityLabel || !entityType) {
      return null;
    }

    return {
      entityUuid,
      entityLabel,
      entityType,
      code,
      shortTitle,
      logoUrl,
      address,
    };
  }
}
