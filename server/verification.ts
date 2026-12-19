import { BadRequestException, ConflictException, HttpException, Injectable } from '@nestjs/common';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { DataSource, LessThan } from 'typeorm';
import { EmailChallenge, User } from './models';
import { Mail } from './mail';

const ttl = 600_000;
const invalid = () =>
  new BadRequestException('Код недействителен или истёк. Проверьте его или запросите новый.');
const digest = (id: string, code: string) =>
  createHmac('sha256', process.env.JWT_SECRET!)
    .update('verify-email:' + id + ':' + code)
    .digest('hex');

@Injectable()
export class Verification {
  private sent: { email: string; at: number }[] = [];
  private reserveDelivery(email: string) {
    const now = Date.now();
    this.sent = this.sent.filter((item) => now - item.at < 3600000);
    if (
      this.sent.filter((item) => item.email === email).length >= 6 ||
      this.sent.filter((item) => now - item.at < 60000).length >= 60
    ) {
      throw new HttpException('Слишком много запросов писем. Попробуйте позже.', 429);
    }
    this.sent.push({ email, at: now });
  }
  constructor(
    private db: DataSource,
    private mail: Mail,
  ) {}
  async resend(id: string) {
    const old = await this.db.manager.findOneBy(EmailChallenge, { id });
    if (!old) throw invalid();
    return this.issue(old.email, old.registration, old.userId, id);
  }
  async issue(
    email: string,
    registration: EmailChallenge['registration'],
    userId: number | null,
    previous?: string,
  ) {
    const code = randomInt(0, 1000000).toString().padStart(6, '0');
    const id = randomUUID();
    const result = await this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['verify-email:' + email]);
      const old = await m.findOne(EmailChallenge, {
        where: { email },
        lock: { mode: 'pessimistic_write' },
      });
      const now = Date.now();
      if (previous && (old?.id !== previous || now - old.sentAt.getTime() > ttl * 2))
        throw invalid();
      if (old && now - old.sentAt.getTime() < 60000) {
        const seconds = Math.ceil((60000 - now + old.sentAt.getTime()) / 1000);
        if (!previous && userId && old.userId === userId && old.remaining > 0)
          return { challengeId: old.id, retryAfter: seconds };
        throw new HttpException('Повторите запрос через ' + seconds + ' с.', 429);
      }
      const existing = await m.findOneBy(User, { email });
      if (userId ? existing?.id !== userId : !!existing)
        throw new ConflictException('Проверьте адрес или войдите в существующий аккаунт');
      this.reserveDelivery(email);
      await m.delete(EmailChallenge, { sentAt: LessThan(new Date(now - ttl * 2)) });
      await m.upsert(
        EmailChallenge,
        {
          email,
          id,
          userId,
          registration,
          digest: digest(id, code),
          remaining: 5,
          sentAt: new Date(now),
        },
        ['email'],
      );
      return { challengeId: id, retryAfter: 60 };
    });
    if (result.challengeId === id) {
      try {
        await this.mail.send(email, code);
      } catch (error) {
        await this.db.manager.delete(EmailChallenge, { id });
        throw error;
      }
    }
    return result;
  }
  async consume(id: string, code: string) {
    const user = await this.db.transaction(async (m) => {
      const entry = await m.findOne(EmailChallenge, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry || entry.remaining <= 0 || Date.now() - entry.sentAt.getTime() >= ttl) return null;
      if (!timingSafeEqual(Buffer.from(entry.digest), Buffer.from(digest(id, code)))) {
        await m.decrement(EmailChallenge, { id }, 'remaining', 1);
        return null;
      }
      const { email, userId, registration } = entry;
      if (registration) {
        const inserted = await m
          .createQueryBuilder()
          .insert()
          .into(User)
          .values({ ...registration, email, emailVerified: true })
          .orIgnore()
          .returning('id')
          .execute();
        if (!inserted.raw.length) throw new ConflictException('Этот адрес уже зарегистрирован');
      } else {
        if (!userId) throw invalid();
        const changed = await m.update(
          User,
          { id: userId, email, emailVerified: false },
          { emailVerified: true },
        );
        if (!changed.affected) throw invalid();
      }
      await m.delete(EmailChallenge, { id });
      return m.findOneByOrFail(User, { email });
    });
    if (!user) throw invalid();
    return user;
  }
}
