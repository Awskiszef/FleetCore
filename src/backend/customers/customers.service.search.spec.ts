import { CustomersService } from './customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { GusLookupService } from './gus.service';

describe('CustomersService mechanic search', () => {
  it('wyszukuje mechanikowi klientów wyłącznie po nazwie', async () => {
    const prisma = {
      customer: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const service = new CustomersService(
      prisma as unknown as PrismaService,
      {} as GusLookupService,
    );

    await service.findAll(
      { search: '600700800', page: 1, limit: 20 },
      { sub: 'mech-1', role: 'MECHANIC' },
    );

    const where = prisma.customer.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { fullName: { contains: '600700800', mode: 'insensitive' } },
      { companyName: { contains: '600700800', mode: 'insensitive' } },
    ]);
    expect(JSON.stringify(where.OR)).not.toContain('phone');
    expect(JSON.stringify(where.OR)).not.toContain('email');
  });
});
