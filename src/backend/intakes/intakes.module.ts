import { Module } from '@nestjs/common';
import { IntakesService } from './intakes.service';
import { IntakesController } from './intakes.controller';
import { SettingsModule } from '../settings/settings.module';
import { AttachmentsModule } from '../attachments/attachments.module';

@Module({
  imports: [SettingsModule, AttachmentsModule],
  controllers: [IntakesController],
  providers: [IntakesService],
})
export class IntakesModule {}
