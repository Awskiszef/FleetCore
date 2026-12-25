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
};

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
        } else if (params.action === 'findMany' || params.action === 'count') {
          args.where = args.where || {};
          if (args.where.deletedAt === undefined) {
            args.where.deletedAt = null;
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
