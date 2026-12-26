import { MikroOrmModule } from '@mikro-orm/nestjs';
import { forwardRef, Module } from '@nestjs/common';
import { CacheModule } from '../../integrations/cache/cache.module';
import { QueueModule } from '../../integrations/queue/queue.module';
import { StorageModule } from '../../integrations/storage/storage.module';
import { AuthModule } from '../auth/auth.module';
import { UserAccountStore } from './app/ports/user-account.repository';
import { UserRepository } from './app/ports/user.repository';
import { CreateUserUseCase } from './app/use-cases/create-user.use-case';
import { GetUserByIdUseCase } from './app/use-cases/get-user-by-id.use-case';
import { ListUsersUseCase } from './app/use-cases/list-users.use-case';
import { UpdateUserUseCase } from './app/use-cases/update-user.use-case';
import { UserController } from './api/rest/user.controller';
import { MikroOrmUserAccountRepository } from './infra/mikro-orm-user-account.repository';
import { MikroOrmUserRepository } from './infra/mikro-orm-user.repository';
import { UserEntity } from './infra/persistence/entities/user.entity';
import { InvalidateUserCacheOnUserCreatedListener } from './listeners/invalidate-user-cache-on-user-created.listener';
import { InvalidateUserCacheOnUserUpdatedListener } from './listeners/invalidate-user-cache-on-user-updated.listener';
import { SendWelcomeEmailOnUserCreatedListener } from './listeners/send-welcome-email-on-user-created.listener';

@Module({
  imports: [
    forwardRef(() => AuthModule),
    CacheModule,
    QueueModule,
    StorageModule,
    MikroOrmModule.forFeature([UserEntity]),
  ],
  controllers: [UserController],
  providers: [
    {
      provide: UserRepository,
      useClass: MikroOrmUserRepository,
    },
    {
      provide: UserAccountStore,
      useClass: MikroOrmUserAccountRepository,
    },
    CreateUserUseCase,
    GetUserByIdUseCase,
    ListUsersUseCase,
    UpdateUserUseCase,
    InvalidateUserCacheOnUserCreatedListener,
    InvalidateUserCacheOnUserUpdatedListener,
    SendWelcomeEmailOnUserCreatedListener,
  ],
  exports: [UserRepository, UserAccountStore],
})
export class UserModule {}
