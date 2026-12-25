import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createPaginatedResponse } from '../common/pagination/paginated-response';

@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: {
    page?: number;
    limit?: number;
    entity?: string;
    action?: string;
    search?: string;
  }) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 25, 1), 100);
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {};
    if (query.entity?.trim()) {
      where.entity = query.entity.trim();
    }
    if (query.action?.trim()) {
      where.action = { contains: query.action.trim(), mode: 'insensitive' };
    }
    if (query.search?.trim()) {
      where.OR = [
        { action: { contains: query.search.trim(), mode: 'insensitive' } },
        { entity: { contains: query.search.trim(), mode: 'insensitive' } },
        { entityId: { contains: query.search.trim(), mode: 'insensitive' } },
      ];
    }

    const [logs, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const userIds = Array.from(
      new Set(
        logs.map((l) => l.userId).filter((id): id is string => Boolean(id)),
      ),
    );

    const users =
      userIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, fullName: true, email: true, role: true },
          })
        : [];

    const userMap = new Map(users.map((u) => [u.id, u]));

    const enriched = logs.map((log) => ({
      ...log,
      user: log.userId ? userMap.get(log.userId) || null : null,
    }));

    return createPaginatedResponse(enriched, total, page, limit);
  }
}
