'use client'

import { Fragment, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Box,
    Button,
    Typography,
    Alert,
    Stack,
    Paper,
    Chip,
    Checkbox,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TextField,
    Tooltip,
    IconButton,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogContentText,
    DialogActions,
    CircularProgress,
} from "@mui/material";
import { Add as AddIcon, Remove as RemoveIcon, Warning as WarningIcon,
    ExpandMore as ExpandMoreIcon,
    Lock as LockIcon,
    ChevronLeft as ChevronLeftIcon,
    ChevronRight as ChevronRightIcon,
    Delete as DeleteIcon,
} from "@mui/icons-material";
import { useUser } from "@/providers/UserProvider";
import { useSnackbar } from "@/providers/SnackbarContext";
import { useTranslation } from "@/i18n/useTranslation";
import Link from 'next/link';
import { useObjects } from "@/providers/ObjectsProvider";
import {
    AccountancyCategory,
    Booking,
    Expense,
    Income,
    Object as Obj,
    type BookingManagementCommissionRate,
    type UserObject,
} from "@/lib/types";
import {
    getExpenseSum,
    getIncomeSum,
    getEffectiveReportAmount,
    storedIncludeInSynthetic,
    isForbiddenZeroUnitAmountOnEdit,
    parseSignedLocalizedAmount,
    resolveAccountancyParentTransactionRef,
} from "@/lib/accountancyUtils";
import {
    getClosedPeriods,
} from "@/lib/accountancyClosedMonthsClient";
import {
    buildClosedPeriodsCache,
    isLedgerPeriodClosed,
    MIN_LEDGER_REPORT_MONTH,
    type ClosedPeriodsData,
} from "@/lib/accountancyClosedMonth";
import { addExpense, getExpenses, updateExpense, deleteExpense } from "@/lib/expenses";
import { addIncome, getIncomes, updateIncome, deleteIncome } from "@/lib/incomes";
import { getBookingsByIds, searchBookings } from "@/lib/bookings";
import { getCounterparties } from "@/lib/counterparties";
import { getCashflows } from "@/lib/cashflows";
import { getUsersWithCashflow } from "@/lib/users";
import { getAccountancyCategories } from "@/lib/accountancyCategories";
import {
    getProcessedBookingIds,
    runAutoAccountingForBookings,
} from "@/lib/autoAccounting";
import { getApiErrorMessage } from "@/lib/axiosResponseMessage";
import { buildCategoriesForSelect } from "@/lib/accountancyCategoryUtils";
import {
    buildCategoryNameByIdMap,
    buildAccountancyQuickAddCategoryContext,
    findCategoryById,
    mergeCategoryNameMaps,
    resolveCategoryFieldsFromId,
    resolveCategoryName,
    resolveCategorySourceRecipientValue,
    resolveCategoryTransactionDefaults,
} from "@/lib/accountancyCategoryResolve";
import {
    buildSourceRecipientAutocompleteOptions,
    type SourceRecipientOptionValue,
} from "@/components/accountancy/SourceRecipientSelect";
import { AccountancyOverviewOperationTableRow, type AccountancyOverviewOperationRowModel } from "@/components/accountancy/AccountancyOverviewOperationTableRow";
import {
    BookingGroupContextMenu,
    type BookingGroupContextMenuState,
    type BookingGroupMoveRoomTarget,
} from "@/components/accountancy/BookingGroupContextMenu";
import { BookingGroupLineText } from "@/components/accountancy/BookingGroupLineText";
import { AccountancyObjectTreeTable } from "@/components/accountancy/AccountancyObjectTreeTable";
import { normalizeMongoIdString } from "@/lib/mongoId";
import { buildAccountancyRoomHighlightMap } from "@/lib/accountancyObjectRoomRowHighlight";
import {
    bookingBelongsToAccountancyObjectGroup,
    bookingEmptyGroupBelongsToReportMonth,
    bookingMatchesAccountancyRoomFilter,
    mergeRoomsForAccountancyObjectGroup,
    recordObjectMatchesAccountancySelection,
    resolveAccountancyBookingRoomLabel,
    stableAccountancyRoomLabel,
    getAccountancyObjectGroupMembers,
} from "@/lib/accountancyObjectGroups";
import { compactRoomSelectSx } from "@/lib/accountancyCompactTableStyles";
import RoomsMultiSelect from "@/components/objectsMultiSelect/RoomsMultiSelect";
import {
    buildBookingGroupLineModel,
    joinBookingGroupSegments,
    resolveBookingLocationFromObjects,
    type BookingGroupLineModel,
} from "@/lib/bookingGroupLine";
import {
    buildParentSubtransactionTotals,
    commissionSubtransactionTotalForParent,
    holyCowExpenseShareSubtotalForParent,
    holyCowShareFromLineTotal,
} from "@/lib/holyCowExpenseShareCalculation";
import {
    allocateHolyCowExpenseShareLineTotals,
    buildHolyCowExpenseShareIncomePayload,
    computeHolyCowExpenseShareAmount,
    findHolyCowExpenseShareChildren,
    holyCowExpenseShareAmountPatch,
    holyCowExpenseShareAmountUnchanged,
    holyCowExpenseShareDisplayedTotal,
    isHolyCowExpenseShareCostCustom,
    sumNonHolyCowSubtransactionTotals,
} from "@/lib/holyCowExpenseShareAutoSubtransaction";
import { resolveDistrictForObjectId } from "@/lib/sourceRecipientDistrictFunds";
import { isManagementCommissionExpenseCategory } from "@/lib/ownerViewExpenses";
import {
    signedCommonExpenseShares,
    subtransactionTotalByParentId,
} from "@/lib/commonExpenseShares";
import {
    NO_BOOKING_SUBGROUP_ORDER,
    isExcludedFromAccountancyRoomStatsSum,
    resolveNoBookingSubgroupForTransaction,
} from "@/lib/noBookingCategorySubgroups";
import {
    BOOKING_GROUP_CATEGORY_ORDER,
    BOOKING_GROUP_MANAGEMENT_COMMISSION_AUTO_CATEGORY,
    HOLY_COW_EXPENSE_SHARE_AUTO_CATEGORY,
    getNoBookingSubgroupCategoryOrder,
    sortRowsByAccountancyCategoryOrder,
} from "@/lib/accountancyOperationGroupCategoryOrder";
import type { BookingCommissionResult, CommissionSchemeId, ManagementCommissionPercent } from "@/lib/commissionCalculation";
import {
    buildBookingTransactionIndex,
    calculateBookingManagementCommission,
    getDefaultManagementCommissionPercent,
    getNightsCount,
    prepareCommissionData,
} from "@/lib/commissionCalculation";
import {
    getBookingManagementCommissionRates,
    saveBookingManagementCommissionRate,
} from "@/lib/bookingManagementCommissionRates";
import {
    OWNER_ACCRUED_TO_OWNER_CATEGORY_ID,
    OWNER_ACCRUED_TO_OWNER_CATEGORY_NAME,
    OWNER_DEBITED_FROM_ACCOUNT_CATEGORY_ID,
    OWNER_DEBITED_FROM_ACCOUNT_CATEGORY_NAME,
} from '@/lib/ownerBalanceCategories';
import {
    accountancyBalanceMuiColor,
    findSyntheticFillTargetRow,
    isAccountancyBalancePositive,
    isAccountancyBalanceZeroish,
    lastCalendarDayOfReportMonth,
    resolveSyntheticCalculatedUnitAmount,
    roundAccountancyAmount,
} from '@/lib/accountancyOverviewSyntheticFill';

const OVERVIEW_FILTERS_KEY = 'accountancy-overview-filters';

/** Ключ строки сводки: проводки без привязки к известной комнате объекта. */
const ACCOUNTANCY_UNALLOCATED_ROOM_KEY = '\u0000__unallocated__';

/** Legacy в localStorage: число unit id; после загрузки объектов превращаем в стабильное имя. */
function normalizeStoredRoomFilter(
    raw: unknown,
    rooms: { id: number; name?: string }[],
): string | 'all' {
    if (raw === 'all' || raw === null || raw === undefined || raw === '') return 'all';
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        const row = rooms.find((r) => r.id === raw);
        return row ? stableAccountancyRoomLabel(row) : String(raw);
    }
    const s = String(raw);
    if (/^\d+$/.test(s)) {
        const row = rooms.find((r) => r.id === Number(s));
        return row ? stableAccountancyRoomLabel(row) : s;
    }
    return s;
}

function roomsForStoredAccountancyObject(
    objects: Obj[],
    objectId: number | 'all',
): { id: number; name?: string }[] {
    if (objectId === 'all') return [];
    return mergeRoomsForAccountancyObjectGroup(getAccountancyObjectGroupMembers(objects, objectId));
}

/** YYYY-MM-DD по локальному календарю — границы периода и даты операций без сдвига UTC. */
function localCalendarYmd(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Ширина Select «Месяц отчёта» в таблице операций */
const OP_TABLE_SELECT_WIDTH_PX = 104;
/** Колонки «От кого» / «Кому» (Autocomplete) */
const OP_TABLE_SOURCE_RECIPIENT_COL_WIDTH_PX = 220;
/** Колонка действий (подтранзакция, просмотр, удаление) */
const OP_TABLE_ACTIONS_COL_WIDTH_PX = 120;
/** Крайняя правая колонка: выбор строк для массового удаления */
const OP_TABLE_BULK_SELECT_COL_WIDTH_PX = 40;
/** Ширина Select «Категория» (max-width текста в ячейке) */
const OP_TABLE_CAT_SELECT_WIDTH_PX = 260;
/** Колонка «Категория» */
const OP_TABLE_CATEGORY_COL_WIDTH_PX = 260;
/** Колонка «Количество»: только 1-2 цифры */
const OP_TABLE_QTY_COL_WIDTH_PX = 58;
/** Колонка «Комментарий» — только px: при table-layout:fixed + width:100% проценты ломали раскладку */
const OP_TABLE_COMMENT_COL_WIDTH_PX = 240;
/** Колонка «Делимость» (чекбокс + % комиссии для no-booking) */
const OP_TABLE_DIVISIBILITY_COL_WIDTH_PX = 80;
/** Колонки долей «Общие расходы»: агентство, гость, владелец */
const OP_TABLE_SHARE_COL_WIDTH_PX = 108;
/** Колонки «Сумма для отчёта» и «Дельта» */
const OP_TABLE_REPORT_AMOUNT_COL_WIDTH_PX = 128;
const OP_TABLE_DELTA_COL_WIDTH_PX = 96;
/** Число колонок таблицы операций (для group header colSpan) */
const OP_TABLE_COL_COUNT = 17;
/** Минимальная ширина таблицы (сумма колонок), чтобы колонки не схлопывались до нуля */
const OP_TABLE_MIN_WIDTH_PX =
    44 +
    OP_TABLE_SELECT_WIDTH_PX +
    72 +
    OP_TABLE_CATEGORY_COL_WIDTH_PX +
    OP_TABLE_COMMENT_COL_WIDTH_PX +
    OP_TABLE_QTY_COL_WIDTH_PX +
    80 +
    OP_TABLE_REPORT_AMOUNT_COL_WIDTH_PX +
    OP_TABLE_DELTA_COL_WIDTH_PX +
    OP_TABLE_DIVISIBILITY_COL_WIDTH_PX +
    OP_TABLE_SHARE_COL_WIDTH_PX * 3 +
    OP_TABLE_SOURCE_RECIPIENT_COL_WIDTH_PX * 2 +
    OP_TABLE_ACTIONS_COL_WIDTH_PX +
    OP_TABLE_BULK_SELECT_COL_WIDTH_PX;

function isOperationRowBulkDeletable(row: OperationRow): boolean {
    return !row.readOnlySynthetic && !row.isPendingDraft && !row.periodLocked && Boolean(row.entityId);
}

const opTableSelectFormSx = {
    width: OP_TABLE_SELECT_WIDTH_PX,
    minWidth: OP_TABLE_SELECT_WIDTH_PX,
    maxWidth: OP_TABLE_SELECT_WIDTH_PX,
} as const;

const opTableCatSelectFormSx = {
    width: 'max-content',
    minWidth: 0,
    maxWidth: OP_TABLE_CAT_SELECT_WIDTH_PX,
    flex: '0 1 auto',
} as const;

const opTableQtySelectFormSx = {
    width: OP_TABLE_QTY_COL_WIDTH_PX,
    minWidth: OP_TABLE_QTY_COL_WIDTH_PX,
    maxWidth: OP_TABLE_QTY_COL_WIDTH_PX,
} as const;

const opTableSelectSx = {
    width: '100%',
    maxWidth: '100%',
    '& .MuiSelect-select': {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        display: 'block',
        py: '4px',
        pr: '22px',
        fontSize: '0.6875rem',
        lineHeight: 1.25,
        minHeight: 26,
        boxSizing: 'border-box',
    },
} as const;

/** Select «Категория»: только текст, без рамки и стрелки; список по клику без изменений */
const opTableInlineSelectSx = {
    width: 'max-content',
    maxWidth: '100%',
    bgcolor: 'transparent',
    boxShadow: 'none',
    '& .MuiOutlinedInput-root': {
        width: 'max-content',
        maxWidth: '100%',
    },
    '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
    '&:hover .MuiOutlinedInput-notchedOutline': { border: 'none' },
    '&.Mui-focused .MuiOutlinedInput-notchedOutline': { border: 'none' },
    '& .MuiOutlinedInput-root.Mui-focused': { boxShadow: 'none' },
    '& .MuiSelect-icon': { display: 'none' },
    '& .MuiSelect-select': {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        display: 'block',
        py: '2px',
        px: 0,
        pr: '0 !important',
        pl: 0,
        fontSize: '0.6875rem',
        lineHeight: 1.25,
        minHeight: 22,
        boxSizing: 'border-box',
        width: 'max-content',
        maxWidth: OP_TABLE_CAT_SELECT_WIDTH_PX,
    },
} as const;

/** Autocomplete «От кого» / «Кому»: только текст, без рамки и индикатора */
const opTableSourceRecipientSx = {
    width: OP_TABLE_SOURCE_RECIPIENT_COL_WIDTH_PX,
    minWidth: OP_TABLE_SOURCE_RECIPIENT_COL_WIDTH_PX,
    maxWidth: OP_TABLE_SOURCE_RECIPIENT_COL_WIDTH_PX,
    '& .MuiOutlinedInput-root': {
        minHeight: 'auto',
        fontSize: '0.6875rem',
        py: 0,
        px: 0,
        boxSizing: 'border-box',
        bgcolor: 'transparent',
        '& fieldset': { border: 'none' },
        '&:hover fieldset': { border: 'none' },
        '&.Mui-focused fieldset': { border: 'none' },
        '&.Mui-focused': { boxShadow: 'none' },
    },
    '& .MuiOutlinedInput-input': {
        py: '2px',
        px: 0,
        fontSize: '0.6875rem',
        cursor: 'pointer',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    '& .MuiAutocomplete-popupIndicator': { display: 'none' },
    '& .MuiAutocomplete-clearIndicator': { display: 'none' },
} as const;

/** Объект + комната в фильтрах сводки — как на форме добавления расхода, с возможностью сброса. */
const overviewRoomFilterSelectSx = {
    ...compactRoomSelectSx,
    minWidth: 200,
    maxWidth: 280,
    '& .MuiOutlinedInput-root': {
        ...compactRoomSelectSx['& .MuiOutlinedInput-root'],
        fontSize: '0.8125rem',
        px: 0.75,
        pr: '28px',
        '& fieldset': { border: '1px solid', borderColor: 'divider' },
        '&:hover fieldset': { borderColor: 'text.primary' },
        '&.Mui-focused fieldset': { border: '1px solid', borderColor: 'primary.main' },
    },
    '& .MuiOutlinedInput-input, & .MuiAutocomplete-input': {
        ...compactRoomSelectSx['& .MuiOutlinedInput-input, & .MuiAutocomplete-input'],
        fontSize: '0.8125rem',
    },
} as const;

function parseOverviewObjectId(v: unknown): number | 'all' {
    if (v === 'all' || v === null || v === undefined || v === '') return 'all';
    const n = Number(v);
    return Number.isFinite(n) ? n : 'all';
}

function loadOverviewFilters() {
    if (typeof window === 'undefined') return null;
    try {
        const raw = localStorage.getItem(OVERVIEW_FILTERS_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return {
            selectedObjectId: parseOverviewObjectId(parsed.selectedObjectId),
            selectedRoomIdRaw: parsed.selectedRoomId,
            dateFrom: String(parsed.dateFrom ?? ''),
            dateTo: String(parsed.dateTo ?? ''),
            selectedMonth: String(parsed.selectedMonth ?? ''),
        };
    } catch {
        return null;
    }
}

function saveOverviewFilters(state: {
    selectedObjectId: number | 'all';
    selectedRoomId: string | 'all';
    dateFrom: string;
    dateTo: string;
    selectedMonth: string;
}) {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(OVERVIEW_FILTERS_KEY, JSON.stringify(state));
    } catch {
        // ignore
    }
}

/** Месяцы YYYY-MM, попадающие в интервал дат (локальные), или null — период не задан, без отбора по «Месяцу отчёта». */
function reportMonthsInDateRange(fromStr: string, toStr: string): Set<string> | null {
    if (!fromStr && !toStr) return null;
    const start = fromStr ? new Date(fromStr) : new Date(toStr);
    const end = toStr ? new Date(toStr) : new Date(fromStr);
    let y = start.getFullYear();
    let m = start.getMonth();
    const endY = end.getFullYear();
    const endM = end.getMonth();
    const set = new Set<string>();
    while (y < endY || (y === endY && m <= endM)) {
        set.add(`${y}-${String(m + 1).padStart(2, '0')}`);
        m++;
        if (m > 11) {
            m = 0;
            y++;
        }
    }
    return set;
}

/** Парсинг суммы из поля ввода (пробелы, запятая или точка как разделитель дробной части). */
function parseLocalizedTotalAmount(raw: string): number | null {
    const t = raw.trim().replace(/\s/g, '').replace(',', '.');
    if (t === '') return null;
    const n = Number(t);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
}

function resolveApiErrorMessage(error: unknown, fallback: string): string {
    const apiMessage = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (typeof apiMessage === 'string' && apiMessage.trim() !== '') return apiMessage;
    if (error instanceof Error && error.message.trim() !== '') return error.message;
    return fallback;
}

/**
 * Попадание записи в выбранный период сводки.
 * Если задан интервал и набор отчётных месяцев (YYYY-MM) для него:
 * — при непустом «Месяце отчёта» запись попадает только если он входит в этот набор (дата операции не расширяет период);
 * — при пустом «Месяце отчёта» сохраняем отбор по календарной дате (старые проводки без поля).
 * Если период не задан (null), фильтр только по дате операции.
 */
function recordMatchesReportPeriod(
    date: Date | string | undefined,
    reportMonth: string | undefined | null,
    reportMonthsInFilter: Set<string> | null,
    isDateInRange: (d: Date | string | undefined) => boolean,
): boolean {
    if (reportMonthsInFilter === null) return isDateInRange(date);
    const rm = (reportMonth ?? '').trim();
    if (rm === '') return isDateInRange(date);
    return reportMonthsInFilter.has(rm);
}

/** Месяц YYYY-MM для накопления «остатка на начало»: отчётный месяц, иначе календарный по дате операции. */
function ledgerMonthFromRecord(date: Date | string | undefined, reportMonth: string | undefined | null): string | null {
    const rm = (reportMonth ?? '').trim();
    if (/^\d{4}-\d{2}$/.test(rm)) return rm;
    if (!date) return null;
    const parsed = new Date(date as string | Date);
    if (Number.isNaN(parsed.getTime())) return null;
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
}

/** Room/unit/booking id из API/Mongo может прийти строкой — иначе `===` с числовым room.id ломает строки сводки. */
function normalizeUnitOrRoomId(value: unknown): number | null {
    if (value === undefined || value === null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
}

function buildBookingGroupLine(
    bookingId: number,
    bookings: Booking[],
    objects: Obj[],
): { label: string; bookingGroupLine: BookingGroupLineModel | undefined } {
    const b = bookings.find((x) => normalizeUnitOrRoomId(x.id) === bookingId);
    if (!b) {
        return {
            label: '',
            bookingGroupLine: undefined,
        };
    }
    const location = resolveBookingLocationFromObjects(b, objects);
    const bookingGroupLine = buildBookingGroupLineModel(b, location);
    return {
        label: joinBookingGroupSegments(bookingGroupLine.segments),
        bookingGroupLine,
    };
}

function resolveAutoCreatedSourceBookingId(record: Expense | Income): number | null {
    if (!record.autoCreated) return null;
    const fromMeta = record.autoCreated.bookingId;
    if (typeof fromMeta === 'number') return normalizeUnitOrRoomId(fromMeta);
    return normalizeUnitOrRoomId(record.bookingId);
}

function resolveAutoCreatedBookingLabel(
    record: Expense | Income,
    bookingsForLabels: Booking[],
    objects: Obj[],
): string | undefined {
    if (!record.autoCreated) return undefined;
    const bid = resolveAutoCreatedSourceBookingId(record);
    if (bid == null) return undefined;
    const label = buildBookingGroupLine(bid, bookingsForLabels, objects).label;
    return label || undefined;
}

type OperationRow = AccountancyOverviewOperationRowModel;

type OperationListGroup = {
    key: string;
    label: string;
    rows: OperationRow[];
    /** Бронь привязана к другой комнате, чем в фильтре (только для групп `b-*`) */
    bookingRoomMismatch?: boolean;
    /** Название комнаты брони, только для групп `b-*` */
    bookingUnitRoomName?: string | null;
    /** Сегменты заголовка и полный комментарий (Tooltip) — только для групп `b-*` с известной бронью. */
    bookingGroupLine?: BookingGroupLineModel;
};

/**
 * Группы с колонками «Делимость» / доли агентства·гостя·владельца
 * (те же правила, что у «Общих расходов»: HC-подтранзакция → доля агентства).
 * Галочка «Делимость» — только у расходов.
 * Колонки долей: брони — только расходы; «Общие» и «Прочее» — расходы и приходы.
 */
const DIVISIBILITY_NOBOOK_GROUP_KEYS = new Set(['nobook-common', 'nobook-other']);

function operationRowShowsDivisibilityCheckbox(groupKey: string, row: OperationRow): boolean {
    if (row.readOnlySynthetic || row.type !== 'expense') return false;
    if (groupKey.startsWith('b-')) return true;
    return DIVISIBILITY_NOBOOK_GROUP_KEYS.has(groupKey);
}

function operationRowShowsCommonExpenseShares(groupKey: string, row: OperationRow): boolean {
    if (row.readOnlySynthetic || row.isPendingDraft) return false;
    if (groupKey.startsWith('b-')) return row.type === 'expense';
    return DIVISIBILITY_NOBOOK_GROUP_KEYS.has(groupKey);
}

function operationRowShowsCommissionPercentSelect(groupKey: string, row: OperationRow): boolean {
    if (row.readOnlySynthetic) return false;
    if (row.bookingId != null) return false;
    return DIVISIBILITY_NOBOOK_GROUP_KEYS.has(groupKey) && row.includeInSynthetic !== false;
}

function operationRowCommissionPercent(row: OperationRow): 15 | 20 | 25 | 30 {
    const p = row.commissionPercent ?? 30;
    if (p === 15 || p === 20 || p === 25 || p === 30) return p;
    return 30;
}

/** Локальный черновик новой транзакции в таблице сводки (до сохранения в БД). */
type PendingOperationDraft = {
    clientId: string;
    type: 'expense' | 'income';
    status: 'draft' | 'confirmed';
    date: Date;
    categoryId: string;
    category: string;
    comment: string;
    quantity: number;
    unitAmount: number;
    reportMonth: string;
    source?: string;
    recipient?: string;
};

function pendingDraftRowId(clientId: string): string {
    return `pending-${clientId}`;
}

function pendingClientIdFromRowId(rowId: string): string | null {
    if (!rowId.startsWith('pending-')) return null;
    return rowId.slice('pending-'.length);
}

function pendingDraftToOperationRow(draft: PendingOperationDraft): OperationRow {
    const total = draft.unitAmount * draft.quantity;
    return {
        id: pendingDraftRowId(draft.clientId),
        isPendingDraft: true,
        type: draft.type,
        entityId: '',
        status: draft.status,
        date: draft.date,
        categoryId: draft.categoryId,
        category: draft.category,
        comment: draft.comment,
        quantity: draft.quantity,
        amount: draft.type === 'expense' ? -total : total,
        reportMonth: draft.reportMonth,
        source: draft.source,
        recipient: draft.recipient,
    };
}

export default function Page() {
    const { t, language } = useTranslation();
    const { isAdmin, isAccountant } = useUser();
    const { setSnackbar } = useSnackbar();
    const { objects } = useObjects();

    const formatAmount = useCallback((value: number): string => {
        return roundAccountancyAmount(value).toLocaleString('ru-RU', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    }, []);

    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [incomes, setIncomes] = useState<Income[]>([]);
    const [bookings, setBookings] = useState<Booking[]>([]);
    /** Брони отчётного месяца по всем объектам (пересечение с периодом) — подсветка дерева и merge в labels */
    const [allMonthBookingsInPeriod, setAllMonthBookingsInPeriod] = useState<Booking[]>([]);
    const [counterparties, setCounterparties] = useState<{ _id: string; name: string }[]>([]);
    const [usersWithCashflow, setUsersWithCashflow] = useState<{ _id: string; name: string }[]>([]);
    const [cashflows, setCashflows] = useState<{ _id: string; name: string }[]>([]);
    const [categoriesExpense, setCategoriesExpense] = useState<AccountancyCategory[]>([]);
    const [categoriesIncome, setCategoriesIncome] = useState<AccountancyCategory[]>([]);
    const categoryNameById = useMemo(
        () =>
            mergeCategoryNameMaps(
                buildCategoryNameByIdMap(categoriesExpense, language),
                buildCategoryNameByIdMap(categoriesIncome, language),
            ),
        [categoriesExpense, categoriesIncome, language],
    );
    const allCategories = useMemo(
        () => [...categoriesExpense, ...categoriesIncome],
        [categoriesExpense, categoriesIncome],
    );
    const [referenceLoading, setReferenceLoading] = useState(true);
    const [transactionsLoading, setTransactionsLoading] = useState(false);

    const overviewFiltersLoadedRef = useRef(false);

    const [filtersHydrated, setFiltersHydrated] = useState(false);
    const [selectedObjectId, setSelectedObjectId] = useState<number | 'all'>('all');
    const [objectListCollapsed, setObjectListCollapsed] = useState(false);
    const [selectedRoomId, setSelectedRoomId] = useState<string | 'all'>('all');
    const [dateFrom, setDateFrom] = useState<string>('');
    const [dateTo, setDateTo] = useState<string>('');
    // '' = кастомный период по dateFrom/dateTo; 'YYYY-MM' = выбранный месяц
    const [selectedMonth, setSelectedMonth] = useState<string>('');
    const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
    const [reportMonthUpdatingId, setReportMonthUpdatingId] = useState<string | null>(null);
    const [quantityUpdatingId, setQuantityUpdatingId] = useState<string | null>(null);
    const [amountEditingId, setAmountEditingId] = useState<string | null>(null);
    const [amountDraft, setAmountDraft] = useState('');
    const [amountUpdatingId, setAmountUpdatingId] = useState<string | null>(null);
    const amountEditEscapeRef = useRef(false);
    const [reportAmountEditingId, setReportAmountEditingId] = useState<string | null>(null);
    const [reportAmountDraft, setReportAmountDraft] = useState('');
    const [reportAmountUpdatingId, setReportAmountUpdatingId] = useState<string | null>(null);
    const reportAmountEditEscapeRef = useRef(false);
    const [inlinePatchUpdatingId, setInlinePatchUpdatingId] = useState<string | null>(null);
    const [commissionRatesByBookingId, setCommissionRatesByBookingId] = useState<Record<number, BookingManagementCommissionRate>>({});
    const [commissionPercentUpdatingBookingId, setCommissionPercentUpdatingBookingId] = useState<number | null>(null);
    const [includeInSyntheticUpdatingId, setIncludeInSyntheticUpdatingId] = useState<string | null>(null);
    const [divisibilityHcDialogOpen, setDivisibilityHcDialogOpen] = useState(false);
    const [divisibilityHcDialogRow, setDivisibilityHcDialogRow] = useState<OperationRow | null>(null);
    const [commissionPercentUpdatingId, setCommissionPercentUpdatingId] = useState<string | null>(null);
    const [hcShareRecalcDialog, setHcShareRecalcDialog] = useState<{
        mode: 'transaction' | 'booking';
        row: OperationRow;
        percent: 15 | 20 | 25 | 30;
        currentAmount: number;
        nextAmount: number;
    } | null>(null);
    const [hcShareRecalcApplying, setHcShareRecalcApplying] = useState(false);
    const [commentDraftByRowId, setCommentDraftByRowId] = useState<Record<string, string>>({});
    const [operationToDelete, setOperationToDelete] = useState<OperationRow | null>(null);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [operationDeletingId, setOperationDeletingId] = useState<string | null>(null);
    const [selectedOperationIds, setSelectedOperationIds] = useState<Set<string>>(() => new Set());
    const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
    const [bulkDeleteRows, setBulkDeleteRows] = useState<OperationRow[]>([]);
    const [bulkDeleting, setBulkDeleting] = useState(false);
    /** Ключи групп операций (включая `none`), свёрнутых в аккордеоне */
    const [collapsedOperationGroups, setCollapsedOperationGroups] = useState<Set<string>>(
        () => new Set(),
    );
    const [bookingGroupMenu, setBookingGroupMenu] = useState<BookingGroupContextMenuState | null>(
        null,
    );
    const [pendingDrafts, setPendingDrafts] = useState<PendingOperationDraft[]>([]);
    const [pendingDraftSavingId, setPendingDraftSavingId] = useState<string | null>(null);
    const [roomBalanceSettlingKey, setRoomBalanceSettlingKey] = useState<string | null>(null);
    const [processedAutoAccountingBookingIds, setProcessedAutoAccountingBookingIds] = useState<
        Set<number>
    >(() => new Set());
    const [autoAccountingRunningBookingId, setAutoAccountingRunningBookingId] = useState<
        number | null
    >(null);
    const [transactionsRefreshKey, setTransactionsRefreshKey] = useState(0);
    const [syntheticFillUpdatingId, setSyntheticFillUpdatingId] = useState<string | null>(null);
    const [closedPeriodsData, setClosedPeriodsData] = useState<ClosedPeriodsData>({
        globalMonths: [],
        roomPeriods: [],
    });
    useEffect(() => {
        if (overviewFiltersLoadedRef.current) return;
        const s = loadOverviewFilters();
        if (!s) {
            overviewFiltersLoadedRef.current = true;
            setFiltersHydrated(true);
            return;
        }
        if (objects.length === 0) return;

        setSelectedObjectId(s.selectedObjectId);
        setDateFrom(s.dateFrom);
        setDateTo(s.dateTo);
        setSelectedMonth(
            s.selectedMonth && s.selectedMonth < MIN_LEDGER_REPORT_MONTH ? '' : s.selectedMonth,
        );
        const rooms = roomsForStoredAccountancyObject(objects, s.selectedObjectId);
        setSelectedRoomId(normalizeStoredRoomFilter(s.selectedRoomIdRaw, rooms));
        overviewFiltersLoadedRef.current = true;
        setFiltersHydrated(true);
    }, [objects]);

    /** Legacy numeric room id → стабильное имя, когда подгрузились комнаты группы объекта. */
    useEffect(() => {
        if (!filtersHydrated || selectedRoomId === 'all') return;
        if (!/^\d+$/.test(selectedRoomId)) return;
        const rooms = roomsForStoredAccountancyObject(objects, selectedObjectId);
        if (rooms.length === 0) return;
        const row = rooms.find((r) => r.id === Number(selectedRoomId));
        if (!row) return;
        const label = stableAccountancyRoomLabel(row);
        if (label !== selectedRoomId) setSelectedRoomId(label);
    }, [filtersHydrated, selectedObjectId, selectedRoomId, objects]);

    useEffect(() => {
        if (!filtersHydrated) return;
        saveOverviewFilters({
            selectedObjectId,
            selectedRoomId,
            dateFrom,
            dateTo,
            selectedMonth,
        });
    }, [filtersHydrated, selectedObjectId, selectedRoomId, dateFrom, dateTo, selectedMonth]);

    useEffect(() => {
        setPendingDrafts([]);
    }, [selectedObjectId, selectedRoomId]);

    const { hasAccess } = useMemo(() => {
        const hasAccess = isAdmin || isAccountant;
        return { hasAccess };
    }, [isAdmin, isAccountant]);

    /** Эффективный период: выбранный месяц (YYYY-MM) или кастомные dateFrom/dateTo */
    const effectiveDateRange = useMemo(() => {
        if (selectedMonth) {
            const [y, m] = selectedMonth.split('-').map(Number);
            const from = new Date(y, m - 1, 1);
            const to = new Date(y, m, 0);
            return { from: localCalendarYmd(from), to: localCalendarYmd(to) };
        }
        return { from: dateFrom, to: dateTo };
    }, [selectedMonth, dateFrom, dateTo]);

    useEffect(() => {
        if (!hasAccess) {
            setReferenceLoading(false);
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const [cps, cfs, usersCf, catExp, catInc, closedMonths] = await Promise.all([
                    getCounterparties(),
                    getCashflows(),
                    getUsersWithCashflow(),
                    getAccountancyCategories('expense'),
                    getAccountancyCategories('income'),
                    getClosedPeriods(),
                ]);
                if (cancelled) return;
                setCategoriesExpense(catExp);
                setCategoriesIncome(catInc);
                setClosedPeriodsData(closedMonths);
                setCounterparties(cps.map((c) => ({ _id: normalizeMongoIdString(c._id), name: c.name })));
                setCashflows(cfs.map((c) => ({ _id: c._id!, name: c.name })));
                setUsersWithCashflow(usersCf);
            } finally {
                if (!cancelled) setReferenceLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [hasAccess]);

    useEffect(() => {
        if (!hasAccess || !filtersHydrated) return;

        if (objects.length === 0) {
            setExpenses([]);
            setIncomes([]);
            setBookings([]);
            setTransactionsLoading(false);
            return;
        }

        const objectIdsForApi = Array.from(new Set(objects.map((o) => o.id)));

        const hasAnyPeriod =
            Boolean(selectedMonth) || Boolean(effectiveDateRange.from) || Boolean(effectiveDateRange.to);
        const listQuery = {
            objectIds: objectIdsForApi,
            ...(hasAnyPeriod
                ? {
                      dateFrom: '2000-01-01',
                      dateTo: effectiveDateRange.to || localCalendarYmd(new Date()),
                  }
                : {
                      ...(effectiveDateRange.from ? { dateFrom: effectiveDateRange.from } : {}),
                      ...(effectiveDateRange.to ? { dateTo: effectiveDateRange.to } : {}),
                  }),
        };

        let cancelled = false;
        setTransactionsLoading(true);
        (async () => {
            try {
                const [exp, inc] = await Promise.all([getExpenses(listQuery), getIncomes(listQuery)]);
                if (cancelled) return;
                setExpenses(exp);
                setIncomes(inc);

                const bookingIds = Array.from(
                    new Set(
                        [
                            ...exp.map((e) => e.bookingId).filter((id): id is number => typeof id === 'number'),
                            ...inc.map((i) => i.bookingId).filter((id): id is number => typeof id === 'number'),
                            ...exp.map((e) => resolveAutoCreatedSourceBookingId(e)).filter((id): id is number => id != null),
                            ...inc.map((i) => resolveAutoCreatedSourceBookingId(i)).filter((id): id is number => id != null),
                        ],
                    ),
                );

                if (bookingIds.length) {
                    const bookingsList = await getBookingsByIds(bookingIds);
                    if (!cancelled) setBookings(bookingsList);
                } else if (!cancelled) {
                    setBookings([]);
                }
            } catch (e) {
                console.error('accountancy overview: transactions load failed', e);
                if (!cancelled) {
                    setExpenses([]);
                    setIncomes([]);
                    setBookings([]);
                }
            } finally {
                if (!cancelled) setTransactionsLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [
        hasAccess,
        filtersHydrated,
        objects,
        effectiveDateRange.from,
        effectiveDateRange.to,
        selectedMonth,
        transactionsRefreshKey,
    ]);

    const loading = !filtersHydrated || referenceLoading || transactionsLoading;


    const totalExpenses = expenses.reduce((sum, e) => sum + getExpenseSum(e), 0);
    const totalIncomes = incomes.reduce((sum, i) => sum + getIncomeSum(i), 0);
    const balance = totalIncomes - totalExpenses;

    const isDateInRange = useMemo(() => {
        const { from: effFrom, to: effTo } = effectiveDateRange;
        if (!effFrom && !effTo) return () => true;
        return (d: Date | string | undefined) => {
            if (!d) return true;
            const parsed = new Date(d as string | Date);
            if (Number.isNaN(parsed.getTime())) return false;
            const dayStr = localCalendarYmd(parsed);
            if (effFrom && dayStr < effFrom) return false;
            if (effTo && dayStr > effTo) return false;
            return true;
        };
    }, [effectiveDateRange]);

    const reportMonthsInFilter = useMemo(
        () => reportMonthsInDateRange(effectiveDateRange.from, effectiveDateRange.to),
        [effectiveDateRange],
    );

    /** Один календарный месяц YYYY-MM для авто-комиссии (как на странице «Комиссия»): выбранный месяц или ровно один месяц в периоде. */
    const commissionCalculationMonthKey = useMemo(() => {
        const m = (selectedMonth ?? '').trim();
        if (/^\d{4}-\d{2}$/.test(m)) return m;
        if (reportMonthsInFilter != null && reportMonthsInFilter.size === 1) {
            return [...reportMonthsInFilter][0]!;
        }
        return null;
    }, [selectedMonth, reportMonthsInFilter]);

    const closedPeriodsCache = useMemo(
        () => buildClosedPeriodsCache(closedPeriodsData),
        [closedPeriodsData],
    );

    const filteredByReportPeriod = useMemo(
        () => ({
            expenses: expenses.filter((e) =>
                recordMatchesReportPeriod(e.date, e.reportMonth, reportMonthsInFilter, isDateInRange),
            ),
            incomes: incomes.filter((i) =>
                recordMatchesReportPeriod(i.date, i.reportMonth, reportMonthsInFilter, isDateInRange),
            ),
        }),
        [expenses, incomes, reportMonthsInFilter, isDateInRange],
    );

    const selectedObject = selectedObjectId === 'all'
        ? null
        : objects.find((o) => o.id === selectedObjectId);

    const selectedObjectGroupMembers = useMemo(() => {
        if (!selectedObject) return [];
        return getAccountancyObjectGroupMembers(objects, selectedObject.id);
    }, [selectedObject, objects]);

    useEffect(() => {
        if (!hasAccess || !selectedMonth) {
            setAllMonthBookingsInPeriod([]);
            return;
        }
        const rangeFrom = effectiveDateRange.from;
        const rangeTo = effectiveDateRange.to;
        if (!rangeFrom || !rangeTo) {
            setAllMonthBookingsInPeriod([]);
            return;
        }
        const uniquePropertyIds = Array.from(new Set(objects.map((o) => o.propertyId ?? o.id)));
        if (uniquePropertyIds.length === 0) {
            setAllMonthBookingsInPeriod([]);
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const list = await searchBookings({
                    objectIds: uniquePropertyIds,
                    overlapFrom: rangeFrom,
                    overlapTo: rangeTo,
                });
                if (cancelled) return;
                const seen = new Set<number>();
                const merged: Booking[] = [];
                for (const b of list) {
                    const id = normalizeUnitOrRoomId(b.id);
                    if (id == null || seen.has(id)) continue;
                    seen.add(id);
                    merged.push(b);
                }
                setAllMonthBookingsInPeriod(merged);
            } catch (e) {
                console.error('accountancy: month bookings load failed', e);
                if (!cancelled) setAllMonthBookingsInPeriod([]);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [hasAccess, selectedMonth, objects, effectiveDateRange.from, effectiveDateRange.to]);

    const bookingsById = useMemo(() => {
        const map = new Map<number, Booking>();
        for (const b of bookings) {
            const id = normalizeUnitOrRoomId(b.id);
            if (id != null) map.set(id, b);
        }
        for (const b of allMonthBookingsInPeriod) {
            const id = normalizeUnitOrRoomId(b.id);
            if (id != null) map.set(id, b);
        }
        return map;
    }, [bookings, allMonthBookingsInPeriod]);

    const roomsForSelectedObject = useMemo(
        () =>
            selectedObjectGroupMembers.length > 0
                ? mergeRoomsForAccountancyObjectGroup(selectedObjectGroupMembers)
                : [],
        [selectedObjectGroupMembers],
    );

    const selectedRoomRow = useMemo(
        () =>
            selectedRoomId === 'all'
                ? null
                : roomsForSelectedObject.find((r) => stableAccountancyRoomLabel(r) === selectedRoomId) ?? null,
        [roomsForSelectedObject, selectedRoomId],
    );

    /** Брони месяца только для выбранного в сводке объекта (и комнаты), для списка операций */
    const monthBookingsForReportMonth = useMemo(() => {
        if (selectedObjectId === 'all' || !selectedObject) return [];
        return allMonthBookingsInPeriod.filter(
            (booking) =>
                bookingBelongsToAccountancyObjectGroup(booking, selectedObjectGroupMembers) &&
                bookingMatchesAccountancyRoomFilter(
                    booking,
                    selectedObjectGroupMembers,
                    selectedRoomId,
                ),
        );
    }, [
        allMonthBookingsInPeriod,
        selectedObjectId,
        selectedObject,
        selectedObjectGroupMembers,
        selectedRoomId,
    ]);

    const selectedObjectRoomStatsRows = useMemo(() => {
        if (!selectedObject) return [];

        const bookingBelongsToObject = (booking: Booking) =>
            bookingBelongsToAccountancyObjectGroup(booking, selectedObjectGroupMembers);

        /**
         * Имя юнита для строки сводки (стабильная метка):
         * 1) roomName из проводки, если есть в справочнике комнат объекта;
         * 2) иначе unitId брони Beds24 → имя из справочника;
         * 3) иначе сырой roomName проводки (запасной якорь).
         */
        const nameSet = new Set(roomsForSelectedObject.map((r) => stableAccountancyRoomLabel(r)));

        const resolveRecordRoomName = (
            recordObjectId: number,
            recordRoomName?: string | null,
            bookingId?: number,
        ): string | null => {
            if (!recordObjectMatchesAccountancySelection(recordObjectId, selectedObject, objects)) return null;

            const ridExplicit = (recordRoomName ?? '').trim();
            if (ridExplicit && nameSet.has(ridExplicit)) {
                return ridExplicit;
            }

            const bid = normalizeUnitOrRoomId(bookingId);
            if (bid != null) {
                const booking = bookingsById.get(bid);
                if (booking && bookingBelongsToObject(booking)) {
                    const un = resolveAccountancyBookingRoomLabel(
                        booking,
                        selectedObjectGroupMembers,
                    );
                    if (un && nameSet.has(un)) return un;
                }
            }

            if (ridExplicit) return ridExplicit;
            return null;
        };

        const expenseRoomName = (e: Expense) =>
            resolveRecordRoomName(e.objectId, e.roomName, e.bookingId);

        const incomeRoomName = (i: Income) =>
            resolveRecordRoomName(i.objectId, i.roomName, i.bookingId);

        type MonthRoomAgg = Map<string, Map<string, { exp: number; inc: number }>>;
        const monthRoomAgg: MonthRoomAgg = new Map();

        const bumpAgg = (month: string, roomKey: string, kind: 'exp' | 'inc', amount: number) => {
            if (!monthRoomAgg.has(month)) monthRoomAgg.set(month, new Map());
            const rm = monthRoomAgg.get(month)!;
            const cur = rm.get(roomKey) ?? { exp: 0, inc: 0 };
            cur[kind] += amount;
            rm.set(roomKey, cur);
        };

        for (const e of expenses) {
            if (!recordObjectMatchesAccountancySelection(e.objectId, selectedObject, objects)) continue;
            const lm = ledgerMonthFromRecord(e.date, e.reportMonth);
            if (!lm) continue;
            if (isExcludedFromAccountancyRoomStatsSum(e.categoryId, lm)) continue;
            const rid = expenseRoomName(e);
            const key = rid === null ? ACCOUNTANCY_UNALLOCATED_ROOM_KEY : rid;
            bumpAgg(lm, key, 'exp', getExpenseSum(e));
        }
        for (const i of incomes) {
            if (!recordObjectMatchesAccountancySelection(i.objectId, selectedObject, objects)) continue;
            const lm = ledgerMonthFromRecord(i.date, i.reportMonth);
            if (!lm) continue;
            if (isExcludedFromAccountancyRoomStatsSum(i.categoryId, lm)) continue;
            const rid = incomeRoomName(i);
            const key = rid === null ? ACCOUNTANCY_UNALLOCATED_ROOM_KEY : rid;
            bumpAgg(lm, key, 'inc', getIncomeSum(i));
        }

        let openingByRoom = new Map<string, number>();
        if (reportMonthsInFilter !== null && reportMonthsInFilter.size > 0) {
            const firstPeriodMonth = Array.from(reportMonthsInFilter).sort()[0];
            const running = new Map<string, number>();
            for (const m of Array.from(monthRoomAgg.keys()).sort()) {
                if (m >= firstPeriodMonth) break;
                const roomMap = monthRoomAgg.get(m)!;
                for (const [roomKey, v] of roomMap) {
                    running.set(roomKey, (running.get(roomKey) ?? 0) + v.inc - v.exp);
                }
            }
            openingByRoom = running;
        }

        const roomRows = roomsForSelectedObject.map((room) => {
            const roomKey = stableAccountancyRoomLabel(room);
            let expSum = 0;
            let incSum = 0;
            filteredByReportPeriod.expenses.forEach((e) => {
                const lm = ledgerMonthFromRecord(e.date, e.reportMonth);
                if (isExcludedFromAccountancyRoomStatsSum(e.categoryId, lm)) return;
                if (expenseRoomName(e) === roomKey) expSum += getExpenseSum(e);
            });
            filteredByReportPeriod.incomes.forEach((i) => {
                const lm = ledgerMonthFromRecord(i.date, i.reportMonth);
                if (isExcludedFromAccountancyRoomStatsSum(i.categoryId, lm)) return;
                if (incomeRoomName(i) === roomKey) incSum += getIncomeSum(i);
            });
            return {
                roomKey,
                roomName: room.name || `Room ${room.id}`,
                expenses: expSum,
                incomes: incSum,
                openingBalance: openingByRoom.get(roomKey) ?? 0,
            };
        });

        let orphanExp = 0;
        let orphanInc = 0;
        filteredByReportPeriod.expenses.forEach((e) => {
            if (!recordObjectMatchesAccountancySelection(e.objectId, selectedObject, objects)) return;
            const lmExp = ledgerMonthFromRecord(e.date, e.reportMonth);
            if (isExcludedFromAccountancyRoomStatsSum(e.categoryId, lmExp)) return;
            if (expenseRoomName(e) === null) orphanExp += getExpenseSum(e);
        });
        filteredByReportPeriod.incomes.forEach((i) => {
            if (!recordObjectMatchesAccountancySelection(i.objectId, selectedObject, objects)) return;
            const lmInc = ledgerMonthFromRecord(i.date, i.reportMonth);
            if (isExcludedFromAccountancyRoomStatsSum(i.categoryId, lmInc)) return;
            if (incomeRoomName(i) === null) orphanInc += getIncomeSum(i);
        });

        const orphanOpening = openingByRoom.get(ACCOUNTANCY_UNALLOCATED_ROOM_KEY) ?? 0;
        const showUnallocatedRow = orphanExp > 0 || orphanInc > 0 || orphanOpening !== 0;

        const rows: Array<{
            roomKey: string;
            roomName: string;
            expenses: number;
            incomes: number;
            openingBalance: number;
        }> = showUnallocatedRow
            ? [
                  ...roomRows,
                  {
                      roomKey: ACCOUNTANCY_UNALLOCATED_ROOM_KEY,
                      roomName: t('accountancy.unallocatedRoomStats'),
                      expenses: orphanExp,
                      incomes: orphanInc,
                      openingBalance: orphanOpening,
                  },
              ]
            : roomRows;

        return rows;
    }, [
        selectedObject,
        selectedObjectGroupMembers,
        roomsForSelectedObject,
        filteredByReportPeriod,
        bookingsById,
        t,
        objects,
        expenses,
        incomes,
        reportMonthsInFilter,
        categoryNameById,
    ]);

    const filteredRoomStats = useMemo(() => {
        if (selectedRoomId === 'all') return selectedObjectRoomStatsRows;
        return selectedObjectRoomStatsRows.filter((row) => row.roomKey === selectedRoomId);
    }, [selectedObjectRoomStatsRows, selectedRoomId]);

    const roomHighlightByKey = useMemo(
        () =>
            buildAccountancyRoomHighlightMap({
                allObjects: objects,
                selectedMonth,
                bookings: Array.from(bookingsById.values()),
                expenses,
                incomes,
                categoryNameById,
            }),
        [objects, selectedMonth, bookingsById, expenses, incomes, categoryNameById],
    );

    const bookingTransactionIndex = useMemo(
        () => buildBookingTransactionIndex(incomes, expenses),
        [incomes, expenses],
    );

    // Варианты месяцев для поля «Месяц отчёта» (последние 24 месяца, не раньше дек. 2025)
    const reportMonthOptions = useMemo(() => {
        const options: { value: string; label: string }[] = [];
        const now = new Date();
        for (let i = 0; i < 24; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const y = d.getFullYear();
            const m = d.getMonth() + 1;
            const value = `${y}-${String(m).padStart(2, '0')}`;
            if (value < MIN_LEDGER_REPORT_MONTH) continue;
            options.push({ value, label: `${m}.${y}` });
        }
        return options;
    }, []);

    const categorySelectItemsExpense = useMemo(
        () => buildCategoriesForSelect(categoriesExpense, 'expense', { language }),
        [categoriesExpense, language],
    );
    const categorySelectItemsIncome = useMemo(
        () => buildCategoriesForSelect(categoriesIncome, 'income', { language }),
        [categoriesIncome, language],
    );

    const sourceRecipientOptionsTable = useMemo(
        () =>
            buildSourceRecipientAutocompleteOptions({
                objects,
                counterparties,
                usersWithCashflow,
                cashflows,
                includeCashflows: false,
                includeBookingRoomOption: false,
                t,
                language,
            }),
        [objects, counterparties, usersWithCashflow, cashflows, t, language],
    );

    const recipientRecipientOptionsTable = useMemo(
        () =>
            buildSourceRecipientAutocompleteOptions({
                objects,
                counterparties,
                usersWithCashflow,
                cashflows,
                includeCashflows: true,
                includeBookingRoomOption: false,
                t,
                language,
            }),
        [objects, counterparties, usersWithCashflow, cashflows, t, language],
    );

    const bookingsForAutoLabels = useMemo(
        () => Array.from(bookingsById.values()),
        [bookingsById],
    );

    const objectScopedOperationRows = useMemo((): OperationRow[] => {
        if (selectedObjectId === 'all' || !selectedObject) return [];

        const bookingBelongsToObject = (booking: Booking) =>
            bookingBelongsToAccountancyObjectGroup(booking, selectedObjectGroupMembers);
        const nameSet = new Set(roomsForSelectedObject.map((r) => stableAccountancyRoomLabel(r)));

        const resolveRecordRoomName = (
            recordObjectId: number,
            recordRoomName?: string | null,
            bookingId?: number,
        ): string | null => {
            if (!recordObjectMatchesAccountancySelection(recordObjectId, selectedObject, objects)) return null;

            const ridExplicit = (recordRoomName ?? '').trim();
            if (ridExplicit && nameSet.has(ridExplicit)) {
                return ridExplicit;
            }

            const bid = normalizeUnitOrRoomId(bookingId);
            if (bid != null) {
                const booking = bookingsById.get(bid);
                if (booking && bookingBelongsToObject(booking)) {
                    const un = resolveAccountancyBookingRoomLabel(
                        booking,
                        selectedObjectGroupMembers,
                    );
                    if (un && nameSet.has(un)) return un;
                }
            }

            if (ridExplicit) return ridExplicit;
            return null;
        };

        const rows: OperationRow[] = [];

        const transactionById = new Map<
            string,
            { type: 'expense' | 'income'; record: Expense | Income }
        >();
        for (const e of expenses) {
            const id = e._id != null ? normalizeMongoIdString(e._id) : '';
            if (id) transactionById.set(id, { type: 'expense', record: e });
        }
        for (const i of incomes) {
            const id = i._id != null ? normalizeMongoIdString(i._id) : '';
            if (id) transactionById.set(id, { type: 'income', record: i });
        }

        const expenseTypeLabel = t('accountancy.expense');
        const incomeTypeLabel = t('accountancy.income');

        expenses
            .filter(
                (e) =>
                    recordObjectMatchesAccountancySelection(e.objectId, selectedObject, objects) &&
                    recordMatchesReportPeriod(e.date, e.reportMonth, reportMonthsInFilter, isDateInRange),
            )
            .forEach((e) => {
                const bid = normalizeUnitOrRoomId(e.bookingId);
                const resolvedRoomKey = resolveRecordRoomName(e.objectId, e.roomName ?? null, e.bookingId);
                const lm = ledgerMonthFromRecord(e.date, e.reportMonth);
                const parentTransaction = resolveAccountancyParentTransactionRef(
                    e,
                    transactionById,
                    expenseTypeLabel,
                    incomeTypeLabel,
                    categoryNameById,
                );
                rows.push({
                    id: `exp-${e._id ?? ''}`,
                    type: 'expense',
                    entityId: e._id ?? '',
                    status: e.status,
                    date: e.date,
                    categoryId: e.categoryId ?? '',
                    category: resolveCategoryName(e, categoryNameById),
                    comment: e.comment ?? '',
                    quantity: e.quantity ?? 1,
                    amount: -getExpenseSum(e),
                    reportMonth: e.reportMonth ?? '',
                    source: e.source,
                    recipient: e.recipient,
                    autoCreated: !!(e as Expense & { autoCreated?: unknown }).autoCreated,
                    autoCreatedBookingLabel: resolveAutoCreatedBookingLabel(e, bookingsForAutoLabels, objects),
                    accountantName: e.accountantName,
                    createdAt: e.createdAt,
                    updatedAt: e.updatedAt,
                    updatedByName: e.updatedByName,
                    includeInSynthetic: storedIncludeInSynthetic(e),
                    commissionPercent: e.commissionPercent ?? 30,
                    reportAmount: e.reportAmount ?? null,
                    resolvedRoomKey,
                    periodLocked:
                        lm != null
                            ? isLedgerPeriodClosed(closedPeriodsCache, lm, e.objectId, e.roomName)
                            : false,
                    ...(parentTransaction ? { parentTransaction } : {}),
                    ...(bid != null ? { bookingId: bid } : {}),
                });
            });

        incomes
            .filter(
                (i) =>
                    recordObjectMatchesAccountancySelection(i.objectId, selectedObject, objects) &&
                    recordMatchesReportPeriod(i.date, i.reportMonth, reportMonthsInFilter, isDateInRange),
            )
            .forEach((i) => {
                const bidInc = normalizeUnitOrRoomId(i.bookingId);
                const resolvedRoomKey = resolveRecordRoomName(i.objectId, i.roomName ?? null, i.bookingId);
                const lm = ledgerMonthFromRecord(i.date, i.reportMonth);
                const parentTransaction = resolveAccountancyParentTransactionRef(
                    i,
                    transactionById,
                    expenseTypeLabel,
                    incomeTypeLabel,
                    categoryNameById,
                );
                rows.push({
                    id: `inc-${i._id ?? ''}`,
                    type: 'income',
                    entityId: i._id ?? '',
                    status: (i as any).status ?? 'draft',
                    date: i.date,
                    categoryId: i.categoryId ?? '',
                    category: resolveCategoryName(i, categoryNameById),
                    comment: i.comment ?? '',
                    quantity: i.quantity ?? 1,
                    amount: getIncomeSum(i),
                    reportMonth: i.reportMonth ?? '',
                    source: i.source,
                    recipient: i.recipient,
                    autoCreated: !!(i as Income & { autoCreated?: unknown }).autoCreated,
                    autoCreatedBookingLabel: resolveAutoCreatedBookingLabel(i, bookingsForAutoLabels, objects),
                    accountantName: i.accountantName,
                    createdAt: i.createdAt,
                    updatedAt: i.updatedAt,
                    updatedByName: i.updatedByName,
                    includeInSynthetic: storedIncludeInSynthetic(i),
                    commissionPercent: i.commissionPercent ?? 30,
                    reportAmount: i.reportAmount ?? null,
                    resolvedRoomKey,
                    periodLocked:
                        lm != null
                            ? isLedgerPeriodClosed(closedPeriodsCache, lm, i.objectId, i.roomName)
                            : false,
                    ...(parentTransaction ? { parentTransaction } : {}),
                    ...(bidInc != null ? { bookingId: bidInc } : {}),
                });
            });

        rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        return rows;
    }, [
        selectedObjectId,
        selectedObject,
        selectedObjectGroupMembers,
        expenses,
        incomes,
        bookingsById,
        bookingsForAutoLabels,
        isDateInRange,
        reportMonthsInFilter,
        objects,
        roomsForSelectedObject,
        t,
        categoryNameById,
        closedPeriodsCache,
    ]);

    const filteredOperations = useMemo(() => {
        if (selectedRoomId === 'all') return objectScopedOperationRows;
        return objectScopedOperationRows.filter((row) => row.resolvedRoomKey === selectedRoomId);
    }, [objectScopedOperationRows, selectedRoomId]);

    const subtransactionTotalsByParentId = useMemo(
        () => subtransactionTotalByParentId(filteredOperations),
        [filteredOperations],
    );

    const bookingsMergedForLabels = useMemo(() => {
        const byId = new Map<number, Booking>();
        for (const b of bookings) {
            const id = normalizeUnitOrRoomId(b.id);
            if (id != null) byId.set(id, b);
        }
        for (const b of monthBookingsForReportMonth) {
            const id = normalizeUnitOrRoomId(b.id);
            if (id != null) byId.set(id, b);
        }
        return Array.from(byId.values());
    }, [bookings, monthBookingsForReportMonth]);

    const bookingIdsForCommissionRates = useMemo(
        () =>
            Array.from(
                new Set(
                    bookingsMergedForLabels
                        .map((b) => normalizeUnitOrRoomId(b.id))
                        .filter((id): id is number => id != null),
                ),
            ),
        [bookingsMergedForLabels],
    );

    useEffect(() => {
        if (!hasAccess || bookingIdsForCommissionRates.length === 0) {
            setCommissionRatesByBookingId({});
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const rates = await getBookingManagementCommissionRates(
                    bookingIdsForCommissionRates,
                    commissionCalculationMonthKey || undefined,
                );
                if (cancelled) return;
                setCommissionRatesByBookingId(
                    Object.fromEntries(rates.map((rate) => [rate.bookingId, rate])),
                );
            } catch (e) {
                console.error('accountancy: commission rates load failed', e);
                if (!cancelled) setCommissionRatesByBookingId({});
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [hasAccess, bookingIdsForCommissionRates, commissionCalculationMonthKey]);

    const DEFAULT_COMMISSION_SCHEME_ID: CommissionSchemeId = 2;

    const bookingAutoCommissionByBookingId = useMemo(() => {
        const map = new Map<number, BookingCommissionResult>();
        if (!selectedObject || !commissionCalculationMonthKey) return map;
        const bookingPropertyId = selectedObject.propertyId ?? selectedObject.id;
        const inputs = prepareCommissionData(
            bookingsMergedForLabels,
            incomes,
            expenses,
            categoriesExpense,
            selectedObject.id,
            'all',
            commissionCalculationMonthKey,
            bookingPropertyId,
            roomsForSelectedObject,
            bookingTransactionIndex,
        );
        const getSchemeForBooking = (booking: Booking): CommissionSchemeId => {
            const room = roomsForSelectedObject.find((r) => r.id === booking.unitId);
            const scheme = room?.commissionSchemeId;
            return scheme != null && scheme >= 1 && scheme <= 4
                ? (scheme as CommissionSchemeId)
                : DEFAULT_COMMISSION_SCHEME_ID;
        };
        for (const input of inputs) {
            const frozen = commissionRatesByBookingId[input.booking.id];
            const percentOverride = frozen?.percent;
            const inputForCalc =
                frozen?.nights != null && frozen.nights > 0
                    ? { ...input, totalNights: frozen.nights }
                    : input;
            const r = calculateBookingManagementCommission(
                inputForCalc,
                getSchemeForBooking(input.booking),
                percentOverride,
            );
            map.set(input.booking.id, r);
        }
        return map;
    }, [
        selectedObject,
        commissionCalculationMonthKey,
        bookingsMergedForLabels,
        incomes,
        expenses,
        categoriesExpense,
        roomsForSelectedObject,
        commissionRatesByBookingId,
        bookingTransactionIndex,
    ]);

    const operationGroups = useMemo((): OperationListGroup[] => {
        const map = new Map<string, OperationRow[]>();
        for (const row of filteredOperations) {
            const bid = row.bookingId;
            const key = bid != null ? `b-${bid}` : 'none';
            if (!map.has(key)) map.set(key, []);
            map.get(key)!.push(row);
        }
        const noneRows = map.get('none') ?? [];
        map.delete('none');

        for (const [, gRows] of map) {
            sortRowsByAccountancyCategoryOrder(gRows, BOOKING_GROUP_CATEGORY_ORDER);
        }

        /**
         * Брони без проводок в текущем фильтре — пустая группа.
         * Только если выезд попадает в выбранный месяц отчёта (не по overlap заезда).
         */
        const emptyBookingReportMonth =
            (selectedMonth ?? '').trim() || commissionCalculationMonthKey;
        for (const booking of monthBookingsForReportMonth) {
            const id = normalizeUnitOrRoomId(booking.id);
            if (id == null) continue;
            const key = `b-${id}`;
            if (map.has(key)) continue;
            if (!bookingEmptyGroupBelongsToReportMonth(booking, emptyBookingReportMonth)) continue;
            map.set(key, []);
        }

        const bookingGroupSortTime = (key: string, gRows: OperationRow[]): number => {
            if (gRows.length) {
                return Math.max(...gRows.map((r) => new Date(r.date).getTime()));
            }
            const bid = Number(key.slice(2));
            const booking = bookingsMergedForLabels.find((x) => normalizeUnitOrRoomId(x.id) === bid);
            if (booking?.arrival) {
                const t = new Date(booking.arrival).getTime();
                return Number.isNaN(t) ? 0 : t;
            }
            return 0;
        };
        const bookingEntries = [...map.entries()]
            .filter(([, gRows]) => gRows.length === 0 || gRows.some((r) => !r.readOnlySynthetic))
            .sort((a, b) => bookingGroupSortTime(b[0], b[1]) - bookingGroupSortTime(a[0], a[1]));
        const bookingRoomMismatchForKey = (bookingKey: string): boolean => {
            if (selectedRoomId === 'all' || !bookingKey.startsWith('b-') || !selectedObject) return false;
            const bid = Number(bookingKey.slice(2));
            const b = bookingsMergedForLabels.find((x) => normalizeUnitOrRoomId(x.id) === bid);
            if (!b) return false;
            const bookingRoomLabel = resolveAccountancyBookingRoomLabel(
                b,
                selectedObjectGroupMembers,
            );
            if (bookingRoomLabel == null) return true;
            return bookingRoomLabel !== selectedRoomId;
        };

        const bookingGroups: OperationListGroup[] = bookingEntries.map(([key, rows]) => {
            const bid = Number(key.slice(2));
            const b = bookingsMergedForLabels.find((x) => normalizeUnitOrRoomId(x.id) === bid);
            const { label, bookingGroupLine } = buildBookingGroupLine(bid, bookingsMergedForLabels, objects);
            const bookingUnitRoomName =
                b != null
                    ? resolveAccountancyBookingRoomLabel(b, selectedObjectGroupMembers)
                    : null;

            let finalRows = rows;
            if (
                rows.length > 0 &&
                selectedObject &&
                commissionCalculationMonthKey &&
                bookingAutoCommissionByBookingId.has(bid)
            ) {
                const commissionDetail = bookingAutoCommissionByBookingId.get(bid)!;
                const [cy, cm] = commissionCalculationMonthKey.split('-').map(Number);
                const lastDay = new Date(cy, cm, 0);
                const synthetic: OperationRow = {
                    id: `auto-commission-${key}-${commissionCalculationMonthKey}`,
                    type: 'expense',
                    entityId: '',
                    readOnlySynthetic: true,
                    status: 'confirmed',
                    date: lastDay,
                    category: BOOKING_GROUP_MANAGEMENT_COMMISSION_AUTO_CATEGORY,
                    comment: '',
                    quantity: 1,
                    amount: -commissionDetail.commission,
                    reportMonth: commissionCalculationMonthKey,
                    bookingId: bid,
                    syntheticCommissionDetail: commissionDetail,
                    syntheticCommissionPercent: commissionDetail.commissionPercent,
                    syntheticCommissionPercentOverridden: commissionDetail.commissionPercentOverridden,
                };
                finalRows = [...rows, synthetic];
                sortRowsByAccountancyCategoryOrder(finalRows, BOOKING_GROUP_CATEGORY_ORDER);
            }

            return {
                key,
                label,
                ...(bookingGroupLine != null ? { bookingGroupLine } : {}),
                rows: finalRows,
                bookingRoomMismatch: bookingRoomMismatchForKey(key),
                bookingUnitRoomName,
            };
        });

        const bySub = new Map<string, OperationRow[]>();
        for (const sid of NO_BOOKING_SUBGROUP_ORDER) {
            bySub.set(sid, []);
        }
        for (const row of noneRows) {
            const sid = resolveNoBookingSubgroupForTransaction(
                row.categoryId,
                row.category,
                allCategories,
            );
            bySub.get(sid)!.push(row);
        }

        if (
            selectedObject &&
            selectedRoomRow &&
            commissionCalculationMonthKey &&
            selectedRoomId !== 'all'
        ) {
            const getSchemeForBookingId = (bookingId: number): CommissionSchemeId => {
                const booking = bookingsMergedForLabels.find(
                    (x) => normalizeUnitOrRoomId(x.id) === bookingId,
                );
                const room = booking
                    ? roomsForSelectedObject.find((r) => r.id === booking.unitId)
                    : undefined;
                const scheme = room?.commissionSchemeId;
                return scheme != null && scheme >= 1 && scheme <= 4
                    ? (scheme as CommissionSchemeId)
                    : DEFAULT_COMMISSION_SCHEME_ID;
            };

            const getPercentForBooking = (bookingId: number): ManagementCommissionPercent => {
                const fromAuto = bookingAutoCommissionByBookingId.get(bookingId);
                if (fromAuto?.commissionPercent != null) return fromAuto.commissionPercent;
                const override = commissionRatesByBookingId[bookingId]?.percent;
                if (override != null) return override;
                const booking = bookingsMergedForLabels.find(
                    (x) => normalizeUnitOrRoomId(x.id) === bookingId,
                );
                const nights = booking
                    ? getNightsCount(booking.arrival, booking.departure)
                    : 1;
                return getDefaultManagementCommissionPercent(getSchemeForBookingId(bookingId), nights);
            };

            const bookingExpenseRows = filteredOperations.filter(
                (row) =>
                    row.type === 'expense' &&
                    row.bookingId != null &&
                    !row.parentTransaction &&
                    row.includeInSynthetic !== false &&
                    !isManagementCommissionExpenseCategory(row.category, row.categoryId) &&
                    !row.readOnlySynthetic,
            );
            const noBookingHolyCowRows = noneRows.filter((row) => {
                if (row.type !== 'expense' || row.parentTransaction) return false;
                const sid = resolveNoBookingSubgroupForTransaction(
                    row.categoryId,
                    row.category,
                    allCategories,
                );
                if (sid !== 'common' && sid !== 'guest') return false;
                return row.includeInSynthetic !== false;
            });

            const parentExpenseIdsInHolyCowScope = new Set(
                [...bookingExpenseRows, ...noBookingHolyCowRows]
                    .map((row) => normalizeMongoIdString(row.entityId).trim())
                    .filter(Boolean),
            );
            const subtransactionTotals = buildParentSubtransactionTotals(
                expenses,
                incomes,
                (record) => {
                    if (!selectedObject) return false;
                    if (!recordObjectMatchesAccountancySelection(record.objectId, selectedObject, objects)) {
                        return false;
                    }
                    if (
                        !recordMatchesReportPeriod(
                            record.date,
                            record.reportMonth,
                            reportMonthsInFilter,
                            isDateInRange,
                        )
                    ) {
                        return false;
                    }
                    const parentId = normalizeMongoIdString(record.parentExpenseId).trim();
                    return parentId !== '' && parentExpenseIdsInHolyCowScope.has(parentId);
                },
                categoryNameById,
            );

            let bookingExpenseShare = 0;
            const bookingShareLineItems = bookingExpenseRows.map((row) => {
                const bid = row.bookingId!;
                const percent = getPercentForBooking(bid);
                const subTotal = commissionSubtransactionTotalForParent(row.entityId, subtransactionTotals);
                const agencySubTotal = holyCowExpenseShareSubtotalForParent(
                    row.entityId,
                    subtransactionTotals,
                );
                const share = holyCowShareFromLineTotal(
                    Math.abs(row.amount),
                    subTotal,
                    percent,
                    agencySubTotal,
                );
                bookingExpenseShare += share;
                return {
                    kind: 'expense' as const,
                    id: row.entityId || row.id,
                    date: row.date instanceof Date ? row.date.toISOString() : String(row.date),
                    category: `${row.category} · ${percent}%`,
                    amount: Math.abs(share),
                    comment: row.comment,
                };
            });

            let noBookingExpenseShare = 0;
            const noBookingShareLineItems = noBookingHolyCowRows.map((row) => {
                const percent = operationRowCommissionPercent(row);
                const subTotal = commissionSubtransactionTotalForParent(row.entityId, subtransactionTotals);
                const agencySubTotal = holyCowExpenseShareSubtotalForParent(
                    row.entityId,
                    subtransactionTotals,
                );
                const share = holyCowShareFromLineTotal(
                    Math.abs(row.amount),
                    subTotal,
                    percent,
                    agencySubTotal,
                );
                noBookingExpenseShare += share;
                return {
                    kind: row.type,
                    id: row.entityId || row.id,
                    date: row.date instanceof Date ? row.date.toISOString() : String(row.date),
                    category: `${row.category} · ${percent}%`,
                    amount: Math.abs(share),
                    comment: row.comment,
                };
            });
            const rawAmount = bookingExpenseShare + noBookingExpenseShare;
            const amount = Math.abs(rawAmount);
            const [cy, cm] = commissionCalculationMonthKey.split('-').map(Number);
            const lastDay = new Date(cy, cm, 0);
            const syntheticCommissionDetail: BookingCommissionResult = {
                bookingId: 0,
                bookingTitle: HOLY_COW_EXPENSE_SHARE_AUTO_CATEGORY,
                nights: 0,
                schemeId: DEFAULT_COMMISSION_SCHEME_ID,
                steps: [
                    {
                        description: 'Доля от расходов по броням (× процент каждой брони)',
                        value: bookingExpenseShare,
                        formula: 'Σ ((расход − подтранзакции) × % комиссии брони) по каждой транзакции',
                        lineItems: bookingShareLineItems,
                    },
                    {
                        description: 'Общие и гостевые расходы (× % комиссии)',
                        value: noBookingExpenseShare,
                        formula: 'Σ ((сумма − подтранзакции) × % из Select) по «Общие» и «Расходы гостя»',
                        lineItems: noBookingShareLineItems,
                    },
                    {
                        description: HOLY_COW_EXPENSE_SHARE_AUTO_CATEGORY,
                        value: amount,
                        formula: `|${bookingExpenseShare.toFixed(2)} + ${noBookingExpenseShare.toFixed(2)}| = ${amount.toFixed(2)}`,
                    },
                ],
                commission: amount,
                income: 0,
                totalExpenses: bookingExpenseShare + noBookingExpenseShare,
                otaCoAgentExpenses: 0,
                divisibleExpenses: 0,
                indivisibleExpenses: 0,
                commissionBaseIncome: 0,
                commissionPercentOverridden: false,
            };

            bySub.get('hc')!.push({
                id: `auto-hc-expense-share-${selectedObject.id}-${selectedRoomId}-${commissionCalculationMonthKey}`,
                type: 'expense',
                entityId: '',
                readOnlySynthetic: true,
                status: 'confirmed',
                date: lastDay,
                category: HOLY_COW_EXPENSE_SHARE_AUTO_CATEGORY,
                comment: '',
                quantity: 1,
                amount,
                reportMonth: commissionCalculationMonthKey,
                syntheticCommissionDetail,
            });
        }

        for (const sid of NO_BOOKING_SUBGROUP_ORDER) {
            sortRowsByAccountancyCategoryOrder(bySub.get(sid)!, getNoBookingSubgroupCategoryOrder(sid));
        }
        const noBookingGroups: OperationListGroup[] = NO_BOOKING_SUBGROUP_ORDER.map((sid) => ({
            key: `nobook-${sid}`,
            label: t(`accountancy.noBookingSubgroup.${sid}`),
            rows: bySub.get(sid)!,
        }));

        return [...bookingGroups, ...noBookingGroups];
    }, [
        filteredOperations,
        monthBookingsForReportMonth,
        bookingsMergedForLabels,
        selectedRoomId,
        selectedMonth,
        t,
        roomsForSelectedObject,
        selectedObject,
        selectedObjectGroupMembers,
        selectedRoomRow,
        commissionCalculationMonthKey,
        bookingAutoCommissionByBookingId,
        commissionRatesByBookingId,
        allCategories,
        expenses,
        incomes,
        objects,
        categoryNameById,
        reportMonthsInFilter,
        isDateInRange,
    ]);

    const selectableOperationRows = useMemo(
        () => operationGroups.flatMap((group) => group.rows.filter(isOperationRowBulkDeletable)),
        [operationGroups],
    );

    const selectedOperationCount = useMemo(
        () => selectableOperationRows.filter((row) => selectedOperationIds.has(row.id)).length,
        [selectableOperationRows, selectedOperationIds],
    );

    const allSelectableOperationsSelected =
        selectableOperationRows.length > 0 && selectedOperationCount === selectableOperationRows.length;
    const someSelectableOperationsSelected =
        selectedOperationCount > 0 && !allSelectableOperationsSelected;

    useEffect(() => {
        const validIds = new Set(selectableOperationRows.map((row) => row.id));
        setSelectedOperationIds((prev) => {
            let changed = false;
            const next = new Set<string>();
            for (const id of prev) {
                if (validIds.has(id)) next.add(id);
                else changed = true;
            }
            return changed ? next : prev;
        });
    }, [selectableOperationRows]);

    const visibleBookingIdsKey = useMemo(() => {
        const ids = operationGroups
            .filter((g) => g.key.startsWith('b-'))
            .map((g) => Number(g.key.slice(2)))
            .filter((id) => Number.isFinite(id) && id > 0);
        return ids.length > 0 ? ids.slice().sort((a, b) => a - b).join(',') : '';
    }, [operationGroups]);

    useEffect(() => {
        if (!visibleBookingIdsKey) {
            setProcessedAutoAccountingBookingIds((prev) =>
                prev.size === 0 ? prev : new Set(),
            );
            return;
        }

        const bookingIds = visibleBookingIdsKey
            .split(',')
            .map((s) => Number(s))
            .filter((id) => Number.isFinite(id) && id > 0);

        let cancelled = false;
        void (async () => {
            try {
                const processed = await getProcessedBookingIds(bookingIds);
                if (cancelled) return;
                setProcessedAutoAccountingBookingIds((prev) => {
                    const next = new Set(processed);
                    if (
                        prev.size === next.size &&
                        [...prev].every((id) => next.has(id))
                    ) {
                        return prev;
                    }
                    return next;
                });
            } catch (error) {
                console.error('accountancy: processed auto-accounting bookings load failed', error);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [visibleBookingIdsKey]);

    const handleRunAutoTransactionsForBooking = useCallback(
        async (bookingId: number) => {
            if (autoAccountingRunningBookingId != null) return;
            setAutoAccountingRunningBookingId(bookingId);
            try {
                const res = await runAutoAccountingForBookings([bookingId]);
                setProcessedAutoAccountingBookingIds((prev) => new Set([...prev, bookingId]));
                setTransactionsRefreshKey((k) => k + 1);
                if (res.success) {
                    const created = res.created;
                    const message =
                        created != null
                            ? t('accountancy.autoAccounting.createdCount')
                                  .replace('{{expenses}}', String(created.expenses))
                                  .replace('{{incomes}}', String(created.incomes))
                            : res.message || t('common.success');
                    setSnackbar({
                        open: true,
                        message,
                        severity: 'success',
                    });
                } else {
                    setSnackbar({
                        open: true,
                        message: res.message || t('common.serverError'),
                        severity: res.created ? 'warning' : 'error',
                    });
                }
            } catch (error) {
                console.error('accountancy: run auto-transactions failed', error);
                setSnackbar({
                    open: true,
                    message: getApiErrorMessage(error, t('common.serverError')),
                    severity: 'error',
                });
            } finally {
                setAutoAccountingRunningBookingId(null);
            }
        },
        [autoAccountingRunningBookingId, setSnackbar, t],
    );

    const toggleOperationGroupCollapsed = (groupKey: string) => {
        setCollapsedOperationGroups((prev) => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            return next;
        });
    };

    const patchPendingDraft = useCallback((rowId: string, patch: Partial<PendingOperationDraft>) => {
        const clientId = pendingClientIdFromRowId(rowId);
        if (!clientId) return;
        setPendingDrafts((prev) =>
            prev.map((d) => (d.clientId === clientId ? { ...d, ...patch } : d)),
        );
    }, []);

    const pendingDraftRows = useMemo(
        () => pendingDrafts.map(pendingDraftToOperationRow),
        [pendingDrafts],
    );

    const defaultReportMonthForPending = useMemo(() => {
        if (commissionCalculationMonthKey) return commissionCalculationMonthKey;
        const m = (selectedMonth ?? '').trim();
        if (/^\d{4}-\d{2}$/.test(m)) return m;
        return reportMonthOptions[0]?.value ?? '';
    }, [commissionCalculationMonthKey, selectedMonth, reportMonthOptions]);

    const isSelectedMonthClosed = useMemo(() => {
        const m = (selectedMonth ?? '').trim();
        if (m === '' || !selectedObject) return false;
        if (selectedRoomId !== 'all') {
            return isLedgerPeriodClosed(closedPeriodsCache, m, selectedObject.id, selectedRoomId);
        }
        return roomsForSelectedObject.some((room) =>
            isLedgerPeriodClosed(
                closedPeriodsCache,
                m,
                selectedObject.id,
                stableAccountancyRoomLabel(room),
            ),
        );
    }, [selectedMonth, closedPeriodsCache, selectedObject, selectedRoomId, roomsForSelectedObject]);

    const isOperationRowPeriodLocked = useCallback(
        (row: OperationRow) => row.periodLocked === true,
        [],
    );

    const quickAddCategoryContext = useMemo(
        () =>
            buildAccountancyQuickAddCategoryContext({
                selectedObject: selectedObject ?? null,
                selectedRoomId,
                selectedRoom: selectedRoomRow,
                objects,
                objectGroupMembers: selectedObjectGroupMembers,
            }),
        [selectedObject, selectedRoomId, selectedRoomRow, objects, selectedObjectGroupMembers],
    );

    useEffect(() => {
        if (!selectedObject) return;
        setPendingDrafts((prev) => {
            let changed = false;
            const next = prev.map((draft) => {
                if (!draft.categoryId.trim()) return draft;
                const cats = draft.type === 'expense' ? categoriesExpense : categoriesIncome;
                const cat = findCategoryById(cats, draft.categoryId);
                if (!cat) return draft;
                const defaults = resolveCategoryTransactionDefaults(cat, quickAddCategoryContext);
                const patched = {
                    ...draft,
                    source: defaults.source,
                    recipient: defaults.recipient,
                    ...(defaults.pricePerUnit != null ? { unitAmount: defaults.pricePerUnit } : {}),
                };
                if (
                    patched.source !== draft.source ||
                    patched.recipient !== draft.recipient ||
                    (defaults.pricePerUnit != null && patched.unitAmount !== draft.unitAmount)
                ) {
                    changed = true;
                }
                return patched;
            });
            return changed ? next : prev;
        });
    }, [quickAddCategoryContext, selectedObject, categoriesExpense, categoriesIncome]);

    const handleAddPendingDraft = useCallback(
        (type: 'expense' | 'income') => {
            if (!selectedObject || isSelectedMonthClosed) return;
            const draft: PendingOperationDraft = {
                clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                type,
                status: 'draft',
                date: new Date(),
                category: '',
                categoryId: '',
                comment: '',
                quantity: 1,
                unitAmount: 0,
                reportMonth: defaultReportMonthForPending,
            };
            setPendingDrafts((prev) => [...prev, draft]);
        },
        [selectedObject, defaultReportMonthForPending, isSelectedMonthClosed],
    );

    const handlePendingDraftCancel = useCallback((row: OperationRow) => {
        if (!row.isPendingDraft) return;
        const clientId = pendingClientIdFromRowId(row.id);
        if (!clientId) return;
        setPendingDrafts((prev) => prev.filter((d) => d.clientId !== clientId));
        setCommentDraftByRowId((prev) => {
            const next = { ...prev };
            delete next[row.id];
            return next;
        });
        setAmountEditingId((current) => {
            if (current === row.id) {
                setAmountDraft('');
                return null;
            }
            return current;
        });
    }, []);

    const handlePendingDraftSave = async (row: OperationRow) => {
        if (!row.isPendingDraft || !selectedObject) return;
        const clientId = pendingClientIdFromRowId(row.id);
        if (!clientId) return;
        const draft = pendingDrafts.find((d) => d.clientId === clientId);
        if (!draft) return;

        if (!draft.categoryId.trim()) {
            setSnackbar({
                open: true,
                message: t('accountancy.formErrors'),
                severity: 'error',
            });
            return;
        }
        const total = draft.unitAmount * draft.quantity;
        if (!(total > 0)) {
            setSnackbar({
                open: true,
                message: t('accountancy.amountMustBeGreaterThanZero'),
                severity: 'warning',
            });
            return;
        }

        const roomName = selectedRoomId === 'all' ? undefined : selectedRoomId;
        const roomContext = quickAddCategoryContext;
        setPendingDraftSavingId(row.id);
        try {
            if (draft.type === 'expense') {
                const payload: Expense = {
                    objectId: selectedObject.id,
                    roomName,
                    categoryId: draft.categoryId.trim(),
                    category: draft.category.trim(),
                    amount: draft.unitAmount,
                    quantity: draft.quantity,
                    date: draft.date,
                    comment: draft.comment || '',
                    status: draft.status,
                    reportMonth: draft.reportMonth || undefined,
                    source: resolveCategorySourceRecipientValue(draft.source, roomContext),
                    recipient: resolveCategorySourceRecipientValue(draft.recipient, roomContext),
                    attachments: [],
                    accountantId: '',
                    includeInSynthetic: false,
                    commissionPercent: 30,
                };
                const res = await addExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseAdded'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success && res.id) {
                    setExpenses((prev) => [...prev, { ...payload, _id: res.id }]);
                    setPendingDrafts((prev) => prev.filter((d) => d.clientId !== clientId));
                }
            } else {
                const payload: Income = {
                    objectId: selectedObject.id,
                    roomName,
                    categoryId: draft.categoryId.trim(),
                    category: draft.category.trim(),
                    amount: draft.unitAmount,
                    quantity: draft.quantity,
                    date: draft.date,
                    comment: draft.comment || undefined,
                    status: draft.status,
                    reportMonth: draft.reportMonth || undefined,
                    source: resolveCategorySourceRecipientValue(draft.source, roomContext),
                    recipient: resolveCategorySourceRecipientValue(draft.recipient, roomContext),
                    attachments: [],
                    accountantId: '',
                    includeInSynthetic: false,
                    commissionPercent: 30,
                };
                const res = await addIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeAdded'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success && res.id) {
                    setIncomes((prev) => [...prev, { ...payload, _id: res.id }]);
                    setPendingDrafts((prev) => prev.filter((d) => d.clientId !== clientId));
                }
            }
        } catch (error) {
            console.error('Error saving pending operation:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setPendingDraftSavingId(null);
        }
    };

    const handleRoomBalanceSettle = useCallback(
        async (roomKey: string, balance: number) => {
            if (!selectedObject || isAccountancyBalanceZeroish(balance) || !defaultReportMonthForPending) return;
            if (isSelectedMonthClosed) return;
            if (
                isLedgerPeriodClosed(
                    closedPeriodsCache,
                    defaultReportMonthForPending,
                    selectedObject.id,
                    roomKey,
                )
            ) {
                return;
            }

            const roundedBalance = roundAccountancyAmount(balance);
            const absAmount = Math.abs(roundedBalance);
            const isAccrue = isAccountancyBalancePositive(balance);
            const type = isAccrue ? 'expense' : 'income';
            const categoryId = isAccrue
                ? OWNER_ACCRUED_TO_OWNER_CATEGORY_ID
                : OWNER_DEBITED_FROM_ACCOUNT_CATEGORY_ID;
            const categoryName = isAccrue
                ? OWNER_ACCRUED_TO_OWNER_CATEGORY_NAME
                : OWNER_DEBITED_FROM_ACCOUNT_CATEGORY_NAME;
            const cats = isAccrue ? categoriesExpense : categoriesIncome;
            const cat = findCategoryById(cats, categoryId);
            const defaults = resolveCategoryTransactionDefaults(cat, quickAddCategoryContext);
            const roomContext = quickAddCategoryContext;

            setRoomBalanceSettlingKey(roomKey);
            try {
                const payloadBase = {
                    objectId: selectedObject.id,
                    roomName: roomKey,
                    categoryId,
                    category: categoryName,
                    amount: absAmount,
                    quantity: 1,
                    date: lastCalendarDayOfReportMonth(defaultReportMonthForPending),
                    comment: '',
                    status: 'confirmed' as const,
                    reportMonth: defaultReportMonthForPending,
                    source: resolveCategorySourceRecipientValue(defaults.source, roomContext),
                    recipient: resolveCategorySourceRecipientValue(defaults.recipient, roomContext),
                    attachments: [],
                    accountantId: '',
                    commissionPercent: 30 as const,
                };

                if (type === 'expense') {
                    const res = await addExpense(payloadBase);
                    setSnackbar({
                        open: true,
                        message: res.message || t('accountancy.expenseAdded'),
                        severity: res.success ? 'success' : 'error',
                    });
                    if (res.success && res.id) {
                        setExpenses((prev) => [...prev, { ...payloadBase, _id: res.id }]);
                    }
                } else {
                    const res = await addIncome(payloadBase);
                    setSnackbar({
                        open: true,
                        message: res.message || t('accountancy.incomeAdded'),
                        severity: res.success ? 'success' : 'error',
                    });
                    if (res.success && res.id) {
                        setIncomes((prev) => [...prev, { ...payloadBase, _id: res.id }]);
                    }
                }
            } catch (error) {
                console.error('Error settling room balance:', error);
                setSnackbar({
                    open: true,
                    message: resolveApiErrorMessage(error, t('common.serverError')),
                    severity: 'error',
                });
            } finally {
                setRoomBalanceSettlingKey(null);
            }
        },
        [
            selectedObject,
            defaultReportMonthForPending,
            isSelectedMonthClosed,
            closedPeriodsCache,
            categoriesExpense,
            categoriesIncome,
            quickAddCategoryContext,
            setSnackbar,
            t,
        ],
    );

    const handleSyntheticFill = useCallback(
        async (syntheticRow: OperationRow, targetRow: OperationRow) => {
            if (!syntheticRow.readOnlySynthetic || !targetRow.entityId || targetRow.isPendingDraft) return;
            if (isOperationRowPeriodLocked(targetRow)) return;

            const newUnitAmount = resolveSyntheticCalculatedUnitAmount(syntheticRow);
            if (!(newUnitAmount > 0)) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.amountMustBeGreaterThanZero'),
                    severity: 'warning',
                });
                return;
            }

            setSyntheticFillUpdatingId(syntheticRow.id);
            try {
                if (targetRow.type === 'expense') {
                    const expense = expenses.find((e) => e._id === targetRow.entityId);
                    if (!expense) return;
                    const payload: Expense = {
                        ...expense,
                        date: expense.date
                            ? typeof expense.date === 'string'
                                ? new Date(expense.date)
                                : expense.date
                            : new Date(),
                        amount: newUnitAmount,
                    };
                    const res = await updateExpense(payload);
                    setSnackbar({
                        open: true,
                        message: res.message || t('accountancy.syntheticFillApplied'),
                        severity: res.success ? 'success' : 'error',
                    });
                    if (res.success) {
                        setExpenses((prev) =>
                            prev.map((e) =>
                                e._id === targetRow.entityId ? { ...e, amount: newUnitAmount } : e,
                            ),
                        );
                    }
                } else {
                    const income = incomes.find((i) => i._id === targetRow.entityId);
                    if (!income) return;
                    const payload: Income = {
                        ...income,
                        date: income.date
                            ? typeof income.date === 'string'
                                ? new Date(income.date)
                                : income.date
                            : new Date(),
                        amount: newUnitAmount,
                    };
                    const res = await updateIncome(payload);
                    setSnackbar({
                        open: true,
                        message: res.message || t('accountancy.syntheticFillApplied'),
                        severity: res.success ? 'success' : 'error',
                    });
                    if (res.success) {
                        setIncomes((prev) =>
                            prev.map((i) =>
                                i._id === targetRow.entityId ? { ...i, amount: newUnitAmount } : i,
                            ),
                        );
                    }
                }
            } catch (error) {
                console.error('Error applying synthetic fill:', error);
                setSnackbar({
                    open: true,
                    message: resolveApiErrorMessage(error, t('common.serverError')),
                    severity: 'error',
                });
            } finally {
                setSyntheticFillUpdatingId(null);
            }
        },
        [expenses, incomes, isOperationRowPeriodLocked, setSnackbar, t],
    );

    const handleStatusToggle = async (row: OperationRow) => {
        if (row.readOnlySynthetic) return;
        if (row.isPendingDraft) {
            patchPendingDraft(row.id, {
                status: row.status === 'confirmed' ? 'draft' : 'confirmed',
            });
            return;
        }
        if (!row.entityId) return;
        const newStatus = row.status === 'confirmed' ? 'draft' : 'confirmed';
        setStatusUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    status: newStatus,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, status: newStatus } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    status: newStatus,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, status: newStatus } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating status:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setStatusUpdatingId(null);
        }
    };

    const handleReportMonthChange = async (row: OperationRow, newValue: string) => {
        if (row.readOnlySynthetic) return;
        if (row.isPendingDraft) {
            patchPendingDraft(row.id, { reportMonth: newValue });
            return;
        }
        if (!row.entityId) return;
        setReportMonthUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    reportMonth: newValue || undefined,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, reportMonth: newValue || undefined } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    reportMonth: newValue || undefined,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, reportMonth: newValue || undefined } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating report month:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setReportMonthUpdatingId(null);
        }
    };

    const sourcePeriodLabel = useMemo(() => {
        const m = (selectedMonth ?? '').trim();
        if (/^\d{4}-\d{2}$/.test(m)) {
            return reportMonthOptions.find((o) => o.value === m)?.label ?? m;
        }
        if (reportMonthsInFilter != null && reportMonthsInFilter.size > 0) {
            return [...reportMonthsInFilter]
                .sort()
                .map((v) => reportMonthOptions.find((o) => o.value === v)?.label ?? v)
                .join(', ');
        }
        return '—';
    }, [selectedMonth, reportMonthsInFilter, reportMonthOptions]);

    const bookingGroupObjectRoomOptions = useMemo(
        () =>
            objects
                .map((obj) => ({
                    objectId: obj.id,
                    objectName: obj.propertyName ?? obj.name,
                    rooms: (obj.roomTypes ?? []).map((room) => ({
                        roomName: stableAccountancyRoomLabel(room),
                    })),
                }))
                .filter((o) => o.rooms.length > 0)
                .sort((a, b) =>
                    a.objectName.localeCompare(b.objectName, language === 'en' ? 'en' : 'ru'),
                ),
        [objects, language],
    );

    const resolveOperationRowLedgerContext = useCallback(
        (row: OperationRow) => {
            if (row.type === 'expense') {
                const record = expenses.find((e) => normalizeMongoIdString(e._id) === row.entityId);
                return { objectId: record?.objectId, roomName: record?.roomName };
            }
            const record = incomes.find((i) => normalizeMongoIdString(i._id) === row.entityId);
            return { objectId: record?.objectId, roomName: record?.roomName };
        },
        [expenses, incomes],
    );

    const isTargetMonthDisabledForBookingMove = useCallback(
        (targetMonth: string) => {
            if (!bookingGroupMenu) return true;
            const movable = bookingGroupMenu.rows.filter(
                (r) => !r.readOnlySynthetic && !r.isPendingDraft && !!r.entityId,
            );
            if (movable.length === 0) return true;
            return movable.every((row) => {
                const { objectId, roomName } = resolveOperationRowLedgerContext(row);
                return isLedgerPeriodClosed(closedPeriodsCache, targetMonth, objectId, roomName);
            });
        },
        [bookingGroupMenu, closedPeriodsCache, resolveOperationRowLedgerContext],
    );

    const isRoomMoveTargetDisabled = useCallback(
        (target: BookingGroupMoveRoomTarget) => {
            if (!bookingGroupMenu) return true;
            const movable = bookingGroupMenu.rows.filter(
                (r) => !r.readOnlySynthetic && !r.isPendingDraft && !!r.entityId,
            );
            const unlocked = movable.filter((row) => !isOperationRowPeriodLocked(row));
            if (unlocked.length === 0) return true;

            const needsMove = unlocked.filter((row) => {
                const { objectId, roomName } = resolveOperationRowLedgerContext(row);
                return !(
                    objectId === target.objectId &&
                    (roomName ?? '').trim() === target.roomName
                );
            });
            if (needsMove.length === 0) return true;

            return needsMove.every((row) => {
                const reportMonth = (row.reportMonth ?? '').trim();
                if (!/^\d{4}-\d{2}$/.test(reportMonth)) return false;
                return isLedgerPeriodClosed(
                    closedPeriodsCache,
                    reportMonth,
                    target.objectId,
                    target.roomName,
                );
            });
        },
        [
            bookingGroupMenu,
            closedPeriodsCache,
            isOperationRowPeriodLocked,
            resolveOperationRowLedgerContext,
        ],
    );

    const handleMoveBookingTransactions = useCallback(
        async (rows: OperationRow[], targetMonth: string) => {
            let ok = 0;
            let fail = 0;
            for (const row of rows) {
                if (isOperationRowPeriodLocked(row)) {
                    fail++;
                    continue;
                }
                const { objectId, roomName } = resolveOperationRowLedgerContext(row);
                if (isLedgerPeriodClosed(closedPeriodsCache, targetMonth, objectId, roomName)) {
                    fail++;
                    continue;
                }
                if (!row.entityId) {
                    fail++;
                    continue;
                }
                try {
                    if (row.type === 'expense') {
                        const expense = expenses.find((e) => e._id === row.entityId);
                        if (!expense) {
                            fail++;
                            continue;
                        }
                        const payload: Expense = {
                            ...expense,
                            date: expense.date
                                ? typeof expense.date === 'string'
                                    ? new Date(expense.date)
                                    : expense.date
                                : new Date(),
                            reportMonth: targetMonth || undefined,
                        };
                        const res = await updateExpense(payload);
                        if (res.success) {
                            setExpenses((prev) =>
                                prev.map((e) =>
                                    e._id === row.entityId
                                        ? { ...e, reportMonth: targetMonth || undefined }
                                        : e,
                                ),
                            );
                            ok++;
                        } else {
                            fail++;
                        }
                    } else {
                        const income = incomes.find((i) => i._id === row.entityId);
                        if (!income) {
                            fail++;
                            continue;
                        }
                        const payload: Income = {
                            ...income,
                            date: income.date
                                ? typeof income.date === 'string'
                                    ? new Date(income.date)
                                    : income.date
                                : new Date(),
                            reportMonth: targetMonth || undefined,
                        };
                        const res = await updateIncome(payload);
                        if (res.success) {
                            setIncomes((prev) =>
                                prev.map((i) =>
                                    i._id === row.entityId
                                        ? { ...i, reportMonth: targetMonth || undefined }
                                        : i,
                                ),
                            );
                            ok++;
                        } else {
                            fail++;
                        }
                    }
                } catch (error) {
                    console.error('Error moving booking transactions:', error);
                    fail++;
                }
            }
            if (ok === 0 && fail === 0) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.moveBookingTransactionsNothing'),
                    severity: 'info',
                });
            } else if (fail === 0) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.moveBookingTransactionsSuccess').replace(
                        '{{count}}',
                        String(ok),
                    ),
                    severity: 'success',
                });
            } else {
                setSnackbar({
                    open: true,
                    message: t('accountancy.moveBookingTransactionsPartial')
                        .replace('{{ok}}', String(ok))
                        .replace('{{fail}}', String(fail)),
                    severity: ok > 0 ? 'warning' : 'error',
                });
            }
        },
        [
            expenses,
            incomes,
            closedPeriodsCache,
            isOperationRowPeriodLocked,
            resolveOperationRowLedgerContext,
            setSnackbar,
            t,
        ],
    );

    const getRowsToMoveToRoom = useCallback(
        (rows: OperationRow[], target: BookingGroupMoveRoomTarget) =>
            rows
                .filter(
                    (r) => !r.readOnlySynthetic && !r.isPendingDraft && !!r.entityId,
                )
                .filter((row) => !isOperationRowPeriodLocked(row))
                .filter((row) => {
                    const { objectId, roomName } = resolveOperationRowLedgerContext(row);
                    return !(
                        objectId === target.objectId &&
                        (roomName ?? '').trim() === target.roomName
                    );
                })
                .filter((row) => {
                    const reportMonth = (row.reportMonth ?? '').trim();
                    if (!/^\d{4}-\d{2}$/.test(reportMonth)) return true;
                    return !isLedgerPeriodClosed(
                        closedPeriodsCache,
                        reportMonth,
                        target.objectId,
                        target.roomName,
                    );
                }),
        [
            closedPeriodsCache,
            isOperationRowPeriodLocked,
            resolveOperationRowLedgerContext,
        ],
    );

    const handleMoveBookingTransactionsToRoom = useCallback(
        async (rows: OperationRow[], target: BookingGroupMoveRoomTarget) => {
            let ok = 0;
            let fail = 0;
            for (const row of rows) {
                if (isOperationRowPeriodLocked(row)) {
                    fail++;
                    continue;
                }
                const { objectId, roomName } = resolveOperationRowLedgerContext(row);
                if (
                    objectId === target.objectId &&
                    (roomName ?? '').trim() === target.roomName
                ) {
                    continue;
                }
                const reportMonth = (row.reportMonth ?? '').trim();
                if (
                    /^\d{4}-\d{2}$/.test(reportMonth) &&
                    isLedgerPeriodClosed(
                        closedPeriodsCache,
                        reportMonth,
                        target.objectId,
                        target.roomName,
                    )
                ) {
                    fail++;
                    continue;
                }
                if (!row.entityId) {
                    fail++;
                    continue;
                }
                try {
                    if (row.type === 'expense') {
                        const expense = expenses.find((e) => e._id === row.entityId);
                        if (!expense) {
                            fail++;
                            continue;
                        }
                        const payload: Expense = {
                            ...expense,
                            objectId: target.objectId,
                            roomName: target.roomName,
                            date: expense.date
                                ? typeof expense.date === 'string'
                                    ? new Date(expense.date)
                                    : expense.date
                                : new Date(),
                        };
                        const res = await updateExpense(payload);
                        if (res.success) {
                            setExpenses((prev) =>
                                prev.map((e) =>
                                    e._id === row.entityId
                                        ? {
                                              ...e,
                                              objectId: target.objectId,
                                              roomName: target.roomName,
                                          }
                                        : e,
                                ),
                            );
                            ok++;
                        } else {
                            fail++;
                        }
                    } else {
                        const income = incomes.find((i) => i._id === row.entityId);
                        if (!income) {
                            fail++;
                            continue;
                        }
                        const payload: Income = {
                            ...income,
                            objectId: target.objectId,
                            roomName: target.roomName,
                            date: income.date
                                ? typeof income.date === 'string'
                                    ? new Date(income.date)
                                    : income.date
                                : new Date(),
                        };
                        const res = await updateIncome(payload);
                        if (res.success) {
                            setIncomes((prev) =>
                                prev.map((i) =>
                                    i._id === row.entityId
                                        ? {
                                              ...i,
                                              objectId: target.objectId,
                                              roomName: target.roomName,
                                          }
                                        : i,
                                ),
                            );
                            ok++;
                        } else {
                            fail++;
                        }
                    }
                } catch (error) {
                    console.error('Error moving booking transactions to room:', error);
                    fail++;
                }
            }
            if (ok === 0 && fail === 0) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.moveBookingTransactionsNothing'),
                    severity: 'info',
                });
            } else if (fail === 0) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.moveBookingTransactionsSuccess').replace(
                        '{{count}}',
                        String(ok),
                    ),
                    severity: 'success',
                });
            } else {
                setSnackbar({
                    open: true,
                    message: t('accountancy.moveBookingTransactionsPartial')
                        .replace('{{ok}}', String(ok))
                        .replace('{{fail}}', String(fail)),
                    severity: ok > 0 ? 'warning' : 'error',
                });
            }
        },
        [
            expenses,
            incomes,
            closedPeriodsCache,
            isOperationRowPeriodLocked,
            resolveOperationRowLedgerContext,
            setSnackbar,
            t,
        ],
    );

    const handleConfirmAllGroupTransactions = useCallback(
        async (rows: OperationRow[]) => {
            const toConfirm = rows.filter(
                (r) =>
                    !r.readOnlySynthetic &&
                    (r.isPendingDraft || !!r.entityId) &&
                    r.status !== 'confirmed' &&
                    !isOperationRowPeriodLocked(r),
            );
            let ok = 0;
            let fail = 0;
            for (const row of toConfirm) {
                try {
                    if (row.isPendingDraft) {
                        patchPendingDraft(row.id, { status: 'confirmed' });
                        ok++;
                        continue;
                    }
                    if (!row.entityId) {
                        fail++;
                        continue;
                    }
                    if (row.type === 'expense') {
                        const expense = expenses.find((e) => e._id === row.entityId);
                        if (!expense) {
                            fail++;
                            continue;
                        }
                        const payload: Expense = {
                            ...expense,
                            status: 'confirmed',
                            date: expense.date
                                ? typeof expense.date === 'string'
                                    ? new Date(expense.date)
                                    : expense.date
                                : new Date(),
                        };
                        const res = await updateExpense(payload);
                        if (res.success) {
                            setExpenses((prev) =>
                                prev.map((e) =>
                                    e._id === row.entityId ? { ...e, status: 'confirmed' } : e,
                                ),
                            );
                            ok++;
                        } else {
                            fail++;
                        }
                    } else {
                        const income = incomes.find((i) => i._id === row.entityId);
                        if (!income) {
                            fail++;
                            continue;
                        }
                        const payload: Income = {
                            ...income,
                            status: 'confirmed',
                            date: income.date
                                ? typeof income.date === 'string'
                                    ? new Date(income.date)
                                    : income.date
                                : new Date(),
                        };
                        const res = await updateIncome(payload);
                        if (res.success) {
                            setIncomes((prev) =>
                                prev.map((i) =>
                                    i._id === row.entityId ? { ...i, status: 'confirmed' } : i,
                                ),
                            );
                            ok++;
                        } else {
                            fail++;
                        }
                    }
                } catch (error) {
                    console.error('Error confirming group transaction:', error);
                    fail++;
                }
            }
            if (ok === 0 && fail === 0) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.confirmAllGroupTransactionsNothing'),
                    severity: 'info',
                });
            } else if (fail === 0) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.confirmAllGroupTransactionsSuccess').replace(
                        '{{count}}',
                        String(ok),
                    ),
                    severity: 'success',
                });
            } else {
                setSnackbar({
                    open: true,
                    message: t('accountancy.confirmAllGroupTransactionsPartial')
                        .replace('{{ok}}', String(ok))
                        .replace('{{fail}}', String(fail)),
                    severity: ok > 0 ? 'warning' : 'error',
                });
            }
        },
        [
            expenses,
            incomes,
            isOperationRowPeriodLocked,
            patchPendingDraft,
            setSnackbar,
            t,
        ],
    );

    const handleQuantityChange = async (row: OperationRow, newQuantity: number) => {
        if (row.readOnlySynthetic) return;
        if (row.isPendingDraft) {
            if (newQuantity < 1) return;
            patchPendingDraft(row.id, { quantity: newQuantity });
            return;
        }
        if (!row.entityId || newQuantity < 1) return;
        setQuantityUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    quantity: newQuantity,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, quantity: newQuantity } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    quantity: newQuantity,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, quantity: newQuantity } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating quantity:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setQuantityUpdatingId(null);
        }
    };

    const handleCategoryChange = async (row: OperationRow, newCategoryId: string) => {
        if (row.readOnlySynthetic) return;
        if (row.isPendingDraft) {
            const cats = row.type === 'expense' ? categoriesExpense : categoriesIncome;
            const resolved = resolveCategoryFieldsFromId(newCategoryId, cats, row.type);
            const cat = findCategoryById(cats, newCategoryId);
            const defaults = resolveCategoryTransactionDefaults(cat, quickAddCategoryContext);
            patchPendingDraft(row.id, {
                categoryId: newCategoryId,
                category: resolved?.category ?? '',
                source: defaults.source,
                recipient: defaults.recipient,
                ...(defaults.pricePerUnit != null ? { unitAmount: defaults.pricePerUnit } : {}),
            });
            return;
        }
        if (!row.entityId) return;
        if (!newCategoryId.trim()) {
            setSnackbar({
                open: true,
                message: t('accountancy.formErrors'),
                severity: 'error',
            });
            return;
        }
        if (newCategoryId === row.categoryId) return;
        const cats = row.type === 'expense' ? categoriesExpense : categoriesIncome;
        const resolved = resolveCategoryFieldsFromId(newCategoryId, cats, row.type);
        if (!resolved) {
            setSnackbar({
                open: true,
                message: t('accountancy.categoryNotFound'),
                severity: 'error',
            });
            return;
        }
        setInlinePatchUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    categoryId: resolved.categoryId,
                    category: resolved.category,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) =>
                            e._id === row.entityId
                                ? { ...e, categoryId: resolved.categoryId, category: resolved.category }
                                : e,
                        ),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    categoryId: resolved.categoryId,
                    category: resolved.category,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) =>
                            i._id === row.entityId
                                ? { ...i, categoryId: resolved.categoryId, category: resolved.category }
                                : i,
                        ),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating category:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setInlinePatchUpdatingId(null);
        }
    };

    const handleCommentCommit = async (row: OperationRow, draft: string) => {
        if (row.readOnlySynthetic) return;
        if (row.isPendingDraft) {
            patchPendingDraft(row.id, { comment: draft });
            return;
        }
        if (!row.entityId) return;
        const next = draft;
        const prev = row.comment ?? '';
        if (next === prev) return;
        setInlinePatchUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    comment: next || undefined,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, comment: next || undefined } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    comment: next || undefined,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, comment: next || undefined } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating comment:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setInlinePatchUpdatingId(null);
        }
    };

    const handleSourceChange = async (row: OperationRow, value: SourceRecipientOptionValue | '') => {
        if (row.readOnlySynthetic) return;
        if (row.isPendingDraft) {
            patchPendingDraft(row.id, { source: value || undefined });
            return;
        }
        if (!row.entityId) return;
        const next = value || undefined;
        const prev = row.source || undefined;
        if (next === prev) return;
        setInlinePatchUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    source: next,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, source: next } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    source: next,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, source: next } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating source:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setInlinePatchUpdatingId(null);
        }
    };

    const handleRecipientChange = async (row: OperationRow, value: SourceRecipientOptionValue | '') => {
        if (row.readOnlySynthetic) return;
        if (row.isPendingDraft) {
            patchPendingDraft(row.id, { recipient: value || undefined });
            return;
        }
        if (!row.entityId) return;
        const next = value || undefined;
        const prev = row.recipient || undefined;
        if (next === prev) return;
        setInlinePatchUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    recipient: next,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, recipient: next } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    recipient: next,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, recipient: next } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating recipient:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setInlinePatchUpdatingId(null);
        }
    };

    const handleOperationAmountCommit = async (row: OperationRow, draft: string) => {
        if (row.readOnlySynthetic) return;
        if (amountEditEscapeRef.current) {
            amountEditEscapeRef.current = false;
            return;
        }
        if (row.isPendingDraft) {
            const parsed = parseLocalizedTotalAmount(draft);
            if (parsed === null) {
                setSnackbar({
                    open: true,
                    message: t('accountancy.invalidTotalAmount'),
                    severity: 'error',
                });
                return;
            }
            if (parsed > 0) {
                const q = row.quantity || 1;
                patchPendingDraft(row.id, { unitAmount: parsed / q });
            }
            setAmountEditingId(null);
            setAmountDraft('');
            return;
        }
        if (!row.entityId) {
            setAmountEditingId(null);
            setAmountDraft('');
            return;
        }
        const parsed = parseLocalizedTotalAmount(draft);
        if (parsed === null) {
            setSnackbar({
                open: true,
                message: t('accountancy.invalidTotalAmount'),
                severity: 'error',
            });
            return;
        }
        const q = row.quantity || 1;
        const previousUnitAmount =
            row.type === 'expense'
                ? expenses.find((e) => e._id === row.entityId)?.amount
                : incomes.find((i) => i._id === row.entityId)?.amount;
        const newUnitAmount = parsed / q;
        if (isForbiddenZeroUnitAmountOnEdit(previousUnitAmount, newUnitAmount)) {
            setSnackbar({
                open: true,
                message: t('accountancy.amountMustBeGreaterThanZero'),
                severity: 'warning',
            });
            return;
        }
        const currentAbs = Math.abs(row.amount);
        if (Math.abs(parsed - currentAbs) < 1e-6) {
            setAmountEditingId(null);
            setAmountDraft('');
            return;
        }
        setAmountUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    amount: newUnitAmount,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, amount: newUnitAmount } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    amount: newUnitAmount,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, amount: newUnitAmount } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating amount:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setAmountUpdatingId(null);
            setAmountEditingId(null);
            setAmountDraft('');
        }
    };

    const handleReportAmountCommit = async (row: OperationRow, draft: string) => {
        if (row.readOnlySynthetic || row.isPendingDraft || !row.entityId) {
            setReportAmountEditingId(null);
            setReportAmountDraft('');
            return;
        }
        if (reportAmountEditEscapeRef.current) {
            reportAmountEditEscapeRef.current = false;
            return;
        }
        const parsed = parseSignedLocalizedAmount(draft);
        if (parsed === null) {
            setSnackbar({
                open: true,
                message: t('accountancy.invalidReportAmount'),
                severity: 'error',
            });
            return;
        }
        const current = getEffectiveReportAmount(row.amount, row.reportAmount);
        if (Math.abs(parsed - current) < 1e-6) {
            setReportAmountEditingId(null);
            setReportAmountDraft('');
            return;
        }
        setReportAmountUpdatingId(row.id);
        try {
            if (row.type === 'expense') {
                const expense = expenses.find((e) => e._id === row.entityId);
                if (!expense) return;
                const payload: Expense = {
                    ...expense,
                    date: expense.date
                        ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                        : new Date(),
                    reportAmount: parsed,
                };
                const res = await updateExpense(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.expenseUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setExpenses((prev) =>
                        prev.map((e) => (e._id === row.entityId ? { ...e, reportAmount: parsed } : e)),
                    );
                }
            } else {
                const income = incomes.find((i) => i._id === row.entityId);
                if (!income) return;
                const payload: Income = {
                    ...income,
                    date: income.date
                        ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                        : new Date(),
                    reportAmount: parsed,
                };
                const res = await updateIncome(payload);
                setSnackbar({
                    open: true,
                    message: res.message || t('accountancy.incomeUpdated'),
                    severity: res.success ? 'success' : 'error',
                });
                if (res.success) {
                    setIncomes((prev) =>
                        prev.map((i) => (i._id === row.entityId ? { ...i, reportAmount: parsed } : i)),
                    );
                }
            }
        } catch (error) {
            console.error('Error updating report amount:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setReportAmountUpdatingId(null);
            setReportAmountEditingId(null);
            setReportAmountDraft('');
        }
    };

    const handleOperationDeleteClick = (row: OperationRow) => {
        if (row.readOnlySynthetic) return;
        setOperationToDelete(row);
        setDeleteDialogOpen(true);
    };

    const handleOperationDeleteCancel = () => {
        setDeleteDialogOpen(false);
        setOperationToDelete(null);
    };

    const handleOperationDeleteConfirm = async () => {
        if (!operationToDelete?.entityId) return;
        setOperationDeletingId(operationToDelete.id);
        try {
            const res =
                operationToDelete.type === 'expense'
                    ? await deleteExpense(operationToDelete.entityId)
                    : await deleteIncome(operationToDelete.entityId);
            setSnackbar({
                open: true,
                message:
                    res.message ||
                    (operationToDelete.type === 'expense'
                        ? t('accountancy.expenseDeleted')
                        : t('accountancy.incomeDeleted')),
                severity: res.success ? 'success' : 'error',
            });
            if (res.success) {
                if (operationToDelete.type === 'expense') {
                    setExpenses((prev) => prev.filter((e) => e._id !== operationToDelete.entityId));
                } else {
                    setIncomes((prev) => prev.filter((i) => i._id !== operationToDelete.entityId));
                }
            }
        } catch (error) {
            console.error('Error deleting operation:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setOperationDeletingId(null);
            setDeleteDialogOpen(false);
            setOperationToDelete(null);
        }
    };

    const handleToggleOperationSelected = useCallback((row: OperationRow) => {
        if (!isOperationRowBulkDeletable(row)) return;
        setSelectedOperationIds((prev) => {
            const next = new Set(prev);
            if (next.has(row.id)) next.delete(row.id);
            else next.add(row.id);
            return next;
        });
    }, []);

    const handleToggleSelectAllOperations = useCallback(() => {
        setSelectedOperationIds((prev) => {
            const ids = selectableOperationRows.map((row) => row.id);
            const allSelected = ids.length > 0 && ids.every((id) => prev.has(id));
            const next = new Set(prev);
            if (allSelected) {
                for (const id of ids) next.delete(id);
            } else {
                for (const id of ids) next.add(id);
            }
            return next;
        });
    }, [selectableOperationRows]);

    const handleBulkDeleteOpen = () => {
        const rows = selectableOperationRows.filter((row) => selectedOperationIds.has(row.id));
        if (rows.length === 0) return;
        setBulkDeleteRows(rows);
        setBulkDeleteOpen(true);
    };

    const handleBulkDeleteCancel = () => {
        if (bulkDeleting) return;
        setBulkDeleteOpen(false);
        setBulkDeleteRows([]);
    };

    const handleBulkDeleteConfirm = async () => {
        if (bulkDeleteRows.length === 0) return;
        setBulkDeleting(true);
        try {
            const results = await Promise.all(
                bulkDeleteRows.map(async (row) => {
                    if (!row.entityId) return { row, success: false, message: '' };
                    try {
                        const res =
                            row.type === 'expense'
                                ? await deleteExpense(row.entityId)
                                : await deleteIncome(row.entityId);
                        return { row, success: Boolean(res.success), message: res.message ?? '' };
                    } catch (error) {
                        return {
                            row,
                            success: false,
                            message: resolveApiErrorMessage(error, t('common.serverError')),
                        };
                    }
                }),
            );
            const deleted = results.filter((result) => result.success);
            const failed = results.length - deleted.length;
            const deletedExpenseIds = new Set(
                deleted.filter((result) => result.row.type === 'expense').map((result) => result.row.entityId),
            );
            const deletedIncomeIds = new Set(
                deleted.filter((result) => result.row.type === 'income').map((result) => result.row.entityId),
            );
            if (deletedExpenseIds.size > 0) {
                setExpenses((prev) => prev.filter((expense) => !expense._id || !deletedExpenseIds.has(expense._id)));
            }
            if (deletedIncomeIds.size > 0) {
                setIncomes((prev) => prev.filter((income) => !income._id || !deletedIncomeIds.has(income._id)));
            }
            if (deleted.length > 0) {
                const deletedRowIds = new Set(deleted.map((result) => result.row.id));
                setSelectedOperationIds((prev) => {
                    const next = new Set(prev);
                    for (const id of deletedRowIds) next.delete(id);
                    return next;
                });
            }
            const message =
                failed === 0
                    ? t('accountancy.deleteSelectedSuccess').replace('{{count}}', String(deleted.length))
                    : deleted.length === 0
                      ? results.find((result) => result.message)?.message || t('common.serverError')
                      : t('accountancy.deleteSelectedPartial')
                            .replace('{{ok}}', String(deleted.length))
                            .replace('{{failed}}', String(failed));
            setSnackbar({
                open: true,
                message,
                severity: failed === 0 ? 'success' : 'error',
            });
            if (failed === 0) {
                setBulkDeleteOpen(false);
                setBulkDeleteRows([]);
            }
        } finally {
            setBulkDeleting(false);
        }
    };

    const persistIncludeInSynthetic = async (
        row: OperationRow,
        included: boolean,
    ): Promise<boolean> => {
        if (!row.entityId) return false;
        if (row.type === 'expense') {
            const expense = expenses.find((e) => e._id === row.entityId);
            if (!expense) return false;
            const payload: Expense = {
                ...expense,
                includeInSynthetic: included,
                commissionPercent: expense.commissionPercent ?? 30,
                date: expense.date
                    ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                    : new Date(),
            };
            const res = await updateExpense(payload);
            setSnackbar({
                open: true,
                message: res.message || t('accountancy.expenseUpdated'),
                severity: res.success ? 'success' : 'error',
            });
            if (res.success) {
                setExpenses((prev) =>
                    prev.map((e) =>
                        e._id === row.entityId
                            ? { ...e, includeInSynthetic: included, commissionPercent: payload.commissionPercent }
                            : e,
                    ),
                );
            }
            return Boolean(res.success);
        }

        const income = incomes.find((i) => i._id === row.entityId);
        if (!income) return false;
        const payload: Income = {
            ...income,
            includeInSynthetic: included,
            commissionPercent: income.commissionPercent ?? 30,
            date: income.date
                ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                : new Date(),
        };
        const res = await updateIncome(payload);
        setSnackbar({
            open: true,
            message: res.message || t('accountancy.incomeUpdated'),
            severity: res.success ? 'success' : 'error',
        });
        if (res.success) {
            setIncomes((prev) =>
                prev.map((i) =>
                    i._id === row.entityId
                        ? { ...i, includeInSynthetic: included, commissionPercent: payload.commissionPercent }
                        : i,
                ),
            );
        }
        return Boolean(res.success);
    };

    const commissionPercentForBooking = (bookingId: number): 15 | 20 | 25 | 30 => {
        const fromAuto = bookingAutoCommissionByBookingId.get(bookingId)?.commissionPercent;
        if (fromAuto === 15 || fromAuto === 20 || fromAuto === 25 || fromAuto === 30) return fromAuto;
        const override = commissionRatesByBookingId[bookingId]?.percent;
        if (override != null) return override;
        const booking = bookingsMergedForLabels.find(
            (item) => normalizeUnitOrRoomId(item.id) === bookingId,
        );
        const nights = booking ? getNightsCount(booking.arrival, booking.departure) : 1;
        const room = booking
            ? roomsForSelectedObject.find((item) => item.id === booking.unitId)
            : undefined;
        const scheme = room?.commissionSchemeId;
        const schemeId: CommissionSchemeId =
            scheme != null && scheme >= 1 && scheme <= 4 ? (scheme as CommissionSchemeId) : 2;
        return getDefaultManagementCommissionPercent(schemeId, nights);
    };

    const commissionPercentForShareParent = (parent: Expense | Income): 15 | 20 | 25 | 30 => {
        const bookingId = normalizeUnitOrRoomId(parent.bookingId);
        if (bookingId != null) return commissionPercentForBooking(bookingId);
        const percent = parent.commissionPercent;
        if (percent === 15 || percent === 20 || percent === 25 || percent === 30) return percent;
        return 30;
    };

    const applyHolyCowShareAmounts = async (
        parents: { record: Expense | Income; type: 'expense' | 'income' }[],
        percent: number,
    ): Promise<boolean> => {
        const patches = new Map<string, { quantity: number; amount: number; reportAmount: number | null }>();
        for (const parent of parents) {
            const parentId = normalizeMongoIdString(parent.record._id).trim();
            if (!parentId) continue;
            const children = findHolyCowExpenseShareChildren(parentId, parent.type, incomes);
            if (children.length === 0) continue;
            const expected = computeHolyCowExpenseShareAmount(
                parent.record,
                percent,
                sumNonHolyCowSubtransactionTotals(parentId, parent.type, expenses, incomes),
            );
            const totals = allocateHolyCowExpenseShareLineTotals(children, expected);
            for (let index = 0; index < children.length; index += 1) {
                const child = children[index];
                const childId = normalizeMongoIdString(child._id).trim();
                if (!childId) continue;
                const patch = holyCowExpenseShareAmountPatch(child, totals[index] ?? 0);
                if (holyCowExpenseShareAmountUnchanged(child, patch)) continue;
                const payload: Income = {
                    ...child,
                    quantity: patch.quantity,
                    amount: patch.amount,
                    reportAmount: patch.reportAmount,
                    date: child.date
                        ? (typeof child.date === 'string' ? new Date(child.date) : child.date)
                        : new Date(),
                };
                const res = await updateIncome(payload);
                if (!res.success) {
                    setSnackbar({
                        open: true,
                        message: res.message || t('common.serverError'),
                        severity: 'error',
                    });
                    if (patches.size > 0) {
                        setIncomes((prev) =>
                            prev.map((income) => {
                                const saved = patches.get(normalizeMongoIdString(income._id).trim());
                                return saved ? { ...income, ...saved } : income;
                            }),
                        );
                    }
                    return false;
                }
                patches.set(childId, patch);
            }
        }
        if (patches.size > 0) {
            setIncomes((prev) =>
                prev.map((income) => {
                    const patch = patches.get(normalizeMongoIdString(income._id).trim());
                    return patch ? { ...income, ...patch } : income;
                }),
            );
        }
        return true;
    };

    const createHolyCowExpenseShareForParent = async (row: OperationRow): Promise<void> => {
        if (!row.entityId) return;
        const existing = findHolyCowExpenseShareChildren(row.entityId, row.type, incomes);
        if (existing.length > 0) return;

        const parentRecord: Expense | Income | undefined =
            row.type === 'expense'
                ? expenses.find((e) => e._id === row.entityId)
                : incomes.find((i) => i._id === row.entityId);
        if (!parentRecord) return;

        const categoryContext = {
            objectId: parentRecord.objectId,
            roomName: parentRecord.roomName ?? undefined,
            district: resolveDistrictForObjectId(objects, parentRecord.objectId),
            objects,
        };
        const payload = buildHolyCowExpenseShareIncomePayload(
            parentRecord,
            row.type,
            categoriesIncome,
            categoryContext,
            { expenses, incomes, percent: commissionPercentForShareParent(parentRecord) },
        );
        if (!payload) return;

        const res = await addIncome(payload, { allowDuplicate: true });
        if (!res.success || !res.id) {
            setSnackbar({
                open: true,
                message: res.message || t('common.serverError'),
                severity: 'error',
            });
            return;
        }
        setIncomes((prev) => [...prev, { ...payload, _id: res.id }]);
    };

    const deleteHolyCowExpenseShareChildren = async (row: OperationRow): Promise<boolean> => {
        if (!row.entityId) return true;
        const children = findHolyCowExpenseShareChildren(row.entityId, row.type, incomes);
        if (children.length === 0) return true;

        for (const child of children) {
            if (!child._id) continue;
            const res = await deleteIncome(child._id);
            if (!res.success) {
                setSnackbar({
                    open: true,
                    message: res.message || t('common.serverError'),
                    severity: 'error',
                });
                return false;
            }
        }
        const deletedIds = new Set(
            children.map((c) => normalizeMongoIdString(c._id).trim()).filter(Boolean),
        );
        setIncomes((prev) =>
            prev.filter((i) => !deletedIds.has(normalizeMongoIdString(i._id).trim())),
        );
        return true;
    };

    const handleIncludeInSyntheticChange = async (row: OperationRow, included: boolean) => {
        if (row.readOnlySynthetic || !row.entityId) return;

        if (!included) {
            const children = findHolyCowExpenseShareChildren(row.entityId, row.type, incomes);
            if (children.length > 0) {
                setDivisibilityHcDialogRow(row);
                setDivisibilityHcDialogOpen(true);
                return;
            }
        }

        setIncludeInSyntheticUpdatingId(row.id);
        try {
            const ok = await persistIncludeInSynthetic(row, included);
            if (ok && included) {
                await createHolyCowExpenseShareForParent(row);
            }
        } catch (error) {
            console.error('Error updating includeInSynthetic:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setIncludeInSyntheticUpdatingId(null);
        }
    };

    const handleDivisibilityHcDialogClose = () => {
        if (includeInSyntheticUpdatingId) return;
        setDivisibilityHcDialogOpen(false);
        setDivisibilityHcDialogRow(null);
    };

    const handleDivisibilityHcDialogKeep = async () => {
        const row = divisibilityHcDialogRow;
        if (!row?.entityId) {
            handleDivisibilityHcDialogClose();
            return;
        }
        setIncludeInSyntheticUpdatingId(row.id);
        try {
            await persistIncludeInSynthetic(row, false);
        } catch (error) {
            console.error('Error updating includeInSynthetic:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setIncludeInSyntheticUpdatingId(null);
            setDivisibilityHcDialogOpen(false);
            setDivisibilityHcDialogRow(null);
        }
    };

    const handleDivisibilityHcDialogDelete = async () => {
        const row = divisibilityHcDialogRow;
        if (!row?.entityId) {
            handleDivisibilityHcDialogClose();
            return;
        }
        setIncludeInSyntheticUpdatingId(row.id);
        try {
            const deleted = await deleteHolyCowExpenseShareChildren(row);
            if (!deleted) return;
            await persistIncludeInSynthetic(row, false);
        } catch (error) {
            console.error('Error removing HC share on divisibility off:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setIncludeInSyntheticUpdatingId(null);
            setDivisibilityHcDialogOpen(false);
            setDivisibilityHcDialogRow(null);
        }
    };

    const bookingShareParents = (bookingId: number) =>
        expenses
            .filter((expense) => normalizeUnitOrRoomId(expense.bookingId) === bookingId && expense._id)
            .map((record) => ({ record, type: 'expense' as const }))
            .filter(
                (parent) =>
                    findHolyCowExpenseShareChildren(
                        normalizeMongoIdString(parent.record._id).trim(),
                        'expense',
                        incomes,
                    ).length > 0,
            );

    const shareRecalcPreview = (
        parents: { record: Expense | Income; type: 'expense' | 'income' }[],
        oldPercent: number,
        nextPercent: number,
    ) => {
        let currentAmount = 0;
        let nextAmount = 0;
        let custom = false;
        for (const parent of parents) {
            const parentId = normalizeMongoIdString(parent.record._id).trim();
            const children = findHolyCowExpenseShareChildren(parentId, parent.type, incomes);
            const nonHc = sumNonHolyCowSubtransactionTotals(parentId, parent.type, expenses, incomes);
            currentAmount += holyCowExpenseShareDisplayedTotal(children);
            nextAmount += computeHolyCowExpenseShareAmount(parent.record, nextPercent, nonHc);
            if (
                isHolyCowExpenseShareCostCustom(
                    children,
                    computeHolyCowExpenseShareAmount(parent.record, oldPercent, nonHc),
                )
            ) {
                custom = true;
            }
        }
        return { currentAmount, nextAmount, custom };
    };

    const persistTransactionCommissionPercent = async (
        row: OperationRow,
        percent: 15 | 20 | 25 | 30,
    ): Promise<boolean> => {
        if (row.type === 'expense') {
            const expense = expenses.find((e) => e._id === row.entityId);
            if (!expense) return false;
            const payload: Expense = {
                ...expense,
                commissionPercent: percent,
                date: expense.date
                    ? (typeof expense.date === 'string' ? new Date(expense.date) : expense.date)
                    : new Date(),
            };
            const res = await updateExpense(payload);
            setSnackbar({
                open: true,
                message: res.message || t('accountancy.expenseUpdated'),
                severity: res.success ? 'success' : 'error',
            });
            if (res.success) {
                setExpenses((prev) =>
                    prev.map((e) =>
                        e._id === row.entityId ? { ...e, commissionPercent: percent } : e,
                    ),
                );
            }
            return Boolean(res.success);
        }
        const income = incomes.find((i) => i._id === row.entityId);
        if (!income) return false;
        const payload: Income = {
            ...income,
            commissionPercent: percent,
            date: income.date
                ? (typeof income.date === 'string' ? new Date(income.date) : income.date)
                : new Date(),
        };
        const res = await updateIncome(payload);
        setSnackbar({
            open: true,
            message: res.message || t('accountancy.incomeUpdated'),
            severity: res.success ? 'success' : 'error',
        });
        if (res.success) {
            setIncomes((prev) =>
                prev.map((i) =>
                    i._id === row.entityId ? { ...i, commissionPercent: percent } : i,
                ),
            );
        }
        return Boolean(res.success);
    };

    const persistBookingCommissionPercent = async (
        row: OperationRow,
        percent: ManagementCommissionPercent,
    ): Promise<boolean> => {
        if (row.bookingId == null) return false;
        const bookingId = row.bookingId;
        await saveBookingManagementCommissionRate(bookingId, percent, row.reportMonth);
        setCommissionRatesByBookingId((prev) => ({
            ...prev,
            [bookingId]: {
                ...(prev[bookingId] ?? { bookingId }),
                bookingId,
                percent,
            },
        }));
        return true;
    };

    const handleSyntheticCommissionPercentChange = async (
        row: OperationRow,
        percent: ManagementCommissionPercent,
    ) => {
        if (!row.readOnlySynthetic || row.bookingId == null) return;
        if (isOperationRowPeriodLocked(row)) {
            setSnackbar({
                open: true,
                message: t('accountancy.reportPeriodLockedAlert'),
                severity: 'warning',
            });
            return;
        }
        const bookingId = row.bookingId;
        const parents = bookingShareParents(bookingId);
        if (parents.length > 0) {
            const preview = shareRecalcPreview(parents, commissionPercentForBooking(bookingId), percent);
            if (preview.custom) {
                setHcShareRecalcDialog({
                    mode: 'booking',
                    row,
                    percent,
                    currentAmount: preview.currentAmount,
                    nextAmount: preview.nextAmount,
                });
                return;
            }
        }
        setCommissionPercentUpdatingBookingId(bookingId);
        try {
            await persistBookingCommissionPercent(row, percent);
            if (parents.length > 0) {
                await applyHolyCowShareAmounts(parents, percent);
            }
        } catch (error) {
            console.error('Error updating commission percent:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setCommissionPercentUpdatingBookingId(null);
        }
    };

    const handleCommissionPercentChange = async (
        row: OperationRow,
        percent: 15 | 20 | 25 | 30,
    ) => {
        if (row.readOnlySynthetic || !row.entityId) return;
        const parentRecord: Expense | Income | undefined =
            row.type === 'expense'
                ? expenses.find((e) => e._id === row.entityId)
                : incomes.find((i) => i._id === row.entityId);
        if (!parentRecord) return;
        const children = findHolyCowExpenseShareChildren(row.entityId, row.type, incomes);
        if (children.length > 0) {
            const preview = shareRecalcPreview(
                [{ record: parentRecord, type: row.type }],
                commissionPercentForShareParent(parentRecord),
                percent,
            );
            if (preview.custom) {
                setHcShareRecalcDialog({
                    mode: 'transaction',
                    row,
                    percent,
                    currentAmount: preview.currentAmount,
                    nextAmount: preview.nextAmount,
                });
                return;
            }
        }
        setCommissionPercentUpdatingId(row.id);
        try {
            const saved = await persistTransactionCommissionPercent(row, percent);
            if (saved && children.length > 0 && parentRecord) {
                await applyHolyCowShareAmounts([{ record: parentRecord, type: row.type }], percent);
            }
        } catch (error) {
            console.error('Error updating commission percent:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setCommissionPercentUpdatingId(null);
        }
    };

    const handleHcShareRecalcDialogClose = () => {
        if (hcShareRecalcApplying) return;
        setHcShareRecalcDialog(null);
    };

    const handleHcShareRecalcConfirm = async () => {
        const pending = hcShareRecalcDialog;
        if (!pending) return;
        setHcShareRecalcApplying(true);
        if (pending.mode === 'booking' && pending.row.bookingId != null) {
            setCommissionPercentUpdatingBookingId(pending.row.bookingId);
        } else {
            setCommissionPercentUpdatingId(pending.row.id);
        }
        try {
            if (pending.mode === 'booking') {
                await persistBookingCommissionPercent(pending.row, pending.percent);
                if (pending.row.bookingId != null) {
                    await applyHolyCowShareAmounts(
                        bookingShareParents(pending.row.bookingId),
                        pending.percent,
                    );
                }
            } else if (pending.row.entityId) {
                const saved = await persistTransactionCommissionPercent(pending.row, pending.percent);
                const parentRecord: Expense | Income | undefined =
                    pending.row.type === 'expense'
                        ? expenses.find((e) => e._id === pending.row.entityId)
                        : incomes.find((i) => i._id === pending.row.entityId);
                if (saved && parentRecord) {
                    await applyHolyCowShareAmounts(
                        [{ record: parentRecord, type: pending.row.type }],
                        pending.percent,
                    );
                }
            }
            setHcShareRecalcDialog(null);
        } catch (error) {
            console.error('Error recalculating HC share:', error);
            setSnackbar({
                open: true,
                message: resolveApiErrorMessage(error, t('common.serverError')),
                severity: 'error',
            });
        } finally {
            setHcShareRecalcApplying(false);
            setCommissionPercentUpdatingId(null);
            setCommissionPercentUpdatingBookingId(null);
        }
    };

    const quantityOptions = useMemo(() => {
        const opts: number[] = [];
        for (let i = 1; i <= 8; i++) opts.push(i);
        return opts;
    }, []);

    const sharedOperationRowProps = useMemo(
        () => ({
            t,
            language,
            opTableSelectFormSx,
            opTableCatSelectFormSx,
            opTableQtySelectFormSx,
            opTableSelectSx,
            opTableInlineSelectSx,
            opTableSourceRecipientSx,
            OP_TABLE_COMMENT_COL_WIDTH_PX,
            handleStatusToggle,
            statusUpdatingId,
            inlinePatchUpdatingId,
            handleReportMonthChange,
            reportMonthUpdatingId,
            reportMonthOptions,
            categoryItemsExpense: categorySelectItemsExpense,
            categoryItemsIncome: categorySelectItemsIncome,
            sourceRecipientOptions: sourceRecipientOptionsTable,
            recipientRecipientOptions: recipientRecipientOptionsTable,
            handleCategoryChange,
            quantityUpdatingId,
            commentDraftByRowId,
            setCommentDraftByRowId,
            handleCommentCommit,
            quantityOptions,
            handleQuantityChange,
            amountEditingId,
            amountDraft,
            setAmountDraft,
            setAmountEditingId,
            amountEditEscapeRef,
            handleOperationAmountCommit,
            amountUpdatingId,
            reportAmountEditingId,
            reportAmountDraft,
            setReportAmountDraft,
            setReportAmountEditingId,
            reportAmountEditEscapeRef,
            handleReportAmountCommit,
            reportAmountUpdatingId,
            formatAmount,
            handleSourceChange,
            handleRecipientChange,
            counterparties,
            usersWithCashflow,
            cashflows,
            operationDeletingId,
            handleOperationDeleteClick,
            onToggleBulkDelete: handleToggleOperationSelected,
            bulkSelectionLocked: bulkDeleting,
            commissionPercentUpdatingBookingId,
            handleSyntheticCommissionPercentChange,
            pendingDraftSavingId,
            onPendingDraftSave: handlePendingDraftSave,
            onPendingDraftCancel: handlePendingDraftCancel,
            includeInSyntheticUpdatingId,
            handleIncludeInSyntheticChange,
            commissionPercentUpdatingId,
            handleCommissionPercentChange,
            syntheticFillUpdatingId,
            onSyntheticFill: handleSyntheticFill,
        }),
        [
            t,
            language,
            handleStatusToggle,
            statusUpdatingId,
            inlinePatchUpdatingId,
            handleReportMonthChange,
            reportMonthUpdatingId,
            reportMonthOptions,
            categorySelectItemsExpense,
            categorySelectItemsIncome,
            sourceRecipientOptionsTable,
            recipientRecipientOptionsTable,
            handleCategoryChange,
            quantityUpdatingId,
            commentDraftByRowId,
            handleCommentCommit,
            quantityOptions,
            handleQuantityChange,
            amountEditingId,
            amountDraft,
            handleOperationAmountCommit,
            amountUpdatingId,
            reportAmountEditingId,
            reportAmountDraft,
            handleReportAmountCommit,
            reportAmountUpdatingId,
            handleSourceChange,
            handleRecipientChange,
            counterparties,
            usersWithCashflow,
            cashflows,
            operationDeletingId,
            handleOperationDeleteClick,
            handleToggleOperationSelected,
            bulkDeleting,
            commissionPercentUpdatingBookingId,
            handleSyntheticCommissionPercentChange,
            pendingDraftSavingId,
            handlePendingDraftSave,
            handlePendingDraftCancel,
            includeInSyntheticUpdatingId,
            handleIncludeInSyntheticChange,
            commissionPercentUpdatingId,
            handleCommissionPercentChange,
            syntheticFillUpdatingId,
            handleSyntheticFill,
        ],
    );

    const handleSelectAccountancyObject = useCallback((objectId: number) => {
        startTransition(() => {
            const members = getAccountancyObjectGroupMembers(objects, objectId);
            const primaryId =
                members.length > 0
                    ? members.reduce((min, m) => (m.id < min.id ? m : min)).id
                    : objectId;
            setSelectedObjectId(primaryId);
            setSelectedRoomId('all');
        });
    }, [objects]);

    const handleSelectAccountancyRoom = useCallback((objectId: number, roomName: string) => {
        startTransition(() => {
            setSelectedObjectId(objectId);
            setSelectedRoomId(roomName);
        });
    }, []);

    const selectedRoomFilterValue = useMemo((): UserObject[] => {
        if (selectedObjectId === 'all' || selectedRoomId === 'all') return [];
        return [{ id: selectedObjectId, rooms: [selectedRoomId] }];
    }, [selectedObjectId, selectedRoomId]);

    const handleRoomFilterChange = useCallback((value: UserObject[]) => {
        if (!filtersHydrated) return;
        startTransition(() => {
            if (!value.length || !value[0].rooms.length) {
                setSelectedObjectId('all');
                setSelectedRoomId('all');
                return;
            }
            setSelectedObjectId(value[0].id);
            setSelectedRoomId(String(value[0].rooms[0]));
        });
    }, [filtersHydrated]);

    if (!hasAccess) {
        return (
            <Box>
                <Typography variant="h4">{t('menu.accountancy')}</Typography>
                <Alert severity="warning" sx={{ mt: 2 }}>
                    {t('accountancy.noAccess')}
                </Alert>
            </Box>
        );
    }

    return (
        <Box>
            <Typography variant="h4" sx={{ mb: 3 }}>
                {t('menu.accountancy')}
            </Typography>

            

            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 2,
                    mb: 3,
                    flexDirection: { xs: 'column', md: 'row' },
                }}
            >
                <Stack spacing={1} direction="row" flexWrap="wrap">
                    <Link href="/dashboard/accountancy/transactions">
                        <Button size="small" variant="contained">
                            {t('accountancy.transactionsTitle')}
                        </Button>
                    </Link>

                    <Link href="/dashboard/accountancy/counterparties">
                        <Button size="small" variant="outlined">
                            {t('accountancy.counterparty.title')}
                        </Button>
                    </Link>

                    <Link href="/dashboard/accountancy/cashflow">
                        <Button size="small" variant="outlined">
                            {t('accountancy.cashflow.title')}
                        </Button>
                    </Link>

                    <Link href="/dashboard/accountancy/employees-cashflow">
                        <Button size="small" variant="outlined">
                            {t('accountancy.employeesCashflow.title')}
                        </Button>
                    </Link>

                    <Link href="/dashboard/accountancy/commission">
                        <Button size="small" variant="contained">
                            {t('accountancy.commission.title')}
                        </Button>
                    </Link>

                    <Link href="/dashboard/accountancy/lock-period">
                        <Button size="small" variant="outlined" startIcon={<LockIcon sx={{ fontSize: '0.875rem !important' }} />}>
                            {t('accountancy.lockReportPeriod')}
                        </Button>
                    </Link>
                </Stack>

                <Stack
                    spacing={1}
                    direction="row"
                    flexWrap="wrap"
                    justifyContent={{ xs: 'flex-start', md: 'flex-end' }}
                >
                    <Link href="/dashboard/accountancy/expense/add">
                        <Button size="small" variant="contained" startIcon={<AddIcon />}>
                            {t('accountancy.addExpense')}
                        </Button>
                    </Link>

                    <Link href="/dashboard/accountancy/income/add">
                        <Button size="small" variant="outlined" startIcon={<AddIcon />}>
                            {t('accountancy.addIncome')}
                        </Button>
                    </Link>

                    <Link href="/dashboard/accountancy/transactions/bulk-add">
                        <Button size="small" variant="outlined" startIcon={<AddIcon />}>
                            {t('accountancy.bulkAddTransactions')}
                        </Button>
                    </Link>
                </Stack>
            </Box>

            {/* <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} sx={{ mb: 3 }}>
                <Paper sx={{ p: 2, flexBasis: '33%' }}>
                    <Typography variant="subtitle2" color="text.secondary">
                        {t('accountancy.totalExpenses')}
                    </Typography>
                    <Typography variant="h6" color="error">
                        {formatAmount(-totalExpenses)}
                    </Typography>
                </Paper>
                <Paper sx={{ p: 2, flexBasis: '33%' }}>
                    <Typography variant="subtitle2" color="text.secondary">
                        {t('accountancy.totalIncomes')}
                    </Typography>
                    <Typography variant="h6" color="success.main">
                        {formatAmount(totalIncomes)}
                    </Typography>
                </Paper>
                <Paper sx={{ p: 2, flexBasis: '33%' }}>
                    <Typography variant="subtitle2" color="text.secondary">
                        {t('accountancy.balance')}
                    </Typography>
                    <Typography variant="h6" color={accountancyBalanceMuiColor(balance, 'error')}>
                        {formatAmount(balance)}
                    </Typography>
                </Paper>
            </Stack> */}

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} sx={{ mb: 3 }}>
                <Paper
                    sx={{
                        p: objectListCollapsed ? 0.5 : 2,
                        width: objectListCollapsed ? 48 : 250,
                        flexShrink: 0,
                        alignSelf: objectListCollapsed ? 'flex-start' : 'stretch',
                        overflow: 'hidden',
                        transition: (theme) =>
                            theme.transitions.create('width', {
                                duration: theme.transitions.duration.shorter,
                            }),
                    }}
                >
                    <Stack
                        direction="row"
                        alignItems="center"
                        justifyContent={objectListCollapsed ? 'center' : 'space-between'}
                        sx={{ mb: objectListCollapsed ? 0 : 1 }}
                    >
                        {!objectListCollapsed ? (
                            <Typography variant="h6">
                                {t('accountancy.statsByObject')}
                            </Typography>
                        ) : null}
                        <Tooltip
                            title={
                                objectListCollapsed
                                    ? t('accountancy.expandObjectList')
                                    : t('accountancy.collapseObjectList')
                            }
                        >
                            <IconButton
                                size="small"
                                aria-expanded={!objectListCollapsed}
                                aria-label={
                                    objectListCollapsed
                                        ? t('accountancy.expandObjectList')
                                        : t('accountancy.collapseObjectList')
                                }
                                onClick={() => setObjectListCollapsed((collapsed) => !collapsed)}
                            >
                                {objectListCollapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
                            </IconButton>
                        </Tooltip>
                    </Stack>
                    {!objectListCollapsed ? (
                        <AccountancyObjectTreeTable
                            objects={objects}
                            selectedObjectId={selectedObjectId}
                            selectedRoomId={selectedRoomId}
                            onSelectObject={handleSelectAccountancyObject}
                            onSelectRoom={handleSelectAccountancyRoom}
                            roomHighlightByKey={roomHighlightByKey}
                        />
                    ) : null}
                </Paper>

                <Paper sx={{ p: 1.5, flex: 2, minWidth: 0 }}>
                    <Typography variant="h6" sx={{ mb: 1.5, fontSize: '1.05rem' }}>
                        {t('accountancy.statsByRoom')}
                    </Typography>
                    <Stack
                        direction={{ xs: 'column', md: 'row' }}
                        spacing={2}
                        sx={{ mb: 2 }}
                        flexWrap="wrap"
                        useFlexGap
                        alignItems={{ md: 'center' }}
                    >
                        <FormControl sx={{ minWidth: 200 }} size="small">
                            <InputLabel>{t('accountancy.selectMonth')}</InputLabel>
                            <Select
                                label={t('accountancy.selectMonth')}
                                value={selectedMonth}
                                onChange={(e) => {
                                    const value = e.target.value as string;
                                    setSelectedMonth(value);
                                    if (value) {
                                        const [y, m] = value.split('-').map(Number);
                                        const from = new Date(y, m - 1, 1);
                                        const to = new Date(y, m, 0);
                                        setDateFrom(localCalendarYmd(from));
                                        setDateTo(localCalendarYmd(to));
                                    }
                                }}
                            >
                                <MenuItem value="">
                                    <em>{t('analytics.customPeriod')}</em>
                                </MenuItem>
                                {(() => {
                                    const options: { value: string; label: string }[] = [];
                                    const now = new Date();
                                    for (let i = 0; i < 24; i++) {
                                        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                                        const y = d.getFullYear();
                                        const m = d.getMonth() + 1;
                                        const value = `${y}-${String(m).padStart(2, '0')}`;
                                        if (value < MIN_LEDGER_REPORT_MONTH) continue;
                                        const monthName = t(`accountancy.months.${m}`);
                                        options.push({ value, label: `${monthName} ${y}` });
                                    }
                                    return options.map((o) => (
                                        <MenuItem key={o.value} value={o.value}>
                                            {o.label}
                                        </MenuItem>
                                    ));
                                })()}
                            </Select>
                        </FormControl>
                        <TextField
                            type="date"
                            label={t('analytics.from')}
                            InputLabelProps={{ shrink: true }}
                            value={dateFrom}
                            onChange={(e) => {
                                setDateFrom(e.target.value);
                                setSelectedMonth('');
                            }}
                            size="small"
                            sx={{ maxWidth: 200 }}
                        />
                        <TextField
                            type="date"
                            label={t('analytics.to')}
                            InputLabelProps={{ shrink: true }}
                            value={dateTo}
                            onChange={(e) => {
                                setDateTo(e.target.value);
                                setSelectedMonth('');
                            }}
                            size="small"
                            sx={{ maxWidth: 200 }}
                        />
                        <Box sx={{ minWidth: 200, maxWidth: 280 }}>
                            <RoomsMultiSelect
                                value={selectedRoomFilterValue}
                                onChange={handleRoomFilterChange}
                                label={t('accountancy.object')}
                                multiple={false}
                                hideLabel
                                sx={overviewRoomFilterSelectSx}
                            />
                        </Box>
                        {selectedMonth && isSelectedMonthClosed ? (
                            <Box
                                sx={{
                                    ml: { md: 'auto' },
                                    alignSelf: { xs: 'flex-end', md: 'auto' },
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 0.75,
                                    flexShrink: 0,
                                }}
                            >
                                <Chip
                                    size="small"
                                    color="warning"
                                    icon={<LockIcon sx={{ fontSize: '0.875rem !important' }} />}
                                    label={t('accountancy.reportPeriodLockedBadge')}
                                    sx={{ height: 24, fontSize: '0.7rem', '& .MuiChip-label': { px: 0.75 } }}
                                />
                            </Box>
                        ) : null}
                    </Stack>

                    {isSelectedMonthClosed ? (
                        <Alert severity="warning" sx={{ mb: 2 }}>
                            {t('accountancy.reportPeriodLockedAlert')}
                        </Alert>
                    ) : null}

                    {loading ? (
                        <Typography>{t('accountancy.loading')}</Typography>
                    ) : !selectedObject || filteredRoomStats.length === 0 ? (
                        <Typography color="text.secondary">
                            {t('accountancy.noStatsForSelection')}
                        </Typography>
                    ) : (
                        <>
                            <Table size="small" sx={{ fontSize: '0.75rem', '& .MuiTableCell-root': { py: 0.5, px: 1 } }}>
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={{ fontSize: '0.75rem', py: 0.5, px: 1 }}>{t('common.room')}</TableCell>
                                        <TableCell sx={{ fontSize: '0.75rem', py: 0.5, px: 1 }}>{t('accountancy.openingBalanceColumn')}</TableCell>
                                        <TableCell sx={{ fontSize: '0.75rem', py: 0.5, px: 1 }}>{t('accountancy.amountColumn')} ({t('accountancy.expensesTitle')})</TableCell>
                                        <TableCell sx={{ fontSize: '0.75rem', py: 0.5, px: 1 }}>{t('accountancy.amountColumn')} ({t('accountancy.incomesTitle')})</TableCell>
                                        <TableCell sx={{ fontSize: '0.75rem', py: 0.5, px: 1 }}>{t('accountancy.balance')}</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {filteredRoomStats.map((row) => {
                                        const balance = roundAccountancyAmount(
                                            row.openingBalance - row.expenses + row.incomes,
                                        );
                                        const isUnallocatedRow = row.roomKey === ACCOUNTANCY_UNALLOCATED_ROOM_KEY;
                                        return (
                                            <TableRow
                                                key={row.roomKey}
                                                onClick={
                                                    isUnallocatedRow
                                                        ? undefined
                                                        : () =>
                                                              startTransition(() =>
                                                                  setSelectedRoomId(row.roomKey),
                                                              )
                                                }
                                                sx={{
                                                    cursor: isUnallocatedRow ? 'default' : 'pointer',
                                                    '&:hover': {
                                                        bgcolor: isUnallocatedRow ? undefined : 'action.hover',
                                                    },
                                                }}
                                            >
                                                <TableCell sx={{ py: 0.5, px: 1 }}>{row.roomName}</TableCell>
                                                <TableCell sx={{ py: 0.5, px: 1 }}>{formatAmount(row.openingBalance)}</TableCell>
                                                <TableCell sx={{ py: 0.5, px: 1 }}>{formatAmount(row.expenses)}</TableCell>
                                                <TableCell sx={{ py: 0.5, px: 1 }}>{formatAmount(row.incomes)}</TableCell>
                                                <TableCell sx={{ py: 0.5, px: 1, color: accountancyBalanceMuiColor(balance) }}>
                                                    <Stack direction="row" alignItems="center" spacing={0.25} justifyContent="flex-start">
                                                        <Box component="span">{formatAmount(balance)}</Box>
                                                        {!isUnallocatedRow ? (
                                                            <Tooltip
                                                                title={
                                                                    isSelectedMonthClosed
                                                                        ? t('accountancy.reportPeriodLockedAlert')
                                                                        : isAccountancyBalancePositive(balance)
                                                                          ? t('accountancy.roomBalanceSettleAccrue')
                                                                          : t('accountancy.roomBalanceSettleDebit')
                                                                }
                                                            >
                                                                <span>
                                                                    <IconButton
                                                                        size="small"
                                                                        color={isAccountancyBalancePositive(balance) ? 'success' : 'error'}
                                                                        disabled={
                                                                            isAccountancyBalanceZeroish(balance) ||
                                                                            isSelectedMonthClosed ||
                                                                            !defaultReportMonthForPending ||
                                                                            roomBalanceSettlingKey === row.roomKey ||
                                                                            (defaultReportMonthForPending !== '' &&
                                                                                selectedObject != null &&
                                                                                isLedgerPeriodClosed(
                                                                                    closedPeriodsCache,
                                                                                    defaultReportMonthForPending,
                                                                                    selectedObject.id,
                                                                                    row.roomKey,
                                                                                ))
                                                                        }
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            void handleRoomBalanceSettle(row.roomKey, balance);
                                                                        }}
                                                                        aria-label={
                                                                            isAccountancyBalancePositive(balance)
                                                                                ? t('accountancy.roomBalanceSettleAccrue')
                                                                                : t('accountancy.roomBalanceSettleDebit')
                                                                        }
                                                                        sx={{ p: 0.25 }}
                                                                    >
                                                                        {isAccountancyBalancePositive(balance) ? (
                                                                            <AddIcon sx={{ fontSize: '0.95rem' }} />
                                                                        ) : (
                                                                            <RemoveIcon sx={{ fontSize: '0.95rem' }} />
                                                                        )}
                                                                    </IconButton>
                                                                </span>
                                                            </Tooltip>
                                                        ) : null}
                                                    </Stack>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>

                            {selectedObject && (
                                <>
                                    <Typography variant="subtitle2" sx={{ mt: 2, mb: 0.5 }}>
                                        {t('accountancy.operationsList')}
                                    </Typography>
                                    {operationGroups.length === 0 && pendingDraftRows.length === 0 ? (
                                        <Typography color="text.secondary">
                                            {t('accountancy.noOperations')}
                                        </Typography>
                                    ) : (
                                        <TableContainer
                                            sx={{
                                                mt: 0.5,
                                                width: '100%',
                                                maxWidth: '100%',
                                                maxHeight: 'none',
                                                overflowX: 'auto',
                                                overflowY: 'visible',
                                            }}
                                        >
                                        <Table
                                            stickyHeader
                                            size="small"
                                            sx={{
                                                tableLayout: 'fixed',
                                                width: '100%',
                                                minWidth: OP_TABLE_MIN_WIDTH_PX,
                                                fontSize: '0.6875rem',
                                                '& .MuiTableCell-root': {
                                                    py: 0.5,
                                                    px: 0.5,
                                                    verticalAlign: 'middle',
                                                    lineHeight: 1.2,
                                                },
                                                '& .MuiTableCell-head': {
                                                    py: 0.4,
                                                    px: 0.5,
                                                    fontSize: '0.65rem',
                                                    fontWeight: 600,
                                                    lineHeight: 1.1,
                                                    backgroundColor: 'background.paper',
                                                },
                                                '& .MuiTableCell-stickyHeader': {
                                                    top: 0,
                                                    zIndex: 3,
                                                    backgroundColor: 'background.paper',
                                                    boxShadow: (theme) => `inset 0 -1px 0 ${theme.palette.divider}`,
                                                },
                                                '& .MuiSwitch-root': { transform: 'scale(0.62)' },
                                                '& .MuiIconButton-root': { p: 0.2 },
                                            }}
                                        >
                                            <TableHead>
                                                <TableRow>
                                                    <TableCell sx={{ width: 44 }}>{t('common.status')}</TableCell>
                                                    <TableCell sx={{ width: OP_TABLE_SELECT_WIDTH_PX }}>{t('accountancy.reportMonth')}</TableCell>
                                                    <TableCell sx={{ width: 72, pl: 1 }}>{t('accountancy.dateColumn')}</TableCell>
                                                    <TableCell sx={{ width: OP_TABLE_CATEGORY_COL_WIDTH_PX }}>{t('accountancy.categoryColumn')}</TableCell>
                                                    <TableCell sx={{ width: OP_TABLE_COMMENT_COL_WIDTH_PX, minWidth: OP_TABLE_COMMENT_COL_WIDTH_PX }}>
                                                        {t('accountancy.comment')}
                                                    </TableCell>
                                                    <TableCell sx={{ width: OP_TABLE_QTY_COL_WIDTH_PX }}>{t('accountancy.quantity')}</TableCell>
                                                    <TableCell sx={{ width: 80 }}>{t('accountancy.amountColumn')}</TableCell>
                                                    <TableCell
                                                        align="right"
                                                        sx={{
                                                            width: OP_TABLE_REPORT_AMOUNT_COL_WIDTH_PX,
                                                            whiteSpace: 'nowrap',
                                                        }}
                                                    >
                                                        {t('accountancy.reportAmountColumn')}
                                                    </TableCell>
                                                    <TableCell
                                                        align="right"
                                                        sx={{
                                                            width: OP_TABLE_DELTA_COL_WIDTH_PX,
                                                            whiteSpace: 'nowrap',
                                                        }}
                                                    >
                                                        {t('accountancy.deltaColumn')}
                                                    </TableCell>
                                                    <TableCell align="center" sx={{ width: OP_TABLE_DIVISIBILITY_COL_WIDTH_PX }}>
                                                        {t('accountancy.divisibility')}
                                                    </TableCell>
                                                    <TableCell align="right" sx={{ width: OP_TABLE_SHARE_COL_WIDTH_PX }}>
                                                        {t('accountancy.agencyShareColumn')}
                                                    </TableCell>
                                                    <TableCell align="right" sx={{ width: OP_TABLE_SHARE_COL_WIDTH_PX }}>
                                                        {t('accountancy.guestShareColumn')}
                                                    </TableCell>
                                                    <TableCell align="right" sx={{ width: OP_TABLE_SHARE_COL_WIDTH_PX }}>
                                                        {t('accountancy.ownerShareColumn')}
                                                    </TableCell>
                                                    <TableCell sx={{ width: OP_TABLE_SOURCE_RECIPIENT_COL_WIDTH_PX }}>{t('accountancy.source')}</TableCell>
                                                    <TableCell sx={{ width: OP_TABLE_SOURCE_RECIPIENT_COL_WIDTH_PX }}>{t('accountancy.recipient')}</TableCell>
                                                    <TableCell
                                                        align="right"
                                                        sx={{
                                                            width: OP_TABLE_ACTIONS_COL_WIDTH_PX,
                                                            minWidth: OP_TABLE_ACTIONS_COL_WIDTH_PX,
                                                            px: 0.25,
                                                        }}
                                                    >
                                                        {selectedOperationCount > 0 ? (
                                                            <Tooltip
                                                                title={t('accountancy.deleteSelectedButton').replace(
                                                                    '{{count}}',
                                                                    String(selectedOperationCount),
                                                                )}
                                                            >
                                                                <span>
                                                                    <IconButton
                                                                        size="small"
                                                                        color="error"
                                                                        onClick={handleBulkDeleteOpen}
                                                                        disabled={bulkDeleting}
                                                                        aria-label={t('accountancy.deleteSelectedTitle')}
                                                                    >
                                                                        <DeleteIcon fontSize="small" />
                                                                    </IconButton>
                                                                </span>
                                                            </Tooltip>
                                                        ) : null}
                                                    </TableCell>
                                                    <TableCell
                                                        align="center"
                                                        sx={{
                                                            width: OP_TABLE_BULK_SELECT_COL_WIDTH_PX,
                                                            minWidth: OP_TABLE_BULK_SELECT_COL_WIDTH_PX,
                                                            px: 0.25,
                                                        }}
                                                    >
                                                        <Checkbox
                                                            size="small"
                                                            checked={allSelectableOperationsSelected}
                                                            indeterminate={someSelectableOperationsSelected}
                                                            disabled={
                                                                selectableOperationRows.length === 0 || bulkDeleting
                                                            }
                                                            onChange={handleToggleSelectAllOperations}
                                                            sx={{ p: 0.25 }}
                                                            inputProps={{
                                                                'aria-label': t('common.selectAll'),
                                                            }}
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {operationGroups.map((group) => {
                                                    const collapsed = collapsedOperationGroups.has(group.key);
                                                    const groupIsEmpty = group.rows.length === 0;
                                                    const line = group.bookingGroupLine;
                                                    const bookingId = group.key.startsWith('b-')
                                                        ? Number(group.key.slice(2))
                                                        : null;
                                                    const showRunAutoTransactionsButton =
                                                        bookingId != null &&
                                                        Number.isFinite(bookingId) &&
                                                        !processedAutoAccountingBookingIds.has(bookingId);
                                                    const isRunningAutoTransactions =
                                                        autoAccountingRunningBookingId === bookingId;
                                                    return (
                                                    <Fragment key={group.key}>
                                                        <TableRow
                                                            hover={!groupIsEmpty}
                                                            onClick={() => toggleOperationGroupCollapsed(group.key)}
                                                            onContextMenu={
                                                                !groupIsEmpty
                                                                    ? (e) => {
                                                                          e.preventDefault();
                                                                          e.stopPropagation();
                                                                          setBookingGroupMenu({
                                                                              mouseX: e.clientX,
                                                                              mouseY: e.clientY,
                                                                              bookingId: group.key.startsWith('b-')
                                                                                  ? Number(group.key.slice(2))
                                                                                  : undefined,
                                                                              groupLabel: group.label,
                                                                              rows: group.rows,
                                                                          });
                                                                      }
                                                                    : undefined
                                                            }
                                                            sx={{
                                                                cursor: 'pointer',
                                                                ...(groupIsEmpty && {
                                                                    opacity: 0.65,
                                                                }),
                                                            }}
                                                            aria-expanded={!collapsed}
                                                            aria-disabled={groupIsEmpty}
                                                        >
                                                            <TableCell
                                                                colSpan={OP_TABLE_COL_COUNT}
                                                                sx={{
                                                                    py: 0.75,
                                                                    px: 1,
                                                                    lineHeight: 1.25,
                                                                    color: groupIsEmpty ? 'text.disabled' : undefined,
                                                                    bgcolor: (theme) => {
                                                                        if (groupIsEmpty) {
                                                                            return theme.palette.mode === 'light'
                                                                                ? 'rgba(0, 0, 0, 0.02)'
                                                                                : 'rgba(255, 255, 255, 0.03)';
                                                                        }
                                                                        return theme.palette.mode === 'light'
                                                                            ? 'rgba(0, 0, 0, 0.04)'
                                                                            : 'rgba(255, 255, 255, 0.06)';
                                                                    },
                                                                    ...(group.key === 'nobook-mutual' ||
                                                                    group.key === 'nobook-other'
                                                                        ? {
                                                                              borderTop: '3px solid',
                                                                              borderTopColor: 'text.primary',
                                                                          }
                                                                        : {}),
                                                                    borderBottom: '1px solid',
                                                                    borderBottomColor: 'divider',
                                                                }}
                                                            >
                                                                <Stack
                                                                    direction="row"
                                                                    alignItems="center"
                                                                    spacing={0.5}
                                                                    sx={{ minWidth: 0, width: '100%' }}
                                                                >
                                                                    <ExpandMoreIcon
                                                                        fontSize="small"
                                                                        sx={{
                                                                            flexShrink: 0,
                                                                            color: groupIsEmpty ? 'action.disabled' : undefined,
                                                                            transform: collapsed
                                                                                ? 'rotate(-90deg)'
                                                                                : 'rotate(0deg)',
                                                                            transition: (theme) =>
                                                                                theme.transitions.create('transform', {
                                                                                    duration: theme.transitions.duration.shorter,
                                                                                }),
                                                                        }}
                                                                    />
                                                                    <Box
                                                                        sx={{
                                                                            flex: 1,
                                                                            minWidth: 0,
                                                                            display: 'flex',
                                                                            alignItems: 'center',
                                                                            gap: 0.5,
                                                                            overflow: 'hidden',
                                                                        }}
                                                                    >
                                                                        {line != null ? (
                                                                            <BookingGroupLineText
                                                                                line={line}
                                                                                typographySx={{
                                                                                    fontSize: '0.7rem',
                                                                                    fontWeight: groupIsEmpty ? 500 : 600,
                                                                                    overflow: 'hidden',
                                                                                    textOverflow: 'ellipsis',
                                                                                    whiteSpace: 'nowrap',
                                                                                    minWidth: 0,
                                                                                    color: 'inherit',
                                                                                }}
                                                                            />
                                                                        ) : (
                                                                            <Typography
                                                                                component="span"
                                                                                sx={{
                                                                                    fontSize: '0.7rem',
                                                                                    fontWeight: groupIsEmpty ? 500 : 600,
                                                                                    overflow: 'hidden',
                                                                                    textOverflow: 'ellipsis',
                                                                                    whiteSpace: 'nowrap',
                                                                                    minWidth: 0,
                                                                                    color: 'inherit',
                                                                                }}
                                                                            >
                                                                                {group.label}
                                                                            </Typography>
                                                                        )}
                                                                        {group.bookingRoomMismatch ? (
                                                                            <Tooltip
                                                                                title={t(
                                                                                    'accountancy.bookingRoomFilterMismatch',
                                                                                )
                                                                                    .replace(
                                                                                        '{{roomId}}',
                                                                                        String(
                                                                                            selectedRoomId === 'all'
                                                                                                ? '—'
                                                                                                : selectedRoomId,
                                                                                        ),
                                                                                    )
                                                                                    .replace(
                                                                                        '{{bookingId}}',
                                                                                        String(
                                                                                            Number(
                                                                                                group.key.slice(2),
                                                                                            ),
                                                                                        ),
                                                                                    )
                                                                                    .replace(
                                                                                        '{{bookingUnitRoomName}}',
                                                                                        group.bookingUnitRoomName ?? '—',
                                                                                    )}
                                                                                arrow
                                                                            >
                                                                                <WarningIcon
                                                                                    fontSize="small"
                                                                                    color="warning"
                                                                                    sx={{ flexShrink: 0, ml: 0.25 }}
                                                                                />
                                                                            </Tooltip>
                                                                        ) : null}
                                                                    </Box>
                                                                    {showRunAutoTransactionsButton ? (
                                                                        <Button
                                                                            size="small"
                                                                            variant="outlined"
                                                                            disabled={isRunningAutoTransactions}
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                if (bookingId == null) return;
                                                                                void handleRunAutoTransactionsForBooking(
                                                                                    bookingId,
                                                                                );
                                                                            }}
                                                                            sx={{
                                                                                flexShrink: 0,
                                                                                ml: 'auto',
                                                                                fontSize: '0.65rem',
                                                                                lineHeight: 1.2,
                                                                                py: 0.125,
                                                                                px: 0.75,
                                                                                minWidth: 0,
                                                                                whiteSpace: 'nowrap',
                                                                            }}
                                                                        >
                                                                            {isRunningAutoTransactions ? (
                                                                                <Stack
                                                                                    direction="row"
                                                                                    spacing={0.5}
                                                                                    alignItems="center"
                                                                                >
                                                                                    <CircularProgress size={12} />
                                                                                    <span>
                                                                                        {t(
                                                                                            'accountancy.runAutoTransactionsInProgress',
                                                                                        )}
                                                                                    </span>
                                                                                </Stack>
                                                                            ) : (
                                                                                t('accountancy.runAutoTransactionsButton')
                                                                            )}
                                                                        </Button>
                                                                    ) : null}
                                                                </Stack>
                                                            </TableCell>
                                                        </TableRow>
                                                        {!collapsed &&
                                                            group.rows.map((row) => (
                                                                <AccountancyOverviewOperationTableRow
                                                                    key={row.id}
                                                                    row={row}
                                                                    periodLocked={isOperationRowPeriodLocked(row)}
                                                                    syntheticFillTarget={
                                                                        row.readOnlySynthetic
                                                                            ? findSyntheticFillTargetRow(row, group.rows)
                                                                            : null
                                                                    }
                                                                    showDivisibilityCheckbox={operationRowShowsDivisibilityCheckbox(
                                                                        group.key,
                                                                        row,
                                                                    )}
                                                                    commonExpenseShares={
                                                                        operationRowShowsCommonExpenseShares(
                                                                            group.key,
                                                                            row,
                                                                        )
                                                                            ? signedCommonExpenseShares(
                                                                                  row,
                                                                                  subtransactionTotalsByParentId,
                                                                              )
                                                                            : null
                                                                    }
                                                                    shouldShowCommissionPercentSelect={(r) =>
                                                                        operationRowShowsCommissionPercentSelect(group.key, r)
                                                                    }
                                                                    selectedForBulkDelete={selectedOperationIds.has(row.id)}
                                                                    {...sharedOperationRowProps}
                                                                />
                                                            ))}
                                                    </Fragment>
                                                    );
                                                })}
                                                {pendingDraftRows.map((row) => (
                                                    <AccountancyOverviewOperationTableRow
                                                        key={row.id}
                                                        row={row}
                                                        periodLocked={isSelectedMonthClosed}
                                                        shouldShowCommissionPercentSelect={() => false}
                                                        selectedForBulkDelete={selectedOperationIds.has(row.id)}
                                                        {...sharedOperationRowProps}
                                                    />
                                                ))}
                                            </TableBody>
                                        </Table>
                                        </TableContainer>
                                    )}
                                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                                        <Tooltip
                                            title={
                                                isSelectedMonthClosed
                                                    ? t('accountancy.reportPeriodLockedAlert')
                                                    : t('accountancy.addIncome')
                                            }
                                        >
                                            <span>
                                                <Button
                                                    variant="outlined"
                                                    color="success"
                                                    size="small"
                                                    onClick={() => handleAddPendingDraft('income')}
                                                    disabled={isSelectedMonthClosed}
                                                    sx={{ minWidth: 40, px: 1, fontWeight: 700, fontSize: '1.1rem', lineHeight: 1 }}
                                                    aria-label={t('accountancy.addIncome')}
                                                >
                                                    +
                                                </Button>
                                            </span>
                                        </Tooltip>
                                        <Tooltip
                                            title={
                                                isSelectedMonthClosed
                                                    ? t('accountancy.reportPeriodLockedAlert')
                                                    : t('accountancy.addExpense')
                                            }
                                        >
                                            <span>
                                                <Button
                                                    variant="outlined"
                                                    color="error"
                                                    size="small"
                                                    onClick={() => handleAddPendingDraft('expense')}
                                                    disabled={isSelectedMonthClosed}
                                                    sx={{ minWidth: 40, px: 1, fontWeight: 700, fontSize: '1.1rem', lineHeight: 1 }}
                                                    aria-label={t('accountancy.addExpense')}
                                                >
                                                    −
                                                </Button>
                                            </span>
                                        </Tooltip>
                                        {selectedOperationCount > 0 ? (
                                            <Button
                                                variant="contained"
                                                color="error"
                                                size="small"
                                                startIcon={<DeleteIcon />}
                                                onClick={handleBulkDeleteOpen}
                                                disabled={bulkDeleting}
                                                sx={{ ml: 'auto' }}
                                            >
                                                {t('accountancy.deleteSelectedButton').replace(
                                                    '{{count}}',
                                                    String(selectedOperationCount),
                                                )}
                                            </Button>
                                        ) : null}
                                    </Stack>
                                </>
                            )}
                        </>
                    )}
                </Paper>
            </Stack>

            <BookingGroupContextMenu
                menuState={bookingGroupMenu}
                onCloseMenu={() => setBookingGroupMenu(null)}
                sourcePeriodLabel={sourcePeriodLabel}
                reportMonthOptions={reportMonthOptions}
                isTargetMonthDisabled={isTargetMonthDisabledForBookingMove}
                isMoveDisabled={
                    bookingGroupMenu == null
                        ? true
                        : isSelectedMonthClosed ||
                          bookingGroupMenu.rows.filter(
                              (r) =>
                                  !r.readOnlySynthetic &&
                                  !r.isPendingDraft &&
                                  !!r.entityId,
                          ).length === 0 ||
                          bookingGroupMenu.rows
                              .filter(
                                  (r) =>
                                      !r.readOnlySynthetic &&
                                      !r.isPendingDraft &&
                                      !!r.entityId,
                              )
                              .every((row) => isOperationRowPeriodLocked(row))
                }
                onMove={handleMoveBookingTransactions}
                objectRoomOptions={bookingGroupObjectRoomOptions}
                isMoveToRoomDisabled={
                    bookingGroupMenu == null
                        ? true
                        : isSelectedMonthClosed ||
                          bookingGroupMenu.rows.filter(
                              (r) =>
                                  !r.readOnlySynthetic &&
                                  !r.isPendingDraft &&
                                  !!r.entityId,
                          ).length === 0 ||
                          bookingGroupMenu.rows
                              .filter(
                                  (r) =>
                                      !r.readOnlySynthetic &&
                                      !r.isPendingDraft &&
                                      !!r.entityId,
                              )
                              .every((row) => isOperationRowPeriodLocked(row))
                }
                isRoomMoveTargetDisabled={isRoomMoveTargetDisabled}
                onMoveToRoom={handleMoveBookingTransactionsToRoom}
                getRowsToMoveToRoom={getRowsToMoveToRoom}
                isConfirmAllDisabled={
                    bookingGroupMenu == null
                        ? true
                        : isSelectedMonthClosed ||
                          bookingGroupMenu.rows.filter(
                              (r) =>
                                  !r.readOnlySynthetic &&
                                  (r.isPendingDraft || !!r.entityId) &&
                                  r.status !== 'confirmed' &&
                                  !isOperationRowPeriodLocked(r),
                          ).length === 0
                }
                onConfirmAll={handleConfirmAllGroupTransactions}
            />

            <Dialog open={bulkDeleteOpen} onClose={handleBulkDeleteCancel}>
                <DialogTitle>{t('accountancy.deleteSelectedTitle')}</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {t('accountancy.deleteSelectedMessage').replace(
                            '{{count}}',
                            String(bulkDeleteRows.length),
                        )}
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleBulkDeleteCancel} disabled={bulkDeleting}>
                        {t('common.cancel')}
                    </Button>
                    <Button
                        onClick={() => void handleBulkDeleteConfirm()}
                        color="error"
                        variant="contained"
                        disabled={bulkDeleting || bulkDeleteRows.length === 0}
                    >
                        {bulkDeleting ? <CircularProgress size={16} color="inherit" /> : t('common.delete')}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={deleteDialogOpen} onClose={handleOperationDeleteCancel}>
                <DialogTitle>
                    {operationToDelete?.type === 'expense'
                        ? t('accountancy.deleteExpenseTitle')
                        : t('accountancy.deleteIncomeTitle')}
                </DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {operationToDelete?.type === 'expense'
                            ? t('accountancy.deleteExpenseMessage')
                            : t('accountancy.deleteIncomeMessage')}
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleOperationDeleteCancel}>{t('common.cancel')}</Button>
                    <Button onClick={handleOperationDeleteConfirm} color="error" variant="contained">
                        {t('common.delete')}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog
                open={divisibilityHcDialogOpen}
                onClose={handleDivisibilityHcDialogClose}
            >
                <DialogTitle>{t('accountancy.divisibilityHcShareDialogTitle')}</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {t('accountancy.divisibilityHcShareDialogMessage')}
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button
                        onClick={handleDivisibilityHcDialogClose}
                        disabled={Boolean(includeInSyntheticUpdatingId)}
                    >
                        {t('common.cancel')}
                    </Button>
                    <Button
                        onClick={() => void handleDivisibilityHcDialogKeep()}
                        disabled={Boolean(includeInSyntheticUpdatingId)}
                    >
                        {t('accountancy.divisibilityHcShareKeep')}
                    </Button>
                    <Button
                        onClick={() => void handleDivisibilityHcDialogDelete()}
                        color="error"
                        variant="contained"
                        disabled={Boolean(includeInSyntheticUpdatingId)}
                    >
                        {t('accountancy.divisibilityHcShareDelete')}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog
                open={hcShareRecalcDialog != null}
                onClose={handleHcShareRecalcDialogClose}
            >
                <DialogTitle>{t('accountancy.divisibilityHcShareRecalcTitle')}</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {t('accountancy.divisibilityHcShareRecalcMessage')
                            .replace('{{current}}', formatAmount(hcShareRecalcDialog?.currentAmount ?? 0))
                            .replace('{{percent}}', String(hcShareRecalcDialog?.percent ?? ''))
                            .replace('{{next}}', formatAmount(hcShareRecalcDialog?.nextAmount ?? 0))}
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleHcShareRecalcDialogClose} disabled={hcShareRecalcApplying}>
                        {t('common.cancel')}
                    </Button>
                    <Button
                        onClick={() => void handleHcShareRecalcConfirm()}
                        variant="contained"
                        disabled={hcShareRecalcApplying}
                    >
                        {t('accountancy.divisibilityHcShareRecalcConfirm')}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

