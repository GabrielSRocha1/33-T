import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { existsSync } from 'fs';
import { join } from 'path';
import { config } from './common/config';
import { AllExceptionsFilter, AuthGuard } from './common/core';
import { bootstrapAdmin } from './db/bootstrap';
import { AdminController } from './modules/admin.controller';
import { AuthController, MeController } from './modules/auth.controller';
import { BankingController, runDueSchedules } from './modules/banking.controller';
import { CardsController } from './modules/cards.controller';
import { KycController } from './modules/kyc.controller';
import { MiscController } from './modules/misc.controller';
import { CreditController, InvestmentsController } from './modules/products.controller';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: Number(process.env.RATE_LIMIT_GLOBAL || 300) }])],
  controllers: [AuthController, MeController, KycController, BankingController, CardsController, InvestmentsController, CreditController, MiscController, AdminController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard }, // rate limiting por IP
    { provide: APP_GUARD, useClass: AuthGuard },      // autenticação + RBAC em todas as rotas (exceto @Public)
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.useBodyParser('json', { limit: '8mb' });
  app.enableCors({ origin: config.corsOrigins.includes('*') ? true : config.corsOrigins, credentials: false, allowedHeaders: ['Content-Type', 'Authorization'], methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'] });
  app.setGlobalPrefix('api');

  // Em instalações sem Nginx, o backend também pode servir o frontend compilado (frontend/dist).
  const web = [join(process.cwd(), 'public'), join(process.cwd(), '..', 'frontend', 'dist')].find((p) => existsSync(join(p, 'index.html')));
  if (web) app.useStaticAssets(web);

  await bootstrapAdmin();
  await app.listen(config.port, '0.0.0.0');
  console.log(`[33T Invest] API em http://localhost:${config.port}/api  (sandbox helpers: ${config.sandboxHelpers ? 'ATIVOS' : 'desativados'})`);
  if (web) console.log(`[33T Invest] Aplicação web em http://localhost:${config.port}/`);

  // Executor de pagamentos agendados
  const tick = () => runDueSchedules().catch((e) => console.error('[agendamentos]', e));
  setInterval(tick, 60000).unref();
  tick();
}
main().catch((e) => { console.error(e); process.exit(1); });
