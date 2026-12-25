import { Module } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';
import { VehiclesController } from './vehicles.controller';
import { VincarioService } from './vincario.service';
import { CepikService } from './cepik.service';
import { VinDecoderService } from './vin-decoder.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [PrismaModule, SettingsModule],
  controllers: [VehiclesController],
  providers: [
    VehiclesService,
    VincarioService,
    CepikService,
    VinDecoderService,
  ],
})
export class VehiclesModule {}
