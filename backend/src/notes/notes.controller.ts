import {
  Controller,
  Get,
  UseGuards,
  Post,
  Query,
  Param,
  Body,
  Delete,
  Patch,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { NotesService } from './notes.service';
import type { CreateNoteDto, UpdateNoteDto } from './dto/note.dto';

@Controller('notes')
@UseGuards(JwtAuthGuard)
export class NotesController {
  constructor(private readonly notesService: NotesService) {}
  //   @Get()
  //   findAll(@CurrentUser() userId: string) {
  //     return this.notesService.findAll(userId);
  //   }
  @Get('list')
  list(@CurrentUser() userId: string, @Query('keyword') keyword?: string) {
    return this.notesService.list(userId, keyword);
  }
  @Get('getById/:id')
  getById(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.notesService.getById(userId, id);
  }
  @Post('create')
  create(@CurrentUser() userId: string, @Body() dto: CreateNoteDto) {
    return this.notesService.create(userId, dto);
  }
  @Delete('delete/:id')
  delete(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.notesService.remove(userId, id);
  }

  @Patch('update/:id')
  update(
    @CurrentUser() userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateNoteDto,
  ) {
    return this.notesService.update(userId, id, dto);
  }
}
