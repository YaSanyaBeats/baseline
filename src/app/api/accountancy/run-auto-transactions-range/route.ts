import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { getDB } from '@/lib/db/getDB';
import { logAuditAction } from '@/lib/auditLog';
import {
    parseAutoTransactionsMonthRange,
    previewAutoTransactionsMonthRange,
    runAutoTransactionsMonthRangeBatch,
} from '@/lib/migrations/runAutoTransactionsForMonthRange';

async function requireAccountant() {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
        return {
            ok: false as const,
            response: NextResponse.json(
                { success: false, message: 'Необходима авторизация' },
                { status: 401 },
            ),
        };
    }
    const userRole = (session.user as { role?: string }).role;
    if (userRole !== 'admin' && userRole !== 'accountant') {
        return {
            ok: false as const,
            response: NextResponse.json(
                {
                    success: false,
                    message: 'Недостаточно прав. Доступно только админу и бухгалтеру.',
                },
                { status: 403 },
            ),
        };
    }
    return { ok: true as const, session, userRole: userRole ?? '' };
}

function sessionUserId(user: unknown): string | null {
    const rawId = (user as { _id?: unknown } | null | undefined)?._id;
    if (typeof rawId === 'string' && rawId) return rawId;
    if (typeof rawId === 'object' && rawId != null && 'toString' in rawId) {
        const id = String((rawId as { toString(): string }).toString());
        return id || null;
    }
    return null;
}

export async function GET(request: NextRequest) {
    try {
        const auth = await requireAccountant();
        if (!auth.ok) return auth.response;

        const { searchParams } = new URL(request.url);
        const parsed = parseAutoTransactionsMonthRange(
            searchParams.get('monthFrom'),
            searchParams.get('monthTo'),
        );
        if (!parsed.ok) {
            return NextResponse.json({ success: false, message: parsed.message }, { status: 400 });
        }

        const db = await getDB();
        const preview = await previewAutoTransactionsMonthRange(
            db,
            parsed.monthFrom,
            parsed.monthTo,
        );
        return NextResponse.json({ success: true, ...preview });
    } catch (error) {
        console.error('run-auto-transactions-range GET:', error);
        return NextResponse.json(
            { success: false, message: 'Внутренняя ошибка сервера' },
            { status: 500 },
        );
    }
}

export async function POST(request: NextRequest) {
    try {
        const auth = await requireAccountant();
        if (!auth.ok) return auth.response;

        const body = await request.json().catch(() => ({}));
        const parsed = parseAutoTransactionsMonthRange(body.monthFrom, body.monthTo);
        if (!parsed.ok) {
            return NextResponse.json({ success: false, message: parsed.message }, { status: 400 });
        }

        const db = await getDB();
        const accountantId = sessionUserId(auth.session.user);
        const stats = await runAutoTransactionsMonthRangeBatch(
            db,
            accountantId,
            parsed.monthFrom,
            parsed.monthTo,
            {
                limit: typeof body.limit === 'number' ? body.limit : undefined,
                offset: typeof body.offset === 'number' ? body.offset : undefined,
            },
        );

        const su = auth.session.user as { name?: unknown };
        const userName = typeof su.name === 'string' ? su.name : 'Unknown';
        await logAuditAction({
            entity: 'other',
            action: 'create',
            userId: accountantId ?? '',
            userName,
            userRole: auth.userRole ?? '',
            description:
                `Автотранзакции ${stats.monthFrom}…${stats.monthTo}: броней ${stats.bookingsProcessed}, ` +
                `расходов ${stats.expensesCreated}, доходов ${stats.incomesCreated}, ` +
                `пропущено правил без брони ${stats.rulesSkipped}, осталось ${stats.remaining}`,
        });

        const message =
            stats.bookingsProcessed === 0
                ? 'Нет броней, пересекающих выбранный диапазон месяцев.'
                : `Обработано броней: ${stats.bookingsProcessed}. Создано расходов: ${stats.expensesCreated}, доходов: ${stats.incomesCreated}.`;

        return NextResponse.json({
            success:
                stats.errors.length === 0 ||
                stats.expensesCreated + stats.incomesCreated > 0 ||
                stats.bookingsProcessed > 0,
            message,
            ...stats,
        });
    } catch (error) {
        console.error('run-auto-transactions-range POST:', error);
        return NextResponse.json(
            { success: false, message: 'Внутренняя ошибка сервера' },
            { status: 500 },
        );
    }
}
