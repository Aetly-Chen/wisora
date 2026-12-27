import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import {
  assertUploadable,
  decodeFilename,
  normalizeRelativePath,
  type UploadedFileLike,
} from '../common/upload/file-guard';

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /**
   * 上传附件：校验文件与目标笔记 -> 落盘 -> 写元数据
   */
  async upload(
    userId: string,
    file: UploadedFileLike | undefined,
    noteId?: string,
    relativePath?: string,
  ) {
    if (!file) {
      throw new BadRequestException('未收到文件');
    }

    // 体积与 MIME 白名单校验（放行前绝不落盘）
    assertUploadable(file, this.storage.maxSize,{ allowWorkspaceFiles: true });

    // 规范化 noteId，防止空字符串跳过校验却触发外键约束报错
    const normalizedNoteId = noteId?.trim() || undefined;

    // 若指定了所属笔记，先确认存在且归当前用户
    if (normalizedNoteId) {
      const note = await this.prisma.note.findFirst({
        where: { id: normalizedNoteId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!note) {
        throw new NotFoundException('笔记不存在');
      }
    }

    const filename = decodeFilename(file.originalname);
    const normalizedRelativePath = normalizeRelativePath(relativePath);
    const storageKey = await this.storage.save(file.buffer, filename);

    const row = await this.prisma.attachment.create({
      data: {
        userId,
        noteId: normalizedNoteId ?? null,
        filename,
        relativePath: normalizedRelativePath,
        storageKey,
        mimeType: file.mimetype,
        size: file.size,
      },
      select: {
        id: true,
        noteId: true,
        filename: true,
        relativePath: true,
        mimeType: true,
        size: true,
        createdAt: true,
      },
    });

    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /**
   * 附件列表（默认返回当前用户所有可用附件，可按 noteId 过滤）
   */
  async list(userId: string, noteId?: string) {
    const trimmedNoteId = noteId?.trim();

    const rows = await this.prisma.attachment.findMany({
      where: {
        userId,
        ...(trimmedNoteId ? { noteId: trimmedNoteId } : {}),
        // 只保留未绑定笔记的独立附件，或所属笔记尚未软删除的附件
        OR: [{ noteId: null }, { note: { deletedAt: null } }],
      },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        noteId: true,
        filename: true,
        relativePath: true,
        mimeType: true,
        size: true,
        createdAt: true,
      },
    });

    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /**
   * 读取附件二进制内容（预览 / 下载共用）
   */
  async readContent(userId: string, id: string) {
    const attachment = await this.prisma.attachment.findFirst({
      where: { id, userId },
      select: {
        id: true,
        filename: true,
        mimeType: true,
        storageKey: true,
        note: { select: { deletedAt: true } },
      },
    });

    if (!attachment || attachment.note?.deletedAt) {
      throw new NotFoundException('附件不存在');
    }

    return {
      attachment,
      buffer: await this.storage.read(attachment.storageKey),
    };
  }

  /**
   * 删除附件（先删库记录，再删磁盘文件）
   */
  async remove(userId: string, id: string) {
    const attachment = await this.prisma.attachment.findFirst({
      where: { id, userId },
      select: { id: true, storageKey: true },
    });
    if (!attachment) {
      throw new NotFoundException('附件不存在');
    }

    await this.prisma.attachment.delete({ where: { id: attachment.id } });
    await this.storage.remove(attachment.storageKey);

    return { deletedId: attachment.id };
  }
}
