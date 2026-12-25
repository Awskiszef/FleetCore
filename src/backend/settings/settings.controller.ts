import { Controller, Get, Patch, Body, Request } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { Roles } from '../auth/roles.decorator';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN')
  getAll() {
    return this.settingsService.getAll();
  }

  @Get('integrations-status')
  @Roles('OWNER', 'ADMIN')
  getIntegrationStatus() {
    return this.settingsService.getIntegrationStatus();
  }

  @Patch()
  @Roles('OWNER')
  upsert(
    @Body() data: UpdateSettingsDto,
    @Request() req: AuthenticatedRequest,
  ) {
    const payload: Record<string, string> = {};
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string') {
        payload[key] = value;
      }
    }
    const auditMeta = {
      userId: req.user?.sub,
      ipAddress: req.ip,
      userAgent:
        typeof req.headers['user-agent'] === 'string'
          ? req.headers['user-agent']
          : undefined,
    };
    return this.settingsService.upsert(payload, auditMeta);
  }
}
