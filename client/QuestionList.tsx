import { Pencil, Trash2, CheckCircle2 } from 'lucide-react';
import { correctLabels, type Question } from './api';
import { QuestionType, type Editor } from './Editors';
export function QuestionList({ items, edit }: { items: Question[]; edit: (v: Editor) => void }) {
  return (
    <div className="table">
      {items.map((q) => (
        <div className="row entry" key={q.id}>
          <div className="bank-question">
            <QuestionType kind={q.kind} />
            <h3>{q.text}</h3>
            {q.kind !== 'text' && (
              <small>
                <CheckCircle2 size={16} /> {correctLabels(q).join(' · ')}
              </small>
            )}
          </div>
          <div className="tools">
            <button
              className="icon"
              aria-label="Изменить"
              onClick={() => edit({ type: 'question', id: q.id })}
            >
              <Pencil size={18} />
            </button>
            <button
              className="icon"
              aria-label="Удалить"
              onClick={() => edit({ type: 'delete', path: 'questions/' + q.id, name: q.text })}
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
