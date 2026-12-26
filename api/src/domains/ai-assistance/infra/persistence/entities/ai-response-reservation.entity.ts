import {
  Entity,
  Enum,
  ManyToOne,
  Property,
} from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';

export type AiResponseReservationStatus = 'reserved' | 'consumed' | 'released';

export interface AiResponseReservationWorkspaceReference {
  id: string;
}

@Entity({ tableName: 'ai_response_reservations' })
export class AiResponseReservationEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: AiResponseReservationWorkspaceReference;

  @Enum({ fieldName: 'status', items: ['reserved', 'consumed', 'released'] })
  status: AiResponseReservationStatus = 'reserved';

  @Property({ fieldName: 'expires_at' })
  expiresAt!: Date;
}
