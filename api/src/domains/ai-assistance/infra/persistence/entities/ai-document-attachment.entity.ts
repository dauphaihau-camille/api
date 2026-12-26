import { Entity, ManyToOne, Property } from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import { AiChatTurnEntity } from './ai-chat-turn.entity';

export interface AiDocumentAttachmentDocumentReference {
  id: string;
}

@Entity({ tableName: 'ai_chat_turn_document_attachments' })
export class AiDocumentAttachmentEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne(() => AiChatTurnEntity, { fieldName: 'turn_id' })
  turn!: AiChatTurnEntity;

  @ManyToOne('DocumentEntity', { fieldName: 'document_id' })
  document!: AiDocumentAttachmentDocumentReference;

  @Property({ fieldName: 'title' })
  title!: string;
}
