/*
 * PATRONES REUTILIZABLES sin dominio: composiciones de M3 (D-021) que comparten varias pantallas (bandejas,
 * formularios, fichas). No conocen los tipos de SIL; los que sí los necesitan viven en
 * `libs/sil-app/src/presentation/common/`. Se exportan desde `@suite/ui`.
 */
export { DateTimeField } from './DateTimeField.tsx';
export { ReadOnlyField } from './ReadOnlyField.tsx';
export { ConfirmDialog } from './ConfirmDialog.tsx';
export { DockedActionBar } from './DockedActionBar.tsx';
export { ErrorSummary, ERROR_SUMMARY_TITLE, FIELD_EDITED_EVENT, REVEAL_FIELD_EVENT, announceFieldEdited, useGoToField, type RevealFieldDetail, type SummaryError } from './ErrorSummary.tsx';
export { ErrorDialog } from './ErrorDialog.tsx';
export { CardList } from './CardList.tsx';
export { DataTable, SortableHeaderCell, DateTimeCell, EmptyCell, type RowExpansion, type SortDirection, type TableColumn, type TableSort } from './DataTable.tsx';
export { LoadMore } from './LoadMore.tsx';
export { TableRegion } from './TableRegion.tsx';
export { AdvancedSearchFrame, ADVANCED_SEARCH_TEXTS } from './AdvancedSearchFrame.tsx';
export { ListSearchBar, LIST_SEARCH_TEXTS, type ListSearchMatches } from './ListSearchBar.tsx';
export { SkeletonRows } from './SkeletonRows.tsx';
export { SectionCard } from './SectionCard.tsx';
export { ListItem } from './ListItem.tsx';
export { DefinitionSection, type DefinitionItem } from './DefinitionSection.tsx';
export { NoAccessPage } from './NoAccessPage.tsx';
export { ExportMenu } from './ExportMenu.tsx';
export { DetailsSheet, type DetailsItem } from './DetailsSheet.tsx';
export { Fab, FabHost } from './Fab.tsx';
export { TableToolbar, TableOptionsMenu, ResultLine, type Density, type TableColumnOption, type TableToolbarTexts, type TableViewOptions } from './table-view/index.ts';
export { CollectionView, COLLECTION_VIEW_TEXTS, contiguousGroups, useCollectionViewPreference, viewPreferenceKey, type CollectionColumn, type CollectionRowGroups, type CollectionViewMode, type CollectionViewState, type ViewPreferenceStore } from './collection-view/index.ts';
export { ListPage, ResultCount } from './ListPage.tsx';
