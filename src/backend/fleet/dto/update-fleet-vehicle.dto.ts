import { PartialType } from '@nestjs/mapped-types';
import { CreateFleetVehicleDto } from './create-fleet-vehicle.dto';

export class UpdateFleetVehicleDto extends PartialType(CreateFleetVehicleDto) {}
