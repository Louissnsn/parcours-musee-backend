import {
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { WorkDto } from './dto/work.dto';

@Injectable()
export class WorksService {
  private readonly museumName = 'Musée Guimet';

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  async getAllWorksFromMuseum(): Promise<WorkDto[]> {
    const token = this.configService.get<string>('PARISMUSEES_API_TOKEN');

    if (!token) {
      throw new InternalServerErrorException(
        'PARISMUSEES_API_TOKEN manquant pour appeler Paris Musées',
      );
    }

    const query = `
      query WorksByMuseum($museum: String!) {
        search(query: "", filters: [{ field: "museum", values: [$museum] }]) {
          results {
            id
            title
            absolutePath
            museum
          }
        }
      }
    `;

    try {
      const response = await this.httpService.axiosRef.post(
        '',
        { query, variables: { museum: this.museumName } },
        {
          headers: {
            'Content-Type': 'application/json',
            'auth-token': token,
          },
        },
      );

      const rawResults = response.data?.data?.search?.results ?? [];
      return rawResults
        .map((raw: unknown) => this.mapWork(raw))
        .filter((work): work is WorkDto => Boolean(work));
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
    const id = candidate.id?.toString() ?? '';
    const title = typeof candidate.title === 'string' ? candidate.title : '';
    const absolutePath =
      typeof candidate.absolutePath === 'string'
        ? candidate.absolutePath
        : '';
    const museum =
      typeof candidate.museum === 'string'
        ? candidate.museum
        : this.museumName;

    if (!title || !absolutePath) {
      return null;
    }

    return {
      id,
      title,
      absolutePath,
      museum,
    };
  }
}

