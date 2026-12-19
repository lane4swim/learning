// Virtual table (FR-102, NFR-PERF-003): an ARIA grid with fixed-height rows of which only those in
// view (plus a margin) are in the DOM; the parent supplies rows by index and loads them when
// asked (onRange). The grid keeps the focus and names the active row with aria-activedescendant;
// arrows, Page Up/Down, Home and End move it (with Shift to extend the selection), Space toggles,
// Enter opens and Ctrl/Cmd+A selects all. Clicks are reported with their modifier keys. Cell
// content is text only (SEC-002).
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import './virtualTable.css';

export interface VirtualColumn<R> {
  key: string;
  label: string;
  /** CSS width of the column. */
  width: string;
  sortable?: boolean;
  text(row: R): string;
}

export interface Gesture {
  shift: boolean;
  toggle: boolean;
}

export interface VirtualTableProps<R> {
  label: string;
  columns: ReadonlyArray<VirtualColumn<R>>;
  rowCount: number;
  /** Row height in CSS pixels. */
  rowHeight: number;
  /** The row at an index, or undefined while it is loading. */
  row: (index: number) => R | undefined;
  rowKey: (index: number) => number | string;
  selected: (index: number) => boolean;
  /** Accessible name of a row's selection checkbox. */
  selectionLabel: (index: number) => string;
  active: number | null;
  /** The rows in view changed: [start, end). */
  onRange: (start: number, end: number) => void;
  onActivate: (index: number, gesture: Gesture) => void;
  onToggle: (index: number) => void;
  onOpen?: ((index: number) => void) | undefined;
  onSelectAll?: (() => void) | undefined;
  sort?: { key: string; desc: boolean } | undefined;
  onSort?: ((key: string) => void) | undefined;
  loadingText: string;
  /** Viewport height when the element has none (tests, hidden layout). */
  viewportFallback?: number | undefined;
  /** Extra rows rendered above and below the viewport. */
  overscan?: number | undefined;
}

let tables = 0;

export function VirtualTable<R>(props: VirtualTableProps<R>) {
  const { columns, rowCount, rowHeight, active, sort, overscan = 8, viewportFallback = 600 } = props;
  const id = useMemo(() => `vt-${String((tables += 1))}`, []);
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const scrollTop = useSignal(0);
  const height = useSignal(0);
  const latest = useRef(props);
  latest.current = props;

  const viewport = height.value > 0 ? height.value : viewportFallback;
  const visible = Math.ceil(viewport / rowHeight);
  const first = Math.min(Math.max(0, Math.floor(scrollTop.value / rowHeight)), Math.max(0, rowCount - 1));
  const start = Math.max(0, first - overscan);
  const end = Math.min(rowCount, first + visible + overscan);

  // Measure the viewport and follow its size.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    height.value = element.clientHeight;
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      height.value = element.clientHeight;
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  // Tell the parent which rows are in view (it loads their pages).
  useLayoutEffect(() => {
    latest.current.onRange(start, end);
  }, [start, end, rowCount]);

  // A scrolled-back list (new search) starts at the top.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && element.scrollTop > rowCount * rowHeight) {
      element.scrollTop = 0;
      scrollTop.value = 0;
    }
  }, [rowCount, rowHeight]);

  // Clicks on rows, by delegation: the row's index and the modifier keys.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const onClick = (event: MouseEvent): void => {
      const target = event.target as HTMLElement | null;
      const rowElement = target?.closest<HTMLElement>('[data-index]');
      if (!rowElement) return;
      const index = Number(rowElement.dataset.index);
      if (target instanceof HTMLInputElement && target.type === 'checkbox') {
        latest.current.onToggle(index);
        return;
      }
      latest.current.onActivate(index, { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey });
      grid.current?.focus({ preventScroll: true });
    };
    const onDoubleClick = (event: MouseEvent): void => {
      const rowElement = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-index]');
      if (rowElement) latest.current.onOpen?.(Number(rowElement.dataset.index));
    };
    element.addEventListener('click', onClick);
    element.addEventListener('dblclick', onDoubleClick);
    return () => {
      element.removeEventListener('click', onClick);
      element.removeEventListener('dblclick', onDoubleClick);
    };
  }, []);

  // Keep the active row in view.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || active === null) return;
    const top = active * rowHeight;
    const bottom = top + rowHeight;
    const view = element.clientHeight || viewportFallback;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (bottom > element.scrollTop + view) element.scrollTop = bottom - view;
    scrollTop.value = element.scrollTop;
  }, [active]);

  const onKeyDown = (event: KeyboardEvent): void => {
    const p = latest.current;
    const current = p.active ?? 0;
    const page = Math.max(1, visible - 1);
    const moves: Record<string, number> = {
      ArrowDown: current + 1,
      ArrowUp: current - 1,
      PageDown: current + page,
      PageUp: current - page,
      Home: 0,
      End: p.rowCount - 1,
    };
    if (event.key in moves && p.rowCount > 0) {
      event.preventDefault();
      const next = Math.min(Math.max(moves[event.key] ?? 0, 0), p.rowCount - 1);
      p.onActivate(next, { shift: event.shiftKey, toggle: false });
      return;
    }
    if (event.key === ' ' && p.active !== null) {
      event.preventDefault();
      p.onToggle(p.active);
      return;
    }
    if (event.key === 'Enter' && p.active !== null) {
      event.preventDefault();
      p.onOpen?.(p.active);
      return;
    }
    if ((event.key === 'a' || event.key === 'A') && (event.ctrlKey || event.metaKey) && p.onSelectAll) {
      event.preventDefault();
      p.onSelectAll();
    }
  };

  const template = `2.75rem ${columns.map((column) => column.width).join(' ')}`;
  const rows = [];
  for (let index = start; index < end; index += 1) {
    const data = props.row(index);
    const isSelected = props.selected(index);
    rows.push(
      <div
        key={props.rowKey(index)}
        id={`${id}-row-${String(index)}`}
        role="row"
        class={`virtual-table__row${isSelected ? ' virtual-table__row--selected' : ''}${
          index === active ? ' virtual-table__row--active' : ''
        }`}
        aria-rowindex={index + 2}
        aria-selected={isSelected ? 'true' : 'false'}
        data-index={index}
        style={{
          top: `${String(index * rowHeight)}px`,
          height: `${String(rowHeight)}px`,
          gridTemplateColumns: template,
        }}
      >
        <div role="gridcell" class="virtual-table__cell virtual-table__check">
          <input type="checkbox" tabIndex={-1} checked={isSelected} aria-label={props.selectionLabel(index)} />
        </div>
        {columns.map((column) => (
          <div key={column.key} role="gridcell" class="virtual-table__cell" data-column={column.key}>
            {data ? column.text(data) : column === columns[0] ? props.loadingText : ''}
          </div>
        ))}
      </div>,
    );
  }

  return (
    <div
      ref={grid}
      class="virtual-table"
      role="grid"
      tabIndex={0}
      aria-label={props.label}
      aria-rowcount={rowCount + 1}
      aria-colcount={columns.length + 1}
      aria-multiselectable="true"
      aria-activedescendant={
        active !== null && active >= start && active < end ? `${id}-row-${String(active)}` : undefined
      }
      onKeyDown={onKeyDown}
    >
      <div
        ref={scroller}
        class="virtual-table__scroller"
        data-testid="virtual-table-scroller"
        onScroll={(event) => {
          scrollTop.value = event.currentTarget.scrollTop;
        }}
      >
        <div role="rowgroup" class="virtual-table__head">
          <div
            role="row"
            class="virtual-table__row virtual-table__row--head"
            aria-rowindex={1}
            style={{ gridTemplateColumns: template }}
          >
            <div role="columnheader" class="virtual-table__cell virtual-table__check" aria-colindex={1}>
              <span class="visually-hidden">{props.label}</span>
            </div>
            {columns.map((column, i) => {
              const sorted = sort?.key === column.key;
              return (
                <div
                  key={column.key}
                  role="columnheader"
                  class="virtual-table__cell"
                  aria-colindex={i + 2}
                  aria-sort={sorted ? (sort.desc ? 'descending' : 'ascending') : undefined}
                >
                  {column.sortable && props.onSort ? (
                    <button
                      type="button"
                      class="virtual-table__sort"
                      tabIndex={-1}
                      onClick={() => {
                        props.onSort?.(column.key);
                      }}
                    >
                      {column.label}
                      {sorted && <span aria-hidden="true">{sort.desc ? ' ▼' : ' ▲'}</span>}
                    </button>
                  ) : (
                    column.label
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div role="rowgroup" class="virtual-table__body" style={{ height: `${String(rowCount * rowHeight)}px` }}>
          {rows}
        </div>
      </div>
    </div>
  );
}
