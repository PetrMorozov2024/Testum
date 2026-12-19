import { exclusive } from './telegram-lock';
import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Param,
  ParseIntPipe,
  Req,
  UseGuards,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  Injectable,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DataSource, MoreThan } from 'typeorm';
import { AuthGuard, Session, TeacherGuard } from './auth';
import { Notification, Quiz, User } from './models';
import { TelegramLink } from './telegram-models';
import { TelegramApi, botName } from './telegram-api';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
class ConfirmDto {
  @ApiProperty() @IsUUID() pendingId!: string;
}

@Injectable()
export class TelegramLinks {
  constructor(
    private db: DataSource,
    private api: TelegramApi,
  ) {}
  async status(userId: number) {
    const link = await this.db.getRepository(TelegramLink).findOneBy({ userId });
    const pending = link?.pendingId && link.expiresAt && link.expiresAt > new Date();
    return {
      enabled: this.api.enabled,
      username: botName,
      linked: !!link?.chatId,
      account: link?.chatId ? link.account : null,
      pending: pending ? link.account : null,
      pendingId: pending ? link.pendingId : null,
    };
  }
  async issue(userId: number) {
    if (!this.api.enabled) throw new ServiceUnavailableException('Бот сейчас недоступен');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 10 * 60000);
    await this.db.transaction(async (m) => {
      await m.findOneOrFail(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      const old = await m.findOneBy(TelegramLink, { userId });
      if (old?.chatId) throw new ConflictException('Сначала отключите прежний аккаунт');
      await m.save(TelegramLink, {
        id: old?.id,
        userId,
        tokenHash: digest(token),
        expiresAt,
        pendingChat: null,
        pendingId: null,
        account: null,
      });
    });
    return { url: `https://t.me/${botName}?start=${token}`, expiresAt };
  }
  async claim(chat: string, label: string, token: string) {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1::bigint)', [chat]);
      if (await m.existsBy(TelegramLink, { chatId: chat })) return false;
      const link = await m.findOne(TelegramLink, {
        where: { tokenHash: digest(token), expiresAt: MoreThan(new Date()) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!link || link.chatId) return false;
      await m.update(
        TelegramLink,
        { pendingChat: chat },
        { pendingChat: null, pendingId: null, account: null },
      );
      await m.update(TelegramLink, link.id, {
        tokenHash: null,
        pendingChat: chat,
        pendingId: randomUUID(),
        account: label,
      });
      return true;
    });
  }
  async confirm(userId: number, pendingId: string) {
    const chat = await this.db.transaction(async (m) => {
      const link = await m.findOne(TelegramLink, {
        where: { userId, pendingId, expiresAt: MoreThan(new Date()) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!link?.pendingChat || link.chatId)
        throw new ConflictException('Запрос устарел. Создайте новую ссылку.');
      const chatId = link.pendingChat;
      const result = await m
        .createQueryBuilder()
        .update(TelegramLink)
        .set({ chatId, pendingId: null, pendingChat: null, expiresAt: null, tokenHash: null })
        .where({ id: link.id })
        .execute()
        .catch(() => {
          throw new ConflictException('Этот Telegram уже подключён');
        });
      if (!result.affected) throw new ConflictException('Повторите привязку');
      await m.update(
        Notification,
        { studentId: userId, status: 'unlinked', revoked: false },
        { status: 'pending', tries: 0, nextTry: new Date() },
      );
      return chatId;
    });
    if (this.api.enabled)
      void this.api
        .send(chat, 'Профиль подключён. Нажмите /menu, чтобы открыть Тестум.')
        .catch(() => {});
    return this.status(userId);
  }
  async unlink(userId: number) {
    await this.db.transaction(async (m) => {
      await m.delete(TelegramLink, { userId });
      await m.update(
        Notification,
        { studentId: userId, status: 'sent' },
        { messageId: null, needsEdit: false },
      );
    });
    return this.status(userId);
  }
  async retry(ownerId: number, id: number) {
    const item = await this.db
      .getRepository(Notification)
      .findOneBy({ id, status: 'failed', revoked: false });
    if (!item || !(await this.db.getRepository(Quiz).existsBy({ id: item.quizId, ownerId })))
      throw new NotFoundException('Отправка недоступна');
    await this.db
      .getRepository(Notification)
      .update(
        { id, status: 'failed', revoked: false },
        { status: 'pending', tries: 0, nextTry: new Date() },
      );
    return { id };
  }
}

@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('telegram')
export class TelegramController {
  constructor(private links: TelegramLinks) {}
  @Get() status(@Req() r: Session) {
    return this.links.status(r.user.id);
  }
  @Post('link') issue(@Req() r: Session) {
    return exclusive(r.user.id, () => this.links.issue(r.user.id));
  }
  @Post('confirm') confirm(@Req() r: Session, @Body() dto: ConfirmDto) {
    return exclusive(r.user.id, () => this.links.confirm(r.user.id, dto.pendingId));
  }
  @Delete() unlink(@Req() r: Session) {
    return exclusive(r.user.id, () => this.links.unlink(r.user.id));
  }
  @Post('retry/:id') @UseGuards(TeacherGuard) retry(
    @Req() r: Session,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.links.retry(r.user.id, id);
  }
}
