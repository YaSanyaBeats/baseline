import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { getDB } from '@/lib/db/getDB';
import { logAuditAction } from '@/lib/auditLog';
import {
    UNEDITED_AUTO_DRAFT_DELETE_FROM_REPORT_MONTH,
    runDeleteUneditedAutoDraftsFromDecember2026,
} from '@/lib/migrations/deleteUneditedAutoDraftsFromDecember2026';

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
                { success: false, message: 'Недостаточно прав. Миграция доступна только админу и бухгалтеру.' },
                { status: 403 },
            ),
        };
    }
    return { ok: true as const, session, userRole: userRole ?? '' };
}

function sessionUserId(user: unknown): string {
    const rawId = (user as { _id?: unknown } | null | undefined)?._id;
    if (typeof rawId === 'string' && rawId) return rawId;
    if (typeof rawId === 'object' && rawId != null && 'toString' in rawId) {
        return String((rawId as { toString(): string }).toString());
    }
    return '';
}

function formatMessage(
    stats: Awaited<ReturnType<typeof runDeleteUneditedAutoDraftsFromDecember2026>>,
    dryRun: boolean,
) {
    const expenses = dryRun ? stats.expensesMatched : stats.expensesDeleted;
    const incomes = dryRun ? stats.incomesMatched : stats.incomesDeleted;
    const verb = dryRun ? 'будет удалено' : 'удалено';
    return (
        `${dryRun ? 'Предпросмотр' : 'Удаление выполнено'}. ` +
        `С месяца отчёта ${UNEDITED_AUTO_DRAFT_DELETE_FROM_REPORT_MONTH}: ` +
        `расходов ${verb} ${expenses}, доходов ${verb} ${incomes}.`
    );
}

export async function GET() {
    try {
        const auth = await requireAccountant();
        if (!auth.ok) return auth.response;

        const db = await getDB();
        const stats = await runDeleteUneditedAutoDraftsFromDecember2026(db, { dryRun: true });
        return NextResponse.json({
            success: true,
            dryRun: true,
            message: formatMessage(stats, true),
            stats,
        });
    } catch (error) {
        console.error('delete-unedited-auto-drafts GET:', error);
        return NextResponse.json(
            { success: false, message: 'Внутренняя ошибка сервера' },
            { status: 500 },
        );
    }
}

export async function POST() {
    try {
        const auth = await requireAccountant();
        if (!auth.ok) return auth.response;

        const db = await getDB();
        const stats = await runDeleteUneditedAutoDraftsFromDecember2026(db, { dryRun: false });

        const su = auth.session.user as { name?: unknown };
        const userName = typeof su.name === 'string' ? su.name : 'Unknown';
        await logAuditAction({
            entity: 'other',
            action: 'delete',
            userId: sessionUserId(auth.session.user),
            userName,
            userRole: auth.userRole,
            description:
                `Миграция: удалены неотредактированные автотранзакции-черновики ` +
                `с месяца отчёта ${UNEDITED_AUTO_DRAFT_DELETE_FROM_REPORT_MONTH}. ` +
                `Расходов: ${stats.expensesDeleted}, доходов: ${stats.incomesDeleted}.`,
            metadata: {
                expensesDeleted: stats.expensesDeleted,
                incomesDeleted: stats.incomesDeleted,
            },
        });

        return NextResponse.json({
            success: true,
            dryRun: false,
            message: formatMessage(stats, false),
            stats,
        });
    } catch (error) {
        console.error('delete-unedited-auto-drafts POST:', error);
        return NextResponse.json(
            { success: false, message: 'Внутренняя ошибка сервера' },
            { status: 500 },
        );
    }
}
