import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { CreateNoteDto, UpdateNoteDto } from './dto/note.dto';

const DEFAULT_TITLE = '无标题';
const TITLE_MAX_LENGTH = 200;
const CONTENT_MAX_BYTES = 1024 * 1024; // 1MB

/** 笔记详情关联附件的字段裁剪 */
export interface NoteAttachmentItem {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
}

/** 笔记详情出参 */
export interface NoteDetail {
  id: string;
  title: string;
  content: string;
  parentId: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  attachments: NoteAttachmentItem[];
}

/** Prisma 查回的笔记详情原始行（手写结构类型，避免 GetPayload 引入 readonly 冲突） */
interface NoteDetailRow {
  id: string;
  title: string;
  content: string;
  parentId: string | null;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  attachments: NoteAttachmentItem[];
}

/** 详情返回的统一字段裁剪 */
const NOTE_DETAIL_SELECT = {
  id: true,
  title: true,
  content: true,
  parentId: true,
  pinned: true,
  createdAt: true,
  updatedAt: true,
} as const;

const NOTE_WITH_ATTACHMENTS_SELECT = {
  ...NOTE_DETAIL_SELECT,
  attachments: {
    select: {
      id: true,
      filename: true,
      mimeType: true,
      size: true,
    },
    orderBy: { createdAt: 'asc' },
  },
} as const;

@Injectable()
export class NotesService {
  constructor(private readonly prisma: PrismaService) {}

  /** 统一转换详情出参 */
  private toDetail(note: NoteDetailRow): NoteDetail {
    return {
      ...note,
      title: note.title || DEFAULT_TITLE,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
    };
  }

  /** 校验并规范化标题 */
  private normalizeTitle(raw?: string): string {
    const trimmed = (raw ?? '').trim();
    if (trimmed.length > TITLE_MAX_LENGTH) {
      throw new BadRequestException(`标题最多 ${TITLE_MAX_LENGTH} 字`);
    }
    return trimmed || DEFAULT_TITLE;
  }

  /** 校验正文字节上限 */
  private assertContentSize(content: string): void {
    if (Buffer.byteLength(content, 'utf8') > CONTENT_MAX_BYTES) {
      throw new BadRequestException('正文过长');
    }
  }

  /** 校验父页面存在且仍处于顶层 */
  private async assertValidParent(
    userId: string,
    parentId: string,
  ): Promise<void> {
    const parent = await this.prisma.note.findFirst({
      where: { id: parentId, userId, deletedAt: null },
      select: { id: true, parentId: true },
    });
    if (!parent) {
      throw new NotFoundException('父页面不存在');
    }
    if (parent.parentId !== null) {
      throw new BadRequestException('最多支持两层页面');
    }
  }

  /**
   * 笔记列表（不查正文 content，避免列表体积过大）
   */
  async list(userId: string, keyword?: string) {
    const trimmed = keyword?.trim();
    const where: Prisma.NoteWhereInput = {
      userId,
      deletedAt: null,
      ...(trimmed
        ? {
            OR: [
              { title: { contains: trimmed, mode: 'insensitive' } },
              { content: { contains: trimmed, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.note.findMany({
      where,
      orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
      select: {
        id: true,
        title: true,
        parentId: true,
        pinned: true,
        updatedAt: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      title: row.title || DEFAULT_TITLE,
      parentId: row.parentId,
      pinned: row.pinned,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  /**
   * 单篇笔记详情（越权与不存在统一返回 404，防止枚举 id）
   */
  async getById(userId: string, id: string): Promise<NoteDetail> {
    const note = await this.prisma.note.findFirst({
      where: { id, userId, deletedAt: null },
      select: NOTE_WITH_ATTACHMENTS_SELECT,
    });
    if (!note) {
      throw new NotFoundException('笔记不存在');
    }
    return this.toDetail(note);
  }

  /**
   * 新建笔记（限制标题/正文上限，并强制最多两层页面）
   */
  async create(userId: string, dto: CreateNoteDto): Promise<NoteDetail> {
    const title = this.normalizeTitle(dto.title);
    const content = dto.content ?? '';
    this.assertContentSize(content);

    const parentId = dto.parentId ?? null;
    if (parentId !== null) {
      await this.assertValidParent(userId, parentId);
    }

    const created = await this.prisma.note.create({
      data: {
        userId,
        title,
        content,
        parentId,
      },
      select: NOTE_WITH_ATTACHMENTS_SELECT,
    });

    return this.toDetail(created);
  }

  /**
   * 软删除笔记及其整棵子树（避免子页面成为孤儿）
   */
  async remove(userId: string, id: string) {
    const root = await this.prisma.note.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!root) {
      throw new NotFoundException('笔记不存在');
    }
    // BFS 收集当前节点及所有未删除的后代 id
    const deletedIds: string[] = [root.id];
    let frontier: string[] = [root.id];
    while (frontier.length > 0) {
      const children = await this.prisma.note.findMany({
        where: {
          userId,
          deletedAt: null,
          parentId: { in: frontier },
        },
        select: { id: true },
      });
      if (children.length === 0) break;
      frontier = children.map((c) => c.id);
      deletedIds.push(...frontier);
    }
    await this.prisma.note.updateMany({
      where: {
        id: { in: deletedIds },
        userId,
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
      },
    });
    return { deletedIds };
  }

  /**
   * 局部更新笔记（标题 / 正文 / 置顶 / 所属父页面）
   */
  async update(
    userId: string,
    id: string,
    dto: UpdateNoteDto,
  ): Promise<NoteDetail> {
    const existing = await this.prisma.note.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('笔记不存在');
    }

    const data: Prisma.NoteUncheckedUpdateInput = {};

    if (dto.title !== undefined) {
      data.title = this.normalizeTitle(dto.title);
    }

    if (dto.content !== undefined) {
      this.assertContentSize(dto.content);
      data.content = dto.content;
    }

    if (dto.pinned !== undefined) {
      if (typeof dto.pinned !== 'boolean') {
        throw new BadRequestException('pinned 必须为布尔值');
      }
      data.pinned = dto.pinned;
    }

    if (dto.parentId !== undefined) {
      if (dto.parentId === null) {
        data.parentId = null;
      } else {
        if (dto.parentId === id) {
          throw new BadRequestException('不能将页面设为自己的子页面');
        }
        const hasChild = await this.prisma.note.findFirst({
          where: { parentId: id, userId, deletedAt: null },
          select: { id: true },
        });
        if (hasChild) {
          throw new BadRequestException('已有子页面的笔记不能再设为子页面');
        }
        await this.assertValidParent(userId, dto.parentId);
        data.parentId = dto.parentId;
      }
    }

    // 没传任何可更新字段时直接返回最新详情，避免空写刷 updatedAt
    if (Object.keys(data).length === 0) {
      return this.getById(userId, id);
    }

    const updated = await this.prisma.note.update({
      where: { id },
      data,
      select: NOTE_WITH_ATTACHMENTS_SELECT,
    });

    return this.toDetail(updated);
  }
}
