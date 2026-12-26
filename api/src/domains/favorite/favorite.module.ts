import { MikroOrmModule } from '@mikro-orm/nestjs';
import { forwardRef, Module } from '@nestjs/common';
import { DocumentModule } from '../document/document.module';
import { AuditModule } from '../../integrations/audit/audit.module';
import { TeamspaceModule } from '../teamspace/teamspace.module';
import { UserModule } from '../user/user.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { FavoriteController } from './api/rest/favorite.controller';
import { AddDocumentFavoriteUseCase } from './app/use-cases/add-document-favorite.use-case';
import { GetFavoriteStatusUseCase } from './app/use-cases/get-favorite-status.use-case';
import { ListWorkspaceFavoritesUseCase } from './app/use-cases/list-workspace-favorites.use-case';
import { RemoveDocumentFavoriteUseCase } from './app/use-cases/remove-document-favorite.use-case';
import { FavoriteRepository } from './app/ports/favorite.repository';
import { MikroOrmFavoriteRepository } from './infra/mikro-orm-favorite.repository';
import { DocumentFavoriteEntity } from './infra/persistence/entities/document-favorite.entity';

@Module({
  imports: [
    AuditModule,
    forwardRef(() => DocumentModule),
    TeamspaceModule,
    UserModule,
    WorkspaceModule,
    MikroOrmModule.forFeature([DocumentFavoriteEntity]),
  ],
  controllers: [FavoriteController],
  providers: [
    ListWorkspaceFavoritesUseCase,
    GetFavoriteStatusUseCase,
    AddDocumentFavoriteUseCase,
    RemoveDocumentFavoriteUseCase,
    {
      provide: FavoriteRepository,
      useClass: MikroOrmFavoriteRepository,
    },
  ],
  exports: [FavoriteRepository],
})
export class FavoriteModule {}
