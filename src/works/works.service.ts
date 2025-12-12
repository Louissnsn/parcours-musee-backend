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
import { CachedWorkDto, MuseumDto, WorkDto, WorkTypeDto } from './dto/work.dto';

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

    // Cache miss - récupérer toutes les œuvres via pagination
    const token = this.configService.get<string>('PARISMUSEES_API_TOKEN');

    if (!token) {
      throw new InternalServerErrorException(
        'PARISMUSEES_API_TOKEN manquant pour appeler Paris Musées',
      );
    }

    const allWorks: CachedWorkDto[] = [];
    const batchSize = 100; // Nombre d'œuvres par requête
    let offset = 0;
    let totalCount = 0;
    let hasMore = true;

    this.logger.log(
      `Récupération de toutes les œuvres pour musée lref=${this.museumLrefAdlib}...`,
    );

    try {
      while (hasMore) {
        const response = await this.fetchWorksBatch(token, offset, batchSize);

        // Vérifier les erreurs GraphQL
        if (response.data?.errors) {
          this.logger.error(
            `Erreurs GraphQL: ${JSON.stringify(response.data.errors)}`,
          );
          throw new HttpException(
            `Erreur GraphQL: ${JSON.stringify(response.data.errors)}`,
            HttpStatus.BAD_GATEWAY,
          );
        }

        const queryResult = response.data?.data?.nodeQuery;
        const rawResults = queryResult?.entities ?? [];

        // Récupérer le total count lors de la première requête
        if (offset === 0) {
          totalCount = queryResult?.count ?? 0;
          this.logger.log(
            `Total d'œuvres à récupérer: ${totalCount} (par lots de ${batchSize})`,
          );
        }

        // Mapper les œuvres
        const works = rawResults
          .map((raw: unknown) => this.mapCachedWork(raw))
          .filter((work): work is CachedWorkDto => Boolean(work));

        allWorks.push(...works);

        this.logger.debug(
          `Lot ${Math.floor(offset / batchSize) + 1}: ${works.length} œuvres récupérées (total: ${allWorks.length}/${totalCount})`,
        );

        // Vérifier s'il reste des œuvres à récupérer
        hasMore =
          rawResults.length === batchSize && allWorks.length < totalCount;
        offset += batchSize;

        // Délai entre les requêtes pour éviter de surcharger l'API
        if (hasMore) {
          await new Promise((resolve) => setTimeout(resolve, 200)); // 200ms de délai
        }

        // Sécurité : éviter les boucles infinies
        if (offset > totalCount * 2) {
          this.logger.warn(
            `Arrêt de la pagination pour éviter une boucle infinie (offset: ${offset}, total: ${totalCount})`,
          );
          break;
        }
      }

      this.logger.log(
        `Récupération terminée: ${allWorks.length} œuvres récupérées sur ${totalCount} au total`,
      );

      // Stocker dans le cache
      await this.cacheService.setWorks(this.museumLrefAdlib, allWorks);
      this.logger.debug('Œuvres stockées dans le cache');

      return allWorks;
    } catch (error) {
      this.logger.error(
        `Erreur dans getAllWorksFromMuseum: ${error instanceof Error ? error.message : 'Erreur inconnue'}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new HttpException(
        "Erreur lors de l'appel à l'API Paris Musées",
        HttpStatus.BAD_GATEWAY,
        { cause: error instanceof Error ? error : undefined },
      );
    }
  }

  private async fetchWorksBatch(
    token: string,
    offset: number,
    limit: number,
  ): Promise<{
    data: {
      data?: { nodeQuery?: { count?: number; entities?: unknown[] } };
      errors?: unknown[];
    };
  }> {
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
          limit: ${limit}
          offset: ${offset}
        ) {
          count
          entities {
            entityUuid
            ... on NodeOeuvre {
              title
              fieldLrefAdlib
              fieldOeuvreSiecle {
                entity {
                  name
                }
              }
              fieldOeuvreAuteurs {
                entity {
                  entityLabel
                }
              }
              fieldMateriauxTechnique {
                entity {
                  name
                }
              }
              fieldCartelAuteur
            }
          }
        }
      }
    `;

    return await this.httpService.axiosRef.post(
      '',
      { query },
      {
        headers: {
          'Content-Type': 'application/json',
          'auth-token': token,
        },
      },
    );
  }

  async getAllWorkTypes(): Promise<WorkTypeDto[]> {
    // Récupérer toutes les œuvres du musée pour extraire les types uniques
    const works = await this.getAllWorksFromMuseum();

    // Extraire les types uniques depuis les œuvres
    const typeMap = new Map<string, number>();

    works.forEach((work) => {
      if (work.type) {
        const count = typeMap.get(work.type) || 0;
        typeMap.set(work.type, count + 1);
      }
    });

    // Convertir en tableau de WorkTypeDto trié par fréquence (décroissant)
    const workTypes: WorkTypeDto[] = Array.from(typeMap.entries())
      .map(([name, count]) => ({
        id: name.toLowerCase().replace(/\s+/g, '-'),
        name,
        description: `${count} œuvre(s) de ce type`,
      }))
      .sort((a, b) => {
        // Trier par nombre d'œuvres (décroissant)
        const countA = parseInt(a.description?.match(/\d+/)?.[0] || '0');
        const countB = parseInt(b.description?.match(/\d+/)?.[0] || '0');
        return countB - countA;
      });

    this.logger.log(
      `Types d'œuvres extraits depuis les œuvres du musée: ${workTypes.length}`,
    );

    return workTypes;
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
        : typeof candidate.fieldLrefAdlib === 'number'
          ? candidate.fieldLrefAdlib.toString()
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
    // Type d'œuvre - essayer de le déduire du titre ou des matériaux
    // Si l'API fournit un champ de type, on l'utilisera directement
    let type: string | undefined;
    const title =
      typeof candidate.title === 'string' ? candidate.title.toLowerCase() : '';
    const materiaux =
      typeof candidate.fieldMateriauxTechnique === 'string'
        ? candidate.fieldMateriauxTechnique.toLowerCase()
        : '';

    // Déduction basique si pas de champ type dans l'API
    if (
      title.includes('peinture') ||
      title.includes('tableau') ||
      materiaux.includes('peinture')
    ) {
      type = 'peinture';
    } else if (
      title.includes('sculpture') ||
      materiaux.includes('bronze') ||
      materiaux.includes('marbre') ||
      materiaux.includes('sculpture')
    ) {
      type = 'sculpture';
    } else if (
      title.includes('dessin') ||
      title.includes('aquarelle') ||
      title.includes('pastel')
    ) {
      type = 'dessin';
    } else if (title.includes('gravure') || title.includes('estampe')) {
      type = 'gravure';
    } else if (title.includes('photographie') || title.includes('photo')) {
      type = 'photographie';
    } else {
      type = 'autre';
    }

    // Date (siècle) - peut être un objet avec entity.name
    let date: string | undefined;
    if (candidate.fieldOeuvreSiecle) {
      if (typeof candidate.fieldOeuvreSiecle === 'string') {
        date = candidate.fieldOeuvreSiecle;
      } else if (
        typeof candidate.fieldOeuvreSiecle === 'object' &&
        candidate.fieldOeuvreSiecle !== null
      ) {
        const siecleObj = candidate.fieldOeuvreSiecle as Record<
          string,
          unknown
        >;
        const siecleEntity = siecleObj?.entity as
          | Record<string, unknown>
          | undefined;
        date =
          typeof siecleEntity?.name === 'string'
            ? siecleEntity.name
            : undefined;
      }
    }

    // Auteur (peut être un tableau ou une entité)
    let author: string | undefined;
    if (candidate.fieldOeuvreAuteurs) {
      // Peut être un tableau d'entités
      if (Array.isArray(candidate.fieldOeuvreAuteurs)) {
        const auteurs = candidate.fieldOeuvreAuteurs as Array<
          Record<string, unknown>
        >;
        const firstAuteur = auteurs[0];
        if (firstAuteur?.entity && typeof firstAuteur.entity === 'object') {
          const auteurEntity = firstAuteur.entity as Record<string, unknown>;
          // Utiliser entityLabel au lieu de name
          author =
            typeof auteurEntity.entityLabel === 'string'
              ? auteurEntity.entityLabel
              : typeof auteurEntity.name === 'string'
                ? auteurEntity.name
                : undefined;
        }
      } else if (typeof candidate.fieldOeuvreAuteurs === 'object') {
        // Peut être une seule entité
        const auteurObj = candidate.fieldOeuvreAuteurs as Record<
          string,
          unknown
        >;
        const auteurEntity = auteurObj?.entity as
          | Record<string, unknown>
          | undefined;
        // Utiliser entityLabel au lieu de name
        author =
          typeof auteurEntity?.entityLabel === 'string'
            ? auteurEntity.entityLabel
            : typeof auteurEntity?.name === 'string'
              ? auteurEntity.name
              : undefined;
      }
    }

    // Fallback sur fieldCartelAuteur si disponible
    if (!author && candidate.fieldCartelAuteur) {
      author =
        typeof candidate.fieldCartelAuteur === 'string'
          ? candidate.fieldCartelAuteur
          : undefined;
    }

    // Technique (matériaux et technique) - peut être un tableau d'objets
    let technique: string | undefined;
    if (candidate.fieldMateriauxTechnique) {
      if (typeof candidate.fieldMateriauxTechnique === 'string') {
        technique = candidate.fieldMateriauxTechnique.trim();
      } else if (Array.isArray(candidate.fieldMateriauxTechnique)) {
        // C'est un tableau d'objets
        const materiaux = candidate.fieldMateriauxTechnique as Array<
          Record<string, unknown>
        >;
        const techniqueNames = materiaux
          .map((m) => {
            if (m?.entity && typeof m.entity === 'object') {
              const entity = m.entity as Record<string, unknown>;
              return typeof entity.name === 'string'
                ? entity.name
                : typeof entity.entityLabel === 'string'
                  ? entity.entityLabel
                  : null;
            }
            return null;
          })
          .filter((name): name is string => name !== null);
        technique = techniqueNames.join(', ');
      } else if (
        typeof candidate.fieldMateriauxTechnique === 'object' &&
        candidate.fieldMateriauxTechnique !== null
      ) {
        // C'est un seul objet
        const materiauxObj = candidate.fieldMateriauxTechnique as Record<
          string,
          unknown
        >;
        const materiauxEntity = materiauxObj?.entity as
          | Record<string, unknown>
          | undefined;
        technique =
          typeof materiauxEntity?.name === 'string'
            ? materiauxEntity.name
            : typeof materiauxEntity?.entityLabel === 'string'
              ? materiauxEntity.entityLabel
              : undefined;
      }
    }

    // Support - n'existe plus dans l'API, peut être dans technique
    const support = technique; // Utiliser technique comme support si disponible

    // Image URL - n'existe plus dans cette structure, à récupérer ailleurs si nécessaire
    const imageUrl: string | undefined = undefined;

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
