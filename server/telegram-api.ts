import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';

export const botName = 'testum_ISU_bot';
export function isDisabled() {
  return (
    process.env.TELEGRAM_DISABLED === 'true' ||
    process.env.NODE_ENV === 'test' ||
    !!process.env.NODE_TEST_CONTEXT
  );
}
function readToken() {
  if (isDisabled()) return '';
  if (process.env.TELEGRAM_BOT_TOKEN) return process.env.TELEGRAM_BOT_TOKEN.trim();
  if (process.platform !== 'win32' || !existsSync('.local/telegram.enabled')) return '';
  try {
    const shell = join(
      process.env.SystemRoot!,
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    );
    return execFileSync(
      shell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "$ErrorActionPreference='Stop'; $s=Get-Content -LiteralPath (Join-Path $env:LOCALAPPDATA 'Testum\\telegram.dpapi') | ConvertTo-SecureString; [Console]::Write([Net.NetworkCredential]::new('', $s).Password)",
      ],
      {
        env: {
          SystemRoot: process.env.SystemRoot,
          LOCALAPPDATA: process.env.LOCALAPPDATA,
          PSModulePath: join(shell, '..', 'Modules'),
        },
        windowsHide: true,
        encoding: 'utf8',
        timeout: 8000,
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    ).trim();
  } catch {
    throw Error('Не удалось открыть ключ Telegram в хранилище Windows');
  }
}

export type Button = { text: string; callback_data: string } | { text: string; url: string };
export type Keys = Button[][];
export const button = (text: string, callback_data: string): Button => ({ text, callback_data });
export function siteButton(quizId?: number): Keys {
  const target = process.env.TESTUM_SITE_URL;
  if (!target) return [];
  try {
    const url = new URL(target);
    if (url.protocol !== 'https:' || url.username || url.password) return [];
    if (quizId) url.searchParams.set('quiz', String(quizId));
    return [[{ text: '🌐 Открыть на сайте', url: url.href }]];
  } catch {
    return [];
  }
}
export class BotError extends Error {
  constructor(
    readonly code: number,
    readonly retryAfter = 0,
    readonly unchanged = false,
  ) {
    super('Telegram API: ' + code);
  }
}

@Injectable()
export class TelegramApi {
  #key = '';
  enabled = false;
  async connect() {
    this.#key = readToken();
    if (!this.#key) return false;
    if (!/^\d{6,16}:[\w-]{30,70}$/.test(this.#key)) throw Error('Неверный формат ключа Telegram');
    const me = await this.call<{ username: string }>('getMe');
    if (me.username.toLowerCase() !== botName.toLowerCase())
      throw Error('Ключ принадлежит другому боту');
    const hook = await this.call<{ url: string }>('getWebhookInfo');
    if (hook.url) throw Error('У бота настроен webhook. Второй обработчик не запущен.');
    this.enabled = true;
    return true;
  }
  async call<T = unknown>(
    method: string,
    data: Record<string, unknown> = {},
    photo?: string,
  ): Promise<T> {
    if (!this.#key) throw new BotError(503);
    try {
      let body: FormData | string;
      if (photo) {
        const form = new FormData();
        for (const [key, val] of Object.entries(data))
          form.append(key, typeof val === 'object' ? JSON.stringify(val) : String(val));
        form.append(
          'photo',
          new Blob([Buffer.from(photo.split(',')[1], 'base64')], { type: 'image/jpeg' }),
          'question.jpg',
        );
        body = form;
      } else body = JSON.stringify(data);
      const response = await fetch(`https://api.telegram.org/bot${this.#key}/${method}`, {
        method: 'POST',
        redirect: 'error',
        headers: photo ? {} : { 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(method === 'getUpdates' ? 35000 : 12000),
      });
      const result = (await response.json()) as {
        ok: boolean;
        result: T;
        error_code?: number;
        description?: string;
        parameters?: { retry_after?: number };
      };
      if (!result.ok)
        throw new BotError(
          result.error_code ?? response.status,
          result.parameters?.retry_after,
          result.description?.includes('message is not modified'),
        );
      return result.result;
    } catch (e) {
      if (e instanceof BotError) throw e;
      throw new BotError(503);
    }
  }
  send(chat: string, text: string, keys: Keys = [], id?: number) {
    return this.call<{ message_id: number }>(id ? 'editMessageText' : 'sendMessage', {
      chat_id: chat,
      message_id: id,
      text,
      reply_markup: { inline_keyboard: keys },
      link_preview_options: { is_disabled: true },
    });
  }
}
