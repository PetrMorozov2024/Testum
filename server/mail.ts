import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';

@Injectable()
export class Mail {
  async send(email: string, code: string) {
    if (!/^[^\s<>@,;]+@[^\s<>@,;]+$/.test(email) || email.startsWith('-'))
      throw new ServiceUnavailableException('Проверьте адрес почты');
    const subject = 'Код входа в Тестум';
    const body =
      'Ваш код подтверждения в Тестуме — ' +
      code +
      '.\n\nКод действует 10 минут. Введите его только на сайте Тестума. Никому не сообщайте код. Если вы не запрашивали письмо, проигнорируйте его.';
    const from = process.env.MAIL_FROM || 'noreply@testum.alwaysdata.net';
    const mail = [
      'From: Testum <' + from + '>',
      'To: <' + email + '>',
      'Date: ' + new Date().toUTCString(),
      'Message-ID: <' + randomUUID() + '@' + from.split('@')[1] + '>',
      'Subject: =?UTF-8?B?' + Buffer.from(subject).toString('base64') + '?=',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(body)
        .toString('base64')
        .match(/.{1,76}/g)!
        .join('\n'),
      '',
    ].join('\n');
    const unavailable = new ServiceUnavailableException('Письмо не отправлено. Попробуйте позже.');
    await new Promise<void>((resolve, reject) => {
      const child = execFile(
        '/usr/sbin/sendmail',
        ['-i', '-f', from, '--', email],
        { timeout: 15000 },
        (err) => (err ? reject(unavailable) : resolve()),
      );
      child.stdin?.on('error', () => reject(unavailable)).end(mail);
    });
  }
}
