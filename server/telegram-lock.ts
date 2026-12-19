// Один long-polling процесс. Не допускаем отправку и смену привязки
// одновременно, в том числе когда сеть отвечает с задержкой.
const users = new Map<number, Promise<void>>();
export async function exclusive<T>(id: number, run: () => Promise<T>) {
  const previous = users.get(id);
  let done!: () => void;
  const current = new Promise<void>((resolve) => {
    done = resolve;
  });
  users.set(id, current);
  await previous;
  try {
    return await run();
  } finally {
    done();
    if (users.get(id) === current) users.delete(id);
  }
}
