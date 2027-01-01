import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthContextGuard } from '../auth/auth.guard';
import { CurrentAuth, Roles, type AuthContext } from '../auth/roles.decorator';
import { MAX_DRAWING_BYTES } from './drawing-storage.service';
import {
  createPartRevisionSchema,
  createPartSchema,
  listPartsQuerySchema,
  updatePartSchema,
  type CreatePartDto,
  type CreatePartRevisionDto,
  type ListPartsQuery,
  type UpdatePartDto,
} from './parts.schema';
import { PartsService } from './parts.service';

@ApiTags('parts')
@Controller('parts')
@UseGuards(AuthContextGuard)
export class PartsController {
  constructor(private readonly partsService: PartsService) {}

  @Get()
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listPartsQuerySchema)) query: ListPartsQuery,
  ) {
    const data = await this.partsService.list(auth.tenantId!, auth.userId, query);
    return { success: true, data };
  }

  @Post()
  @Roles('OWNER', 'OFFICE')
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createPartSchema)) dto: CreatePartDto,
    @Req() req: Request,
  ) {
    const data = await this.partsService.create(auth.tenantId!, auth.userId, dto, req.requestId);
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async getById(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.partsService.getById(auth.tenantId!, auth.userId, id);
    return { success: true, data };
  }

  @Patch(':id')
  @Roles('OWNER', 'OFFICE')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePartSchema)) dto: UpdatePartDto,
    @Req() req: Request,
  ) {
    const data = await this.partsService.update(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/archive')
  @Roles('OWNER', 'OFFICE')
  async archive(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.partsService.archive(auth.tenantId!, auth.userId, id, req.requestId);
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id/revisions')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async listRevisions(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.partsService.listRevisions(auth.tenantId!, auth.userId, id);
    return { success: true, data };
  }

  @Post(':id/revisions')
  @Roles('OWNER', 'OFFICE')
  @UseInterceptors(
    FileInterceptor('drawing', {
      limits: { fileSize: MAX_DRAWING_BYTES + 1024 },
    }),
  )
  async createRevision(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createPartRevisionSchema)) dto: CreatePartRevisionDto,
    @UploadedFile() file: { buffer: Buffer; originalname: string } | undefined,
    @Req() req: Request,
  ) {
    const data = await this.partsService.createRevision(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      file,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id/revisions/:revisionId')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async getRevision(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revisionId', ParseUUIDPipe) revisionId: string,
  ) {
    const data = await this.partsService.getRevision(auth.tenantId!, auth.userId, id, revisionId);
    return { success: true, data };
  }

  @Get(':id/revisions/:revisionId/drawing')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async downloadDrawing(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revisionId', ParseUUIDPipe) revisionId: string,
    @Res() res: Response,
  ) {
    const file = await this.partsService.downloadDrawing(
      auth.tenantId!,
      auth.userId,
      id,
      revisionId,
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.buffer);
  }
}
