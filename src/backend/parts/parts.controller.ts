import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Request,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { PartsService } from './parts.service';
import { CreatePartDto } from './dto/create-part.dto';
import { UpdatePartDto } from './dto/update-part.dto';
import { StockMovementDto } from './dto/stock-movement.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

@Controller('parts')
export class PartsController {
  constructor(private readonly partsService: PartsService) {}

  @Post()
  @Roles('OWNER', 'ADMIN')
  create(@Body() createPartDto: CreatePartDto) {
    return this.partsService.create(createPartDto);
  }

  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.partsService.findAll(query);
  }

  @Get('low-stock')
  getLowStock() {
    return this.partsService.getLowStock();
  }

  @Get('transactions')
  getTransactions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('partId') partId?: string,
    @Query('type') type?: string,
  ) {
    return this.partsService.getTransactions({
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
      partId,
      type,
    });
  }

  @Post(':id/stock-movement')
  @Roles('OWNER', 'ADMIN')
  stockMovement(
    @Param('id') id: string,
    @Body() body: StockMovementDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.partsService.recordStockMovement(
      id,
      body.type,
      body.quantity,
      body.notes,
      req.user?.sub,
      req.ip,
      typeof req.headers['user-agent'] === 'string'
        ? req.headers['user-agent']
        : undefined,
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.partsService.findOne(id);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN')
  update(
    @Param('id') id: string,
    @Body() updatePartDto: UpdatePartDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.partsService.update(
      id,
      updatePartDto,
      req.user?.sub,
      req.ip,
      typeof req.headers['user-agent'] === 'string'
        ? req.headers['user-agent']
        : undefined,
    );
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  async remove(@Param('id') id: string) {
    return this.partsService.remove(id);
  }
}
