import { searchText } from './support-ticket';

export interface KanbanColumn {
  id: string;
  name: string;
}

export interface KanbanBoard {
  columns: KanbanColumn[];
  positions: Record<string, string>;
}

export function isDoneColumn(column?: KanbanColumn): boolean {
  return !!column && (column.id === 'done' || /^concluid[oa]s?$/.test(searchText(column.name)));
}
