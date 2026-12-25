import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { EstimateStatus } from '@prisma/client';
import { EstimatesService } from './estimates.service';
import { CreateEstimateDto } from './dto/create-estimate.dto';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('estimates')
export class EstimatesController {
  constructor(private readonly estimatesService: EstimatesService) {}

  @Post()
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  create(@Body() createEstimateDto: CreateEstimateDto, @Req() req: any) {
    return this.estimatesService.create(createEstimateDto, req.user.sub);
  }

  @Patch(':id/status')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: EstimateStatus },
    @Req() req: any,
  ) {
    return this.estimatesService.updateStatus(id, body.status, req.user?.sub);
  }

  @Post(':id/convert-to-order')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  convertToOrder(@Param('id') id: string, @Req() req: any) {
    return this.estimatesService.convertToOrder(id, req.user?.sub);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.estimatesService.remove(id, req.user?.sub);
  }

  @Get('repair-order/:id')
  findAllByRepairOrder(@Param('id') id: string, @Req() req: any) {
    return this.estimatesService.findAllByRepairOrder(id, req.user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.estimatesService.findOne(id, req.user);
  }

  @Get(':id/pdf')
  async generatePdf(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: any,
  ) {
    await this.estimatesService.findOne(id, req.user);
    return this.estimatesService.generatePdf(id, res);
  }
}
