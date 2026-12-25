import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as Joi from 'joi';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { CustomersModule } from './customers/customers.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { RepairOrdersModule } from './repair-orders/repair-orders.module';
import { PartsModule } from './parts/parts.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SettingsModule } from './settings/settings.module';
import { FleetModule } from './fleet/fleet.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { SanitizeResponseInterceptor } from './common/sanitize-response.interceptor';
import { JwtAuthGuard } from './auth/jwt.guard';
import { RolesGuard } from './auth/roles.guard';
import { SuppliersModule } from './suppliers/suppliers.module';
import { IntakesModule } from './intakes/intakes.module';
import { EstimatesModule } from './estimates/estimates.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { SearchModule } from './search/search.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        DATABASE_URL: Joi.string().required(),
        JWT_SECRET: Joi.string().min(32).required(),
        SETTINGS_ENCRYPTION_KEY: Joi.string().min(32).required(),
      }),
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),
    PrismaModule,
    CustomersModule,
    VehiclesModule,
    RepairOrdersModule,
    PartsModule,
    AttachmentsModule,
    DashboardModule,
    NotificationsModule,
    SettingsModule,
    FleetModule,
    UsersModule,
    AuthModule,
    SuppliersModule,
    IntakesModule,
    EstimatesModule,
    AppointmentsModule,
    AuditLogsModule,
    SearchModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: SanitizeResponseInterceptor,
    },
  ],
})
export class AppModule {}
