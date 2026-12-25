import { Controller, Get, Request } from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('stats')
  getStats(
    @Request() req: ExpressRequest & { user?: { sub: string; role: string } },
  ) {
    return this.dashboardService.getStats(req.user);
  }
}
