import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, HttpException } from '@nestjs/common';
import { AttachmentEntityType } from '@prisma/client';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { FILE_STORAGE } from './storage.service';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

describe('AttachmentsController & AttachmentsService', () => {
  let controller: AttachmentsController;
  let service: AttachmentsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AttachmentsController],
      providers: [
        {
          provide: AttachmentsService,
          useValue: {
            create: jest.fn(),
            findByEntity: jest.fn(),
            findOne: jest.fn(),
            remove: jest.fn(),
          },
        },
        {
          provide: PrismaService,
          useValue: {},
        },
        {
          provide: FILE_STORAGE,
          useValue: {
            save: jest.fn(),
            open: jest.fn(),
            delete: jest.fn(),
            exists: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AttachmentsController>(AttachmentsController);
    service = module.get<AttachmentsService>(AttachmentsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should throw error on download if attachment does not exist', async () => {
    jest.spyOn(service, 'findOne').mockResolvedValue(null);
    const mockRes = {
      set: jest.fn(),
      send: jest.fn(),
    };

    await expect(
      controller.download(
        'invalid-id',
        mockRes as any,
        {
          user: {
            role: 'OWNER',
            sub: 'u1',
            email: 'owner@example.com',
            mustChangePassword: false,
            tokenVersion: 0,
          },
        } as AuthenticatedRequest,
      ),
    ).rejects.toThrow(HttpException);
  });

  it('blokuje mechanikowi pobranie załącznika klienta', async () => {
    jest.spyOn(service, 'findOne').mockResolvedValue({
      id: 'att-1',
      entityType: AttachmentEntityType.CUSTOMER,
      entityId: 'cust-1',
      originalFileName: 'dowod.jpg',
      storedFileName: 'customer_cust-1.jpg',
      mimeType: 'image/jpeg',
      size: 10,
      createdAt: new Date(),
    });

    await expect(
      controller.download(
        'att-1',
        { set: jest.fn() } as any,
        {
          user: {
            role: 'MECHANIC',
            sub: 'mech-1',
            email: 'mech@example.com',
            mustChangePassword: false,
            tokenVersion: 0,
          },
        } as AuthenticatedRequest,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blokuje bezpośrednie dodawanie załączników VEHICLE_INTAKE po utworzeniu protokołu', async () => {
    await expect(
      controller.create(
        {} as Express.Multer.File,
        AttachmentEntityType.VEHICLE_INTAKE,
        'intake-1',
        {
          user: {
            role: 'OWNER',
            sub: 'u1',
            email: 'owner@example.com',
            mustChangePassword: false,
            tokenVersion: 0,
          },
        } as AuthenticatedRequest,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blokuje usuwanie zdjęć należących do zapisanego protokołu przyjęcia', async () => {
    const mockPrisma = {
      attachment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'att-1',
          entityType: AttachmentEntityType.VEHICLE_INTAKE,
          entityId: 'intake-1',
          storedFileName: 'vehicle_intake_1.png',
        }),
        delete: jest.fn(),
      },
    };
    const mockStorage = {
      save: jest.fn(),
      open: jest.fn(),
      delete: jest.fn(),
      exists: jest.fn(),
    };
    const realService = new AttachmentsService(
      mockPrisma as unknown as PrismaService,
      mockStorage,
    );

    await expect(realService.remove('att-1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(mockStorage.delete).not.toHaveBeenCalled();
    expect(mockPrisma.attachment.delete).not.toHaveBeenCalled();
  });
});
