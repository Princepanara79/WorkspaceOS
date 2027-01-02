import { Module } from '@nestjs/common';
import { JobCardsController } from './job-cards.controller';
import { JobCardsService } from './job-cards.service';
import { OperationsController } from './operations.controller';

@Module({
  controllers: [JobCardsController, OperationsController],
  providers: [JobCardsService],
  exports: [JobCardsService],
})
export class JobCardsModule {}
