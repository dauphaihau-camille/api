import { MikroOrmModule } from '@mikro-orm/nestjs';
import { forwardRef, Module } from '@nestjs/common';
import { DocumentAccessResolver } from '../document/app/policies/document-access.resolver';
import { DocumentModule } from '../document/document.module';
import { AuditModule } from '../../integrations/audit/audit.module';
import { UserModule } from '../user/user.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { PublishController } from './api/rest/publish.controller';
import { PublishRepository } from './app/ports/publish.repository';
import { GetPublicDocumentUseCase } from './app/use-cases/get-public-document.use-case';
import { GetPublishStatusUseCase } from './app/use-cases/get-publish-status.use-case';
import { PublishDocumentUseCase } from './app/use-cases/publish-document.use-case';
import { UnpublishDocumentUseCase } from './app/use-cases/unpublish-document.use-case';
import { MikroOrmPublishRepository } from './infra/mikro-orm-publish.repository';
import { PublishedDocumentEntity } from './infra/persistence/entities/published-document.entity';

@Module({
  imports: [
    AuditModule,
    forwardRef(() => DocumentModule),
    forwardRef(() => WorkspaceModule),
    UserModule,
    MikroOrmModule.forFeature([PublishedDocumentEntity]),
  ],
  controllers: [PublishController],
  providers: [
    {
      provide: PublishRepository,
      useClass: MikroOrmPublishRepository,
    },
    GetPublicDocumentUseCase,
    GetPublishStatusUseCase,
    PublishDocumentUseCase,
    UnpublishDocumentUseCase,
    DocumentAccessResolver,
  ],
  exports: [PublishRepository],
})
export class PublishModule {}
