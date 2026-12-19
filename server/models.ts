import {
  Entity,
  PrimaryGeneratedColumn,
  PrimaryColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
  Index,
  DeleteDateColumn,
  CreateDateColumn,
} from 'typeorm';
import { telegramEntities } from './telegram-models';

export type Role = 'teacher' | 'student';
@Entity('users')
export class User {
  @PrimaryGeneratedColumn() id!: number;
  @Column() name!: string;
  @Column({ default: false, select: false }) emailVerified!: boolean;
  @Column({ unique: true }) email!: string;
  @Column({ select: false }) password!: string;
  @Column({ type: 'varchar' }) role!: Role;
}

@Entity('email_challenges')
export class EmailChallenge {
  @PrimaryColumn() email!: string;
  @Column('uuid', { unique: true }) id!: string;
  @Column() digest!: string;
  @Column('jsonb', { nullable: true }) registration!: Pick<
    User,
    'name' | 'role' | 'password'
  > | null;
  @Column('integer', { nullable: true }) userId!: number | null;
  @Column('timestamptz') sentAt!: Date;
  @Column() remaining!: number;
}

export type QuestionKind = 'single' | 'multiple' | 'text';
export type Choice = number | number[] | string;

@Entity('questions')
export class Question {
  @PrimaryGeneratedColumn() id!: number;
  @Column() ownerId!: number;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'ownerId' }) owner!: User;
  @Column() text!: string;
  @Column({ type: 'varchar', default: 'single' }) kind!: QuestionKind;
  @Column('jsonb') options!: string[];
  @Column() correct!: number;
  @Column('jsonb', { default: [] }) correctChoices!: number[];
  // Старый столбец остаётся для обратной совместимости, образцы ответов не читаются.
  @Column('jsonb', { default: [], select: false }) acceptedAnswers!: string[];
  @Column({ type: 'text', nullable: true }) image!: string | null;
  @DeleteDateColumn() deletedAt!: Date | null;
}

@Entity('quizzes')
export class Quiz {
  @PrimaryGeneratedColumn() id!: number;
  @Column() ownerId!: number;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'ownerId' }) owner!: User;
  @Column() title!: string;
  @Column() minutes!: number;
  @Column() cover!: number;
  @Column({ type: 'text', nullable: true }) coverImage!: string | null;
  @Column() published!: boolean;
  @Column({ type: 'varchar', default: 'all' }) audience!: 'all' | 'selected';
  @DeleteDateColumn() deletedAt!: Date | null;
}

@Entity('quiz_questions')
@Unique(['quizId', 'questionId'])
export class QuizQuestion {
  @PrimaryGeneratedColumn() id!: number;
  @Column() quizId!: number;
  @ManyToOne(() => Quiz, { nullable: false }) @JoinColumn({ name: 'quizId' }) quiz!: Quiz;
  @Column() questionId!: number;
  @ManyToOne(() => Question, { nullable: false })
  @JoinColumn({ name: 'questionId' })
  question!: Question;
  @Column() position!: number;
}

// У старых снимков может отсутствовать kind. Для свободного ввода ключей нет.
export type Snapshot = Pick<Question, 'id' | 'text' | 'options' | 'image'> &
  Partial<Pick<Question, 'kind' | 'correct' | 'correctChoices'>>;
@Entity('attempts')
@Index(['studentId', 'quizId'], { unique: true, where: '"finishedAt" IS NULL' })
export class Attempt {
  @PrimaryGeneratedColumn() id!: number;
  @Column() studentId!: number;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'studentId' }) student!: User;
  @Column() quizId!: number;
  @ManyToOne(() => Quiz, { nullable: false }) @JoinColumn({ name: 'quizId' }) quiz!: Quiz;
  @Column() title!: string;
  @Column('jsonb', { select: false }) snapshot!: Snapshot[];
  @Column() total!: number;
  @Column('timestamptz') startedAt!: Date;
  @Column('timestamptz') deadline!: Date;
  @Column('timestamptz', { nullable: true }) finishedAt!: Date | null;
  @Column('integer', { nullable: true }) score!: number | null;
  @Column({ default: true }) manualReview!: boolean;
  @Column('jsonb', { nullable: true }) marks!: Record<number, boolean> | null;
}

@Entity('answers')
@Unique(['attemptId', 'questionId'])
export class Answer {
  @PrimaryGeneratedColumn() id!: number;
  @Column() attemptId!: number;
  @ManyToOne(() => Attempt, { nullable: false })
  @JoinColumn({ name: 'attemptId' })
  attempt!: Attempt;
  @Column() questionId!: number;
  @ManyToOne(() => Question, { nullable: false })
  @JoinColumn({ name: 'questionId' })
  question!: Question;
  @Column() choice!: number;
  @Column('jsonb', { nullable: true }) response!: number[] | string | null;
}
@Entity('study_groups')
@Unique(['ownerId', 'name'])
export class StudyGroup {
  @PrimaryGeneratedColumn() id!: number;
  @Column() ownerId!: number;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'ownerId' }) owner!: User;
  @Column() name!: string;
}

@Entity('group_members')
@Unique(['groupId', 'studentId'])
export class GroupMember {
  @PrimaryGeneratedColumn() id!: number;
  @Column() groupId!: number;
  @ManyToOne(() => StudyGroup, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'groupId' })
  group!: StudyGroup;
  @Column() studentId!: number;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'studentId' }) student!: User;
}

@Entity('quiz_groups')
@Unique(['quizId', 'groupId'])
export class QuizGroup {
  @PrimaryGeneratedColumn() id!: number;
  @Column() quizId!: number;
  @ManyToOne(() => Quiz, { nullable: false }) @JoinColumn({ name: 'quizId' }) quiz!: Quiz;
  @Column() groupId!: number;
  @ManyToOne(() => StudyGroup, { nullable: false })
  @JoinColumn({ name: 'groupId' })
  group!: StudyGroup;
}

@Entity('quiz_students')
@Unique(['quizId', 'studentId'])
export class QuizStudent {
  @PrimaryGeneratedColumn() id!: number;
  @Column() quizId!: number;
  @ManyToOne(() => Quiz, { nullable: false }) @JoinColumn({ name: 'quizId' }) quiz!: Quiz;
  @Column() studentId!: number;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'studentId' }) student!: User;
}

@Entity('notifications')
@Index(['quizId', 'studentId'], { unique: true, where: '"revoked" = false' })
@Index(['status', 'nextTry'])
export class Notification {
  @PrimaryGeneratedColumn() id!: number;
  @Column() quizId!: number;
  @ManyToOne(() => Quiz, { nullable: false }) @JoinColumn({ name: 'quizId' }) quiz!: Quiz;
  @Column() studentId!: number;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'studentId' }) student!: User;
  @Column() title!: string;
  @Column('jsonb') groups!: string[];
  @Column({ type: 'varchar', default: 'pending' }) status!:
    'pending' | 'sent' | 'failed' | 'cancelled' | 'unlinked';
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
  @Column('timestamptz', { nullable: true }) sentAt!: Date | null;
  @Column({ default: 0 }) tries!: number;
  @Column('timestamptz', { default: () => 'CURRENT_TIMESTAMP' }) nextTry!: Date;
  @Column('integer', { nullable: true }) messageId!: number | null;
  @Column({ default: false }) needsEdit!: boolean;
  @Column({ default: false }) revoked!: boolean;
}

export const entities = [
  EmailChallenge,
  User,
  Question,
  Quiz,
  QuizQuestion,
  Attempt,
  Answer,
  StudyGroup,
  GroupMember,
  QuizGroup,
  QuizStudent,
  Notification,
  ...telegramEntities,
];
