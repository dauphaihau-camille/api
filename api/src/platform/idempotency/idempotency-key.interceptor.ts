import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { instanceToPlain } from 'class-transformer';
import type { Cache } from 'cache-manager';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import type { RedisClientType } from 'redis';
import { from, lastValueFrom, Observable } from 'rxjs';
import {
  IDEMPOTENCY_OPTIONS,
  IDEMPOTENCY_REDIS,
  type IdempotencyOptions,
} from './idempotency.constants';

const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
const IDEMPOTENCY_STATUS_HEADER = 'Idempotency-Status';
const IDEMPOTENCY_REPLAYED_HEADER = 'Idempotency-Replayed';
const DEFAULT_RESPONSE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LOCK_TTL_MS = 30 * 1000;

interface CachedIdempotencyResponse {
  fingerprint: string;
  responseBody: unknown;
  statusCode: number;
}

type IdempotencyRedisClient = Pick<RedisClientType, 'set' | 'del'>;

@Injectable()
export class IdempotencyKeyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyKeyInterceptor.name);
  private readonly pendingRequests = new Map<string, string>();
  private readonly fallbackResponseCache = new Map<string, CachedIdempotencyResponse>();

  constructor(
    private readonly reflector: Reflector,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    @Inject(IDEMPOTENCY_REDIS)
    private readonly redisClient: IdempotencyRedisClient | null,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const options = this.reflector.get<IdempotencyOptions | undefined>(
      IDEMPOTENCY_OPTIONS,
      context.getHandler(),
    );

    if (!options) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request | undefined>();
    const response = http.getResponse<Response | undefined>();

    if (!request || !response) {
      return next.handle();
    }

    const headerKey = request.header(IDEMPOTENCY_KEY_HEADER)?.trim();
    const bodyKey = typeof request.body === 'object'
      && request.body !== null
      && 'idempotency_key' in request.body
      && typeof (request.body as { idempotency_key?: unknown }).idempotency_key === 'string'
      ? (request.body as { idempotency_key: string }).idempotency_key.trim()
      : undefined;
    const idempotencyKey = headerKey || bodyKey;

    if (!idempotencyKey) {
      return next.handle();
    }

    return from(
      this.handleRequest(request, response, next, idempotencyKey, options),
    );
  }

  private async handleRequest(
    request: Request,
    response: Response,
    next: CallHandler,
    idempotencyKey: string,
    options: IdempotencyOptions,
  ): Promise<unknown> {
    const scopeKey = this.buildScopedKey(request, options.scope, idempotencyKey);
    const cacheKey = this.buildResponseCacheKey(scopeKey);
    const lockKey = this.buildLockKey(scopeKey);
    const fingerprint = this.buildFingerprint(
      this.stripBodyIdempotencyKey(request.body),
    );
    const cachedResponse = await this.getCachedResponse(cacheKey);

    if (cachedResponse) {
      this.assertMatchingFingerprint(cachedResponse.fingerprint, fingerprint);

      return this.buildReplayResponse(response, cachedResponse);
    }

    const lockClaimed = await this.claimRequest(
      lockKey,
      fingerprint,
      options.inFlightTtlMs ?? DEFAULT_LOCK_TTL_MS,
    );

    if (!lockClaimed) {
      throw new ConflictException(
        'A request with this idempotency key is already being processed.',
      );
    }

    try {
      const responseBody = await lastValueFrom(next.handle());
      // Controllers hand back `@Expose`-renamed DTO instances, and class
      // serialization runs *outside* this interceptor. Caching the raw instance
      // would make the cache backend JSON-encode its TypeScript property names,
      // so a replayed response would emit `displayName` where the live response
      // emitted `display_name`. Serializing with the same metadata before
      // caching keeps replays identical to the response they replace.
      const cachedRecord: CachedIdempotencyResponse = {
        fingerprint,
        responseBody: instanceToPlain(responseBody),
        statusCode: response.statusCode,
      };

      await this.cacheResponse(
        cacheKey,
        cachedRecord,
        options.responseTtlMs ?? DEFAULT_RESPONSE_TTL_MS,
      );
      response.setHeader(IDEMPOTENCY_STATUS_HEADER, 'created');

      return responseBody;
    }
    finally {
      await this.releaseLock(lockKey);
    }
  }

  private async claimRequest(
    lockKey: string,
    fingerprint: string,
    lockTtlMs: number,
  ): Promise<boolean> {
    if (this.redisClient) {
      try {
        const claimed = await this.redisClient.set(lockKey, fingerprint, {
          PX: lockTtlMs,
          NX: true,
        });

        return claimed === 'OK';
      }
      catch (error) {
        this.logger.warn(
          `Redis idempotency lock unavailable, falling back to in-memory coordination: ${this.toErrorMessage(error)}`,
        );
      }
    }

    const pendingFingerprint = this.pendingRequests.get(lockKey);

    if (pendingFingerprint) {
      this.assertMatchingFingerprint(pendingFingerprint, fingerprint);
      return false;
    }

    this.pendingRequests.set(lockKey, fingerprint);

    return true;
  }

  private async releaseLock(lockKey: string): Promise<void> {
    if (this.redisClient) {
      try {
        await this.redisClient.del(lockKey);
        return;
      }
      catch (error) {
        this.logger.warn(
          `Redis idempotency unlock failed, falling back to in-memory cleanup: ${this.toErrorMessage(error)}`,
        );
      }
    }

    this.pendingRequests.delete(lockKey);
  }

  private async getCachedResponse(
    cacheKey: string,
  ): Promise<CachedIdempotencyResponse | undefined> {
    try {
      return await this.cacheManager.get<CachedIdempotencyResponse>(cacheKey);
    }
    catch (error) {
      this.logger.warn(
        `Idempotency response cache unavailable, using in-memory fallback: ${this.toErrorMessage(error)}`,
      );

      return this.fallbackResponseCache.get(cacheKey);
    }
  }

  private async cacheResponse(
    cacheKey: string,
    cachedRecord: CachedIdempotencyResponse,
    ttlMs: number,
  ): Promise<void> {
    try {
      await this.cacheManager.set(cacheKey, cachedRecord, ttlMs);
      this.fallbackResponseCache.delete(cacheKey);
    }
    catch (error) {
      this.logger.warn(
        `Idempotency response cache write failed, storing in-memory fallback: ${this.toErrorMessage(error)}`,
      );
      this.fallbackResponseCache.set(cacheKey, cachedRecord);
    }
  }

  private buildReplayResponse(
    response: Response,
    cachedResponse: CachedIdempotencyResponse,
  ): unknown {
    response.status(cachedResponse.statusCode);
    response.setHeader(IDEMPOTENCY_STATUS_HEADER, 'cached');
    response.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');

    return cachedResponse.responseBody;
  }

  private assertMatchingFingerprint(
    actualFingerprint: string,
    expectedFingerprint: string,
  ): void {
    if (actualFingerprint !== expectedFingerprint) {
      throw new ConflictException(
        'The idempotency key has already been used with a different request payload.',
      );
    }
  }

  private buildResponseCacheKey(scopeKey: string): string {
    return `${scopeKey}:idempotency:response`;
  }

  private buildLockKey(scopeKey: string): string {
    return `${scopeKey}:idempotency:lock`;
  }

  private buildScopedKey(
    request: Request,
    scope: string,
    idempotencyKey: string,
  ): string {
    const requestWithUser = request as Request & {
      user?: { userId?: string; sub?: string };
    };
    const actorId =
      requestWithUser.user?.userId ?? requestWithUser.user?.sub ?? 'anonymous';
    const method = (request.method ?? 'UNKNOWN').toUpperCase();
    const target = request.originalUrl ?? request.url ?? 'unknown-target';
    const raw = `${scope}:${actorId}:${method}:${target}:${idempotencyKey}`;

    return createHash('sha256').update(raw).digest('hex');
  }

  private stripBodyIdempotencyKey(body: unknown): unknown {
    if (!body || typeof body !== 'object' || !('idempotency_key' in body)) {
      return body;
    }

    const { idempotency_key: _idempotencyKey, ...rest } = body as Record<
      string,
      unknown
    >;

    return rest;
  }

  private buildFingerprint(payload: unknown): string {
    return this.stableStringify(payload);
  }

  private stableStringify(value: unknown): string {
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.stableStringify(item)).join(',')}]`;
    }

    if (value instanceof Date) {
      return JSON.stringify(value.toISOString());
    }

    if (value && typeof value === 'object') {
      return `{${Object.entries(value)
        .sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey))
        .map(
          ([key, nestedValue]) =>
            `${JSON.stringify(key)}:${this.stableStringify(nestedValue)}`,
        )
        .join(',')}}`;
    }

    const serialized = JSON.stringify(value);

    // `JSON.stringify` returns undefined for values it cannot represent
    // (undefined, functions, symbols). Fingerprints must always be strings:
    // an undefined fingerprint would be handed to the cache as an undefined
    // value, which a Redis client rejects.
    return serialized === undefined ? 'null' : serialized;
  }

  private toErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown error';
  }
}
