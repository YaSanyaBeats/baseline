'use client';

import {
    Alert,
    Box,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    Stack,
    Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSnackbar } from '@/providers/SnackbarContext';
import { useUser } from '@/providers/UserProvider';
import { useTranslation } from '@/i18n/useTranslation';
import type { DeleteUneditedAutoDraftsStats } from '@/lib/migrations/deleteUneditedAutoDraftsFromDecember2026';

function StatsList({ stats, applied }: { stats: DeleteUneditedAutoDraftsStats; applied: boolean }) {
    const actionLabel = applied ? 'Удалено' : 'Будет удалено';
    return (
        <Stack component="ul" sx={{ m: 0, pl: 2.5 }} spacing={0.5}>
            <li>Месяц отчёта: с {stats.fromReportMonth}</li>
            <li>
                {actionLabel}: расходов {applied ? stats.expensesDeleted : stats.expensesMatched}, доходов{' '}
                {applied ? stats.incomesDeleted : stats.incomesMatched}
            </li>
            <li>Из них в уже закрытом периоде: {stats.closedPeriodMatched}</li>
            {stats.byReportMonth.map((row) => (
                <li key={row.reportMonth}>
                    {row.reportMonth}: расходов {row.expenses}, доходов {row.incomes}
                </li>
            ))}
        </Stack>
    );
}

export default function DeleteUneditedAutoDraftsPage() {
    const { t } = useTranslation();
    const { isAdmin, isAccountant } = useUser();
    const { setSnackbar } = useSnackbar();
    const hasAccess = isAdmin || isAccountant;

    const [preview, setPreview] = useState<DeleteUneditedAutoDraftsStats | null>(null);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [running, setRunning] = useState(false);
    const [applied, setApplied] = useState<DeleteUneditedAutoDraftsStats | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const tRef = useRef(t);
    tRef.current = t;

    const loadPreview = useCallback(async () => {
        setLoadingPreview(true);
        setPreviewError(null);
        try {
            const res = await fetch('/api/accountancy/delete-unedited-auto-drafts');
            const data = (await res.json()) as {
                success?: boolean;
                message?: string;
                stats?: DeleteUneditedAutoDraftsStats;
            };
            if (!res.ok || data.success === false || !data.stats) {
                setPreviewError(data.message || tRef.current('common.serverError'));
                setPreview(null);
                return;
            }
            setPreview(data.stats);
        } catch (error) {
            console.error(error);
            setPreviewError(tRef.current('common.serverError'));
        } finally {
            setLoadingPreview(false);
        }
    }, []);

    useEffect(() => {
        if (!hasAccess) return;
        void loadPreview();
    }, [hasAccess, loadPreview]);

    const handleRun = async () => {
        if (!hasAccess || running) return;
        setConfirmOpen(false);
        setRunning(true);
        setApplied(null);
        try {
            const res = await fetch('/api/accountancy/delete-unedited-auto-drafts', { method: 'POST' });
            const data = (await res.json()) as {
                success?: boolean;
                message?: string;
                stats?: DeleteUneditedAutoDraftsStats;
            };
            if (!res.ok || data.success === false) {
                setSnackbar({
                    open: true,
                    message: data.message || t('common.serverError'),
                    severity: 'error',
                });
                return;
            }
            setApplied(data.stats ?? null);
            setSnackbar({
                open: true,
                message: data.message || t('common.success'),
                severity: 'success',
            });
            await loadPreview();
        } catch (error) {
            console.error(error);
            setSnackbar({ open: true, message: t('common.serverError'), severity: 'error' });
        } finally {
            setRunning(false);
        }
    };

    if (!hasAccess) {
        return (
            <Box>
                <Typography variant="h4" sx={{ mb: 2 }}>
                    Удаление автотранзакций с декабря 2026
                </Typography>
                <Alert severity="warning">{t('accountancy.noAccess')}</Alert>
            </Box>
        );
    }

    const matched = preview ? preview.expensesMatched + preview.incomesMatched : 0;
    const nothingToDelete = preview != null && matched === 0;

    return (
        <Box>
            <Box sx={{ mb: 2 }}>
                <Link href="/dashboard/accountancy/migration">
                    <Button variant="text" startIcon={<ArrowBackIcon />}>
                        {t('common.back')}
                    </Button>
                </Link>
            </Box>

            <Typography variant="h4" sx={{ mb: 1 }}>
                Удаление автотранзакций с декабря 2026
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 760 }}>
                Удаляет автотранзакции с месяцем отчёта декабрь 2026 и позже, если статус всё ещё
                «Черновик» и запись не редактировали. Ручное сохранение снимает пометку автоучёта и
                записывает, кто менял транзакцию — такие записи, а также подтверждённые, остаются.
                Отметка «автоучёт уже запускался» у брони не сбрасывается, поэтому эти транзакции
                сами не создадутся заново.
            </Typography>

            {loadingPreview && !preview ? <CircularProgress size={24} /> : null}
            {previewError ? (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {previewError}
                </Alert>
            ) : null}
            {preview ? (
                <Alert severity={matched > 0 ? 'warning' : 'info'} sx={{ mb: 2, maxWidth: 760 }}>
                    <StatsList stats={preview} applied={false} />
                    {preview.samples.length > 0 ? (
                        <Stack component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
                            {preview.samples.map((sample) => (
                                <li key={`${sample.type}-${sample.category}`}>
                                    {sample.type === 'expense' ? 'Расход' : 'Доход'}, {sample.category}: {sample.count}
                                </li>
                            ))}
                        </Stack>
                    ) : null}
                </Alert>
            ) : null}

            <Button
                variant="contained"
                color="error"
                startIcon={running ? <CircularProgress size={20} color="inherit" /> : <DeleteForeverIcon />}
                onClick={() => setConfirmOpen(true)}
                disabled={running || loadingPreview || nothingToDelete}
            >
                {running ? 'Удаление…' : 'Удалить автотранзакции'}
            </Button>

            {applied ? (
                <Alert severity="success" sx={{ mt: 2, maxWidth: 760 }}>
                    <StatsList stats={applied} applied />
                </Alert>
            ) : null}

            <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)}>
                <DialogTitle>Удалить неотредактированные автотранзакции?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        Будет удалено расходов {preview?.expensesMatched ?? 0} и доходов{' '}
                        {preview?.incomesMatched ?? 0} с месяцем отчёта с декабря 2026. Это действие нельзя
                        отменить.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmOpen(false)}>{t('common.cancel')}</Button>
                    <Button onClick={() => void handleRun()} color="error" variant="contained">
                        {t('common.delete')}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}
