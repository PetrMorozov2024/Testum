import { useState } from 'react';
import { Pencil, Trash2, Users } from 'lucide-react';
import { Selector, studentsCount } from './Audience';
import { api, message, type Group, type Student } from './api';
import { Modal, type Editor } from './Editors';

export function GroupList({
  items,
  students,
  edit,
}: {
  items: Group[];
  students: Student[];
  edit: (editor: Editor) => void;
}) {
  const names = new Map(students.map((s) => [s.id, s.name]));
  return (
    <div className="table">
      {items.map((g) => (
        <div className="row entry group-row" key={g.id}>
          <div className="group-mark">
            <Users size={22} />
          </div>
          <div className="group-summary">
            <h3>
              <button onClick={() => edit({ type: 'group', id: g.id })}>{g.name}</button>
            </h3>
            <small>
              {studentsCount(g.studentIds.length)}
              {g.studentIds.length > 0 &&
                ' · ' +
                  g.studentIds
                    .slice(0, 4)
                    .map((id) => names.get(id))
                    .join(', ')}
              {g.studentIds.length > 4 && '…'}
            </small>
          </div>
          <div className="tools">
            <button
              className="icon"
              aria-label={'Изменить группу ' + g.name}
              onClick={() => edit({ type: 'group', id: g.id })}
            >
              <Pencil size={18} />
            </button>
            <button
              className="icon"
              aria-label={'Удалить группу ' + g.name}
              onClick={() => edit({ type: 'delete', path: 'groups/' + g.id, name: g.name })}
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function GroupEditor({
  item,
  students,
  close,
  done,
}: {
  item?: Group;
  students: Student[];
  close: () => void;
  done: () => void;
}) {
  const [ids, set] = useState(item?.studentIds ?? []);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  return (
    <Modal title={item ? 'Состав группы' : 'Новая группа'} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get('name')).trim();
          if (!name) return fail('Укажите название группы');
          wait(true);
          try {
            await api(item ? 'groups/' + item.id : 'groups', item ? 'PUT' : 'POST', {
              name,
              studentIds: ids,
            });
            done();
          } catch (e) {
            fail(message(e));
            wait(false);
          }
        }}
      >
        <label>
          Название группы
          <input
            required
            name="name"
            maxLength={80}
            defaultValue={item?.name}
            placeholder="Например, ИВТ-21"
          />
        </label>
        <div className="row">
          <strong>Состав группы</strong>
          <span className="count-badge">{studentsCount(ids.length)}</span>
        </div>
        <Selector
          items={students.map((s) => ({ ...s, detail: s.email }))}
          ids={ids}
          change={set}
          placeholder="Поиск по имени или почте"
          empty="Здесь появятся студенты после регистрации на сайте."
        />
        {item && (
          <small>
            Новые участники получат доступ к тестам и уведомления в подключённом Telegram. Если
            студент потеряет доступ к тесту, его текущая попытка завершится с уже сохранёнными
            ответами.
          </small>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {item ? 'Сохранить изменения' : 'Создать группу'}
        </button>
      </form>
    </Modal>
  );
}
