import { DataSource } from 'typeorm';
import { hash } from 'bcryptjs';
import { Answer, Attempt, Question, Quiz, QuizQuestion, User } from './models';

const samples: [string, number, boolean, [string, string[], number][]][] = [
  [
    'Основы программирования',
    20,
    true,
    [
      ['Какое значение вернёт 7 % 3 в JavaScript?', ['2', '1', '3', '0'], 1],
      ['Какой тип данных хранит значения true и false?', ['Строка', 'Число', 'Логический'], 2],
      ['Какая конструкция повторяет блок кода?', ['Цикл', 'Условие', 'Импорт'], 0],
      ['С какого индекса начинается массив в JavaScript?', ['1', '0', '−1'], 1],
      ['Как объявить константу в JavaScript?', ['let', 'var', 'const'], 2],
    ],
  ],
  [
    'Базы данных и SQL',
    15,
    true,
    [
      ['Какой оператор выбирает строки из таблицы?', ['SELECT', 'UPDATE', 'INSERT'], 0],
      [
        'Какое условие оставляет только строки без значения поля age?',
        ['age = 0', 'age IS NULL', 'age = NULL'],
        1,
      ],
      [
        'Что обеспечивает первичный ключ?',
        ['Сортировку', 'Уникальность идентификатора', 'Шифрование'],
        1,
      ],
      ['Какой оператор группирует строки?', ['ORDER BY', 'WHERE', 'GROUP BY'], 2],
    ],
  ],
  [
    'Алгоритмы и структуры данных',
    30,
    false,
    [
      ['Какую дисциплину использует стек?', ['FIFO', 'LIFO', 'Случайный выбор'], 1],
      [
        'Какова сложность двоичного поиска в отсортированном массиве в худшем случае?',
        ['O(log n)', 'O(n²)', 'O(1)'],
        0,
      ],
      ['Сколько рёбер в дереве из 5 вершин?', ['5', '10', '4'], 2],
    ],
  ],
  [
    'Веб-разработка',
    25,
    true,
    [
      ['Какой язык задаёт структуру веб-страницы?', ['HTML', 'CSS', 'SQL'], 0],
      ['Что задаёт внешний вид страницы?', ['HTTP', 'CSS', 'JSON'], 1],
      ['Что означает HTTP-код 404?', ['Успех', 'Перенаправление', 'Ресурс не найден'], 2],
      ['Какое свойство CSS задаёт цвет текста?', ['color', 'display', 'padding'], 0],
    ],
  ],
  [
    'Компьютерные сети',
    10,
    false,
    [
      ['Какая система сопоставляет доменные имена с IP-адресами?', ['FTP', 'DNS', 'SSH'], 1],
      ['Сколько бит в адресе IPv4?', ['32', '64', '128'], 0],
      [
        'Какое устройство соединяет разные IP-сети?',
        ['Повторитель', 'Маршрутизатор', 'Концентратор'],
        1,
      ],
    ],
  ],
  [
    'Дискретная математика',
    20,
    true,
    [
      ['Чему равно число подмножеств множества из трёх элементов?', ['3', '6', '8'], 2],
      [
        'Когда конъюнкция двух высказываний истинна?',
        ['Оба истинны', 'Любое истинно', 'Оба ложны'],
        0,
      ],
      ['Сколько перестановок у трёх различных элементов?', ['3', '6', '9'], 1],
    ],
  ],
];
export async function seed(db: DataSource) {
  await db.transaction(async (m) => {
    if (await m.count(User)) return;
    const password = await hash('Demo2026!', 10);
    const teacher = await m.save(User, {
      name: 'Анна Смирнова',
      role: 'teacher',
      email: 'teacher@example.test',
      emailVerified: true,
      password,
    });
    const student = await m.save(User, {
      name: 'Иван Петров',
      role: 'student',
      email: 'student@example.test',
      emailVerified: true,
      password,
    });
    const ownerId = teacher.id;
    for (const [cover, [title, minutes, published, items]] of [...samples.entries()].reverse()) {
      const quiz = await m.save(Quiz, { ownerId, title, minutes, published, cover });
      const quizId = quiz.id;
      const snapshot = await m.save(
        Question,
        items.map(([text, options, correct]) => ({ text, options, correct, ownerId, image: null })),
      );
      await m.insert(
        QuizQuestion,
        snapshot.map(({ id }, position) => ({ questionId: id, position, quizId })),
      );
      if (published && cover !== 5) {
        const startedAt = new Date(Date.now() - (cover + 1) * 3600000);
        const total = items.length;
        const attempt = await m.save(Attempt, {
          studentId: student.id,
          quizId,
          title,
          snapshot,
          startedAt,
          deadline: new Date(+startedAt + minutes * 60000),
          finishedAt: new Date(+startedAt + 240000),
          total,
          score: total - 1,
        });
        await m.insert(
          Answer,
          snapshot.map(({ id, correct, options }, i) => ({
            attemptId: attempt.id,
            questionId: id,
            choice: i ? correct : (correct + 1) % options.length,
          })),
        );
      }
    }
  });
}
