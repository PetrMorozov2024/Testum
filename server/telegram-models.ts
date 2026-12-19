import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Index } from 'typeorm';
import type { User } from './models';

export type Draft = {
  step: 'title' | 'time' | 'questions' | 'question' | 'targets' | 'review';
  nonce: string;
  title: string;
  minutes: number;
  questionIds: number[];
  groupIds: number[];
  studentIds: number[];
  all: boolean;
};
export type LiveView = { command: string; messageId: number; fingerprint: string };
@Entity('telegram_links')
export class TelegramLink {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ unique: true }) userId!: number;
  @ManyToOne('User', { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;
  @Column('varchar', { unique: true, nullable: true }) chatId!: string | null;
  @Column('varchar', { nullable: true }) account!: string | null;
  @Column('varchar', { unique: true, nullable: true }) tokenHash!: string | null;
  @Column('timestamptz', { nullable: true }) expiresAt!: Date | null;
  @Column('varchar', { nullable: true }) pendingId!: string | null;
  @Column('varchar', { nullable: true }) pendingChat!: string | null;
  @Column('jsonb', { nullable: true }) draft!: Draft | null;
  @Column('integer', { nullable: true }) activeMessage!: number | null;
  @Column('jsonb', { nullable: true }) view!: LiveView | null;
  @Index() @Column('timestamptz', { nullable: true }) refreshUntil!: Date | null;
}

@Entity('telegram_cursor')
export class TelegramCursor {
  @PrimaryGeneratedColumn() id!: number;
  @Column() offset!: number;
  @Column('timestamptz') updatedAt!: Date;
}
export const telegramEntities = [TelegramLink, TelegramCursor];
