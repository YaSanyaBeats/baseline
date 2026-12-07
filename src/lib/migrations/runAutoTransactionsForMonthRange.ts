import type { Db } from 'mongodb';
import { runRulesForBookings } from '@/lib/autoAccountingEngine';
import { isValidReportMonthKey, MIN_LEDGER_REPORT_MONTH } from '@/lib/accountancyClosedMonth';

export const AUTO_TRANSACTIONS_RANGE_BATCH = 20;

export type AutoTransactionsMonthRangePreview = {
    monthFrom: string;
    monthTo: string;
    reportMonths: string[];
    overlapFrom: string;
    overlapTo: string;
    matched: number;
};

type BookingIdDoc = {
    id?: unknown;
    arrival?: unknown;
    departure?: unknown;
};

function lastDayOfMonthYmd(monthKey: string): string {
    const [y, m] = monthKey.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return `${monthKey}-${String(last).padStart(2, '0')}`;
}

/** Включительный список YYYY-MM от from до to. */
export function reportMonthsInclusive(monthFrom: string, monthTo: string): string[] {
    if (!isValidReportMonthKey(monthFrom) || !isValidReportMonthKey(monthTo)) return [];
    if (monthFrom > monthTo) return [];
    const out: string[] = [];
    const [fy, fm] = monthFrom.split('-').map(Number);
    const [ty, tm] = monthTo.split('-').map(Number);
    let y = fy;
    let m = fm;
    while (y < ty || (y === ty && m <= tm)) {
        out.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) {
            m = 1;
            y += 1;
        }
    }
    return out;
}

export function parseAutoTransactionsMonthRange(
    monthFromRaw: unknown,
    monthToRaw: unknown,
): { ok: true; monthFrom: string; monthTo: string; reportMonths: string[] } | { ok: false; message: string } {
    const monthFrom = String(monthFromRaw ?? '').trim();
    const monthTo = String(monthToRaw ?? '').trim();
    if (!isValidReportMonthKey(monthFrom) || !isValidReportMonthKey(monthTo)) {
        return { ok: false, message: 'Укажите месяцы «от» и «до» в формате YYYY-MM.' };
    }
    if (monthFrom > monthTo) {
        return { ok: false, message: 'Месяц «от» не может быть позже месяца «до».' };
    }
    if (monthFrom < MIN_LEDGER_REPORT_MONTH) {
        return {
            ok: false,
            message: `Месяц «от» не раньше ${MIN_LEDGER_REPORT_MONTH} (минимальный месяц учёта).`,
        };
    }
    const reportMonths = reportMonthsInclusive(monthFrom, monthTo);
    if (reportMonths.length === 0) {
        return { ok: false, message: 'Пустой диапазон месяцев.' };
    }
    if (reportMonths.length > 36) {
        return { ok: false, message: 'Диапазон слишком большой (максимум 36 месяцев).' };
    }
    return { ok: true, monthFrom, monthTo, reportMonths };
}

/**
 * Брони, пересекающие календарный диапазон [1-е число monthFrom … последний день monthTo].
 * Автоучёт при запуске создаёт проводки только с reportMonth из этого диапазона.
 */
export async function listBookingIdsOverlappingReportMonths(
    db: Db,
    monthFrom: string,
    monthTo: string,
): Promise<{ overlapFrom: string; overlapTo: string; bookingIds: number[] }> {
    const overlapFrom = `${monthFrom}-01`;
    const overlapTo = lastDayOfMonthYmd(monthTo);
    const rangeStart = new Date(`${overlapFrom}T00:00:00.000Z`);
    const rangeEnd = new Date(`${overlapTo}T23:59:59.999Z`);

    const docs = (await db
        .collection('bookings')
        .find(
            {
                $expr: {
                    $and: [
                        {
                            $lte: [
                                { $toDate: { $ifNull: ['$arrival', '1970-01-01'] } },
                                rangeEnd,
                            ],
                        },
                        {
                            $gte: [
                                { $toDate: { $ifNull: ['$departure', '9999-12-31'] } },
                                rangeStart,
                            ],
                        },
                    ],
                },
            },
            { projection: { id: 1 } },
        )
        .toArray()) as BookingIdDoc[];

    const bookingIds: number[] = [];
    const seen = new Set<number>();
    for (const doc of docs) {
        const id = typeof doc.id === 'number' ? doc.id : Number(doc.id);
        if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
        seen.add(id);
        bookingIds.push(id);
    }
    bookingIds.sort((a, b) => a - b);
    return { overlapFrom, overlapTo, bookingIds };
}

export async function previewAutoTransactionsMonthRange(
    db: Db,
    monthFrom: string,
    monthTo: string,
): Promise<AutoTransactionsMonthRangePreview> {
    const reportMonths = reportMonthsInclusive(monthFrom, monthTo);
    const { overlapFrom, overlapTo, bookingIds } = await listBookingIdsOverlappingReportMonths(
        db,
        monthFrom,
        monthTo,
    );
    return {
        monthFrom,
        monthTo,
        reportMonths,
        overlapFrom,
        overlapTo,
        matched: bookingIds.length,
    };
}

export async function runAutoTransactionsMonthRangeBatch(
    db: Db,
    accountantId: string | null,
    monthFrom: string,
    monthTo: string,
    options?: { limit?: number; offset?: number },
): Promise<{
    monthFrom: string;
    monthTo: string;
    reportMonths: string[];
    bookingsProcessed: number;
    expensesCreated: number;
    incomesCreated: number;
    rulesSkipped: number;
    remaining: number;
    nextOffset: number;
    errors: string[];
}> {
    const reportMonths = reportMonthsInclusive(monthFrom, monthTo);
    const { bookingIds } = await listBookingIdsOverlappingReportMonths(db, monthFrom, monthTo);
    const limitRaw = options?.limit;
    const batchSize =
        typeof limitRaw === 'number' && Number.isFinite(limitRaw) && limitRaw > 0
            ? Math.min(Math.floor(limitRaw), 50)
            : AUTO_TRANSACTIONS_RANGE_BATCH;
    const offsetRaw = options?.offset;
    const offset =
        typeof offsetRaw === 'number' && Number.isFinite(offsetRaw) && offsetRaw > 0
            ? Math.floor(offsetRaw)
            : 0;
    const batch = bookingIds.slice(offset, offset + batchSize);
    if (batch.length === 0) {
        return {
            monthFrom,
            monthTo,
            reportMonths,
            bookingsProcessed: 0,
            expensesCreated: 0,
            incomesCreated: 0,
            rulesSkipped: 0,
            remaining: 0,
            nextOffset: offset,
            errors: [],
        };
    }

    const result = await runRulesForBookings(batch, accountantId, {
        // Все правила конструктора; noBookingSubgroupId больше не отрезает автопроводки от брони.
        allowedReportMonths: reportMonths,
        markProcessed: false,
    });
    const nextOffset = offset + batch.length;
    return {
        monthFrom,
        monthTo,
        reportMonths,
        bookingsProcessed: batch.length,
        expensesCreated: result.expensesCreated,
        incomesCreated: result.incomesCreated,
        rulesSkipped: result.rulesSkipped,
        remaining: Math.max(0, bookingIds.length - nextOffset),
        nextOffset,
        errors: result.errors,
    };
}
