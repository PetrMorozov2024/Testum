import 'reflect-metadata';
import 'dotenv/config';
import { Mail } from './mail';
import { Verification } from './verification';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { static as serveStatic, type NextFunction, type Request, type Response } from 'express';
import { BadRequestException, Module, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { entities } from './models';
import { AuthController, AuthGuard, TeacherGuard } from './auth';
import { Attempts, AttemptsController } from './attempts';
import { QuestionsController, QuizzesController } from './catalog';
import { seed } from './seed';

import { TelegramController, TelegramLinks } from './telegram-link';
import { TelegramApi } from './telegram-api';
import { GroupsController, NotificationsController } from './groups';
import { Wizard } from './telegram-wizard';
import { StudentChat } from './telegram-student';
import { Delivery } from './telegram-delivery';
import { TelegramBot } from './telegram-bot';
@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      entities,
      synchronize: process.env.DB_SYNC === 'true',
      retryAttempts: 1,
    }),
    JwtModule.register({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '12h' } }),
  ],
  controllers: [
    GroupsController,
    NotificationsController,
    TelegramController,
    AuthController,
    QuestionsController,
    QuizzesController,
    AttemptsController,
  ],
  providers: [
    Mail,
    Verification,
    TelegramBot,
    Delivery,
    Wizard,
    StudentChat,
    TelegramLinks,
    TelegramApi,
    AuthGuard,
    TeacherGuard,
    Attempts,
  ],
})
class AppModule {}

export async function start(port = 3000, site?: { host: string; client: string }) {
  if (!process.env.DATABASE_URL || !process.env.JWT_SECRET)
    throw Error('Укажите DATABASE_URL и JWT_SECRET');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    abortOnError: false,
    logger: ['error', 'warn'],
  });
  app.setGlobalPrefix('api');
  const notFound = site && readFileSync(join(site.client, '404.html'), 'utf8');
  const files =
    site &&
    serveStatic(site.client, {
      dotfiles: 'ignore',
      setHeaders(res, file) {
        // Vite меняет хеш при пересборке. HTML и публичные файлы без хеша
        // должны пройти проверку по ETag перед повторным использованием.
        const hashed = /^assets[\\/][^\\/]+-[\w-]{8}\.\w+$/.test(relative(site.client, file));
        res.setHeader(
          'Cache-Control',
          hashed ? 'public, max-age=31536000, immutable' : 'no-cache, must-revalidate',
        );
      },
    });
  app.use((req: Request, res: Response, next: NextFunction) => {
    // У маршрутов API приоритет над любым одноимённым файлом сборки.
    if (/^\/api(?:\/|$)/i.test(req.path)) {
      res.setHeader('Cache-Control', 'private, no-store');
      return next();
    }
    if (!files) return next();
    files(req, res, (error) => {
      if (
        error ||
        !['GET', 'HEAD'].includes(req.method) ||
        !req.accepts('html') ||
        req.path.startsWith('/assets/')
      )
        return next(error);
      res.status(404).set('Cache-Control', 'no-store').type('html').send(notFound);
    });
  });
  if (site) {
    app.disable('x-powered-by');
    app.enableShutdownHooks();
  }
  app.useBodyParser('json', { limit: '1500kb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new BadRequestException(
          'Проверьте заполнение полей (' + errors.map((e) => e.property).join(', ') + ')',
        ),
    }),
  );
  if (!site) {
    const config = new DocumentBuilder()
      .setTitle('Система тестирования')
      .setVersion('0.1')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }
  if (process.env.DEMO === 'true') await seed(app.get(DataSource));
  await app.listen(port, site?.host ?? '127.0.0.1');
  return app;
}
if (require.main === module) void start();
