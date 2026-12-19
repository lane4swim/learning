// TC-229 (component part; FR-102, NFR-PERF-003): the virtual table renders only the rows in view
// (fixed row height), asks for the rows it shows, moves the active row by keyboard, reports
// selection gestures (click, Shift, Ctrl/Cmd, checkbox, Space) and sorts by header buttons; it is
// an ARIA grid with row and column counts.
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VirtualTable, type VirtualColumn, type VirtualTableProps } from './VirtualTable';

interface Row {
  id: number;
  name: string;
}

const COLUMNS: ReadonlyArray<VirtualColumn<Row>> = [
  { key: 'name', label: 'Name', width: '10rem', sortable: true, text: (row) => row.name },
  { key: 'id', label: 'Id', width: '5rem', text: (row) => String(row.id) },
];

afterEach(cleanup);

function setup(overrides: Partial<VirtualTableProps<Row>> = {}) {
  const props: VirtualTableProps<Row> = {
    label: 'Results',
    columns: COLUMNS,
    rowCount: 100_000,
    rowHeight: 40,
    row: (index) => (index < 300 ? { id: index, name: `Row ${String(index)}` } : undefined),
    rowKey: (index) => index,
    selected: (index) => index === 2,
    selectionLabel: (index) => `Select row ${String(index + 1)}`,
    active: 0,
    onRange: vi.fn(),
    onActivate: vi.fn(),
    onToggle: vi.fn(),
    onOpen: vi.fn(),
    onSelectAll: vi.fn(),
    sort: { key: 'name', desc: false },
    onSort: vi.fn(),
    loadingText: 'Loading…',
    viewportFallback: 400,
    ...overrides,
  };
  render(<VirtualTable {...props} />);
  return { props, grid: screen.getByRole('grid', { name: 'Results' }) };
}

const bodyRows = (): HTMLElement[] =>
  screen.getAllByRole('row').filter((row) => row.getAttribute('aria-rowindex') !== '1');

describe('VirtualTable', () => {
  it('renders only the rows in view and states the full counts', () => {
    const { grid, props } = setup();
    expect(grid.getAttribute('aria-rowcount')).toBe('100001');
    expect(grid.getAttribute('aria-colcount')).toBe('3');
    expect(grid.getAttribute('aria-multiselectable')).toBe('true');
    const rows = bodyRows();
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.length).toBeLessThan(40);
    expect(rows[0]?.getAttribute('aria-rowindex')).toBe('2');
    expect(rows[2]?.getAttribute('aria-selected')).toBe('true');
    expect(rows[0]?.textContent).toContain('Row 0');
    expect(props.onRange).toHaveBeenCalledWith(0, expect.any(Number));
  });

  it('renders the rows further down when scrolled and asks for them', () => {
    const { props } = setup();
    const scroller = screen.getByTestId('virtual-table-scroller');
    scroller.scrollTop = 40 * 50_000;
    fireEvent.scroll(scroller);
    const rows = bodyRows();
    const indexes = rows.map((row) => Number(row.getAttribute('aria-rowindex')) - 2);
    expect(Math.min(...indexes)).toBeGreaterThan(49_900);
    expect(Math.max(...indexes)).toBeLessThan(50_100);
    expect(rows.some((row) => row.textContent.includes('Loading…'))).toBe(true);
    const last = vi.mocked(props.onRange).mock.calls.at(-1);
    expect(last?.[0]).toBeGreaterThan(49_900);
  });

  it('moves the active row and selects by keyboard', () => {
    const { grid, props } = setup();
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(props.onActivate).toHaveBeenLastCalledWith(1, { shift: false, toggle: false });
    fireEvent.keyDown(grid, { key: 'ArrowDown', shiftKey: true });
    expect(props.onActivate).toHaveBeenLastCalledWith(1, { shift: true, toggle: false });
    fireEvent.keyDown(grid, { key: 'End' });
    expect(props.onActivate).toHaveBeenLastCalledWith(99_999, { shift: false, toggle: false });
    fireEvent.keyDown(grid, { key: ' ' });
    expect(props.onToggle).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(grid, { key: 'Enter' });
    expect(props.onOpen).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(grid, { key: 'a', ctrlKey: true });
    expect(props.onSelectAll).toHaveBeenCalled();
    expect(grid.getAttribute('aria-activedescendant')).toBe(bodyRows()[0]?.id);
  });

  it('reports click, Shift-click, Ctrl/Cmd-click and the row checkbox', () => {
    const { props } = setup();
    const rows = bodyRows();
    fireEvent.click(rows[3]?.querySelector('[role="gridcell"]:nth-child(2)') ?? document.body);
    expect(props.onActivate).toHaveBeenLastCalledWith(3, { shift: false, toggle: false });
    fireEvent.click(rows[4] ?? document.body, { shiftKey: true });
    expect(props.onActivate).toHaveBeenLastCalledWith(4, { shift: true, toggle: false });
    fireEvent.click(rows[5] ?? document.body, { metaKey: true });
    expect(props.onActivate).toHaveBeenLastCalledWith(5, { shift: false, toggle: true });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select row 7' }));
    expect(props.onToggle).toHaveBeenLastCalledWith(6);
  });

  it('sorts with the header buttons of sortable columns', () => {
    const { props } = setup();
    const header = screen.getByRole('columnheader', { name: /Name/ });
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(props.onSort).toHaveBeenCalledWith('name');
    expect(screen.queryByRole('button', { name: /^Id/ })).toBeNull();
  });
});
