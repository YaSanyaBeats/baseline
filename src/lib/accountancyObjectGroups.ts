import type { Booking, Object as Obj, Room } from '@/lib/types';

function normalizeUnitOrRoomId(value: unknown): number | null {
    if (value === undefined || value === null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
}

export function normalizeAccountancyObjectName(name: string): string {
    return String(name ?? '').trim();
}

export function stableAccountancyRoomLabel(room: { id: number; name?: string }): string {
    return room.name != null && String(room.name).trim() !== ''
        ? String(room.name).trim()
        : `Unit ${room.id}`;
}

export type AccountancyObjectGroup = {
    displayName: string;
    /** Минимальный id среди строк группы — для выбора «весь объект» */
    primaryObjectId: number;
    members: Obj[];
};

/** Группы объектов сводки по отображаемому имени (несколько roomType → одна строка в UI). */
export function groupAccountancyObjectsByName(objects: Obj[]): AccountancyObjectGroup[] {
    const byName = new Map<string, Obj[]>();
    const firstIndex = new Map<string, number>();

    objects.forEach((obj, index) => {
        const key = normalizeAccountancyObjectName(obj.name);
        if (!byName.has(key)) {
            byName.set(key, []);
            firstIndex.set(key, index);
        }
        byName.get(key)!.push(obj);
    });

    const groups: AccountancyObjectGroup[] = [];
    for (const [displayName, members] of byName) {
        const sorted = [...members].sort((a, b) => a.id - b.id);
        groups.push({
            displayName,
            primaryObjectId: sorted[0].id,
            members: sorted,
        });
    }

    groups.sort(
        (a, b) => (firstIndex.get(a.displayName) ?? 0) - (firstIndex.get(b.displayName) ?? 0),
    );
    return groups;
}

/** Все строки объекта с тем же отображаемым именем, что и у выбранного id. */
export function getAccountancyObjectGroupMembers(objects: Obj[], objectId: number): Obj[] {
    const row = objects.find((o) => o.id === objectId);
    if (!row) return [];
    const key = normalizeAccountancyObjectName(row.name);
    return objects.filter((o) => normalizeAccountancyObjectName(o.name) === key);
}

export function isAccountancyObjectGroupSelected(
    selectedObjectId: number | 'all',
    group: AccountancyObjectGroup,
): boolean {
    if (selectedObjectId === 'all') return false;
    return group.members.some((m) => m.id === selectedObjectId);
}

/** Комнаты всех строк группы (без дублирования по id комнаты в рамках одной строки объекта). */
export function mergeRoomsForAccountancyObjectGroup(members: Obj[]): Room[] {
    const merged: Room[] = [];
    const seen = new Set<string>();

    for (const obj of members) {
        for (const room of obj.roomTypes ?? []) {
            const key = `${obj.id}:${room.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            merged.push(room);
        }
    }
    return merged;
}

function recordObjectMatchesSingle(
    recordObjectId: number,
    selected: { id: number; propertyId: number },
    allObjects: { id: number; propertyId: number }[],
): boolean {
    const rid = normalizeUnitOrRoomId(recordObjectId);
    if (rid != null && rid === selected.id) return true;
    const row = allObjects.find(
        (o) => o.id === recordObjectId || normalizeUnitOrRoomId(o.id) === rid,
    );
    return row != null && row.propertyId === selected.propertyId;
}

/**
 * Проводка относится к выбранному объекту сводки: тот же id/propertyId
 * или любая строка с тем же отображаемым именем (несколько roomType Beds24).
 */
export function recordObjectMatchesAccountancySelection(
    recordObjectId: number,
    selected: { id: number; propertyId: number; name: string },
    allObjects: { id: number; propertyId: number; name: string }[],
): boolean {
    const members = getAccountancyObjectGroupMembers(allObjects as Obj[], selected.id);
    if (members.length <= 1) {
        return recordObjectMatchesSingle(recordObjectId, selected, allObjects);
    }
    return members.some((member) =>
        recordObjectMatchesSingle(recordObjectId, member, allObjects),
    );
}

export function bookingBelongsToAccountancyObjectGroup(
    booking: Booking,
    groupMembers: { id: number; propertyId: number }[],
): boolean {
    const bp = booking.propertyId;
    if (bp === undefined || bp === null) return true;
    return groupMembers.some((m) => bp === m.propertyId || bp === m.id);
}

/** YYYY-MM выезда брони (Beds24 departure). */
export function bookingDepartureReportMonth(booking: {
    departure?: string | null;
}): string | null {
    const raw = booking.departure != null ? String(booking.departure).trim() : '';
    if (!raw) return null;
    const iso = raw.match(/^(\d{4})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}`;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Пустую бронь (без проводок) в сводке месяца показываем только если выезд в этом YYYY-MM.
 * Заезд в декабре / выезд в январе → только январь.
 */
export function bookingEmptyGroupBelongsToReportMonth(
    booking: { departure?: string | null },
    reportMonth: string | null | undefined,
): boolean {
    const month = (reportMonth ?? '').trim();
    if (!/^\d{4}-\d{2}$/.test(month)) return false;
    return bookingDepartureReportMonth(booking) === month;
}

/**
 * Стабильная метка комнаты брони в модели сводки (`Object.roomTypes` = юниты).
 *
 * Beds24 / Mongo `bookings`:
 * - `propertyId` — property
 * - `roomId` / `roomID` — тип номера; у развёрнутых объектов это `Object.id`
 * - `unitId` — юнит внутри типа; это `Object.roomTypes[].id`
 *
 * `unitId` уникален только внутри room type (часто у всех типов это 1).
 * Нельзя относить бронь к комнате только по `unitId` среди объединённых комнат группы.
 * Канон для сырых Beds24-документов: `resolveBookingAccountingPlacement` / `resolveBookingRoomExactly`
 * в `roomBinding.ts`.
 */
export function resolveAccountancyBookingRoomLabel(
    booking: Booking,
    groupMembers: Obj[],
): string | null {
    const unitId = normalizeUnitOrRoomId(booking.unitId);
    if (unitId == null) return null;

    const propertyId = normalizeUnitOrRoomId(booking.propertyId);
    const listedRoomId =
        normalizeUnitOrRoomId(booking.roomId) ?? normalizeUnitOrRoomId(booking.roomID);

    const membersForProperty =
        propertyId != null
            ? groupMembers.filter(
                  (m) =>
                      normalizeUnitOrRoomId(m.propertyId) === propertyId ||
                      normalizeUnitOrRoomId(m.id) === propertyId,
              )
            : groupMembers;
    if (membersForProperty.length === 0) return null;

    let scopedMembers = membersForProperty;
    if (listedRoomId != null) {
        const byRoomType = membersForProperty.filter(
            (m) => normalizeUnitOrRoomId(m.id) === listedRoomId,
        );
        if (byRoomType.length > 0) {
            scopedMembers = byRoomType;
        }
    }

    const labels: string[] = [];
    const seen = new Set<string>();
    for (const member of scopedMembers) {
        for (const room of member.roomTypes ?? []) {
            if (normalizeUnitOrRoomId(room.id) !== unitId) continue;
            const label = stableAccountancyRoomLabel(room);
            if (seen.has(label)) continue;
            seen.add(label);
            labels.push(label);
        }
    }

    if (labels.length === 1) return labels[0]!;
    return null;
}

/** Бронь относится к выбранной комнате сводки (по имени юнита, не только по unitId). */
export function bookingMatchesAccountancyRoomFilter(
    booking: Booking,
    groupMembers: Obj[],
    selectedRoomId: string | 'all',
): boolean {
    const label = resolveAccountancyBookingRoomLabel(booking, groupMembers);
    if (selectedRoomId === 'all') {
        if (label == null) return false;
        const allowed = new Set(
            mergeRoomsForAccountancyObjectGroup(groupMembers).map(stableAccountancyRoomLabel),
        );
        return allowed.has(label);
    }
    return label === selectedRoomId;
}
