import { Module } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { CustomersController } from './customers.controller';
import { GusLookupService } from './gus.service';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [SettingsModule],
  providers: [CustomersService, GusLookupService],
  controllers: [CustomersController],
})
export class CustomersModule {}
