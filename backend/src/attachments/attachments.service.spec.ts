import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { StorageService } from '../common/storage/storage.service';
import type { UploadedFileLike } from '../common/upload/file-guard';
import { PrismaService } from '../prisma/prisma.service';
import { AttachmentsService } from './attachments.service';

describe('AttachmentsService', () => {
  let service: AttachmentsService;
  let prisma: {
    note: { findFirst: jest.Mock };
    attachment: {
      create: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      delete: jest.Mock;
    };
  };
  let storage: {
    maxSize: number;
    save: jest.Mock;
    read: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      note: { findFirst: jest.fn() },
      attachment: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        delete: jest.fn(),
      },
    };

    storage = {
      maxSize: 20 * 1024 * 1024,
      save: jest.fn().mockResolvedValue('uuid.pdf'),
      read: jest.fn().mockResolvedValue(Buffer.from('data')),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const module = await Test.createTestingModule({
      providers: [
        AttachmentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
      ],
    }).compile();

    service = module.get(AttachmentsService);
  });

  describe('upload', () => {
    it('未传文件、空文件或高危可执行后缀应在落盘前拦截', async () => {
      await expect(service.upload('u1', undefined)).rejects.toThrow(
        BadRequestException,
      );

      const emptyFile: UploadedFileLike = {
        originalname: 'a.pdf',
        mimetype: 'application/pdf',
        size: 0,
        buffer: Buffer.alloc(0),
      };
      await expect(service.upload('u1', emptyFile)).rejects.toThrow(
        BadRequestException,
      );

      const dangerFile: UploadedFileLike = {
        originalname: 'payload.exe',
        mimetype: 'application/x-msdownload',
        size: 10,
        buffer: Buffer.from('MZ'),
      };
      await expect(service.upload('u1', dangerFile)).rejects.toThrow(
        BadRequestException,
      );

      expect(storage.save).not.toHaveBeenCalled();
    });

    it('工作台应放行 html/js/css/vue/scss/less/py/go/rs/sql/sh/env 等代码文件并规范化 relativePath', async () => {
      const now = new Date('2026-12-05T12:00:00.000Z');
      prisma.attachment.create.mockResolvedValue({
        id: 'att-code',
        noteId: null,
        filename: 'App.vue',
        relativePath: 'src/components/App.vue',
        mimeType: 'application/octet-stream',
        size: 24,
        createdAt: now,
      });

      const vueFile: UploadedFileLike = {
        originalname: 'App.vue',
        mimetype: 'application/octet-stream',
        size: 24,
        buffer: Buffer.from('<template></template>'),
      };

      const res = await service.upload(
        'u1',
        vueFile,
        undefined,
        'src\\components\\App.vue',
      );

      expect(prisma.attachment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            filename: 'App.vue',
            relativePath: 'src/components/App.vue',
          }),
        }),
      );
      expect(res.relativePath).toBe('src/components/App.vue');
    });

    it('非法 relativePath（含路径穿越）应拒绝落盘', async () => {
      const envFile: UploadedFileLike = {
        originalname: '.env',
        mimetype: '',
        size: 10,
        buffer: Buffer.from('PORT=3000'),
      };

      await expect(
        service.upload('u1', envFile, undefined, '../secret/.env'),
      ).rejects.toThrow(BadRequestException);
      expect(storage.save).not.toHaveBeenCalled();
    });

    it('指定不存在的 noteId 时应抛 404 且不落盘', async () => {
      prisma.note.findFirst.mockResolvedValue(null);

      const file: UploadedFileLike = {
        originalname: 'doc.pdf',
        mimetype: 'application/pdf',
        size: 12,
        buffer: Buffer.from('%PDF-1.4'),
      };

      await expect(service.upload('u1', file, 'missing-note')).rejects.toThrow(
        NotFoundException,
      );
      expect(storage.save).not.toHaveBeenCalled();
    });

    it('空字符串 noteId 应规范化为 null，且正确还原 latin1 中文文件名', async () => {
      const now = new Date('2026-12-05T12:00:00.000Z');
      // 模拟 multer 将 UTF-8 中文按 latin1 误读后的字符串
      const mojibake = Buffer.from('测试文档.pdf', 'utf8').toString('latin1');
      prisma.attachment.create.mockResolvedValue({
        id: 'att-1',
        noteId: null,
        filename: '测试文档.pdf',
        mimeType: 'application/pdf',
        size: 8,
        createdAt: now,
      });

      const file: UploadedFileLike = {
        originalname: mojibake,
        mimetype: 'application/pdf',
        size: 8,
        buffer: Buffer.from('%PDF-1.4'),
      };

      const res = await service.upload('u1', file, '   ');

      expect(prisma.note.findFirst).not.toHaveBeenCalled();
      expect(storage.save).toHaveBeenCalledWith(file.buffer, '测试文档.pdf');
      expect(prisma.attachment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            noteId: null,
            filename: '测试文档.pdf',
            storageKey: 'uuid.pdf',
          }),
        }),
      );
      expect(res).not.toHaveProperty('storageKey');
      expect(res.createdAt).toBe('2026-12-05T12:00:00.000Z');
    });
  });

  describe('list', () => {
    it('应过滤掉所属笔记已软删除的附件', async () => {
      const now = new Date('2026-12-05T12:00:00.000Z');
      prisma.attachment.findMany.mockResolvedValue([
        {
          id: 'att-1',
          noteId: 'n1',
          filename: 'a.png',
          mimeType: 'image/png',
          size: 100,
          createdAt: now,
        },
      ]);

      const res = await service.list('u1', 'n1');

      expect(prisma.attachment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: 'u1',
            noteId: 'n1',
            OR: [{ noteId: null }, { note: { deletedAt: null } }],
          },
          select: expect.objectContaining({
            relativePath: true,
          }),
        }),
      );
      expect(res[0].createdAt).toBe('2026-12-05T12:00:00.000Z');
    });
  });

  describe('readContent', () => {
    it('附件所属笔记已软删除时应抛 404 且不读取磁盘', async () => {
      prisma.attachment.findFirst.mockResolvedValue({
        id: 'att-1',
        filename: 'a.pdf',
        mimeType: 'application/pdf',
        storageKey: 'uuid.pdf',
        note: { deletedAt: new Date() },
      });

      await expect(service.readContent('u1', 'att-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(storage.read).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('应先删数据库记录，再删除磁盘文件', async () => {
      const order: string[] = [];
      prisma.attachment.findFirst.mockResolvedValue({
        id: 'att-1',
        storageKey: 'uuid.pdf',
      });
      prisma.attachment.delete.mockImplementation(async () => {
        order.push('db');
        return {};
      });
      storage.remove.mockImplementation(async () => {
        order.push('disk');
      });

      const res = await service.remove('u1', 'att-1');

      expect(order).toEqual(['db', 'disk']);
      expect(res).toEqual({ deletedId: 'att-1' });
    });
  });
});
