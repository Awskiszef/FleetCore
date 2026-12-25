import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { FleetService } from './fleet.service';
import { CreateFleetVehicleDto } from './dto/create-fleet-vehicle.dto';
import { UpdateFleetVehicleDto } from './dto/update-fleet-vehicle.dto';
import { CreateFleetLogDto } from './dto/create-fleet-log.dto';

@Controller('fleet')
export class FleetController {
  constructor(private readonly fleetService: FleetService) {}

  @Post()
  @Roles('OWNER', 'ADMIN')
  createVehicle(@Body() data: CreateFleetVehicleDto) {
    return this.fleetService.createVehicle(data);
  }

  @Get()
  findAllVehicles() {
    return this.fleetService.findAllVehicles();
  }

  @Get(':id')
  findOneVehicle(@Param('id') id: string) {
    return this.fleetService.findOneVehicle(id);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN')
  updateVehicle(@Param('id') id: string, @Body() data: UpdateFleetVehicleDto) {
    return this.fleetService.updateVehicle(id, data);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  remove(@Param('id') id: string) {
    return this.fleetService.removeVehicle(id);
  }

  @Post(':id/logs')
  @Roles('OWNER', 'ADMIN')
  createLog(@Param('id') id: string, @Body() data: CreateFleetLogDto) {
    return this.fleetService.createLog(id, data);
  }

  @Delete('logs/:logId')
  @Roles('OWNER', 'ADMIN')
  removeLog(@Param('logId') logId: string) {
    return this.fleetService.removeLog(logId);
  }
}
