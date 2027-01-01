import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { CsrfMiddleware } from './common/csrf.middleware';
import { RequestIdMiddleware } from './common/request-id.middleware';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { ChallansModule } from './modules/challans/challans.module';
import { CustomersModule } from './modules/customers/customers.module';
import { HealthModule } from './modules/health/health.module';
import { InvitationsModule } from './modules/invitations/invitations.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PartsModule } from './modules/parts/parts.module';
import { UsersModule } from './modules/users/users.module';
import { WorkshopModule } from './modules/workshop/workshop.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 120,
      },
    ]),
    DatabaseModule,
    HealthModule,
    AuthModule,
    InvitationsModule,
    UsersModule,
    WorkshopModule,
    CustomersModule,
    PartsModule,
    OrdersModule,
    ChallansModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
    consumer.apply(CsrfMiddleware).forRoutes('*');
  }
}
