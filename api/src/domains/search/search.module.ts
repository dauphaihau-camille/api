import { Module } from '@nestjs/common';
import { DocumentModule } from '../document/document.module';
import { DocumentAccessResolver } from '../document/app/policies/document-access.resolver';
import { TeamspaceModule } from '../teamspace/teamspace.module';
import { UserModule } from '../user/user.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { SearchController } from './api/rest/search.controller';
import { SearchRepository } from './app/ports/search.repository';
import { SearchWorkspaceDocumentsUseCase } from './app/use-cases/search-workspace-documents.use-case';
import { MikroOrmSearchRepository } from './infra/mikro-orm-search.repository';

@Module({
  imports: [
    DocumentModule,
    TeamspaceModule,
    UserModule,
    WorkspaceModule,
  ],
  controllers: [SearchController],
  providers: [
    SearchWorkspaceDocumentsUseCase,
    DocumentAccessResolver,
    {
      provide: SearchRepository,
      useClass: MikroOrmSearchRepository,
    },
  ],
  exports: [SearchRepository],
})
export class SearchModule {}
