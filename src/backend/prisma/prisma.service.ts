import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

const MODELS_WITH_DELETED_AT = new Set([
  'User',
  'Customer',
  'Vehicle',
  'RepairOrder',
  'Part',
  'FleetVehicle',
  'Supplier',
  'Estimate',
  'Appointment',
]);

type MiddlewareArgs = {
  where?: Record<string, unknown>;
  data?: Record<string, unknown>;
  include?: Record<string, unknown>;
};

// Relacje 1:N wiodące do modeli obsługujących miękkie usuwanie (`deletedAt`).
const SOFT_DELETABLE_TO_MANY_RELATIONS: Record<string, string[]> = {
  Customer: ['vehicles', 'repairOrders', 'appointments'],
  Vehicle: ['repairOrders', 'appointments'],
  RepairOrder: ['estimates', 'appointments'],
  Supplier: ['parts'],
  User: ['repairOrders', 'estimatesCreated', 'appointmentsAssigned'],
};

function injectDeletedAtIntoInclude(
  model: string | undefined,
  include: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!model || !include || typeof include !== 'object') {
    return include;
  }

  const relationList = SOFT_DELETABLE_TO_MANY_RELATIONS[model];
  if (!relationList || relationList.length === 0) {
    return include;
  }

  const nextInclude: Record<string, unknown> = { ...include };
  for (const rel of relationList) {
    const val = nextInclude[rel];
    if (!val) continue;

    if (val === true) {
      nextInclude[rel] = { where: { deletedAt: null } };
    } else if (typeof val === 'object') {
      const relation = val as { where?: Record<string, unknown> };
      const existingWhere =
        relation.where && typeof relation.where === 'object'
          ? { ...relation.where }
          : {};
      if (existingWhere.deletedAt === undefined) {
        existingWhere.deletedAt = null;
      }
      nextInclude[rel] = { ...relation, where: existingWhere };
    }
  }

  return nextInclude;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    this.$use(async (params: Prisma.MiddlewareParams, next) => {
      if (params.model && MODELS_WITH_DELETED_AT.has(params.model)) {
        const args = (params.args ?? {}) as MiddlewareArgs;
        params.args = args;

        if (params.action === 'findUnique' || params.action === 'findFirst') {
          params.action = 'findFirst';
          args.where = args.where || {};
          if (args.where.deletedAt === undefined) {
            args.where.deletedAt = null;
          }
          if (args.include) {
            args.include = injectDeletedAtIntoInclude(
              params.model,
              args.include,
            );
          }
        } else if (params.action === 'findMany' || params.action === 'count') {
          args.where = args.where || {};
          if (args.where.deletedAt === undefined) {
            args.where.deletedAt = null;
          }
          if (args.include) {
            args.include = injectDeletedAtIntoInclude(
              params.model,
              args.include,
            );
          }
        }
      }
      return next(params) as Promise<unknown>;
    });

    this.$use(async (params: Prisma.MiddlewareParams, next) => {
      if (params.model && MODELS_WITH_DELETED_AT.has(params.model)) {
        const args = (params.args ?? {}) as MiddlewareArgs;
        params.args = args;
        if (params.action === 'delete') {
          params.action = 'update';
          args.data = { deletedAt: new Date() };
        } else if (params.action === 'deleteMany') {
          params.action = 'updateMany';
          args.data = {
            ...(args.data || {}),
            deletedAt: new Date(),
          };
        }
      }
      return next(params) as Promise<unknown>;
    });

    await this.$connect();
  }
}
