import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  Req,
  Res,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { IntakesService } from './intakes.service';
import { CreateIntakeDto } from './dto/create-intake.dto';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('intakes')
export class IntakesController {
  constructor(private readonly intakesService: IntakesService) {}

  @Post()
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  @UseInterceptors(
    FilesInterceptor('photos', 12, {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!['image/jpeg', 'image/png'].includes(file.mimetype)) {
          return cb(
            new BadRequestException(
              'Dozwolone są wyłącznie zdjęcia w formacie JPG lub PNG.',
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  create(
    @Body() createIntakeDto: CreateIntakeDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.intakesService.create(
      createIntakeDto,
      req.user!.sub,
      files ?? [],
    );
  }

  @Patch(':id')
  forbidUpdate() {
    throw new ForbiddenException(
      'Protokół przyjęcia pojazdu po zapisaniu jest nieedytowalny.',
    );
  }

  @Delete(':id')
  forbidDelete() {
    throw new ForbiddenException(
      'Protokół przyjęcia pojazdu po zapisaniu nie może zostać usunięty.',
    );
  }

  @Get('repair-order/:id')
  findByRepairOrder(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.intakesService.findByRepairOrder(id, req.user);
  }

  @Get(':id/pdf')
  async generatePdf(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.intakesService.findOne(id, req.user);
    return this.intakesService.generatePdf(id, res, req.user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.intakesService.findOne(id, req.user);
  }
}
