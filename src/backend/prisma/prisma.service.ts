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
        } else if (params.action === 'findMany' || params.action === 'count') {
          params.args.where = params.args.where || {};
          if (params.args.where.deletedAt === undefined) {
            params.args.where.deletedAt = null;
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
          params.args.data = { ...(params.args.data || {}), deletedAt: new Date() };
        }
      }
      return next(params);
    });

    await this.$connect();
  }
}
