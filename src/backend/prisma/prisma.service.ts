import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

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
  include: Record<string, any> | undefined,
): Record<string, any> | undefined {
  if (!model || !include || typeof include !== 'object') {
    return include;
  }

  const relationList = SOFT_DELETABLE_TO_MANY_RELATIONS[model];
  if (!relationList || relationList.length === 0) {
    return include;
  }

  const nextInclude: Record<string, any> = { ...include };
  for (const rel of relationList) {
    const val = nextInclude[rel];
    if (!val) continue;

    if (val === true) {
      nextInclude[rel] = { where: { deletedAt: null } };
    } else if (typeof val === 'object') {
      const existingWhere =
        val.where && typeof val.where === 'object' ? { ...val.where } : {};
      if (existingWhere.deletedAt === undefined) {
        existingWhere.deletedAt = null;
      }
      nextInclude[rel] = { ...val, where: existingWhere };
    }
  }

  return nextInclude;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    this.$use(async (params, next) => {
      if (params.model && MODELS_WITH_DELETED_AT.has(params.model)) {
        params.args = params.args || {};

        if (params.action === 'findUnique' || params.action === 'findFirst') {
          params.action = 'findFirst';
          params.args.where = params.args.where || {};
          if (params.args.where.deletedAt === undefined) {
            params.args.where.deletedAt = null;
          }
          if (params.args.include) {
            params.args.include = injectDeletedAtIntoInclude(
              params.model,
              params.args.include,
            );
          }
        } else if (params.action === 'findMany' || params.action === 'count') {
          params.args.where = params.args.where || {};
          if (params.args.where.deletedAt === undefined) {
            params.args.where.deletedAt = null;
          }
          if (params.args.include) {
            params.args.include = injectDeletedAtIntoInclude(
              params.model,
              params.args.include,
            );
          }
        }
      }
      return next(params);
    });

    this.$use(async (params, next) => {
      if (params.model && MODELS_WITH_DELETED_AT.has(params.model)) {
        if (params.action === 'delete') {
          params.action = 'update';
          params.args.data = { deletedAt: new Date() };
        } else if (params.action === 'deleteMany') {
          params.action = 'updateMany';
          params.args = params.args || {};
          params.args.data = {
            ...(params.args.data || {}),
            deletedAt: new Date(),
          };
        }
      }
      return next(params);
    });

    await this.$connect();
  }
}
