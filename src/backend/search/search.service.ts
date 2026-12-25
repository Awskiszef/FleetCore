import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(rawQuery: string, userRole?: string, userId?: string) {
    const q = (rawQuery || '').trim();
    if (q.length < 2) {
      return {
        customers: [],
        vehicles: [],
        orders: [],
        parts: [],
        suppliers: [],
        appointments: [],
      };
    }

    const canViewParts = userRole !== 'RECEPTIONIST';
    const isMechanic = userRole === 'MECHANIC';

    const [customers, vehicles, orders, parts, suppliers, appointments] =
      await Promise.all([
        this.prisma.customer.findMany({
          where: {
            ...(isMechanic && userId
              ? {
                  repairOrders: {
                    some: { assignedMechanicId: userId, deletedAt: null },
                  },
                }
              : {}),
            OR: isMechanic
              ? [
                  { fullName: { contains: q, mode: 'insensitive' } },
                  { companyName: { contains: q, mode: 'insensitive' } },
                ]
              : [
                  { fullName: { contains: q, mode: 'insensitive' } },
                  { companyName: { contains: q, mode: 'insensitive' } },
                  { nip: { contains: q, mode: 'insensitive' } },
                  { phone: { contains: q, mode: 'insensitive' } },
                  { email: { contains: q, mode: 'insensitive' } },
                ],
          },
          take: 5,
          select: isMechanic
            ? { id: true, fullName: true, companyName: true }
            : { id: true, fullName: true, companyName: true, nip: true },
        }),
        this.prisma.vehicle.findMany({
          where: {
            ...(isMechanic && userId
              ? {
                  repairOrders: {
                    some: { assignedMechanicId: userId, deletedAt: null },
                  },
                }
              : {}),
            OR: [
              { make: { contains: q, mode: 'insensitive' } },
              { model: { contains: q, mode: 'insensitive' } },
              { licensePlate: { contains: q, mode: 'insensitive' } },
              { vin: { contains: q, mode: 'insensitive' } },
            ],
          },
          take: 5,
          select: {
            id: true,
            make: true,
            model: true,
            licensePlate: true,
            vin: true,
          },
        }),
        this.prisma.repairOrder.findMany({
          where: {
            ...(isMechanic && userId ? { assignedMechanicId: userId } : {}),
            OR: [
              { reportedIssue: { contains: q, mode: 'insensitive' } },
              {
                vehicle: {
                  licensePlate: { contains: q, mode: 'insensitive' },
                },
              },
              {
                customer: { fullName: { contains: q, mode: 'insensitive' } },
              },
            ],
          },
          take: 5,
          select: {
            id: true,
            status: true,
            reportedIssue: true,
            vehicle: {
              select: { make: true, model: true, licensePlate: true },
            },
            customer: { select: { fullName: true } },
          },
        }),
        canViewParts
          ? this.prisma.part.findMany({
              where: {
                OR: [
                  { name: { contains: q, mode: 'insensitive' } },
                  { oemNumber: { contains: q, mode: 'insensitive' } },
                  { barcode: { contains: q, mode: 'insensitive' } },
                ],
              },
              take: 5,
              select: {
                id: true,
                name: true,
                oemNumber: true,
                quantity: true,
                reservedQuantity: true,
              },
            })
          : Promise.resolve([]),
        this.prisma.supplier.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { nip: { contains: q, mode: 'insensitive' } },
              { contactName: { contains: q, mode: 'insensitive' } },
            ],
          },
          take: 5,
          select: { id: true, name: true, nip: true },
        }),
        this.prisma.appointment.findMany({
          where: {
            ...(isMechanic && userId ? { assignedMechanicId: userId } : {}),
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { bayName: { contains: q, mode: 'insensitive' } },
            ],
          },
          take: 5,
          select: {
            id: true,
            title: true,
            startTime: true,
            status: true,
            bayName: true,
          },
        }),
      ]);

    return { customers, vehicles, orders, parts, suppliers, appointments };
  }
}
