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
import type { Request as ExpressRequest } from 'express';
import { Roles } from '../auth/roles.decorator';
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async create(
    @Body() createCustomerDto: CreateCustomerDto,
    @Request() req: ExpressRequest & { user?: { sub: string } },
  ) {
    try {
      return await this.customersService.create(
        createCustomerDto,
        req.user?.sub,
      );
    } catch (error) {
      throw error;
    }
  }

  @Get()
  async findAll(
    @Query() query: PaginationQueryDto,
    @Request() req: ExpressRequest & { user?: { sub: string; role: string } },
  ) {
    return await this.customersService.findAll(query, req.user);
  }

  @Get('fetch-nip/:nip')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async fetchNip(@Param('nip') nip: string) {
    return this.customersService.fetchNip(nip);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Request() req: ExpressRequest & { user?: { sub: string; role: string } },
  ) {
    return this.customersService.findOne(id, req.user);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async update(
    @Param('id') id: string,
    @Body() updateCustomerDto: UpdateCustomerDto,
    @Request() req: ExpressRequest & { user?: { sub: string } },
  ) {
    try {
      return await this.customersService.update(
        id,
        updateCustomerDto,
        req.user?.sub,
      );
    } catch (error) {
      throw error;
    }
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  async remove(
    @Param('id') id: string,
    @Request() req: ExpressRequest & { user?: { sub: string } },
  ) {
    try {
      return await this.customersService.remove(id, req.user?.sub);
    } catch (error: any) {
      if (error.code === 'P2003') {
        throw new HttpException(
          'Foreign key constraint violated',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }
}
