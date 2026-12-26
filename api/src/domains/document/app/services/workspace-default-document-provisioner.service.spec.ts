import type { AuditService } from '~/integrations/audit/audit.service';
import type { DocumentCommandRepository } from '../ports/document-command.repository';
import { WorkspaceDefaultDocumentProvisionerService } from './workspace-default-document-provisioner.service';

describe('WorkspaceDefaultDocumentProvisionerService', () => {
  const createdDocument = { id: 'document-1' };
  const defaultContent = [
    { type: 'paragraph', content: [{ type: 'text', text: 'Welcome to your workspace.' }] },
  ];

  const createService = () => {
    const documentCommandRepository = {
      createDocument: jest.fn().mockReturnValue(createdDocument),
      saveDocument: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<DocumentCommandRepository>;
    const auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<AuditService>;
    const service = new WorkspaceDefaultDocumentProvisionerService(
      documentCommandRepository,
      auditService,
    );

    return { service, documentCommandRepository, auditService };
  };

  it('creates and saves the default workspace document and records its audit entry', async () => {
    const { service, documentCommandRepository, auditService } = createService();

    const result = await service.provisionDefaultDocument({
      workspaceId: 'workspace-1',
      ownerUserId: 'user-1',
    });

    expect(result).toEqual({ documentId: 'document-1' });
    expect(documentCommandRepository.createDocument).toHaveBeenCalledTimes(1);
    expect(documentCommandRepository.createDocument).toHaveBeenCalledWith({
      workspaceId: 'workspace-1',
      title: 'Home',
      contentFormat: 'blocknote_v1',
      contentJson: defaultContent,
      searchText: 'Welcome to your workspace.',
      sortKey: 0,
      createdByUserId: 'user-1',
      ownerUserId: 'user-1',
      updatedByUserId: 'user-1',
    });
    expect(documentCommandRepository.saveDocument).toHaveBeenCalledTimes(1);
    expect(documentCommandRepository.saveDocument).toHaveBeenCalledWith(createdDocument);
    expect(auditService.record).toHaveBeenCalledTimes(1);
    expect(auditService.record).toHaveBeenCalledWith({
      action: 'document.created',
      resourceType: 'document',
      resourceId: 'document-1',
      metadata: {
        workspaceId: 'workspace-1',
        source: 'workspace-bootstrap',
      },
    });
  });
});
