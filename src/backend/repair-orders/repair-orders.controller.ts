// Trigger IDE TS Server reload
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
  ConflictException,
  ServiceUnavailableException,
  Query,
  Request,
  Res,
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
    // 1. Pobierz dane zlecenia (wraz z klientem i pojazdem)
    const order = await this.repairOrdersService.findOne(id);
    if (!order) {
      throw new HttpException('Nie znaleziono zlecenia', HttpStatus.NOT_FOUND);
    }
    if (!order.customer) {
      throw new HttpException(
        'Zlecenie nie ma przypisanego klienta',
        HttpStatus.BAD_REQUEST,
      );
    }

    // 2. Zabezpieczenie przed duplikatem: jeśli zlecenie ma już powiązane invoiceId,
    // zweryfikuj stan w inFakt (awaria lub istniejąca faktura blokuje ponowne wystawienie).
    const previousInvoiceId = order.invoiceId ?? null;
    if (previousInvoiceId) {
      if (previousInvoiceId.startsWith('PENDING:')) {
        throw new ConflictException(
          'Wystawianie faktury dla tego zlecenia jest już w toku.',
        );
      }

      const verification =
        await this.infaktService.verifyInvoiceStatus(previousInvoiceId);
      if (verification.status === 'exists') {
        throw new ConflictException(
          'Faktura dla tego zlecenia istnieje już w systemie inFakt.',
        );
      }
      if (verification.status === 'unavailable') {
        throw new ServiceUnavailableException(
          'Nie można zweryfikować istniejącej faktury w inFakt z powodu chwilowej awarii. Zachowano obecne powiązanie, aby uniknąć duplikatu.',
        );
      }
      // verification.status === 'not_found' (HTTP 404) -> faktura została trwale usunięta po stronie inFakt,
      // można przejść do atomowego przejęcia blokady i ponownego wystawienia.
    }

    // 3. Atomowa blokada w bazie przed wywołaniem API zewnętrznego
    const pendingToken = await this.repairOrdersService.acquireInvoiceLock(
      id,
      previousInvoiceId,
    );

    try {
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

      return await this.repairOrdersService.finalizeInvoiceClaim(
        id,
        pendingToken,
        invoice.id.toString(),
        invoiceUrl,
        req.user?.sub,
      );
    } catch (error) {
      await this.repairOrdersService
        .releaseInvoiceClaim(id, pendingToken, previousInvoiceId)
        .catch(() => undefined);
      throw error;
    }
  }

  @Patch(':id/invoice-status')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async updateInvoiceStatus(
    @Param('id') id: string,
    @Body() body: UpdateInvoiceStatusDto,
  ) {
    const order = await this.repairOrdersService.findOne(id);
    if (!order || !order.invoiceId || order.invoiceId.startsWith('PENDING:')) {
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
  async checkInvoiceStatus(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    const order = await this.repairOrdersService.findOne(id, req.user);
    if (!order || !order.invoiceId) {
      return { exists: false, status: 'missing' };
    }
    if (order.invoiceId.startsWith('PENDING:')) {
      return { exists: false, status: 'pending' };
    }

    // Odczyt GET nie modyfikuje danych w bazie — rozróżniamy potwierdzone 404 od awarii.
    const verification = await this.infaktService.verifyInvoiceStatus(
      order.invoiceId,
    );
    if (verification.status === 'exists') {
      return { exists: true, status: 'exists' };
    }
    if (verification.status === 'not_found') {
      return {
        exists: false,
        status: 'not_found',
        confirmedMissing: true,
        updated: false,
      };
    }
    return {
      exists: true,
      status: 'unavailable',
      unverified: true,
      updated: false,
      message:
        verification.message ||
        'Nie udało się zweryfikować faktury w inFakt — powiązanie zostało zachowane.',
    };
  }

  @Delete(':id/invoice-link')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async unlinkInvoice(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    const order = await this.repairOrdersService.findOne(id, req.user);
    if (!order || !order.invoiceId) {
      throw new HttpException(
        'Zlecenie nie ma powiązanej faktury.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (order.invoiceId.startsWith('PENDING:')) {
      throw new ConflictException('Wystawianie faktury jest obecnie w toku.');
    }

    const verification = await this.infaktService.verifyInvoiceStatus(
      order.invoiceId,
    );
    if (verification.status === 'exists') {
      throw new ConflictException(
        'Faktura nadal istnieje w systemie inFakt i nie może zostać odpięta.',
      );
    }
    if (verification.status === 'unavailable') {
      throw new ServiceUnavailableException(
        'Nie można potwierdzić braku faktury w inFakt z powodu awarii. Zachowano obecne powiązanie.',
      );
    }

    await this.repairOrdersService.unlinkMissingInvoice(
      id,
      order.invoiceId,
      req.user?.sub,
    );
    return { unlinked: true };
  }

  @Get(':id/invoice-pdf')
  @Roles('OWNER', 'ADMIN', 'RECEPTIONIST')
  async downloadInvoicePdf(@Param('id') id: string, @Res() res: Response) {
    const order = await this.repairOrdersService.findOne(id);
    if (!order || !order.invoiceId || order.invoiceId.startsWith('PENDING:')) {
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
