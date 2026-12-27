import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, SelectBox } from "@/components/ui";

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  loading: boolean;
  error: string;
  unit: "rows" | "responses";
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
};

const sizes = ["10", "25", "50"].map(value => ({ value, label: value }));

export function TablePagination({ page, pageSize, total, loading, error, unit, onPage, onPageSize }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = page * pageSize + 1;
  const end = Math.min((page + 1) * pageSize, total);
  return <nav className="table-pager" aria-label="Table pagination">
    <span className="page-range" aria-live="polite">
      {error ? "Count unavailable" : loading ? "Loading…" : total ? <><strong>{start}–{end}</strong> of {total} {total === 1 ? unit.slice(0, -1) : unit}</> : `No ${unit}`}
    </span>
    <div className="page-size">Rows per page
      <SelectBox label="Rows per page" value={String(pageSize)} options={sizes}
        onChange={value => { onPageSize(Number(value)); onPage(0); }} />
    </div>
    <div className="page-navigation">
      <Button aria-label="Previous page" disabled={loading || page === 0} onClick={() => onPage(page - 1)}>
        <ChevronLeft aria-hidden="true" />
      </Button>
      <span>Page <strong>{page + 1}</strong> of {pages}</span>
      <Button aria-label="Next page" disabled={loading || page + 1 >= pages} onClick={() => onPage(page + 1)}>
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  </nav>;
}
