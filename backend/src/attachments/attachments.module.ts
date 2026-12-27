import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [AttachmentsController],
  providers: [AttachmentsService, JwtAuthGuard],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}
