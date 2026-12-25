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
  Res,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/roles.decorator';
import { RepairOrdersService } from './repair-orders.service';
import { InfaktService } from '../infakt/infakt.service';
import { CreateRepairOrderDto } from './dto/create-repair-order.dto';
import { UpdateRepairOrderDto } from './dto/update-repair-order.dto';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { UpdateInvoiceStatusDto } from './dto/update-invoice-status.dto';
import { AddRepairOrderPartDto } from './dto/add-repair-order-part.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

@Controller('repair-orders')
export class RepairOrdersController {
  constructor(
    private readonly repairOrdersService: RepairOrdersService,
    private readonly infaktService: InfaktService,
  ) {}

  @Post()
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async create(
    @Body() createRepairOrderDto: CreateRepairOrderDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return await this.repairOrdersService.create(
      createRepairOrderDto,
      req.user?.sub,
    );
  }

  @Get()
  findAll(
    @Query() query: PaginationQueryDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.repairOrdersService.findAll(query, req.user);
  }

  @Get('invoices/list')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async getAppInvoices(
    @Query('year') year: string,
    @Query('month') month: string,
  ) {
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    if (!y || !m || m < 1 || m > 12) {
      throw new HttpException(
        'Nieprawidłowy rok lub miesiąc',
        HttpStatus.BAD_REQUEST,
      );
    }

    const infaktInvoices = await this.infaktService.getInvoicesByMonth(y, m);
    const orders = await this.repairOrdersService.findAllInvoiced();

    const result = [];
    for (const inv of infaktInvoices) {
      const matchingOrder = orders.find(
        (o) => o.invoiceId === inv.id.toString(),
      );
      if (matchingOrder) {
        result.push({
          infaktInvoice: inv,
          repairOrder: matchingOrder,
        });
      }
    }

    return result;
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.repairOrdersService.findOne(id, req.user);
  }

  @Post(':id/invoice')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async createInvoice(
    @Param('id') id: string,
    @Body() body: CreateInvoiceDto,
    @Request() req: AuthenticatedRequest,
  ) {
    const order = await this.repairOrdersService.findOne(id);
    if (!order)
      throw new HttpException('Nie znaleziono zlecenia', HttpStatus.NOT_FOUND);
    if (order.invoiceId) {
      throw new ConflictException('Do tego zlecenia wystawiono już fakturę.');
    }
    if (!order.customer)
      throw new HttpException(
        'Zlecenie nie ma przypisanego klienta',
        HttpStatus.BAD_REQUEST,
      );

    const clientId = await this.infaktService.findOrCreateClient(
      order.customer,
    );

    const orderWithStatus = {
      ...order,
      invoiceStatus: body?.status || 'draft',
    };
    const invoice = await this.infaktService.createInvoice(
      orderWithStatus,
      clientId,
    );

    const invoiceUrl = `https://www.infakt.pl/faktury/${invoice.uuid}/drukuj.pdf`;

    const updatedOrder = await this.repairOrdersService.update(id, {
      invoiceId: invoice.id.toString(),
      invoiceUrl: invoiceUrl,
    });

    await this.repairOrdersService.logInvoiceGeneration(
      id,
      invoice.id.toString(),
      req.user?.sub,
    );

    return updatedOrder;
  }

  @Patch(':id/invoice-status')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async updateInvoiceStatus(
    @Param('id') id: string,
    @Body() body: UpdateInvoiceStatusDto,
  ) {
    const order = await this.repairOrdersService.findOne(id);
    if (!order || !order.invoiceId) {
      throw new HttpException(
        'Faktura nie istnieje w zleceniu.',
        HttpStatus.NOT_FOUND,
      );
    }
    await this.infaktService.updateInvoiceStatus(order.invoiceId, body.status);
    return { success: true };
  }

  @Get(':id/invoice-check')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async checkInvoiceStatus(@Param('id') id: string) {
    const order = await this.repairOrdersService.findOne(id);
    if (!order || !order.invoiceId) {
      return { exists: false };
    }
    const status = await this.infaktService.checkInvoiceExists(order.invoiceId);
    if (status === 'error') {
      throw new ServiceUnavailableException(
        'Nie udało się sprawdzić faktury w inFakt. Spróbuj ponownie później.',
      );
    }
    if (status === 'not_found') {
      await this.repairOrdersService.update(id, {
        invoiceId: null,
        invoiceUrl: null,
      });
      return { exists: false, updated: true };
    }
    return { exists: true };
  }

  @Get(':id/invoice-pdf')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async downloadInvoicePdf(@Param('id') id: string, @Res() res: Response) {
    const order = await this.repairOrdersService.findOne(id);
    if (!order || !order.invoiceId) {
      return res.status(404).send('Brak faktury');
    }
    try {
      const pdfBuffer = await this.infaktService.downloadInvoicePdf(
        order.invoiceId,
      );
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Faktura_${order.id.substring(0, 8)}.pdf"`,
      });
      res.send(Buffer.from(pdfBuffer));
    } catch (e) {
      if (e instanceof HttpException) {
        return res.status(e.getStatus()).json({ message: e.message });
      }
      res.status(500).send('Błąd podczas pobierania pliku PDF');
    }
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST', 'MECHANIC')
  async update(
    @Param('id') id: string,
    @Body() updateRepairOrderDto: UpdateRepairOrderDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return await this.repairOrdersService.update(
      id,
      updateRepairOrderDto,
      req.user?.sub,
      req.user?.role,
    );
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  async remove(@Param('id') id: string) {
    try {
      return await this.repairOrdersService.remove(id);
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

  @Post(':id/parts')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST', 'MECHANIC')
  async addPart(
    @Param('id') id: string,
    @Body() data: AddRepairOrderPartDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.repairOrdersService.addPart(
      id,
      data.partId,
      data.quantity,
      req.user?.sub,
      req.user?.role,
    );
  }

  @Delete(':id/parts/:partId')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST', 'MECHANIC')
  async removePart(
    @Param('id') id: string,
    @Param('partId') partId: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.repairOrdersService.removePart(
      id,
      partId,
      req.user?.sub,
      req.user?.role,
    );
  }
}
