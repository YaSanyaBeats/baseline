/**
 * Удаляет автотранзакции с месяцем отчёта декабрь 2026 и позже,
 * если они остались черновиками и их не редактировали вручную.
 * Ручное сохранение сбрасывает autoCreated и пишет updatedAt / updatedBy.
 */

import type { Db } from 'mongodb';
import {
    getClosedPeriodsCache,
    isLedgerPeriodClosed,
    type ClosedPeriodsCache,
} from '@/lib/accountancyClosedMonth';

export const UNEDITED_AUTO_DRAFT_DELETE_FROM_REPORT_MONTH = '2026-12';

const SAMPLE_LIMIT = 8;

export type UneditedAutoDraftMonthCount = {
    reportMonth: string;
    expenses: number;
    incomes: number;
};

export type UneditedAutoDraftSample = {
    type: 'expense' | 'income';
    category: string;
    count: number;
};

export type DeleteUneditedAutoDraftsStats = {
    fromReportMonth: string;
    dryRun: boolean;
    expensesMatched: number;
    incomesMatched: number;
    expensesDeleted: number;
    incomesDeleted: number;
    closedPeriodMatched: number;
    byReportMonth: UneditedAutoDraftMonthCount[];
    samples: UneditedAutoDraftSample[];
};

type MonthRow = { _id: string; count: number };
type SampleRow = { _id: string; count: number };
type ClosedProbe = {
    objectId?: number;
    roomName?: string | null;
    reportMonth?: string;
};

function emptyStats(dryRun: boolean): DeleteUneditedAutoDraftsStats {
    return {
        fromReportMonth: UNEDITED_AUTO_DRAFT_DELETE_FROM_REPORT_MONTH,
        dryRun,
        expensesMatched: 0,
        incomesMatched: 0,
        expensesDeleted: 0,
        incomesDeleted: 0,
        closedPeriodMatched: 0,
        byReportMonth: [],
        samples: [],
    };
}

/** Поле не записано, пустое или null — ручного изменения не было. */
function fieldUntouched(field: string) {
    return {
        $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }],
    };
}

export function uneditedAutoDraftFilter() {
    return {
        status: 'draft',
        reportMonth: {
            $type: 'string',
            $gte: UNEDITED_AUTO_DRAFT_DELETE_FROM_REPORT_MONTH,
        },
        autoCreated: { $type: 'object' },
        $and: [fieldUntouched('updatedAt'), fieldUntouched('updatedBy'), fieldUntouched('updatedByName')],
    };
}

async function countByReportMonth(
    db: Db,
    collectionName: 'expenses' | 'incomes',
    filter: ReturnType<typeof uneditedAutoDraftFilter>,
): Promise<Map<string, number>> {
    const rows = await db
        .collection(collectionName)
        .aggregate<MonthRow>([
            { $match: filter },
            { $group: { _id: '$reportMonth', count: { $sum: 1 } } },
        ])
        .toArray();
    const counts = new Map<string, number>();
    for (const row of rows) {
        if (typeof row._id === 'string' && row._id) counts.set(row._id, row.count);
    }
    return counts;
}

async function categorySamples(
    db: Db,
    collectionName: 'expenses' | 'incomes',
    type: 'expense' | 'income',
    filter: ReturnType<typeof uneditedAutoDraftFilter>,
): Promise<UneditedAutoDraftSample[]> {
    const rows = await db
        .collection(collectionName)
        .aggregate<SampleRow>([
            { $match: filter },
            { $group: { _id: { $ifNull: ['$category', '—'] }, count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
            { $limit: SAMPLE_LIMIT },
        ])
        .toArray();
    return rows.map((row) => ({
        type,
        category: typeof row._id === 'string' && row._id ? row._id : '—',
        count: row.count,
    }));
}

async function countClosed(
    db: Db,
    collectionName: 'expenses' | 'incomes',
    filter: ReturnType<typeof uneditedAutoDraftFilter>,
    cache: ClosedPeriodsCache,
): Promise<number> {
    const docs = await db
        .collection(collectionName)
        .find<ClosedProbe>(filter, { projection: { objectId: 1, roomName: 1, reportMonth: 1 } })
        .toArray();
    let closed = 0;
    for (const doc of docs) {
        if (
            typeof doc.reportMonth === 'string' &&
            isLedgerPeriodClosed(cache, doc.reportMonth, doc.objectId, doc.roomName)
        ) {
            closed += 1;
        }
    }
    return closed;
}

export async function runDeleteUneditedAutoDraftsFromDecember2026(
    db: Db,
    options: { dryRun?: boolean } = {},
): Promise<DeleteUneditedAutoDraftsStats> {
    const dryRun = options.dryRun ?? false;
    const filter = uneditedAutoDraftFilter();
    const stats = emptyStats(dryRun);

    const expenses = db.collection('expenses');
    const incomes = db.collection('incomes');
    const closedCache = await getClosedPeriodsCache(db);

    const [expensesMatched, incomesMatched, expenseMonths, incomeMonths, expenseSamples, incomeSamples, expenseClosed, incomeClosed] =
        await Promise.all([
            expenses.countDocuments(filter),
            incomes.countDocuments(filter),
            countByReportMonth(db, 'expenses', filter),
            countByReportMonth(db, 'incomes', filter),
            categorySamples(db, 'expenses', 'expense', filter),
            categorySamples(db, 'incomes', 'income', filter),
            countClosed(db, 'expenses', filter, closedCache),
            countClosed(db, 'incomes', filter, closedCache),
        ]);

    stats.expensesMatched = expensesMatched;
    stats.incomesMatched = incomesMatched;
    stats.closedPeriodMatched = expenseClosed + incomeClosed;
    stats.samples = [...expenseSamples, ...incomeSamples].sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

    const months = new Set<string>([...expenseMonths.keys(), ...incomeMonths.keys()]);
    stats.byReportMonth = [...months]
        .sort((a, b) => a.localeCompare(b))
        .map((reportMonth) => ({
            reportMonth,
            expenses: expenseMonths.get(reportMonth) ?? 0,
            incomes: incomeMonths.get(reportMonth) ?? 0,
        }));

    if (dryRun) return stats;

    const [expenseResult, incomeResult] = await Promise.all([
        expenses.deleteMany(filter),
        incomes.deleteMany(filter),
    ]);
    stats.expensesDeleted = expenseResult.deletedCount;
    stats.incomesDeleted = incomeResult.deletedCount;
    return stats;
}
