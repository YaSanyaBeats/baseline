'use client';

import {
    Alert,
    Box,
    Button,
    CircularProgress,
    Stack,
    TextField,
    Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSnackbar } from '@/providers/SnackbarContext';
import { useUser } from '@/providers/UserProvider';
import { useTranslation } from '@/i18n/useTranslation';
import { MIN_LEDGER_REPORT_MONTH } from '@/lib/accountancyClosedMonth';

type Preview = {
    monthFrom: string;
    monthTo: string;
    reportMonths: string[];
    overlapFrom: string;
    overlapTo: string;
    matched: number;
};

type Totals = {
    bookingsProcessed: number;
    expensesCreated: number;
    incomesCreated: number;
    rulesSkipped: number;
    errors: string[];
};

const EMPTY_TOTALS: Totals = {
    bookingsProcessed: 0,
    expensesCreated: 0,
    incomesCreated: 0,
    rulesSkipped: 0,
    errors: [],
};

function defaultMonthTo(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function AutoTransactionsRangePage() {
    const { t } = useTranslation();
    const { isAdmin, isAccountant } = useUser();
    const { setSnackbar } = useSnackbar();
    const hasAccess = isAdmin || isAccountant;

    const [monthFrom, setMonthFrom] = useState(MIN_LEDGER_REPORT_MONTH);
    const [monthTo, setMonthTo] = useState(defaultMonthTo);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [running, setRunning] = useState(false);
    const [totals, setTotals] = useState<Totals | null>(null);
    const tRef = useRef(t);
    tRef.current = t;

    const rangeValid = useMemo(() => {
        if (!/^\d{4}-\d{2}$/.test(monthFrom) || !/^\d{4}-\d{2}$/.test(monthTo)) return false;
        if (monthFrom > monthTo) return false;
        if (monthFrom < MIN_LEDGER_REPORT_MONTH) return false;
        return true;
    }, [monthFrom, monthTo]);

    const loadPreview = useCallback(async () => {
        if (!rangeValid) {
            setPreview(null);
            setPreviewError(
                monthFrom > monthTo
                    ? 'Месяц «от» не может быть позже месяца «до».'
                    : monthFrom < MIN_LEDGER_REPORT_MONTH
                      ? `Месяц «от» не раньше ${MIN_LEDGER_REPORT_MONTH}.`
                      : 'Укажите месяцы «от» и «до».',
            );
            return;
        }
        setLoadingPreview(true);
        setPreviewError(null);
        try {
            const params = new URLSearchParams({ monthFrom, monthTo });
            const res = await fetch(`/api/accountancy/run-auto-transactions-range?${params}`);
            const data = (await res.json()) as Preview & { success?: boolean; message?: string };
            if (!res.ok || data.success === false) {
                setPreviewError(data.message || tRef.current('common.serverError'));
                setPreview(null);
                return;
            }
            setPreview({
                monthFrom: data.monthFrom,
                monthTo: data.monthTo,
                reportMonths: data.reportMonths ?? [],
                overlapFrom: data.overlapFrom,
                overlapTo: data.overlapTo,
                matched: data.matched,
            });
        } catch (error) {
            console.error(error);
            setPreviewError(tRef.current('common.serverError'));
        } finally {
            setLoadingPreview(false);
        }
    }, [monthFrom, monthTo, rangeValid]);

    useEffect(() => {
        if (!hasAccess) return;
        void loadPreview();
    }, [hasAccess, loadPreview]);

    const handleRun = async () => {
        if (!hasAccess || running || !rangeValid) return;
        setRunning(true);
        const next: Totals = { ...EMPTY_TOTALS, errors: [] };
        setTotals(next);
        let failed = false;
        try {
            let remaining = preview?.matched ?? 1;
            let offset = 0;
            while (remaining > 0) {
                const res = await fetch('/api/accountancy/run-auto-transactions-range', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ monthFrom, monthTo, limit: 20, offset }),
                });
                const data = (await res.json()) as Totals & {
                    success?: boolean;
                    message?: string;
                    remaining?: number;
                    nextOffset?: number;
                };
                if (!res.ok || data.success === false) {
                    failed = true;
                    setSnackbar({
                        open: true,
                        message: data.message || t('common.serverError'),
                        severity: 'error',
                    });
                    break;
                }
                next.bookingsProcessed += data.bookingsProcessed ?? 0;
                next.expensesCreated += data.expensesCreated ?? 0;
                next.incomesCreated += data.incomesCreated ?? 0;
                next.rulesSkipped += data.rulesSkipped ?? 0;
                if (Array.isArray(data.errors) && data.errors.length > 0) {
                    next.errors.push(...data.errors);
                }
                remaining = data.remaining ?? 0;
                offset = data.nextOffset ?? offset + (data.bookingsProcessed ?? 0);
                setTotals({ ...next, errors: [...next.errors] });
                if ((data.bookingsProcessed ?? 0) === 0) break;
            }
            await loadPreview();
            if (!failed) {
                setSnackbar({
                    open: true,
                    message: `Готово. Расходов: ${next.expensesCreated}, доходов: ${next.incomesCreated}.`,
                    severity: next.errors.length > 0 ? 'warning' : 'success',
                });
            }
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
                    Автотранзакции по диапазону месяцев
                </Typography>
                <Alert severity="warning">{t('accountancy.noAccess')}</Alert>
            </Box>
        );
    }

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
                Автотранзакции по диапазону месяцев
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 760 }}>
                Выберите месяцы «от» и «до». Автоучёт запускается для всех броней, которые пересекают
                этот календарный период, но проводки создаются только с месяцем отчёта внутри
                выбранного диапазона. Пример: бронь с ноября по декабрь при выборе «от декабря» не
                получит ноябрьские автотранзакции. Применяются все правила конструктора автоучёта;
                уже существующие одинаковые записи пропускаются. Брони не помечаются как полностью
                обработанные автоучётом.
            </Typography>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2, maxWidth: 480 }}>
                <TextField
                    label="От"
                    type="month"
                    size="small"
                    value={monthFrom}
                    onChange={(e) => setMonthFrom(e.target.value)}
                    inputProps={{ min: MIN_LEDGER_REPORT_MONTH }}
                    InputLabelProps={{ shrink: true }}
                    disabled={running}
                    fullWidth
                />
                <TextField
                    label="До"
                    type="month"
                    size="small"
                    value={monthTo}
                    onChange={(e) => setMonthTo(e.target.value)}
                    inputProps={{ min: MIN_LEDGER_REPORT_MONTH }}
                    InputLabelProps={{ shrink: true }}
                    disabled={running}
                    fullWidth
                />
            </Stack>

            {loadingPreview && !preview ? <CircularProgress size={24} /> : null}
            {previewError ? (
                <Alert severity="error" sx={{ mb: 2, maxWidth: 760 }}>
                    {previewError}
                </Alert>
            ) : null}
            {preview ? (
                <Alert severity="info" sx={{ mb: 2, maxWidth: 760 }}>
                    <Stack component="ul" sx={{ m: 0, pl: 2.5 }} spacing={0.5}>
                        <li>
                            Месяцы отчёта: {preview.reportMonths.join(', ') || '—'}
                        </li>
                        <li>
                            Пересечение броней: {preview.overlapFrom} … {preview.overlapTo}
                        </li>
                        <li>Броней в диапазоне: {preview.matched}</li>
                    </Stack>
                </Alert>
            ) : null}

            <Button
                variant="contained"
                startIcon={running ? <CircularProgress size={20} color="inherit" /> : <PlayArrowIcon />}
                onClick={() => void handleRun()}
                disabled={
                    running ||
                    loadingPreview ||
                    !rangeValid ||
                    (preview != null && preview.matched === 0)
                }
            >
                {running ? 'Выполняется…' : 'Запустить автотранзакции'}
            </Button>

            {totals ? (
                <Alert
                    severity={totals.errors.length > 0 ? 'warning' : 'success'}
                    sx={{ mt: 2, maxWidth: 760 }}
                >
                    <Stack component="ul" sx={{ m: 0, pl: 2.5 }} spacing={0.5}>
                        <li>Обработано броней: {totals.bookingsProcessed}</li>
                        <li>Создано расходов: {totals.expensesCreated}</li>
                        <li>Создано доходов: {totals.incomesCreated}</li>
                        <li>Пропущено правил без привязки к брони: {totals.rulesSkipped}</li>
                    </Stack>
                    {totals.errors.length > 0 ? (
                        <Stack
                            component="ul"
                            sx={{ m: 0, mt: 1, pl: 2.5, maxHeight: 240, overflow: 'auto' }}
                        >
                            {totals.errors.map((err, index) => (
                                <li key={`${index}-${err}`}>{err}</li>
                            ))}
                        </Stack>
                    ) : null}
                </Alert>
            ) : null}
        </Box>
    );
}
