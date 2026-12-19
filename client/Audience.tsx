import { useState } from 'react';
import { Users, GraduationCap } from 'lucide-react';
import { plural, type Audience, type Group, type Student } from './api';

export const studentsCount = (n: number) => plural(n, ['студент', 'студента', 'студентов']);
export function distinctRecipients(value: Audience, groups: Group[], students: Student[]) {
  if (value.audience === 'all') return students.length;
  const ids = new Set(value.studentIds);
  for (const group of groups)
    if (value.groupIds.includes(group.id)) group.studentIds.forEach((id) => ids.add(id));
  return students.filter((s) => ids.has(s.id)).length;
}

export function Selector({
  items,
  ids,
  change,
  placeholder,
  empty,
}: {
  items: { id: number; name: string; detail: string }[];
  ids: number[];
  change: (ids: number[]) => void;
  placeholder: string;
  empty: string;
}) {
  const [query, filter] = useState('');
  const visible = items.filter((item) =>
    (item.name + ' ' + item.detail).toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (!items.length) return <p className="hint">{empty}</p>;
  return (
    <>
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      <div className="choices people">
        {!visible.length && <p className="hint">Совпадений нет</p>}
        {visible.map(({ id, name, detail }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={ids.includes(id)}
              disabled={!ids.includes(id) && ids.length >= 1000}
              onChange={(e) =>
                change(e.target.checked ? [...ids, id] : ids.filter((i) => i !== id))
              }
            />
            <span>
              {name}
              <small>{detail}</small>
            </span>
          </label>
        ))}
      </div>
    </>
  );
}

export function AudiencePicker({
  value,
  change,
  groups,
  students,
}: {
  value: Audience;
  change: (value: Audience) => void;
  groups: Group[];
  students: Student[];
}) {
  const [tab, select] = useState<'groups' | 'students'>(groups.length ? 'groups' : 'students');
  return (
    <section className="audience">
      <div className="row">
        <strong>Кому доступен тест</strong>
        <span className="count-badge">
          {studentsCount(distinctRecipients(value, groups, students))}
        </span>
      </div>
      <div className="audience-mode">
        <label className="inline">
          <input
            name="audience"
            type="radio"
            checked={value.audience === 'selected'}
            onChange={() => change({ ...value, audience: 'selected' })}
          />
          Выбрать получателей
        </label>
        <label className="inline">
          <input
            name="audience"
            type="radio"
            checked={value.audience === 'all'}
            onChange={() => change({ ...value, audience: 'all' })}
          />
          Все студенты
        </label>
      </div>
      {value.audience === 'selected' && (
        <>
          <div className="tabs">
            <button type="button" aria-pressed={tab === 'groups'} onClick={() => select('groups')}>
              <Users size={16} />
              Группы · {value.groupIds.length}
            </button>
            <button
              type="button"
              aria-pressed={tab === 'students'}
              onClick={() => select('students')}
            >
              <GraduationCap size={17} />
              Студенты · {value.studentIds.length}
            </button>
          </div>
          {tab === 'groups' ? (
            <Selector
              key="groups"
              placeholder="Поиск групп"
              empty="Сначала создайте группу в разделе «Группы» или выберите студентов поимённо."
              items={groups.map((g) => ({ ...g, detail: studentsCount(g.studentIds.length) }))}
              ids={value.groupIds}
              change={(groupIds) => change({ ...value, groupIds })}
            />
          ) : (
            <Selector
              key="students"
              placeholder="Поиск по имени или почте"
              empty="Пока нет зарегистрированных студентов."
              items={students.map((s) => ({ ...s, detail: s.email }))}
              ids={value.studentIds}
              change={(studentIds) => change({ ...value, studentIds })}
            />
          )}
        </>
      )}
      <small>
        {value.audience === 'all'
          ? 'Тест увидят все студенты, включая тех, кто зарегистрируется позже.'
          : 'Можно выбрать группы и отдельных студентов. Каждый получит одно уведомление.'}
      </small>
    </section>
  );
}
