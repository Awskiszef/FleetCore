import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateFleetVehicleDto } from './dto/create-fleet-vehicle.dto';
import { UpdateFleetVehicleDto } from './dto/update-fleet-vehicle.dto';
import { CreateFleetLogDto } from './dto/create-fleet-log.dto';

@Injectable()
export class FleetService {
  constructor(private prisma: PrismaService) {}

  async createVehicle(data: CreateFleetVehicleDto) {
    return this.prisma.fleetVehicle.create({ data });
  }

  async findAllVehicles() {
    return this.prisma.fleetVehicle.findMany({
      include: {
        logs: {
          orderBy: { date: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOneVehicle(id: string) {
    return this.prisma.fleetVehicle.findUnique({
      where: { id },
      include: {
        logs: {
          orderBy: { date: 'desc' },
        },
      },
    });
  }

  async updateVehicle(id: string, data: UpdateFleetVehicleDto) {
    return this.prisma.fleetVehicle.update({
      where: { id },
      data,
    });
  }

  async removeVehicle(id: string) {
    return this.prisma.fleetVehicle.delete({
      where: { id },
    });
  }

  async createLog(vehicleId: string, data: CreateFleetLogDto) {
    return this.prisma.fleetVehicleLog.create({
      data: {
        title: data.title,
        type: data.type,
        date: data.date ? new Date(data.date) : undefined,
        mileage: data.mileage,
        cost: data.cost,
        liters: data.liters,
        location: data.location,
        policyNumber: data.policyNumber,
        provider: data.provider,
        notes: data.notes,
        fleetVehicle: { connect: { id: vehicleId } },
      },
    });
  }

  async removeLog(id: string) {
    return this.prisma.fleetVehicleLog.delete({
      where: { id },
    });
  }
}
