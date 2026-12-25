import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  ClassSerializerInterceptor,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { Client } from 'pg';
import { Logger, PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types';
import { setupApiDocs } from '../../src/platform/docs/setup-api-docs';
import { setupBullBoard } from '../../src/platform/docs/setup-bull-board';
import { GlobalExceptionFilter } from '../../src/platform/filters/global-exception.filter';
import { validationExceptionFactory } from '../../src/platform/http/validation-exception.factory';
import {
  API_GLOBAL_PREFIX,
  API_GLOBAL_PREFIX_OPTIONS,
} from '../../src/platform/http/api-global-prefix';
import { RequestLoggingInterceptor } from '../../src/platform/interceptors/request-logging.interceptor';
import { parseCorsAllowedOrigins } from '../../src/platform/config/cors.config';
import { ObservabilityService } from '../../src/platform/observability/observability.service';
import { BULLMQ_QUEUE } from '../../src/integrations/queue/infra/queue.constants';
import { RequestContextService } from '../../src/platform/request-context/request-context.service';
import { createTestDatabase, dropTestDatabase } from '../support/test-postgres';
import { expectMatchesContract } from '../support/openapi-contract';

jest.setTimeout(30_000);

const expectedMemberPermissions: string[] = [];
const requireModule = createRequire(__filename);

type AuthHttpResponse = {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
    display_name?: string;
    session_id: string;
    roles: string[];
    permissions: string[];
  };
};

type MeHttpResponse = {
  id: string;
  email: string;
  display_name?: string;
  session_id: string;
  roles: string[];
  permissions: string[];
};

describe('Auth flow (e2e)', () => {
  let app: INestApplication<App>;
  let originalEnv: NodeJS.ProcessEnv;
  let testDb: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    originalEnv = { ...process.env };
    testDb = await createTestDatabase();

    process.env.NODE_ENV = 'test';
    process.env.DB_HOST = testDb.rootConfig.host;
    process.env.DB_PORT = String(testDb.rootConfig.port);
    process.env.DB_USER = testDb.rootConfig.user;
    process.env.DB_PASSWORD = testDb.rootConfig.password;
    process.env.DB_NAME = testDb.dbName;
    process.env.JWT_ACCESS_SECRET = 'test-access-secret';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
    process.env.JWT_ACCESS_TTL = '15m';
    process.env.JWT_REFRESH_TTL = '7d';
    process.env.BCRYPT_SALT_ROUNDS = '4';
    process.env.CACHE_DRIVER = 'memory';
    process.env.RATE_LIMIT_DRIVER = 'memory';
    process.env.QUEUE_DRIVER = 'inline';
    process.env.STORAGE_DRIVER = 'local';
    const { AppModule } = requireModule('../../src/bootstrap/app.module');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bufferLogs: true });
    app.useLogger(app.get(Logger));
    await app.resolve(PinoLogger);
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    const corsAllowedOrigins = parseCorsAllowedOrigins(process.env);

    if (corsAllowedOrigins.length > 0) {
      app.enableCors({
        origin: corsAllowedOrigins,
        credentials: true,
      });
    }

    app.enableShutdownHooks();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    app.useGlobalFilters(
      new GlobalExceptionFilter(
        app.get(RequestContextService),
        await app.resolve(PinoLogger),
      ),
    );
    app.useGlobalInterceptors(
      new ClassSerializerInterceptor(app.get(Reflector)),
      new RequestLoggingInterceptor(
        app.get(RequestContextService),
        app.get(ObservabilityService),
        await app.resolve(PinoLogger),
      ),
    );
    app.setGlobalPrefix(API_GLOBAL_PREFIX, API_GLOBAL_PREFIX_OPTIONS);
    setupApiDocs(app);
    setupBullBoard(
      app,
      app.get(BULLMQ_QUEUE, { strict: false }),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    restoreProcessEnv(originalEnv);

    if (testDb) {
      await dropTestDatabase(testDb);
    }
  });

  async function grantPermissionToRole(
    roleKey: string,
    permissionKey: string,
  ): Promise<void> {
    const client = new Client({
      ...testDb.rootConfig,
      database: testDb.dbName,
    });

    await client.connect();

    try {
      await client.query(
        `
          INSERT INTO permissions (id, created_at, updated_at, key, name)
          VALUES ($1, now(), now(), $2, $3)
          ON CONFLICT (key) DO NOTHING
        `,
        [randomUUID(), permissionKey, permissionKey],
      );
      await client.query(
        `
          INSERT INTO role_permissions (
            id, created_at, updated_at, granted_at, role_id, permission_id
          )
          SELECT $1, now(), now(), now(), roles.id, permissions.id
          FROM roles, permissions
          WHERE roles.key = $2 AND permissions.key = $3
          ON CONFLICT (role_id, permission_id) DO NOTHING
        `,
        [randomUUID(), roleKey, permissionKey],
      );
    }
    finally {
      await client.end();
    }
  }

  it('registers, authenticates, refreshes, and revokes a session', async () => {
    const email = `member-${Date.now()}@example.com`;

    const registerResponse = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({
        email,
        password: 'password123',
        display_name: 'Member User',
      })
      .expect(201);
    const registerBody = registerResponse.body as AuthHttpResponse;

    expect(registerBody.access_token).toEqual(expect.any(String));
    expect(registerBody.refresh_token).toEqual(expect.any(String));
    expect(registerBody.user).toMatchObject({
      email,
      display_name: 'Member User',
      roles: ['member'],
      permissions: expectedMemberPermissions,
    });
    expect(registerResponse.headers['cache-control']).toBe('no-store');
    expect(String(registerResponse.headers['set-cookie'] ?? '')).toContain('accessToken=');
    expect(String(registerResponse.headers['set-cookie'] ?? '')).toContain('refreshToken=');
    expect(registerBody.user.id).toEqual(expect.any(String));
    expect(registerBody.user.session_id).toEqual(expect.any(String));
    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/register',
      status: 201,
      body: registerResponse.body,
    });

    const accessToken = registerBody.access_token;
    const refreshToken = registerBody.refresh_token;
    const sessionId = registerBody.user.session_id;

    const meResponse = await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const meBody = meResponse.body as MeHttpResponse;

    expect(meBody).toMatchObject({
      email,
      display_name: 'Member User',
      session_id: sessionId,
      roles: ['member'],
      permissions: expectedMemberPermissions,
    });
    expect(meResponse.headers['cache-control']).toBe('no-store');

    const loginResponse = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        email,
        password: 'password123',
      })
      .expect(200);
    const loginBody = loginResponse.body as AuthHttpResponse;

    expect(loginResponse.headers['cache-control']).toBe('no-store');
    expect(String(loginResponse.headers['set-cookie'] ?? '')).toContain('accessToken=');
    expect(String(loginResponse.headers['set-cookie'] ?? '')).toContain('refreshToken=');
    expect(loginBody.user.email).toBe(email);
    expect(loginBody.user.session_id).not.toBe(sessionId);
    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/login',
      status: 200,
      body: loginResponse.body,
    });

    const refreshResponse = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refresh_token: refreshToken })
      .expect(200);
    const refreshBody = refreshResponse.body as AuthHttpResponse;

    expect(refreshResponse.headers['cache-control']).toBe('no-store');
    expect(String(refreshResponse.headers['set-cookie'] ?? '')).toContain('accessToken=');
    expect(String(refreshResponse.headers['set-cookie'] ?? '')).toContain('refreshToken=');
    expect(refreshBody.access_token).toEqual(expect.any(String));
    expect(refreshBody.refresh_token).toEqual(expect.any(String));
    expect(refreshBody.user.email).toBe(email);
    expect(refreshBody.user.session_id).toBe(sessionId);
    expect(refreshBody.refresh_token).not.toBe(refreshToken);
    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/refresh',
      status: 200,
      body: refreshResponse.body,
    });

    const revokedRefreshResponse = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refresh_token: refreshToken })
      .expect(401);

    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/refresh',
      status: 401,
      body: revokedRefreshResponse.body,
    });

    const logoutResponse = await request(app.getHttpServer())
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${refreshBody.access_token}`)
      .expect(204);

    expect(logoutResponse.headers['cache-control']).toBe('no-store');

    await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${refreshBody.access_token}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refresh_token: refreshBody.refresh_token })
      .expect(401);
  });

  it('exposes passkey login options and authenticated passkey management', async () => {
    const optionsResponse = await request(app.getHttpServer())
      .post('/v1/auth/passkey/login/options')
      .set('X-Forwarded-For', '203.0.113.20')
      .send({})
      .expect(200);

    expect(optionsResponse.headers['cache-control']).toBe('no-store');
    expect(optionsResponse.body).toMatchObject({
      challenge_id: expect.any(String),
      options: {
        challenge: expect.any(String),
        rpId: 'localhost',
        userVerification: 'preferred',
      },
    });
    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/passkey/login/options',
      status: 200,
      body: optionsResponse.body,
    });

    await request(app.getHttpServer())
      .post('/v1/auth/passkeys/register/options')
      .set('X-Forwarded-For', '203.0.113.20')
      .send({})
      .expect(401);

    const email = `passkey-member-${Date.now()}@example.com`;
    const registerResponse = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .set('X-Forwarded-For', '203.0.113.20')
      .send({
        email,
        password: 'password123',
        display_name: 'Passkey Member',
      })
      .expect(201);
    const accessToken = (registerResponse.body as AuthHttpResponse).access_token;

    const listResponse = await request(app.getHttpServer())
      .get('/v1/auth/passkeys')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Forwarded-For', '203.0.113.20')
      .expect(200);

    expect(listResponse.body).toEqual({ passkeys: [] });
    expectMatchesContract({
      method: 'get',
      path: '/v1/auth/passkeys',
      status: 200,
      body: listResponse.body,
    });

    const beginRegistrationResponse = await request(app.getHttpServer())
      .post('/v1/auth/passkeys/register/options')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Forwarded-For', '203.0.113.20')
      .send({})
      .expect(200);

    expect(beginRegistrationResponse.headers['cache-control']).toBe('no-store');
    expect(beginRegistrationResponse.body).toMatchObject({
      challenge_id: expect.any(String),
      options: {
        challenge: expect.any(String),
        rp: {
          id: 'localhost',
          name: 'Camille',
        },
        user: {
          name: email,
        },
        excludeCredentials: [],
      },
    });
    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/passkeys/register/options',
      status: 200,
      body: beginRegistrationResponse.body,
    });

    const missingPasskeyResponse = await request(app.getHttpServer())
      .delete(`/v1/auth/passkeys/${randomUUID()}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Forwarded-For', '203.0.113.20')
      .expect(404);

    expect(missingPasskeyResponse.body).toMatchObject({
      code: 'PASSKEY_NOT_FOUND',
      message: 'Passkey was not found',
    });
    expectMatchesContract({
      method: 'delete',
      path: '/v1/auth/passkeys/{id}',
      status: 404,
      body: missingPasskeyResponse.body,
    });

    await request(app.getHttpServer())
      .patch(`/v1/auth/passkeys/${randomUUID()}`)
      .set('X-Forwarded-For', '203.0.113.20')
      .send({ device_label: 'My key' })
      .expect(401);

    const invalidRenameResponse = await request(app.getHttpServer())
      .patch(`/v1/auth/passkeys/${randomUUID()}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Forwarded-For', '203.0.113.20')
      .send({ device_label: '   ' })
      .expect(400);

    expect(invalidRenameResponse.body).toMatchObject({
      status_code: 400,
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
    });
    expectMatchesContract({
      method: 'patch',
      path: '/v1/auth/passkeys/{id}',
      status: 400,
      body: invalidRenameResponse.body,
    });

    const missingRenameResponse = await request(app.getHttpServer())
      .patch(`/v1/auth/passkeys/${randomUUID()}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Forwarded-For', '203.0.113.20')
      .send({ device_label: 'My key' })
      .expect(404);

    expect(missingRenameResponse.headers['cache-control']).toBe('no-store');
    expect(missingRenameResponse.body).toMatchObject({
      code: 'PASSKEY_NOT_FOUND',
      message: 'Passkey was not found',
    });
    expectMatchesContract({
      method: 'patch',
      path: '/v1/auth/passkeys/{id}',
      status: 404,
      body: missingRenameResponse.body,
    });

    const invalidChallengeResponse = await request(app.getHttpServer())
      .post('/v1/auth/passkey/login/verify')
      .set('X-Forwarded-For', '203.0.113.20')
      .send({
        challenge_id: randomUUID(),
        credential: {},
      })
      .expect(401);

    expect(invalidChallengeResponse.body).toMatchObject({
      code: 'INVALID_WEBAUTHN_CHALLENGE',
      message: 'WebAuthn challenge is invalid or has expired',
    });
    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/passkey/login/verify',
      status: 401,
      body: invalidChallengeResponse.body,
    });
  });

  it('returns the documented USER_NOT_FOUND code for a missing user', async () => {
    const email = `missing-user-${Date.now()}@example.com`;

    await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({
        email,
        password: 'password123',
        display_name: 'Missing User Probe',
      })
      .expect(201);

    await grantPermissionToRole('member', 'users.read');

    const loginResponse = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({
        email,
        password: 'password123',
      })
      .expect(200);

    const missingUserId = randomUUID();
    const response = await request(app.getHttpServer())
      .get(`/v1/users/${missingUserId}`)
      .set('Authorization', `Bearer ${(loginResponse.body as AuthHttpResponse).access_token}`)
      .expect(404);

    expect(response.body).toMatchObject({
      status_code: 404,
      code: 'USER_NOT_FOUND',
      message: 'User was not found',
      request_id: expect.any(String),
    });
    expect(response.body).not.toHaveProperty('error');
    expect(response.body).not.toHaveProperty('timestamp');
    expect(response.body).not.toHaveProperty('path');
    expect(response.headers['x-request-id']).toBe(response.body.request_id);
    expectMatchesContract({
      method: 'get',
      path: `/v1/users/${missingUserId}`,
      status: 404,
      body: response.body,
    });
  });

  it('returns the VALIDATION_FAILED envelope for an invalid body', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({
        email: 'not-an-email',
        password: 'password123',
        display_name: 'Invalid Email Probe',
      })
      .expect(400);

    expect(response.body).toMatchObject({
      status_code: 400,
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
      request_id: expect.any(String),
      details: {
        fields: [
          { field: 'email', messages: expect.arrayContaining(['email must be an email']) },
        ],
      },
    });
    expect(response.headers['x-request-id']).toBe(response.body.request_id);
    expectMatchesContract({
      method: 'post',
      path: '/v1/auth/register',
      status: 400,
      body: response.body,
    });
  });

  it('exposes a health endpoint without a global API prefix', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);
    const responseBody = response.body as unknown as {
      status: string;
      timestamp: string;
    };

    expect(responseBody.status).toBe('ok');
    expect(responseBody.timestamp).toEqual(expect.any(String));
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('exposes a liveness endpoint without dependency checks or a global API prefix', async () => {
    const response = await request(app.getHttpServer())
      .get('/health/live')
      .expect(200);

    expect(response.body).toEqual({
      status: 'ok',
      timestamp: expect.any(String),
    });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('applies stricter route-specific rate limits for register, login, and refresh', async () => {
    const registerIp = '203.0.113.10';
    const registerEmailPrefix = `rate-limit-register-${Date.now()}`;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(app.getHttpServer())
        .post('/v1/auth/register')
        .set('X-Forwarded-For', registerIp)
        .send({
          email: `${registerEmailPrefix}-${attempt}@example.com`,
          password: 'password123',
          display_name: `Register Attempt ${attempt + 1}`,
        })
        .expect(201);
    }

    const blockedRegisterResponse = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .set('X-Forwarded-For', registerIp)
      .send({
        email: `${registerEmailPrefix}-blocked@example.com`,
        password: 'password123',
        display_name: 'Blocked Register Attempt',
      })
      .expect(429);

    expect(blockedRegisterResponse.body).toMatchObject({
      status_code: 429,
      message: 'Too many requests.',
    });

    const loginIp = '203.0.113.11';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .set('X-Forwarded-For', loginIp)
        .send({
          email: 'missing-user@example.com',
          password: 'password123',
        })
        .expect(401);
    }

    const blockedLoginResponse = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .set('X-Forwarded-For', loginIp)
      .send({
        email: 'missing-user@example.com',
        password: 'password123',
      })
      .expect(429);

    expect(blockedLoginResponse.body).toMatchObject({
      status_code: 429,
      message: 'Too many requests.',
    });

    const refreshIp = '203.0.113.12';

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .set('X-Forwarded-For', refreshIp)
        .send({
          refresh_token: 'invalid-refresh-token-value-1234567890',
        })
        .expect(401);
    }

    const blockedRefreshResponse = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .set('X-Forwarded-For', refreshIp)
      .send({
        refresh_token: 'invalid-refresh-token-value-1234567890',
      })
      .expect(429);

    expect(blockedRefreshResponse.body).toMatchObject({
      status_code: 429,
      message: 'Too many requests.',
    });
  });
});

function restoreProcessEnv(originalEnv: NodeJS.ProcessEnv) {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  }

  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      delete process.env[key];
      continue;
    }

    process.env[key] = value;
  }
}
