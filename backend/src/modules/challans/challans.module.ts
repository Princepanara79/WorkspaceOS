import { Module } from '@nestjs/common';
import { ChallansController } from './challans.controller';
import { ChallansService } from './challans.service';
import { DispatchVerificationService } from './dispatch-verification.service';

@Module({
  controllers: [ChallansController],
  providers: [ChallansService, DispatchVerificationService],
  exports: [ChallansService, DispatchVerificationService],
})
export class ChallansModule {}
