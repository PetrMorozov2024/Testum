import type { Group, Result, Student } from './api';

export function resultRoster(groups: Group[], students: Student[], groupId = 0, studentId = 0) {
  const group = groups.find((g) => g.id === groupId);
  const ungrouped = groupId === -1;
  const members = new Set(ungrouped ? groups.flatMap((g) => g.studentIds) : group?.studentIds);
  const inGroup = (id: number) => (ungrouped ? !members.has(id) : !group || members.has(id));
  const names = new Map<number, string[]>();
  for (const g of groups) {
    for (const id of g.studentIds) {
      const list = names.get(id);
      if (list) list.push(g.name);
      else names.set(id, [g.name]);
    }
  }
  const options = students
    .filter((s) => inGroup(s.id))
    .map(({ id, name }) => ({
      id,
      label: [name, ...(names.get(id) ?? [])].join(' · '),
    }));
  const selected = options.some((s) => s.id === studentId) ? studentId : 0;
  return {
    groupId: ungrouped ? -1 : (group?.id ?? 0),
    studentId: selected,
    options,
    matches: (a: Result) => (selected ? a.studentId === selected : inGroup(a.studentId)),
  };
}
