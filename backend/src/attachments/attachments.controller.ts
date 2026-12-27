import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SkipResponse } from '../common/decorators/skip-response.decorator';
import type { UploadedFileLike } from '../common/upload/file-guard';
import { AttachmentsService } from './attachments.service';

@Controller('attachments')
@UseGuards(JwtAuthGuard)
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  /** POST /attachments/upload（multipart/form-data，字段名 file，可选 noteId） */
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }),
  )
  upload(
    @CurrentUser() userId: string,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Body('noteId') noteId?: string,
     @Body('relativePath') relativePath?: string,
  ) {
   return this.attachmentsService.upload(userId, file, noteId, relativePath);
  }

  /** GET /attachments/list?noteId=xxx */
  @Get('list')
  list(@CurrentUser() userId: string, @Query('noteId') noteId?: string) {
    return this.attachmentsService.list(userId, noteId);
  }

  /** GET /attachments/:id/content（预览或 ?download=1 下载） */
  @Get(':id/content')
  @SkipResponse()
  async getContent(
    @CurrentUser() userId: string,
    @Param('id') id: string,
    @Res() res: Response,
    @Query('download') download?: string,
  ) {
    const { attachment, buffer } = await this.attachmentsService.readContent(
      userId,
      id,
    );

    const DANGEROUS_INLINE_MIMES = new Set([
      'text/html',
      'application/xhtml+xml',
      'image/svg+xml',
      'text/javascript',
      'application/javascript',
    ]);

    const encoded = encodeURIComponent(attachment.filename);
    const safeContentType =
      !download && DANGEROUS_INLINE_MIMES.has(attachment.mimeType.toLowerCase())
        ? 'text/plain; charset=utf-8'
        : attachment.mimeType;

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', safeContentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encoded}`,
    );
    res.end(buffer);
  }

  /** DELETE /attachments/delete/:id */
  @Delete('delete/:id')
  remove(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.attachmentsService.remove(userId, id);
  }
}
