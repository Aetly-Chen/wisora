import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { NotesService } from './notes.service';

describe('NotesService', () => {
  let service: NotesService;
  let prisma: {
    note: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      note: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    const module = await Test.createTestingModule({
      providers: [NotesService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get(NotesService);
  });

  describe('list', () => {
    it('应按置顶与更新时间倒序查询并兜底空标题', async () => {
      const updatedAt = new Date('2026-12-05T10:00:00.000Z');
      prisma.note.findMany.mockResolvedValue([
        { id: 'n1', title: '', parentId: null, pinned: true, updatedAt },
      ]);

      const result = await service.list('u1', '   ');

      expect(prisma.note.findMany).toHaveBeenCalledWith({
        where: { userId: 'u1', deletedAt: null },
        orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
        select: {
          id: true,
          title: true,
          parentId: true,
          pinned: true,
          updatedAt: true,
        },
      });
      expect(result).toEqual([
        {
          id: 'n1',
          title: '无标题',
          parentId: null,
          pinned: true,
          updatedAt: '2026-12-05T10:00:00.000Z',
        },
      ]);
    });

    it('传入有效 keyword 时应对 title 和 content 做不区分大小写匹配', async () => {
      prisma.note.findMany.mockResolvedValue([]);

      await service.list('u1', '  NestJS  ');

      expect(prisma.note.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: 'u1',
            deletedAt: null,
            OR: [
              { title: { contains: 'NestJS', mode: 'insensitive' } },
              { content: { contains: 'NestJS', mode: 'insensitive' } },
            ],
          },
        }),
      );
    });
  });

  describe('getById', () => {
    it('越权或不存在时统一抛出 404', async () => {
      prisma.note.findFirst.mockResolvedValue(null);

      await expect(service.getById('u1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('标题超过 200 字或正文超过 1MB 时应抛 BadRequestException', async () => {
      await expect(
        service.create('u1', { title: 'a'.repeat(201) }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create('u1', {
          title: 'ok',
          content: 'x'.repeat(1024 * 1024 + 1),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('父页面不存在或已是二级子页面时应分别抛 404 / 400', async () => {
      prisma.note.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.create('u1', { parentId: 'p-missing' }),
      ).rejects.toThrow(NotFoundException);

      prisma.note.findFirst.mockResolvedValueOnce({ id: 'p2', parentId: 'p1' });
      await expect(service.create('u1', { parentId: 'p2' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('空白标题兜底无标题并返回统一 NoteDetail 结构', async () => {
      const now = new Date('2026-12-05T10:00:00.000Z');
      prisma.note.create.mockResolvedValue({
        id: 'n1',
        title: '无标题',
        content: 'hello',
        parentId: null,
        pinned: false,
        createdAt: now,
        updatedAt: now,
        attachments: [],
      });

      const res = await service.create('u1', {
        title: '   ',
        content: 'hello',
      });

      expect(prisma.note.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            userId: 'u1',
            title: '无标题',
            content: 'hello',
            parentId: null,
          },
        }),
      );
      expect(res.attachments).toEqual([]);
      expect(res.createdAt).toBe('2026-12-05T10:00:00.000Z');
    });
  });

  describe('update', () => {
    it('禁止把自己设为子页面，且已有子页面的笔记不能挂到其他页面下', async () => {
      prisma.note.findFirst.mockResolvedValue({ id: 'n1' });
      await expect(
        service.update('u1', 'n1', { parentId: 'n1' }),
      ).rejects.toThrow(BadRequestException);

      // 第一次查 existing，第二次查 hasChild 返回存在子节点
      prisma.note.findFirst
        .mockResolvedValueOnce({ id: 'n1' })
        .mockResolvedValueOnce({ id: 'child-1' });
      await expect(
        service.update('u1', 'n1', { parentId: 'n2' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('未传任何可更新字段时不写库，直接返回最新详情', async () => {
      const now = new Date('2026-12-05T10:00:00.000Z');
      prisma.note.findFirst
        .mockResolvedValueOnce({ id: 'n1' })
        .mockResolvedValueOnce({
          id: 'n1',
          title: '笔记',
          content: '',
          parentId: null,
          pinned: false,
          createdAt: now,
          updatedAt: now,
          attachments: [],
        });

      const res = await service.update('u1', 'n1', {});

      expect(prisma.note.update).not.toHaveBeenCalled();
      expect(res.id).toBe('n1');
    });
  });

  describe('remove', () => {
    it('应通过 BFS 收集并软删除整棵子树', async () => {
      prisma.note.findFirst.mockResolvedValue({ id: 'root' });
      prisma.note.findMany
        .mockResolvedValueOnce([{ id: 'c1' }, { id: 'c2' }])
        .mockResolvedValueOnce([]);
      prisma.note.updateMany.mockResolvedValue({ count: 3 });

      const res = await service.remove('u1', 'root');

      expect(res).toEqual({ deletedIds: ['root', 'c1', 'c2'] });
      expect(prisma.note.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: ['root', 'c1', 'c2'] },
          userId: 'u1',
          deletedAt: null,
        },
        data: { deletedAt: expect.any(Date) },
      });
    });
  });
});
