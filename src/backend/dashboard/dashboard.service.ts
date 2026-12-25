import { Injectable } from '@nestjs/common';
import { RepairOrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { projectCustomerForRole } from '../common/pii';

const POLISH_MONTHS_SHORT = [
  'Sty',
  'Lut',
  'Mar',
  'Kwi',
  'Maj',
  'Cze',
  'Lip',
  'Sie',
  'Wrz',
  'Paź',
  'Lis',
  'Gru',
];

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats(user?: { sub: string; role: string }) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const mechanicFilter =
      user?.role === 'MECHANIC' ? { assignedMechanicId: user.sub } : {};

    const activeWhere = {
      status: {
        notIn: ['COMPLETED', 'DELIVERED', 'CANCELLED'] as RepairOrderStatus[],
      },
      ...mechanicFilter,
    };

    const [
      activeOrders,
      activeOrdersList,
      newCustomers,
      completedOrdersThisMonth,
      recentActivity,
      statusGroups,
      revenueOrders6m,
      allParts,
      upcomingAppointments,
      activeSuppliersCount,
    ] = await Promise.all([
      this.prisma.repairOrder.count({ where: activeWhere }),
      this.prisma.repairOrder.findMany({
        where: activeWhere,
        select: { vehicleId: true },
      }),
      this.prisma.customer.count({
        where: { createdAt: { gte: startOfMonth } },
      }),
      this.prisma.repairOrder.findMany({
        where: {
          status: { in: ['COMPLETED', 'DELIVERED'] },
          completedAt: { gte: startOfMonth },
          finalCost: { not: null },
          ...mechanicFilter,
        },
        select: { finalCost: true },
      }),
      this.prisma.repairOrder.findMany({
        take: 5,
        orderBy: { updatedAt: 'desc' },
        where: mechanicFilter,
        include: { customer: true, vehicle: true },
      }),
      this.prisma.repairOrder.groupBy({
        by: ['status'],
        where: { deletedAt: null, ...mechanicFilter },
        _count: { _all: true },
      }),
      this.prisma.repairOrder.findMany({
        where: {
          status: { in: ['COMPLETED', 'DELIVERED'] },
          completedAt: { gte: sixMonthsAgo },
          finalCost: { not: null },
          ...mechanicFilter,
        },
        select: { finalCost: true, completedAt: true },
      }),
      this.prisma.part.findMany({
        select: {
          id: true,
          name: true,
          oemNumber: true,
          quantity: true,
          reservedQuantity: true,
          minQuantity: true,
        },
        orderBy: { quantity: 'asc' },
      }),
      this.prisma.appointment.findMany({
        where: {
          startTime: { gte: new Date(now.getTime() - 3600000) },
          status: { in: ['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS'] },
          ...(user?.role === 'MECHANIC'
            ? { assignedMechanicId: user.sub }
            : {}),
        },
        take: 5,
        orderBy: { startTime: 'asc' },
        include: {
          customer: { select: { fullName: true } },
          vehicle: { select: { make: true, model: true, licensePlate: true } },
          assignedMechanic: { select: { fullName: true } },
        },
      }),
      this.prisma.supplier.count(),
    ]);

    const vehiclesInShop = new Set(activeOrdersList.map((o) => o.vehicleId))
      .size;

    const monthlyRevenue = completedOrdersThisMonth.reduce(
      (sum, order) => sum + Number(order.finalCost || 0),
      0,
    );

    const ordersByStatus: Record<string, number> = {
      NEW: 0,
      WAITING: 0,
      DIAGNOSING: 0,
      REPAIRING: 0,
      READY: 0,
      COMPLETED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
    };
    for (const group of statusGroups) {
      ordersByStatus[group.status] = group._count._all;
    }

    const monthlyBuckets: Array<{
      key: string;
      label: string;
      revenue: number;
    }> = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyBuckets.push({
        key,
        label: POLISH_MONTHS_SHORT[d.getMonth()],
        revenue: 0,
      });
    }
    const bucketMap = new Map(monthlyBuckets.map((b) => [b.key, b]));
    for (const order of revenueOrders6m) {
      if (!order.completedAt) continue;
      const d = new Date(order.completedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = bucketMap.get(key);
      if (bucket) {
        bucket.revenue =
          Math.round((bucket.revenue + Number(order.finalCost || 0)) * 100) /
          100;
      }
    }

    const lowStockList = allParts.filter(
      (part) =>
        part.quantity - part.reservedQuantity <= part.minQuantity &&
        (part.minQuantity > 0 || part.quantity <= 0),
    );

    return {
      activeOrders,
      vehiclesInShop,
      newCustomers,
      monthlyRevenue: Math.round(monthlyRevenue * 100) / 100,
      totalPartsCount: allParts.length,
      lowStockPartsCount: lowStockList.length,
      lowStockParts: lowStockList.slice(0, 5),
      activeSuppliersCount,
      ordersByStatus,
      monthlyRevenueSeries: monthlyBuckets,
      upcomingAppointments: upcomingAppointments.map((appointment) => ({
        ...appointment,
        customer: projectCustomerForRole(appointment.customer, user?.role),
      })),
      recentActivity: recentActivity.map((order) => ({
        id: order.id,
        title: order.vehicle
          ? [order.vehicle.make, order.vehicle.model].filter(Boolean).join(' ')
          : 'Zlecenie naprawy',
        customer: order.customer?.fullName || 'Nieznany klient',
        status: order.status,
        time: order.updatedAt,
      })),
    };
  }
}
