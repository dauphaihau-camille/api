import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateTeamspaceDto } from './update-teamspace.dto';

describe('UpdateTeamspaceDto', () => {
  const validateBody = (body: Record<string, unknown>) =>
    validate(plainToInstance(UpdateTeamspaceDto, body));

  it.each(['name', 'description', 'access_mode'])(
    'rejects explicit null %s',
    async (field) => {
      const errors = await validateBody({ version: 1, [field]: null });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe(field);
      expect(errors[0].constraints).toBeDefined();
    },
  );

  it('allows omitted optional fields', async () => {
    const errors = await validateBody({ version: 1 });

    expect(errors).toHaveLength(0);
  });

  it('allows valid optional values', async () => {
    const errors = await validateBody({
      version: 1,
      name: 'Product',
      description: 'Shared product documents and specs.',
      access_mode: 'open',
    });

    expect(errors).toHaveLength(0);
  });
});
