import type { Cache } from 'cache-manager';
import { Expose, instanceToPlain } from 'class-transformer';
import {
  ConflictException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { lastValueFrom, of } from 'rxjs';
import { IdempotencyKeyInterceptor } from './idempotency-key.interceptor';

type RedisClientMock = {
  set: jest.Mock;
  del: jest.Mock;
};

interface HttpContextOptions {
  idempotencyKey?: string;
  body?: unknown;
  statusCode?: number;
  method?: string;
  originalUrl?: string;
  user?: { userId?: string; sub?: string };
}

class RegisterResponseDto {
  @Expose({ name: 'access_token' })
  accessToken: string;

  @Expose({ name: 'display_name' })
  displayName: string;

  constructor(accessToken: string, displayName: string) {
    this.accessToken = accessToken;
    this.displayName = displayName;
  }
}

describe('IdempotencyKeyInterceptor', () => {
  const payload = {
    email: 'member@example.com',
    password: 'password123',
    displayName: 'Member User',
  };
  const fingerprint =
    '{"displayName":"Member User","email":"member@example.com","password":"password123"}';
  const options = {
    scope: 'auth:register',
  };

  function scopedKey(
    idempotencyKey: string,
    {
      scope = options.scope,
      actorId = 'anonymous',
      method = 'POST',
      originalUrl = '/auth/register',
    }: {
      scope?: string;
      actorId?: string;
      method?: string;
      originalUrl?: string;
    } = {},
  ): string {
    return createHash('sha256')
      .update(`${scope}:${actorId}:${method}:${originalUrl}:${idempotencyKey}`)
      .digest('hex');
  }

  function createHttpContext({
    idempotencyKey,
    body = payload,
    statusCode = 201,
    method = 'POST',
    originalUrl = '/auth/register',
    user,
  }: HttpContextOptions = {}): {
    context: ExecutionContext;
    request: Pick<Request, 'body' | 'header' | 'method' | 'originalUrl'>;
    response: Pick<Response, 'statusCode' | 'status' | 'setHeader'>;
  } {
    const request = {
      body,
      method,
      originalUrl,
      user,
      header: ((name: string) =>
        name.toLowerCase() === 'idempotency-key' ? idempotencyKey : undefined) as
        Request['header'],
    } as Pick<Request, 'body' | 'header' | 'method' | 'originalUrl'>;
    const response: Pick<Response, 'statusCode' | 'status' | 'setHeader'> = {
      statusCode,
      status: jest.fn().mockReturnThis(),
      setHeader: jest.fn(),
    };
    const handler = () => undefined;

    return {
      request,
      response,
      context: {
        getHandler: () => handler,
        switchToHttp: () => ({
          getRequest: () => request,
          getResponse: () => response,
        }),
      } as unknown as ExecutionContext,
    };
  }

  function createReflector(): Pick<Reflector, 'get'> {
    return {
      get: jest.fn().mockReturnValue(options),
    };
  }

  function createMapCache(): {
    get: jest.Mock;
    set: jest.Mock;
    store: Map<string, unknown>;
  } {
    const store = new Map<string, unknown>();

    return {
      store,
      get: jest.fn(async (key: string) => store.get(key)),
      set: jest.fn(async (key: string, value: unknown) => {
        store.set(key, value);
      }),
    };
  }

  it('passes through when idempotency metadata is missing', async () => {
    const cacheManager: Pick<jest.Mocked<Cache>, 'get' | 'set'> = {
      get: jest.fn(),
      set: jest.fn(),
    };
    const reflector: Pick<Reflector, 'get'> = {
      get: jest.fn().mockReturnValue(undefined),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      reflector as Reflector,
      cacheManager as unknown as Cache,
      null,
    );
    const { context } = createHttpContext({ idempotencyKey: 'register-1' });
    const next: CallHandler = {
      handle: jest.fn(() => of({ accessToken: 'access-token' })),
    };

    const result = await lastValueFrom(interceptor.intercept(context, next));

    expect(result).toEqual({ accessToken: 'access-token' });
    expect(next.handle).toHaveBeenCalledTimes(1);
    expect(cacheManager.get).not.toHaveBeenCalled();
  });

  it('passes through when no idempotency key is provided in header or body', async () => {
    const cacheManager: Pick<jest.Mocked<Cache>, 'get' | 'set'> = {
      get: jest.fn(),
      set: jest.fn(),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      null,
    );
    const { context } = createHttpContext();
    const next: CallHandler = {
      handle: jest.fn(() => of({ accessToken: 'access-token' })),
    };

    const result = await lastValueFrom(interceptor.intercept(context, next));

    expect(result).toEqual({ accessToken: 'access-token' });
    expect(next.handle).toHaveBeenCalledTimes(1);
    expect(cacheManager.get).not.toHaveBeenCalled();
  });

  it('accepts the idempotency key from body field idempotency_key when header is absent', async () => {
    const cacheManager = createMapCache();
    const redisClient: RedisClientMock = {
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      redisClient as never,
    );
    const { context } = createHttpContext({
      body: { ...payload, idempotency_key: ' body-key ' },
    });
    const next: CallHandler = {
      handle: jest.fn(() => of({ accessToken: 'fresh-token' })),
    };

    const result = await lastValueFrom(interceptor.intercept(context, next));

    const scopeKey = scopedKey('body-key');

    expect(result).toEqual({ accessToken: 'fresh-token' });
    expect(cacheManager.get).toHaveBeenCalledWith(
      `${scopeKey}:idempotency:response`,
    );
    expect(redisClient.set).toHaveBeenCalledWith(
      `${scopeKey}:idempotency:lock`,
      fingerprint,
      { PX: 30000, NX: true },
    );
    expect(cacheManager.set).toHaveBeenCalledWith(
      `${scopeKey}:idempotency:response`,
      expect.objectContaining({
        fingerprint,
        responseBody: { accessToken: 'fresh-token' },
        statusCode: 201,
      }),
      86400000,
    );
  });

  it('replays a cached response for the same idempotency key and payload', async () => {
    const cacheManager: Pick<jest.Mocked<Cache>, 'get' | 'set'> = {
      get: jest.fn().mockResolvedValue({
        fingerprint,
        responseBody: { accessToken: 'cached-token' },
        statusCode: 201,
      }),
      set: jest.fn(),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      null,
    );
    const { context, response } = createHttpContext({
      idempotencyKey: 'register-1',
    });
    const next: CallHandler = {
      handle: jest.fn(() => of({ accessToken: 'fresh-token' })),
    };

    const result = await lastValueFrom(interceptor.intercept(context, next));

    expect(result).toEqual({ accessToken: 'cached-token' });
    expect(next.handle).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(201);
    expect(response.setHeader).toHaveBeenCalledWith(
      'Idempotency-Status',
      'cached',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Idempotency-Replayed',
      'true',
    );
  });

  it('rejects reuse of the same idempotency key with a different payload', async () => {
    const cacheManager: Pick<jest.Mocked<Cache>, 'get' | 'set'> = {
      get: jest.fn().mockResolvedValue({
        fingerprint: '{"email":"member@example.com","password":"password123"}',
        responseBody: { accessToken: 'cached-token' },
        statusCode: 201,
      }),
      set: jest.fn(),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      null,
    );
    const { context } = createHttpContext({
      idempotencyKey: 'register-1',
      body: {
        email: 'member@example.com',
        password: 'password123',
        displayName: 'Different Name',
      },
    });

    await expect(
      lastValueFrom(
        interceptor.intercept(context, {
          handle: jest.fn(() => of({ accessToken: 'fresh-token' })),
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('stores the first successful response and releases the redis lock', async () => {
    const cacheManager: Pick<jest.Mocked<Cache>, 'get' | 'set'> = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
    };
    const redisClient: RedisClientMock = {
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      redisClient as never,
    );
    const { context, response } = createHttpContext({
      idempotencyKey: 'register-1',
    });
    const next: CallHandler = {
      handle: jest.fn(() => of({ accessToken: 'fresh-token' })),
    };

    const result = await lastValueFrom(interceptor.intercept(context, next));

    const scopeKey = scopedKey('register-1');

    expect(result).toEqual({ accessToken: 'fresh-token' });
    expect(redisClient.set).toHaveBeenCalledWith(
      `${scopeKey}:idempotency:lock`,
      fingerprint,
      { PX: 30000, NX: true },
    );
    expect(cacheManager.set).toHaveBeenCalledWith(
      `${scopeKey}:idempotency:response`,
      expect.objectContaining({
        responseBody: { accessToken: 'fresh-token' },
        statusCode: 201,
      }),
      86400000,
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Idempotency-Status',
      'created',
    );
    expect(redisClient.del).toHaveBeenCalledWith(
      `${scopeKey}:idempotency:lock`,
    );
  });

  it('isolates cached entries by actor and route for the same key', async () => {
    const cacheManager = createMapCache();
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      null,
    );

    const first = createHttpContext({
      idempotencyKey: 'shared-key',
      user: { userId: 'user-a' },
    });
    const otherActor = createHttpContext({
      idempotencyKey: 'shared-key',
      originalUrl: '/auth/register',
      user: { userId: 'user-b' },
    });
    const otherRoute = createHttpContext({
      idempotencyKey: 'shared-key',
      originalUrl: '/auth/password',
      user: { userId: 'user-a' },
    });

    const firstResult = await lastValueFrom(
      interceptor.intercept(first.context, {
        handle: jest.fn(() => of({ accessToken: 'user-a-token' })),
      }),
    );
    const otherActorResult = await lastValueFrom(
      interceptor.intercept(otherActor.context, {
        handle: jest.fn(() => of({ accessToken: 'user-b-token' })),
      }),
    );
    const otherRouteResult = await lastValueFrom(
      interceptor.intercept(otherRoute.context, {
        handle: jest.fn(() => of({ accessToken: 'route-token' })),
      }),
    );

    expect(firstResult).toEqual({ accessToken: 'user-a-token' });
    expect(otherActorResult).toEqual({ accessToken: 'user-b-token' });
    expect(otherRouteResult).toEqual({ accessToken: 'route-token' });

    // Same key, actor and route replays the original actor's response.
    const replay = await lastValueFrom(
      interceptor.intercept(first.context, {
        handle: jest.fn(() => of({ accessToken: 'fresh-token' })),
      }),
    );

    expect(replay).toEqual({ accessToken: 'user-a-token' });
    expect(cacheManager.store.has(`${scopedKey('shared-key', { actorId: 'user-a' })}:idempotency:response`)).toBe(true);
    expect(cacheManager.store.has(`${scopedKey('shared-key', { actorId: 'user-b' })}:idempotency:response`)).toBe(true);
    expect(cacheManager.store.has(`${scopedKey('shared-key', { actorId: 'user-a', originalUrl: '/auth/password' })}:idempotency:response`)).toBe(true);
  });

  it('returns the live response and caches a class-transformer plain copy so replays keep @Expose names', async () => {
    const cacheManager = createMapCache();
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      null,
    );
    const { context } = createHttpContext({
      idempotencyKey: 'register-1',
      body: {
        email: 'member@example.com',
        password: 'password123',
        display_name: 'Member User',
      },
    });
    const liveResponse = new RegisterResponseDto('live-token', 'Member User');
    const next: CallHandler = {
      handle: jest.fn(() => of(liveResponse)),
    };

    const liveResult = await lastValueFrom(interceptor.intercept(context, next));

    expect(liveResult).toBe(liveResponse);
    expect(instanceToPlain(liveResult)).toEqual({
      access_token: 'live-token',
      display_name: 'Member User',
    });

    const scopeKey = scopedKey('register-1');
    expect(cacheManager.set).toHaveBeenCalledWith(
      `${scopeKey}:idempotency:response`,
      expect.objectContaining({
        responseBody: instanceToPlain(liveResponse),
      }),
      86400000,
    );

    const replayResult = await lastValueFrom(
      interceptor.intercept(context, {
        handle: jest.fn(() => of(new RegisterResponseDto('fresh-token', 'Member User'))),
      }),
    );

    expect(replayResult).toEqual({
      access_token: 'live-token',
      display_name: 'Member User',
    });
  });

  it('rejects a duplicate request while the same key is already in flight', async () => {
    const cacheManager: Pick<jest.Mocked<Cache>, 'get' | 'set'> = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn(),
    };
    const redisClient: RedisClientMock = {
      set: jest.fn().mockResolvedValue(null),
      del: jest.fn(),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      redisClient as never,
    );
    const { context } = createHttpContext({
      idempotencyKey: 'register-1',
    });

    await expect(
      lastValueFrom(
        interceptor.intercept(context, {
          handle: jest.fn(() => of({ accessToken: 'fresh-token' })),
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('falls back to in-memory locking and response caching when redis-backed storage fails', async () => {
    const cacheManager: Pick<jest.Mocked<Cache>, 'get' | 'set'> = {
      get: jest.fn().mockRejectedValue(new Error('cache unavailable')),
      set: jest.fn().mockRejectedValue(new Error('cache unavailable')),
    };
    const redisClient: RedisClientMock = {
      set: jest.fn().mockRejectedValue(new Error('redis unavailable')),
      del: jest.fn().mockRejectedValue(new Error('redis unavailable')),
    };
    const interceptor = new IdempotencyKeyInterceptor(
      createReflector() as Reflector,
      cacheManager as unknown as Cache,
      redisClient as never,
    );
    const { context } = createHttpContext({
      idempotencyKey: 'register-1',
    });
    const next: CallHandler = {
      handle: jest.fn(() => of({ accessToken: 'fresh-token' })),
    };

    const firstResult = await lastValueFrom(interceptor.intercept(context, next));
    const secondResult = await lastValueFrom(interceptor.intercept(context, {
      handle: jest.fn(() => of({ accessToken: 'second-token' })),
    }));

    expect(firstResult).toEqual({ accessToken: 'fresh-token' });
    expect(secondResult).toEqual({ accessToken: 'fresh-token' });
    expect(next.handle).toHaveBeenCalledTimes(1);
  });
});
