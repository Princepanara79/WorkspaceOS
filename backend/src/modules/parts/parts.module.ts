import { Module } from '@nestjs/common';
import { DrawingStorageService } from './drawing-storage.service';
import { PartsController } from './parts.controller';
import { PartsService } from './parts.service';

@Module({
  controllers: [PartsController],
  providers: [PartsService, DrawingStorageService],
  exports: [PartsService],
})
export class PartsModule {}
