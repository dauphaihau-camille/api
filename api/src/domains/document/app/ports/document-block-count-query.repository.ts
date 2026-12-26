export abstract class DocumentBlockCountQueryRepository {
  abstract countWorkspaceBlocks(workspaceId: string): Promise<number>;
}
