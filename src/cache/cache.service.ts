import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import { join } from 'path';
import { CachedWorkDto } from '../works/dto/work.dto';

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly cacheDir: string;
  private readonly memoryCache = new Map<string, CachedWorkDto[]>();

  constructor(private readonly configService: ConfigService) {
    // Utiliser CACHE_DIR depuis l'environnement ou 'cache' par défaut
    const cacheDirName = this.configService.get<string>('CACHE_DIR') || 'cache';
    this.cacheDir = join(process.cwd(), cacheDirName);

    this.loadCacheFromDisk().catch((err) => {
      this.logger.warn(`Erreur lors du chargement du cache: ${err.message}`);
    });
  }

  /**
   * Récupère les œuvres depuis le cache (mémoire ou disque)
   */
  async getWorks(museumLref: string): Promise<CachedWorkDto[] | null> {
    // Vérifier d'abord le cache mémoire
    if (this.memoryCache.has(museumLref)) {
      this.logger.debug(`Cache hit (mémoire) pour musée lref=${museumLref}`);
      return this.memoryCache.get(museumLref) ?? null;
    }

    // Sinon, charger depuis le disque
    const cached = await this.loadFromDisk(museumLref);
    if (cached) {
      this.memoryCache.set(museumLref, cached);
      this.logger.debug(`Cache hit (disque) pour musée lref=${museumLref}`);
      return cached;
    }

    this.logger.debug(`Cache miss pour musée lref=${museumLref}`);
    return null;
  }

  /**
   * Stocke les œuvres dans le cache (mémoire + disque)
   */
  async setWorks(museumLref: string, works: CachedWorkDto[]): Promise<void> {
    // Ajouter timestamp de cache
    const cachedWorks = works.map((work) => ({
      ...work,
      cachedAt: new Date(),
    }));

    // Stocker en mémoire
    this.memoryCache.set(museumLref, cachedWorks);

    // Persister sur disque
    await this.saveToDisk(museumLref, cachedWorks);
    this.logger.debug(
      `Cache mis à jour pour musée lref=${museumLref} (${cachedWorks.length} œuvres)`,
    );
  }

  /**
   * Vide le cache pour un musée spécifique ou tous les musées
   */
  async clearCache(museumLref?: string): Promise<void> {
    if (museumLref) {
      this.memoryCache.delete(museumLref);
      await this.deleteFromDisk(museumLref);
      this.logger.debug(`Cache vidé pour musée lref=${museumLref}`);
    } else {
      this.memoryCache.clear();
      await this.clearDiskCache();
      this.logger.debug('Cache complètement vidé');
    }
  }

  /**
   * Charge tous les caches depuis le disque au démarrage
   */
  private async loadCacheFromDisk(): Promise<void> {
    try {
      await fs.mkdir(this.cacheDir, { recursive: true });
      const files = await fs.readdir(this.cacheDir);
      const jsonFiles = files.filter(
        (f) => f.startsWith('works-') && f.endsWith('.json'),
      );

      for (const file of jsonFiles) {
        const museumLref = file.replace('works-', '').replace('.json', '');
        const cached = await this.loadFromDisk(museumLref);
        if (cached) {
          this.memoryCache.set(museumLref, cached);
        }
      }

      this.logger.log(
        `Cache chargé depuis le disque: ${this.memoryCache.size} musée(s)`,
      );
    } catch (err) {
      this.logger.warn(
        `Impossible de charger le cache depuis le disque: ${err}`,
      );
    }
  }

  /**
   * Charge un cache spécifique depuis le disque
   */
  private async loadFromDisk(
    museumLref: string,
  ): Promise<CachedWorkDto[] | null> {
    try {
      const filePath = join(this.cacheDir, `works-${museumLref}.json`);
      const content = await fs.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(content);
      // Convertir les dates string en Date objects
      return parsed.map((work: CachedWorkDto) => ({
        ...work,
        cachedAt: work.cachedAt ? new Date(work.cachedAt) : new Date(),
      }));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(
          `Erreur lors de la lecture du cache pour ${museumLref}: ${err}`,
        );
      }
      return null;
    }
  }

  /**
   * Sauvegarde un cache sur le disque
   */
  private async saveToDisk(
    museumLref: string,
    works: CachedWorkDto[],
  ): Promise<void> {
    try {
      await fs.mkdir(this.cacheDir, { recursive: true });
      const filePath = join(this.cacheDir, `works-${museumLref}.json`);
      await fs.writeFile(filePath, JSON.stringify(works, null, 2), 'utf-8');
    } catch (err) {
      this.logger.error(
        `Erreur lors de la sauvegarde du cache pour ${museumLref}: ${err}`,
      );
      throw err;
    }
  }

  /**
   * Supprime un cache spécifique du disque
   */
  private async deleteFromDisk(museumLref: string): Promise<void> {
    try {
      const filePath = join(this.cacheDir, `works-${museumLref}.json`);
      await fs.unlink(filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(
          `Erreur lors de la suppression du cache pour ${museumLref}: ${err}`,
        );
      }
    }
  }

  /**
   * Vide tous les caches du disque
   */
  private async clearDiskCache(): Promise<void> {
    try {
      const files = await fs.readdir(this.cacheDir);
      const jsonFiles = files.filter(
        (f) => f.startsWith('works-') && f.endsWith('.json'),
      );
      await Promise.all(
        jsonFiles.map((file) => fs.unlink(join(this.cacheDir, file))),
      );
    } catch (err) {
      this.logger.warn(`Erreur lors du vidage du cache disque: ${err}`);
    }
  }
}
