import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Pagination({
  count,
  size,
  number,
  paginate,
}: {
  count: number;
  size: number;
  number: number;
  paginate: (number: number) => void;
}) {
  if (count <= size) return null;
  return (
    <div className="pages">
      <button
        className="icon"
        aria-label="Назад"
        disabled={number === 1}
        onClick={() => paginate(number - 1)}
      >
        <ChevronLeft />
      </button>
      {number} из {Math.ceil(count / size)}
      <button
        className="icon"
        aria-label="Вперёд"
        disabled={number * size >= count}
        onClick={() => paginate(number + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
