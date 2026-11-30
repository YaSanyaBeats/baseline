/**
 * Перепривязка транзакций брони к юниту из Beds24.
 * Месяц отчёта — ноябрь 2026 и позже.
 * Комната берётся только если тип номера и unitId указывают на один юнит.
 */

import { ObjectId, type Db } from 'mongodb';
import {
    getClosedPeriodsCache,
    isLedgerPeriodClosed,
    type ClosedPeriodsCache,
} from '@/lib/accountancyClosedMonth';
import {
    formatRoomSourceRecipient,
    resolveBookingRoomExactly,
    type RawBedsObjectForRoom,
} from '@/lib/roomBinding';
import { parseSourceRecipientValue, ROOM_FROM_BOOKING_VALUE } from '@/lib/sourceRecipientParse';

export const BOOKING_ROOM_FIX_FROM_REPORT_MONTH = '2026-11';

const SAMPLE_LIMIT = 20;
const UNRESOLVED_LIMIT = 12;
const BOOKING_IDS_PER_MOVE = 8;
const BULK_CHUNK = 400;

export type BookingRoomMove = {
    fromObjectId: number;
    fromRoomName: string | null;
    toObjectId: number;
    toRoomName: string;
    count: number;
    bookingIds: number[];
};

export type FixBookingRoomsStats = {
    fromReportMonth: string;
    dryRun: boolean;
    expensesScanned: number;
    incomesScanned: number;
    expensesUpdated: number;
    incomesUpdated: number;
    bookingsToMove: number;
    alreadyCorrect: number;
    missingBooking: number;
    unresolvedRoom: number;
    closedSkipped: number;
    childrenUpdated: number;
    moves: BookingRoomMove[];
    unresolvedSamples: string[];
    closedSamples: string[];
    errors: string[];
};

type TxDoc = {
    _id: ObjectId;
    objectId?: number;
    roomName?: string | null;
    bookingId?: number;
    reportMonth?: string;
    source?: string;
    recipient?: string;
    category?: string;
    autoCreated?: { ruleId?: string; bookingId?: number };
    parentExpenseId?: string | { toString(): string };
    parentIncomeId?: string | { toString(): string };
};

type BookingDoc = {
    id?: number;
    propertyId?: number;
    unitId?: number;
    roomId?: number;
    roomID?: number;
};

type RuleParty = {
    source?: string;
    recipient?: string;
};

type PlannedUpdate = {
    collection: 'expenses' | 'incomes';
    id: ObjectId;
    bookingId: number;
    fromObjectId: number;
    fromRoomName: string | null;
    toObjectId: number;
    toRoomName: string;
    set: Record<string, string | number | null>;
    child: boolean;
};

function emptyStats(dryRun: boolean): FixBookingRoomsStats {
    return {
        fromReportMonth: BOOKING_ROOM_FIX_FROM_REPORT_MONTH,
        dryRun,
        expensesScanned: 0,
        incomesScanned: 0,
        expensesUpdated: 0,
        incomesUpdated: 0,
        bookingsToMove: 0,
        alreadyCorrect: 0,
        missingBooking: 0,
        unresolvedRoom: 0,
        closedSkipped: 0,
        childrenUpdated: 0,
        moves: [],
        unresolvedSamples: [],
        closedSamples: [],
        errors: [],
    };
}

function bookingIdOf(doc: TxDoc): number | null {
    if (typeof doc.bookingId === 'number' && Number.isFinite(doc.bookingId)) return doc.bookingId;
    const fromAuto = doc.autoCreated?.bookingId;
    if (typeof fromAuto === 'number' && Number.isFinite(fromAuto)) return fromAuto;
    return null;
}

function roomKey(name: string | null | undefined): string {
    return (name ?? '').trim();
}

function inScopeMonth(reportMonth: string | undefined): boolean {
    return (
        typeof reportMonth === 'string' &&
        /^\d{4}-\d{2}$/.test(reportMonth) &&
        reportMonth >= BOOKING_ROOM_FIX_FROM_REPORT_MONTH
    );
}

function periodBlocksMove(
    cache: ClosedPeriodsCache,
    reportMonth: string | undefined,
    fromObjectId: number,
    fromRoomName: string,
    toObjectId: number,
    toRoomName: string,
): boolean {
    if (!reportMonth || !/^\d{4}-\d{2}$/.test(reportMonth)) return false;
    return (
        isLedgerPeriodClosed(cache, reportMonth, fromObjectId, fromRoomName) ||
        isLedgerPeriodClosed(cache, reportMonth, toObjectId, toRoomName)
    );
}

/**
 * Новое значение «От кого»/«Кому», если правило подставляет комнату брони
 * или в транзакции осталась прежняя комната.
 * undefined — поле не менять.
 */
function nextPartyValue(
    current: string | undefined,
    ruleField: string | undefined,
    ruleFound: boolean,
    oldObjectId: number,
    oldRoomName: string,
    newObjectId: number,
    newRoomName: string,
): string | undefined {
    const next = formatRoomSourceRecipient(newObjectId, newRoomName);
    if (ruleFound && ruleField === ROOM_FROM_BOOKING_VALUE) {
        return current === next ? undefined : next;
    }
    if (!ruleFound) {
        const parsed = parseSourceRecipientValue(current);
        if (
            parsed?.type === 'room' &&
            parsed.objectId === oldObjectId &&
            parsed.roomName === oldRoomName
        ) {
            return current === next ? undefined : next;
        }
    }
    return undefined;
}

function rememberLine(lines: string[], line: string) {
    if (lines.includes(line) || lines.length >= UNRESOLVED_LIMIT) return;
    lines.push(line);
}

function fillMoves(stats: FixBookingRoomsStats, planned: PlannedUpdate[]) {
    const counts = new Map<string, BookingRoomMove>();
    const bookings = new Set<number>();
    for (const item of planned) {
        if (!item.child) bookings.add(item.bookingId);
        const key = `${item.fromObjectId}|${item.fromRoomName ?? ''}|${item.toObjectId}|${item.toRoomName}`;
        const existing = counts.get(key);
        if (existing) {
            existing.count += 1;
            if (existing.bookingIds.length < BOOKING_IDS_PER_MOVE && !existing.bookingIds.includes(item.bookingId)) {
                existing.bookingIds.push(item.bookingId);
            }
            continue;
        }
        counts.set(key, {
            fromObjectId: item.fromObjectId,
            fromRoomName: item.fromRoomName,
            toObjectId: item.toObjectId,
            toRoomName: item.toRoomName,
            count: 1,
            bookingIds: [item.bookingId],
        });
    }
    stats.bookingsToMove = bookings.size;
    stats.moves = [...counts.values()].sort((a, b) => b.count - a.count).slice(0, SAMPLE_LIMIT);
}

function planDoc(
    doc: TxDoc,
    collection: 'expenses' | 'incomes',
    bookingsById: Map<number, BookingDoc>,
    rawObjects: RawBedsObjectForRoom[],
    rulesById: Map<string, RuleParty>,
    closedCache: ClosedPeriodsCache,
    stats: FixBookingRoomsStats,
): PlannedUpdate | null {
    const bookingId = bookingIdOf(doc);
    if (bookingId == null) {
        stats.missingBooking += 1;
        return null;
    }
    const booking = bookingsById.get(bookingId);
    if (!booking) {
        stats.missingBooking += 1;
        rememberLine(stats.unresolvedSamples, `Бронь ${bookingId} не найдена (${collection}).`);
        return null;
    }

    const placement = resolveBookingRoomExactly(rawObjects, booking);
    if (!placement) {
        stats.unresolvedRoom += 1;
        rememberLine(
            stats.unresolvedSamples,
            `Бронь ${bookingId}: комната не однозначна (property ${booking.propertyId ?? '—'}, room ${booking.roomId ?? booking.roomID ?? '—'}, unit ${booking.unitId ?? '—'}).`,
        );
        return null;
    }

    const fromObjectId = typeof doc.objectId === 'number' ? doc.objectId : 0;
    const fromRoomName = roomKey(doc.roomName);
    const toObjectId = placement.accountingObjectId;
    const toRoomName = placement.unitName;
    if (fromObjectId === toObjectId && fromRoomName === toRoomName) {
        stats.alreadyCorrect += 1;
        return null;
    }

    if (
        periodBlocksMove(
            closedCache,
            doc.reportMonth,
            fromObjectId,
            fromRoomName,
            toObjectId,
            toRoomName,
        )
    ) {
        stats.closedSkipped += 1;
        rememberLine(
            stats.closedSamples,
            `Бронь ${bookingId}: месяц ${doc.reportMonth ?? '—'} закрыт, ${fromRoomName || '—'} не перенесена в ${toRoomName}.`,
        );
        return null;
    }

    const ruleId = doc.autoCreated?.ruleId;
    const rule = ruleId ? rulesById.get(ruleId) : undefined;
    const ruleFound = rule != null;
    const set: Record<string, string | number | null> = {
        objectId: toObjectId,
        roomName: toRoomName,
    };
    const nextSource = nextPartyValue(
        doc.source,
        rule?.source,
        ruleFound,
        fromObjectId,
        fromRoomName,
        toObjectId,
        toRoomName,
    );
    const nextRecipient = nextPartyValue(
        doc.recipient,
        rule?.recipient,
        ruleFound,
        fromObjectId,
        fromRoomName,
        toObjectId,
        toRoomName,
    );
    if (nextSource != null) set.source = nextSource;
    if (nextRecipient != null) set.recipient = nextRecipient;

    return {
        collection,
        id: doc._id,
        bookingId,
        fromObjectId,
        fromRoomName: fromRoomName || null,
        toObjectId,
        toRoomName,
        set,
        child: false,
    };
}

async function loadDocs(db: Db, collectionName: 'expenses' | 'incomes'): Promise<TxDoc[]> {
    return (await db
        .collection(collectionName)
        .find({
            reportMonth: { $gte: BOOKING_ROOM_FIX_FROM_REPORT_MONTH },
            $or: [
                { bookingId: { $type: 'number' } },
                { 'autoCreated.bookingId': { $type: 'number' } },
            ],
        })
        .toArray()) as TxDoc[];
}

function childFollowsParent(child: TxDoc, parent: PlannedUpdate): boolean {
    if (!inScopeMonth(child.reportMonth)) return false;
    if (typeof child.objectId !== 'number' || child.objectId !== parent.fromObjectId) return false;
    return roomKey(child.roomName) === (parent.fromRoomName ?? '');
}

function planChild(
    child: TxDoc,
    collection: 'expenses' | 'incomes',
    parent: PlannedUpdate,
    closedCache: ClosedPeriodsCache,
    stats: FixBookingRoomsStats,
): PlannedUpdate | null {
    if (
        periodBlocksMove(
            closedCache,
            child.reportMonth,
            parent.fromObjectId,
            parent.fromRoomName ?? '',
            parent.toObjectId,
            parent.toRoomName,
        )
    ) {
        stats.closedSkipped += 1;
        return null;
    }
    const set: Record<string, string | number | null> = {
        objectId: parent.toObjectId,
        roomName: parent.toRoomName,
    };
    const oldRoom = parent.fromRoomName ?? '';
    const nextSource = nextPartyValue(
        child.source,
        undefined,
        false,
        parent.fromObjectId,
        oldRoom,
        parent.toObjectId,
        parent.toRoomName,
    );
    const nextRecipient = nextPartyValue(
        child.recipient,
        undefined,
        false,
        parent.fromObjectId,
        oldRoom,
        parent.toObjectId,
        parent.toRoomName,
    );
    if (nextSource != null) set.source = nextSource;
    if (nextRecipient != null) set.recipient = nextRecipient;
    return {
        collection,
        id: child._id,
        bookingId: parent.bookingId,
        fromObjectId: parent.fromObjectId,
        fromRoomName: parent.fromRoomName,
        toObjectId: parent.toObjectId,
        toRoomName: parent.toRoomName,
        set,
        child: true,
    };
}

async function planChildUpdates(
    db: Db,
    planned: PlannedUpdate[],
    scannedIds: Set<string>,
    closedCache: ClosedPeriodsCache,
    stats: FixBookingRoomsStats,
): Promise<PlannedUpdate[]> {
    if (planned.length === 0) return [];
    const byParentId = new Map<string, PlannedUpdate>();
    const parentKeys: Array<string | ObjectId> = [];
    for (const item of planned) {
        const id = item.id.toString();
        byParentId.set(id, item);
        parentKeys.push(id, item.id);
    }

    const childFilter = {
        $or: [{ parentExpenseId: { $in: parentKeys } }, { parentIncomeId: { $in: parentKeys } }],
    };
    const [expenseChildren, incomeChildren] = await Promise.all([
        db.collection('expenses').find(childFilter).toArray(),
        db.collection('incomes').find(childFilter).toArray(),
    ]);

    const children: PlannedUpdate[] = [];
    const consider = (doc: TxDoc, collection: 'expenses' | 'incomes') => {
        const id = doc._id.toString();
        if (scannedIds.has(id)) return;
        const parentRaw = doc.parentExpenseId || doc.parentIncomeId;
        if (parentRaw == null || parentRaw === '') return;
        const parent = byParentId.get(typeof parentRaw === 'string' ? parentRaw : parentRaw.toString());
        if (!parent || !childFollowsParent(doc, parent)) return;
        const plannedChild = planChild(doc, collection, parent, closedCache, stats);
        if (plannedChild) children.push(plannedChild);
    };
    for (const doc of expenseChildren as TxDoc[]) consider(doc, 'expenses');
    for (const doc of incomeChildren as TxDoc[]) consider(doc, 'incomes');
    return children;
}

async function applyUpdates(db: Db, updates: PlannedUpdate[], stats: FixBookingRoomsStats) {
    const groups: Record<'expenses' | 'incomes', PlannedUpdate[]> = { expenses: [], incomes: [] };
    for (const item of updates) groups[item.collection].push(item);

    for (const collectionName of ['expenses', 'incomes'] as const) {
        const items = groups[collectionName];
        for (let offset = 0; offset < items.length; offset += BULK_CHUNK) {
            const chunk = items.slice(offset, offset + BULK_CHUNK);
            try {
                await db.collection(collectionName).bulkWrite(
                    chunk.map((item) => ({
                        updateOne: {
                            filter: { _id: item.id },
                            update: { $set: item.set },
                        },
                    })),
                    { ordered: false },
                );
                if (collectionName === 'expenses') stats.expensesUpdated += chunk.length;
                else stats.incomesUpdated += chunk.length;
            } catch (error) {
                stats.errors.push(`${collectionName}: ${(error as Error).message}`);
            }
        }
    }
}

export async function fixBookingRoomsFromDecember2026(
    db: Db,
    options: { dryRun?: boolean } = {},
): Promise<FixBookingRoomsStats> {
    const dryRun = options.dryRun !== false;
    const stats = emptyStats(dryRun);

    const [expenseDocs, incomeDocs, rawObjects, rules, closedCache] = await Promise.all([
        loadDocs(db, 'expenses'),
        loadDocs(db, 'incomes'),
        db.collection('objects').find({}).toArray() as Promise<RawBedsObjectForRoom[]>,
        db
            .collection('autoAccountingRules')
            .find({}, { projection: { source: 1, recipient: 1 } })
            .toArray(),
        getClosedPeriodsCache(db),
    ]);

    stats.expensesScanned = expenseDocs.length;
    stats.incomesScanned = incomeDocs.length;

    const bookingIds = new Set<number>();
    for (const doc of [...expenseDocs, ...incomeDocs]) {
        const id = bookingIdOf(doc);
        if (id != null) bookingIds.add(id);
    }
    const bookingDocs =
        bookingIds.size === 0
            ? []
            : ((await db
                  .collection('bookings')
                  .find(
                      { id: { $in: [...bookingIds] } },
                      { projection: { id: 1, propertyId: 1, unitId: 1, roomId: 1, roomID: 1 } },
                  )
                  .toArray()) as BookingDoc[]);
    const bookingsById = new Map<number, BookingDoc>();
    for (const booking of bookingDocs) {
        if (typeof booking.id === 'number') bookingsById.set(booking.id, booking);
    }

    const rulesById = new Map<string, RuleParty>();
    for (const rule of rules) {
        const id = rule._id?.toString?.();
        if (!id) continue;
        rulesById.set(id, { source: rule.source, recipient: rule.recipient });
    }

    const planned: PlannedUpdate[] = [];
    const scannedIds = new Set<string>();
    for (const doc of expenseDocs) {
        scannedIds.add(doc._id.toString());
        const item = planDoc(doc, 'expenses', bookingsById, rawObjects, rulesById, closedCache, stats);
        if (item) planned.push(item);
    }
    for (const doc of incomeDocs) {
        scannedIds.add(doc._id.toString());
        const item = planDoc(doc, 'incomes', bookingsById, rawObjects, rulesById, closedCache, stats);
        if (item) planned.push(item);
    }

    const children = await planChildUpdates(db, planned, scannedIds, closedCache, stats);
    const allUpdates = [...planned, ...children];
    stats.childrenUpdated = children.length;
    fillMoves(stats, allUpdates);

    if (dryRun) {
        stats.expensesUpdated = allUpdates.filter((item) => item.collection === 'expenses').length;
        stats.incomesUpdated = allUpdates.filter((item) => item.collection === 'incomes').length;
        return stats;
    }

    stats.expensesUpdated = 0;
    stats.incomesUpdated = 0;
    await applyUpdates(db, allUpdates, stats);
    return stats;
}
