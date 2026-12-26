import type {
  ListUsersQuery,
  ListUsersRepositoryResult,
  UserSummary,
} from '../user.types';

export abstract class UserRepository {
  abstract findAll(query: ListUsersQuery): Promise<ListUsersRepositoryResult>;
  abstract findById(id: string): Promise<UserSummary | null>;
  abstract findSummariesByIds(ids: string[]): Promise<UserSummary[]>;
  abstract findSummaryByEmail(email: string): Promise<UserSummary | null>;
}
