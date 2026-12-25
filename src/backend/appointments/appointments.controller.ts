import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Request,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { Roles } from '../auth/roles.decorator';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';

@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get()
  findAll(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: string,
    @Query('mechanicId') mechanicId?: string,
    @Request() req?: ExpressRequest & { user?: { sub: string; role: string } },
  ) {
    return this.appointmentsService.findAll(
      { from, to, status, mechanicId },
      req?.user,
    );
  }

  @Get('mechanics')
  getMechanics() {
    return this.appointmentsService.getMechanics();
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Request() req: ExpressRequest & { user?: { sub: string; role: string } },
  ) {
    return this.appointmentsService.findOne(id, req.user);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  create(
    @Body() dto: CreateAppointmentDto,
    @Request() req: ExpressRequest & { user?: { sub: string } },
  ) {
    return this.appointmentsService.create(dto, req.user?.sub);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentDto,
    @Request() req: ExpressRequest & { user?: { sub: string } },
  ) {
    return this.appointmentsService.update(id, dto, req.user?.sub);
  }

  @Post(':id/convert-to-order')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  convertToOrder(
    @Param('id') id: string,
    @Request() req: ExpressRequest & { user?: { sub: string } },
  ) {
    return this.appointmentsService.convertToRepairOrder(id, req.user?.sub);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  remove(
    @Param('id') id: string,
    @Request() req: ExpressRequest & { user?: { sub: string } },
  ) {
    return this.appointmentsService.remove(id, req.user?.sub);
  }
}
