import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpException,
  HttpStatus,
  Query,
  Request,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { VehiclesService } from './vehicles.service';
import { VincarioService } from './vincario.service';
import { CepikService } from './cepik.service';
import { VinDecoderService } from './vin-decoder.service';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { Request as ExpressRequest } from 'express';

@Controller('vehicles')
export class VehiclesController {
  constructor(
    private readonly vehiclesService: VehiclesService,
    private readonly vincarioService: VincarioService,
    private readonly cepikService: CepikService,
    private readonly vinDecoderService: VinDecoderService,
  ) {}

  @Post()
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async create(@Body() createVehicleDto: CreateVehicleDto) {
    return await this.vehiclesService.create(createVehicleDto);
  }

  @Get()
  async findAll(
    @Query() query: PaginationQueryDto,
    @Request() req: ExpressRequest & { user?: { sub: string; role: string } },
  ) {
    return await this.vehiclesService.findAll(query, req.user);
  }

  @Get('vincario/balance')
  @Roles('OWNER', 'ADMIN')
  async getVincarioBalance() {
    return await this.vincarioService.getBalance();
  }

  @Get('cepik/search')
  async searchCepik(
    @Query('make') make?: string,
    @Query('model') model?: string,
    @Query('year') year?: string,
    @Query('voivodeship') voivodeship?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedYear = year ? parseInt(year, 10) : undefined;
    const parsedLimit = limit ? parseInt(limit, 10) : undefined;
    return await this.cepikService.searchVehicles({
      make,
      model,
      productionYear:
        parsedYear && !Number.isNaN(parsedYear) ? parsedYear : undefined,
      voivodeship,
      dateFrom,
      dateTo,
      limit:
        parsedLimit && !Number.isNaN(parsedLimit) ? parsedLimit : undefined,
    });
  }

  @Get('cepik/dictionaries/:name')
  async getCepikDictionary(@Param('name') name: string) {
    return await this.cepikService.getDictionary(name);
  }

  @Get('decode-vin/:vin')
  async decodeVin(@Param('vin') vin: string) {
    return await this.vinDecoderService.decodeVin(vin);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Request() req: ExpressRequest & { user?: { sub: string; role: string } },
  ) {
    return this.vehiclesService.findOne(id, req.user);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async update(
    @Param('id') id: string,
    @Body() updateVehicleDto: UpdateVehicleDto,
  ) {
    return await this.vehiclesService.update(id, updateVehicleDto);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  async remove(@Param('id') id: string) {
    try {
      return await this.vehiclesService.remove(id);
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === 'P2003'
      ) {
        throw new HttpException(
          'Foreign key constraint violated',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }
}
