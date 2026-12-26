import { Injectable } from '@nestjs/common';
import type {
  ProvisionDefaultWorkspaceDocumentInput,
} from '~/domains/workspace/app/ports/workspace-default-document-provisioner';
import { WorkspaceDefaultDocumentProvisioner } from '~/domains/workspace/app/ports/workspace-default-document-provisioner';
import { AuditService } from '~/integrations/audit/audit.service';
import { DEFAULT_CONTENT_FORMAT } from '../constants/document.constants';
import { DocumentCommandRepository } from '../ports/document-command.repository';
import { extractDocumentSearchText } from '../utils/document-search-text.util';

const DEFAULT_WORKSPACE_DOCUMENT = {
  title: 'Home',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Welcome to your workspace.' }] },
  ],
} as const;

@Injectable()
export class WorkspaceDefaultDocumentProvisionerService
implements WorkspaceDefaultDocumentProvisioner {
  constructor(
    private readonly documentCommandRepository: DocumentCommandRepository,
    private readonly auditService: AuditService,
  ) {}

  async provisionDefaultDocument(
    input: ProvisionDefaultWorkspaceDocumentInput,
  ): Promise<{ documentId: string }> {
    const { ownerUserId, workspaceId } = input;
    const contentJson = [...DEFAULT_WORKSPACE_DOCUMENT.content];
    const document = this.documentCommandRepository.createDocument({
      workspaceId,
      title: DEFAULT_WORKSPACE_DOCUMENT.title,
      contentFormat: DEFAULT_CONTENT_FORMAT,
      contentJson,
      searchText: extractDocumentSearchText(contentJson),
      sortKey: 0,
      createdByUserId: ownerUserId,
      ownerUserId,
      updatedByUserId: ownerUserId,
    });

    await this.documentCommandRepository.saveDocument(document);

    await this.auditService.record({
      action: 'document.created',
      resourceType: 'document',
      resourceId: document.id,
      metadata: {
        workspaceId,
        source: 'workspace-bootstrap',
      },
    });

    return { documentId: document.id };
  }
}
