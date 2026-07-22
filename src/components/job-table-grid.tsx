"use client";

import { SortableKeyboardPlugin } from "@dnd-kit/dom/sortable";
import {
  DragDropProvider,
  DragOverlay,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { GripVertical, RotateCcw } from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type AriaAttributes,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const jobTableColumnIds = [
  "position",
  "institution",
  "region",
  "track",
  "deadline",
  "posted",
  "added",
  "contributor",
  "actions",
] as const;

export type JobTableColumnId = (typeof jobTableColumnIds)[number];

export type JobTableColumn = {
  id: JobTableColumnId;
  label: string;
  header: ReactNode;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  align?: "left" | "right";
  ariaSort?: AriaAttributes["aria-sort"];
  initialHeaderClassName?: string;
  cellClassName?: string;
  initialCellClassName?: string;
};

export type JobTableGridRow = {
  id: string;
  testId: string;
  cells: Partial<Record<JobTableColumnId, ReactNode>>;
};

type ColumnWidths = Partial<Record<JobTableColumnId, number>>;
type ColumnDropIndicatorSide = "left" | "right";
type ColumnDropPlacement = {
  targetId: JobTableColumnId;
  side: ColumnDropIndicatorSide;
};

type StoredColumnPreferences = {
  version: 1;
  order: JobTableColumnId[];
  widths: ColumnWidths | null;
};

const COLUMN_DND_GROUP = "job-table-columns";
const COLUMN_SORTABLE_PLUGINS = [SortableKeyboardPlugin];
const RESIZE_STEP = 8;
export const JOB_TABLE_COLUMN_PREFERENCES_KEY = "isjobs:job-table-columns:v1";

export function JobTableGrid({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: JobTableColumn[];
  rows: JobTableGridRow[];
}) {
  const defaultOrder = useMemo(() => columns.map((column) => column.id), [columns]);
  const columnSignature = defaultOrder.join("|");
  const columnsById = useMemo(
    () => new Map(columns.map((column) => [column.id, column])),
    [columns],
  );
  const [columnOrder, setColumnOrder] = useState<JobTableColumnId[]>(() => defaultOrder);
  const [columnWidths, setColumnWidths] = useState<ColumnWidths | null>(null);
  const [activeColumnId, setActiveColumnId] = useState<JobTableColumnId | null>(null);
  const [resizingColumnId, setResizingColumnId] = useState<JobTableColumnId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const resizeInstructionsId = useId();
  const columnOrderRef = useRef(columnOrder);
  const columnWidthsRef = useRef(columnWidths);
  const dropPlacementRef = useRef<ColumnDropPlacement | null>(null);
  const pointerDragRef = useRef(false);
  const headerElementsRef = useRef(new Map<JobTableColumnId, HTMLTableCellElement>());
  const resizeSessionRef = useRef<{
    columnId: JobTableColumnId;
    startX: number;
    startWidth: number;
  } | null>(null);

  const effectiveOrder = useMemo(
    () => normalizeJobTableColumnOrder(columnOrder, defaultOrder),
    [columnOrder, defaultOrder],
  );
  const orderedColumns = effectiveOrder.flatMap((columnId) => {
    const column = columnsById.get(columnId);
    return column ? [column] : [];
  });
  const activeColumn = activeColumnId ? columnsById.get(activeColumnId) ?? null : null;

  const applyColumnOrder = useCallback((nextOrder: JobTableColumnId[]) => {
    columnOrderRef.current = nextOrder;
    setColumnOrder(nextOrder);
  }, []);

  const applyColumnWidths = useCallback((nextWidths: ColumnWidths | null) => {
    columnWidthsRef.current = nextWidths;
    setColumnWidths(nextWidths);
  }, []);

  const applyDropPlacement = useCallback((nextPlacement: ColumnDropPlacement | null) => {
    const currentPlacement = dropPlacementRef.current;
    if (
      currentPlacement?.targetId === nextPlacement?.targetId &&
      currentPlacement?.side === nextPlacement?.side
    ) {
      return;
    }
    if (currentPlacement) {
      headerElementsRef.current
        .get(currentPlacement.targetId)
        ?.removeAttribute("data-column-drop-side");
    }
    dropPlacementRef.current = nextPlacement;
    if (nextPlacement) {
      headerElementsRef.current
        .get(nextPlacement.targetId)
        ?.setAttribute("data-column-drop-side", nextPlacement.side);
    }
  }, []);

  const measureColumnWidths = useCallback((): ColumnWidths => {
    const measuredWidths: ColumnWidths = {};
    for (const column of columns) {
      const measuredWidth = headerElementsRef.current.get(column.id)?.getBoundingClientRect().width;
      measuredWidths[column.id] = clampJobTableColumnWidth(
        typeof measuredWidth === "number" && measuredWidth > 0
          ? Math.round(measuredWidth)
          : column.defaultWidth,
        column,
      );
    }
    return measuredWidths;
  }, [columns]);

  const freezeColumnWidths = useCallback((): ColumnWidths => {
    const measuredWidths = measureColumnWidths();
    const currentWidths = columnWidthsRef.current;
    const nextWidths: ColumnWidths = {};
    for (const column of columns) {
      const currentWidth = currentWidths?.[column.id];
      nextWidths[column.id] = clampJobTableColumnWidth(
        typeof currentWidth === "number" ? currentWidth : measuredWidths[column.id] ?? column.defaultWidth,
        column,
      );
    }
    applyColumnWidths(nextWidths);
    return nextWidths;
  }, [applyColumnWidths, columns, measureColumnWidths]);

  const persistPreferences = useCallback((
    nextOrder: JobTableColumnId[],
    nextWidths: ColumnWidths | null,
  ) => {
    try {
      const normalizedOrder = normalizeJobTableColumnOrder(nextOrder, defaultOrder);
      if (ordersMatch(normalizedOrder, defaultOrder) && nextWidths === null) {
        window.localStorage.removeItem(JOB_TABLE_COLUMN_PREFERENCES_KEY);
        return;
      }
      const preferences: StoredColumnPreferences = {
        version: 1,
        order: normalizedOrder,
        widths: nextWidths,
      };
      window.localStorage.setItem(
        JOB_TABLE_COLUMN_PREFERENCES_KEY,
        JSON.stringify(preferences),
      );
    } catch {
      // Column customization still works when browser storage is disabled or full.
    }
  }, [defaultOrder]);

  const initializeColumnPreferences = useEffectEvent(() => {
    const measuredWidths = measureColumnWidths();
    let storedPreferences: unknown = null;
    try {
      const storedValue = window.localStorage.getItem(JOB_TABLE_COLUMN_PREFERENCES_KEY);
      storedPreferences = storedValue ? JSON.parse(storedValue) : null;
    } catch {
      storedPreferences = null;
    }

    const preferences = parseStoredColumnPreferences(storedPreferences);
    const nextOrder = normalizeJobTableColumnOrder(preferences?.order, defaultOrder);
    const nextWidths = normalizeStoredColumnWidths(
      preferences?.widths,
      columns,
      measuredWidths,
    );
    applyColumnOrder(nextOrder);
    applyColumnWidths(nextWidths);
  });

  useEffect(() => {
    let canceled = false;
    queueMicrotask(() => {
      if (canceled) {
        return;
      }
      initializeColumnPreferences();
    });
    return () => {
      canceled = true;
    };
  }, [columnSignature]);

  useEffect(() => {
    if (!resizingColumnId) {
      return;
    }
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
    };
  }, [resizingColumnId]);

  const registerHeaderElement = useCallback((
    columnId: JobTableColumnId,
    element: HTMLTableCellElement | null,
  ) => {
    if (element) {
      headerElementsRef.current.set(columnId, element);
      return;
    }
    headerElementsRef.current.delete(columnId);
  }, []);

  const getPointerDropSide = useCallback((
    targetId: JobTableColumnId,
    clientX: number,
  ): ColumnDropIndicatorSide | null => {
    const targetRect = headerElementsRef.current.get(targetId)?.getBoundingClientRect();
    if (!targetRect || targetRect.width <= 0 || !Number.isFinite(clientX)) {
      return null;
    }
    return clientX < targetRect.left + targetRect.width / 2 ? "left" : "right";
  }, []);

  const updateDropPlacement = useCallback((
    operation: DragMoveEvent["operation"],
    pointerX: number | null,
  ) => {
    const sourceId = toJobTableColumnId(operation.source?.id, defaultOrder);
    const targetId = toJobTableColumnId(operation.target?.id, defaultOrder);
    if (!sourceId || !targetId) {
      applyDropPlacement(null);
      return;
    }

    const currentOrder = normalizeJobTableColumnOrder(columnOrderRef.current, defaultOrder);
    const pointerSide = pointerX === null
      ? null
      : getPointerDropSide(targetId, pointerX);
    applyDropPlacement({
      targetId,
      side: pointerSide ?? getDirectionalDropSide(currentOrder, sourceId, targetId),
    });
  }, [applyDropPlacement, defaultOrder, getPointerDropSide]);

  const announceColumnPosition = useCallback((columnId: JobTableColumnId, order: JobTableColumnId[]) => {
    const column = columnsById.get(columnId);
    const position = order.indexOf(columnId);
    if (column && position >= 0) {
      setAnnouncement(
        `Moved ${column.label} column to position ${position + 1} of ${order.length}.`,
      );
    }
  }, [columnsById]);

  const moveColumn = useCallback((
    columnId: JobTableColumnId,
    targetIndex: number,
    announce = true,
  ) => {
    const currentOrder = normalizeJobTableColumnOrder(columnOrderRef.current, defaultOrder);
    const sourceIndex = currentOrder.indexOf(columnId);
    const boundedTargetIndex = Math.max(0, Math.min(targetIndex, currentOrder.length - 1));
    if (sourceIndex < 0 || sourceIndex === boundedTargetIndex) {
      return;
    }

    const nextOrder = [...currentOrder];
    const [movedColumn] = nextOrder.splice(sourceIndex, 1);
    nextOrder.splice(boundedTargetIndex, 0, movedColumn);
    applyColumnOrder(nextOrder);
    persistPreferences(nextOrder, columnWidthsRef.current);
    if (announce) {
      announceColumnPosition(columnId, nextOrder);
    }
  }, [
    announceColumnPosition,
    applyColumnOrder,
    defaultOrder,
    persistPreferences,
  ]);

  function handleDragStart(event: DragStartEvent) {
    const columnId = toJobTableColumnId(event.operation.source?.id, defaultOrder);
    if (!columnId) {
      return;
    }
    pointerDragRef.current = isPointerDragEvent(event.operation.activatorEvent);
    applyDropPlacement(null);
    setActiveColumnId(columnId);
  }

  function handleDragMove(event: DragMoveEvent) {
    if (isPointerDragEvent(event.nativeEvent)) {
      pointerDragRef.current = true;
    }
    const pointerX = pointerDragRef.current
      ? event.to?.x ?? event.operation.position.current.x + (event.by?.x ?? 0)
      : null;
    updateDropPlacement(event.operation, pointerX);
  }

  function handleDragOver(event: DragOverEvent) {
    updateDropPlacement(
      event.operation,
      pointerDragRef.current ? event.operation.position.current.x : null,
    );
  }

  function handleDragEnd(event: DragEndEvent) {
    const source = event.operation.source;
    const target = event.operation.target;
    const finalPlacement = dropPlacementRef.current;
    const wasPointerDrag = pointerDragRef.current;
    pointerDragRef.current = false;
    applyDropPlacement(null);
    setActiveColumnId(null);

    if (event.canceled) {
      return;
    }
    if (!source || !target || !isSortable(source)) {
      return;
    }
    const sourceId = toJobTableColumnId(source.id, defaultOrder);
    const targetId = toJobTableColumnId(target.id, defaultOrder);
    if (sourceId && targetId) {
      const currentOrder = normalizeJobTableColumnOrder(columnOrderRef.current, defaultOrder);
      const pointerSide = wasPointerDrag
        ? getPointerDropSide(targetId, event.operation.position.current.x)
        : null;
      const side = pointerSide ?? (
        finalPlacement?.targetId === targetId ? finalPlacement.side : null
      ) ?? getDirectionalDropSide(currentOrder, sourceId, targetId);
      const targetIndex = getColumnDropIndex(currentOrder, sourceId, targetId, side);
      if (targetIndex === null) {
        return;
      }
      // dnd-kit's Accessibility plugin announces drag completion. Avoid a
      // second live-region message for the same pointer or keyboard drop.
      moveColumn(sourceId, targetIndex, false);
    }
  }

  function beginColumnResize(columnId: JobTableColumnId, clientX: number) {
    const widths = freezeColumnWidths();
    const column = columnsById.get(columnId);
    if (!column) {
      return;
    }
    resizeSessionRef.current = {
      columnId,
      startX: clientX,
      startWidth: widths[columnId] ?? column.defaultWidth,
    };
    setResizingColumnId(columnId);
  }

  function continueColumnResize(columnId: JobTableColumnId, clientX: number) {
    const session = resizeSessionRef.current;
    const column = columnsById.get(columnId);
    if (!session || session.columnId !== columnId || !column) {
      return;
    }
    const nextWidths = {
      ...columnWidthsRef.current,
      [columnId]: clampJobTableColumnWidth(
        session.startWidth + clientX - session.startX,
        column,
      ),
    };
    applyColumnWidths(nextWidths);
  }

  function finishColumnResize(columnId: JobTableColumnId) {
    const session = resizeSessionRef.current;
    if (!session || session.columnId !== columnId) {
      return;
    }
    resizeSessionRef.current = null;
    setResizingColumnId(null);
    persistPreferences(columnOrderRef.current, columnWidthsRef.current);
    const column = columnsById.get(columnId);
    const width = columnWidthsRef.current?.[columnId];
    if (column && typeof width === "number") {
      setAnnouncement(`${column.label} column width set to ${Math.round(width)} pixels.`);
    }
  }

  function resizeColumnWithKeyboard(
    columnId: JobTableColumnId,
    key: "ArrowLeft" | "ArrowRight" | "Home" | "End",
    shiftKey: boolean,
  ) {
    const column = columnsById.get(columnId);
    if (!column) {
      return;
    }
    const widths = freezeColumnWidths();
    const currentWidth = widths[columnId] ?? column.defaultWidth;
    const step = shiftKey ? RESIZE_STEP * 4 : RESIZE_STEP;
    const requestedWidth = key === "Home"
      ? column.minWidth
      : key === "End"
        ? column.maxWidth
        : currentWidth + (key === "ArrowRight" ? step : -step);
    const nextWidth = clampJobTableColumnWidth(requestedWidth, column);
    const nextWidths = { ...widths, [columnId]: nextWidth };
    applyColumnWidths(nextWidths);
    persistPreferences(columnOrderRef.current, nextWidths);
    setAnnouncement(`${column.label} column width set to ${nextWidth} pixels.`);
  }

  function resetColumns() {
    resizeSessionRef.current = null;
    pointerDragRef.current = false;
    applyDropPlacement(null);
    setActiveColumnId(null);
    setResizingColumnId(null);
    applyColumnOrder(defaultOrder);
    applyColumnWidths(null);
    persistPreferences(defaultOrder, null);
    setAnnouncement("Column order and widths reset.");
  }

  const hasCustomOrder = !ordersMatch(effectiveOrder, defaultOrder);
  const hasCustomization = hasCustomOrder || columnWidths !== null;
  const customizedTableWidth = columnWidths
    ? orderedColumns.reduce(
        (total, column) => total + (columnWidths[column.id] ?? column.defaultWidth),
        0,
      )
    : undefined;

  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <p id={resizeInstructionsId} className="sr-only">
        Use the left and right arrow keys on a resize divider to adjust its column width. Hold Shift
        for a larger step, or use Home and End for the minimum and maximum width.
      </p>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <DragDropProvider
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div
          role="region"
          aria-label={`${caption} table; horizontally scrollable`}
          tabIndex={0}
          className="w-full overflow-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <table
            data-testid="job-list"
            className={cn(
              "w-full caption-bottom text-sm",
              columnWidths ? "table-fixed" : "min-w-[1200px] table-auto",
            )}
            style={customizedTableWidth ? { width: customizedTableWidth } : undefined}
          >
            <caption className="sr-only">{caption}</caption>
            {columnWidths ? (
              <colgroup>
                {orderedColumns.map((column) => (
                  <col
                    key={column.id}
                    data-column-id={column.id}
                    style={{ width: columnWidths[column.id] ?? column.defaultWidth }}
                  />
                ))}
              </colgroup>
            ) : null}
            <TableHeader>
              <TableRow>
                {orderedColumns.map((column, index) => (
                  <SortableColumnHeader
                    key={column.id}
                    activeColumnId={activeColumnId}
                    column={column}
                    columnCount={orderedColumns.length}
                    columnWidth={columnWidths?.[column.id] ?? column.defaultWidth}
                    customizedWidths={columnWidths !== null}
                    index={index}
                    isResizing={resizingColumnId === column.id}
                    onMove={(offset) => moveColumn(column.id, index + offset)}
                    onRegisterElement={registerHeaderElement}
                    resizeInstructionsId={resizeInstructionsId}
                    onResizeStart={beginColumnResize}
                    onResize={continueColumnResize}
                    onResizeEnd={finishColumnResize}
                    onResizeWithKeyboard={resizeColumnWithKeyboard}
                  />
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} data-testid={row.testId}>
                  {orderedColumns.map((column) => (
                    <TableCell
                      key={column.id}
                      data-column-id={column.id}
                      className={cn(
                        column.cellClassName,
                        !columnWidths && column.initialCellClassName,
                      )}
                    >
                      {row.cells[column.id]}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </table>
        </div>
        <DragOverlay dropAnimation={null}>
          {activeColumn ? <ColumnDragOverlay column={activeColumn} /> : null}
        </DragOverlay>
      </DragDropProvider>
      {hasCustomization ? (
        <div className="flex justify-end border-t bg-muted/25 px-3 py-1.5">
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={resetColumns}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset columns
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ColumnDragOverlay({ column }: { column: JobTableColumn }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-full min-h-11 w-full items-center gap-0.5 overflow-hidden rounded-sm border bg-card px-1 text-left text-xs font-semibold text-muted-foreground shadow-lg",
        column.align === "right" && "text-right",
      )}
    >
      <span className="flex h-10 w-7 shrink-0 items-center justify-center text-muted-foreground/70">
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className={cn("min-w-0 flex-1 truncate px-0.5", column.align === "right" && "text-right")}>
        {column.label}
      </span>
    </div>
  );
}

function SortableColumnHeader({
  activeColumnId,
  column,
  columnCount,
  columnWidth,
  customizedWidths,
  index,
  isResizing,
  onMove,
  onRegisterElement,
  resizeInstructionsId,
  onResizeStart,
  onResize,
  onResizeEnd,
  onResizeWithKeyboard,
}: {
  activeColumnId: JobTableColumnId | null;
  column: JobTableColumn;
  columnCount: number;
  columnWidth: number;
  customizedWidths: boolean;
  index: number;
  isResizing: boolean;
  onMove: (offset: -1 | 1) => void;
  onRegisterElement: (columnId: JobTableColumnId, element: HTMLTableCellElement | null) => void;
  resizeInstructionsId: string;
  onResizeStart: (columnId: JobTableColumnId, clientX: number) => void;
  onResize: (columnId: JobTableColumnId, clientX: number) => void;
  onResizeEnd: (columnId: JobTableColumnId) => void;
  onResizeWithKeyboard: (
    columnId: JobTableColumnId,
    key: "ArrowLeft" | "ArrowRight" | "Home" | "End",
    shiftKey: boolean,
  ) => void;
}) {
  const { handleRef, isDragSource, isDropTarget, ref } = useSortable({
    id: column.id,
    index,
    group: COLUMN_DND_GROUP,
    plugins: COLUMN_SORTABLE_PLUGINS,
    type: COLUMN_DND_GROUP,
  });

  const setHeaderRef = useCallback((element: HTMLTableCellElement | null) => {
    ref(element);
    onRegisterElement(column.id, element);
  }, [column.id, onRegisterElement, ref]);

  function handleMoveKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (activeColumnId !== null) {
      return;
    }
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      onMove(-1);
    } else if (event.key === "ArrowRight" && index < columnCount - 1) {
      event.preventDefault();
      onMove(1);
    }
  }

  return (
    <th
      ref={setHeaderRef}
      scope="col"
      aria-label={column.label}
      aria-sort={column.ariaSort}
      data-column-id={column.id}
      className={cn(
        "relative h-11 px-1 text-left align-middle text-xs font-semibold text-muted-foreground",
        column.align === "right" && "text-right",
        !customizedWidths && column.initialHeaderClassName,
        isDragSource && "z-10 bg-card opacity-60",
        isDropTarget && !isDragSource &&
          "bg-primary/10 after:absolute after:inset-y-0 after:w-0.5 after:bg-primary data-[column-drop-side=left]:after:left-0 data-[column-drop-side=right]:after:right-0",
      )}
    >
      <div className="flex min-h-11 min-w-0 items-center gap-0.5 pr-4">
        <button
          ref={handleRef}
          type="button"
          aria-label={`Move ${column.label} column, currently position ${index + 1} of ${columnCount}`}
          className="flex h-10 w-7 shrink-0 touch-none cursor-grab items-center justify-center rounded-sm text-muted-foreground/70 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          onKeyDown={handleMoveKeyDown}
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className={cn("min-w-0 flex-1 px-0.5", column.align === "right" && "flex justify-end")}>
          {column.header}
        </div>
        <ColumnResizeHandle
          column={column}
          width={columnWidth}
          active={isResizing}
          instructionsId={resizeInstructionsId}
          onResizeStart={onResizeStart}
          onResize={onResize}
          onResizeEnd={onResizeEnd}
          onResizeWithKeyboard={onResizeWithKeyboard}
        />
      </div>
    </th>
  );
}

function ColumnResizeHandle({
  active,
  column,
  instructionsId,
  width,
  onResizeStart,
  onResize,
  onResizeEnd,
  onResizeWithKeyboard,
}: {
  active: boolean;
  column: JobTableColumn;
  instructionsId: string;
  width: number;
  onResizeStart: (columnId: JobTableColumnId, clientX: number) => void;
  onResize: (columnId: JobTableColumnId, clientX: number) => void;
  onResizeEnd: (columnId: JobTableColumnId) => void;
  onResizeWithKeyboard: (
    columnId: JobTableColumnId,
    key: "ArrowLeft" | "ArrowRight" | "Home" | "End",
    shiftKey: boolean,
  ) => void;
}) {
  const pointerIdRef = useRef<number | null>(null);

  function handlePointerDown(event: ReactPointerEvent<HTMLSpanElement>) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus();
    pointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    onResizeStart(column.id, event.clientX);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLSpanElement>) {
    if (pointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    onResize(column.id, event.clientX);
  }

  function finishPointerResize(event: ReactPointerEvent<HTMLSpanElement>) {
    if (pointerIdRef.current !== event.pointerId) {
      return;
    }
    pointerIdRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
    onResizeEnd(column.id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    event.preventDefault();
    onResizeWithKeyboard(column.id, event.key, event.shiftKey);
  }

  const roundedWidth = Math.round(width);
  return (
    <span
      role="separator"
      aria-label={`Resize ${column.label} column`}
      aria-describedby={instructionsId}
      aria-orientation="vertical"
      aria-valuemin={column.minWidth}
      aria-valuemax={column.maxWidth}
      aria-valuenow={roundedWidth}
      aria-valuetext={`${roundedWidth} pixels`}
      tabIndex={0}
      className="group absolute inset-y-0 right-0 z-20 flex w-4 touch-none cursor-col-resize select-none items-stretch justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointerResize}
      onPointerCancel={finishPointerResize}
      onKeyDown={handleKeyDown}
    >
      <span
        aria-hidden="true"
        className={cn(
          "w-px bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary",
          active && "w-0.5 bg-primary",
        )}
      />
    </span>
  );
}

export function normalizeJobTableColumnOrder(
  storedOrder: unknown,
  availableOrder: readonly JobTableColumnId[],
): JobTableColumnId[] {
  const availableIds = new Set<JobTableColumnId>(availableOrder);
  const normalizedOrder: JobTableColumnId[] = [];
  if (Array.isArray(storedOrder)) {
    for (const columnId of storedOrder) {
      if (
        typeof columnId === "string" &&
        availableIds.has(columnId as JobTableColumnId) &&
        !normalizedOrder.includes(columnId as JobTableColumnId)
      ) {
        normalizedOrder.push(columnId as JobTableColumnId);
      }
    }
  }
  for (const columnId of availableOrder) {
    if (!normalizedOrder.includes(columnId)) {
      normalizedOrder.push(columnId);
    }
  }
  return normalizedOrder;
}

export function clampJobTableColumnWidth(
  width: number,
  column: Pick<JobTableColumn, "minWidth" | "maxWidth">,
): number {
  return Math.round(Math.max(column.minWidth, Math.min(width, column.maxWidth)));
}

function normalizeStoredColumnWidths(
  storedWidths: unknown,
  columns: JobTableColumn[],
  measuredWidths: ColumnWidths,
): ColumnWidths | null {
  if (!storedWidths || typeof storedWidths !== "object" || Array.isArray(storedWidths)) {
    return null;
  }

  const storedRecord = storedWidths as Record<string, unknown>;
  const hasStoredWidth = columns.some((column) => {
    const width = storedRecord[column.id];
    return typeof width === "number" && Number.isFinite(width);
  });
  if (!hasStoredWidth) {
    return null;
  }

  const normalizedWidths: ColumnWidths = {};
  for (const column of columns) {
    const storedWidth = storedRecord[column.id];
    normalizedWidths[column.id] = clampJobTableColumnWidth(
      typeof storedWidth === "number" && Number.isFinite(storedWidth)
        ? storedWidth
        : measuredWidths[column.id] ?? column.defaultWidth,
      column,
    );
  }
  return normalizedWidths;
}

function parseStoredColumnPreferences(value: unknown): StoredColumnPreferences | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const candidate = value as Partial<StoredColumnPreferences>;
  if (candidate.version !== 1) {
    return null;
  }
  return {
    version: 1,
    order: Array.isArray(candidate.order) ? candidate.order : [],
    widths: candidate.widths && typeof candidate.widths === "object"
      ? candidate.widths
      : null,
  };
}

function ordersMatch(
  left: readonly JobTableColumnId[],
  right: readonly JobTableColumnId[],
): boolean {
  return left.length === right.length && left.every((columnId, index) => columnId === right[index]);
}

function isPointerDragEvent(event: Event | null | undefined): boolean {
  return event !== null && event !== undefined && (
    event.type.startsWith("pointer") ||
    event.type.startsWith("mouse") ||
    event.type.startsWith("touch")
  );
}

function getDirectionalDropSide(
  order: readonly JobTableColumnId[],
  sourceId: JobTableColumnId,
  targetId: JobTableColumnId,
): ColumnDropIndicatorSide {
  const sourceIndex = order.indexOf(sourceId);
  const targetIndex = order.indexOf(targetId);
  return sourceIndex >= 0 && sourceIndex < targetIndex ? "right" : "left";
}

function getColumnDropIndex(
  order: readonly JobTableColumnId[],
  sourceId: JobTableColumnId,
  targetId: JobTableColumnId,
  side: ColumnDropIndicatorSide,
): number | null {
  const sourceIndex = order.indexOf(sourceId);
  if (sourceIndex < 0) {
    return null;
  }
  if (sourceId === targetId) {
    return sourceIndex;
  }

  const remainingOrder = order.filter((columnId) => columnId !== sourceId);
  const targetIndex = remainingOrder.indexOf(targetId);
  if (targetIndex < 0) {
    return null;
  }
  return targetIndex + (side === "right" ? 1 : 0);
}

function toJobTableColumnId(
  value: string | number | undefined,
  availableIds: readonly JobTableColumnId[],
): JobTableColumnId | null {
  if (typeof value !== "string") {
    return null;
  }
  return availableIds.includes(value as JobTableColumnId) ? value as JobTableColumnId : null;
}
