import type { TeamspaceAccessMode } from '~/domains/teamspace/domain/enums/teamspace-access-mode.enum';

export interface WorkspaceReference {
  id: string;
}

export interface UserReference {
  id: string;
  email: string;
  displayName?: string;
}

export interface TeamspaceReference {
  id: string;
  name: string;
  accessMode: TeamspaceAccessMode;
}
