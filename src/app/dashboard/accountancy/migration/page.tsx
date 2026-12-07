'use client';

import { Box, Button, Typography, Alert, CircularProgress, Stack } from '@mui/material';
import Link from 'next/link';
import { useState } from 'react';
import { useUser } from '@/providers/UserProvider';
import { useSnackbar } from '@/providers/SnackbarContext';
import { useTranslation } from '@/i18n/useTranslation';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';

import type { MigrateRoomNamesStats } from '@/lib/migrations/migrateRoomIdsToNames';
import type { MigrateMetadataPropertyIdsStats } from '@/lib/migrations/migrateMetadataPropertyIds';

export default function Page() {
    const { t } = useTranslation();
    const { isAdmin, isAccountant } = useUser();
    const { setSnackbar } = useSnackbar();
    const [loadingRoomNames, setLoadingRoomNames] = useState(false);
    const [roomNamesMessage, setRoomNamesMessage] = useState<string | null>(null);
    const [roomNamesStats, setRoomNamesStats] = useState<MigrateRoomNamesStats | null>(null);
    const [roomNamesFailed, setRoomNamesFailed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<{ expensesUpdated: number; incomesUpdated: number } | null>(null);
    const [loadingRecordType, setLoadingRecordType] = useState(false);
    const [resultRecordType, setResultRecordType] = useState<{
        expensesUpdated: number;
        incomesUpdated: number;
    } | null>(null);
    const [loadingMetaIds, setLoadingMetaIds] = useState(false);
    const [metaIdsMessage, setMetaIdsMessage] = useState<string | null>(null);
    const [metaIdsStats, setMetaIdsStats] = useState<MigrateMetadataPropertyIdsStats | null>(null);

    const hasAccess = isAdmin || isAccountant;

    const handleMigrateRoomNames = async () => {
        if (!hasAccess) return;
        setLoadingRoomNames(true);
        setRoomNamesMessage(null);
        setRoomNamesStats(null);
        setRoomNamesFailed(false);
        try {
            const res = await fetch('/api/accountancy/migrate-room-names', { method: 'POST' });
            const data = (await res.json()) as {
                success: boolean;
                message?: string;
                stats?: MigrateRoomNamesStats;
            };
            if (data.success && data.stats) {
                setRoomNamesFailed(false);
                setRoomNamesMessage(data.message ?? '');
                setRoomNamesStats(data.stats);
                setSnackbar({
                    open: true,
                    message: data.message ?? t('common.success'),
                    severity: data.stats.errors.length > 0 ? 'warning' : 'success',
                });
            } else {
                setRoomNamesFailed(true);
                setRoomNamesMessage(data.message || t('common.serverError'));
                setRoomNamesStats(data.stats ?? null);
                setSnackbar({
                    open: true,
                    message: data.message || t('common.serverError'),
                    severity: 'error',
                });
            }
        } catch (err) {
            console.error(err);
            setRoomNamesFailed(true);
            setRoomNamesMessage(t('common.serverError'));
            setRoomNamesStats(null);
            setSnackbar({ open: true, message: t('common.serverError'), severity: 'error' });
        } finally {
            setLoadingRoomNames(false);
        }
    };

    const handleMigrate = async () => {
        if (!hasAccess) return;
        setLoading(true);
        setResult(null);
        try {
            const res = await fetch('/api/accountancy/migrate-counterparty-cashflow', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                setResult({ expensesUpdated: data.expensesUpdated, incomesUpdated: data.incomesUpdated });
                setSnackbar({ open: true, message: data.message, severity: 'success' });
            } else {
                setSnackbar({ open: true, message: data.message || 'Ошибка миграции', severity: 'error' });
            }
        } catch (err) {
            console.error(err);
            setSnackbar({ open: true, message: t('common.serverError'), severity: 'error' });
        } finally {
            setLoading(false);
        }
    };

    const handleMigrateMetadataPropertyIds = async () => {
        if (!hasAccess) return;
        setLoadingMetaIds(true);
        setMetaIdsMessage(null);
        setMetaIdsStats(null);
        try {
            const res = await fetch('/api/objectRoomMetadata/migrate-property-ids', { method: 'POST' });
            const data = (await res.json()) as {
                success: boolean;
                message?: string;
                stats?: MigrateMetadataPropertyIdsStats;
            };
            if (data.success && data.stats) {
                setMetaIdsMessage(data.message ?? '');
                setMetaIdsStats(data.stats);
                setSnackbar({
                    open: true,
                    message: data.message ?? t('common.success'),
                    severity: data.stats.errors.length > 0 ? 'warning' : 'success',
                });
            } else {
                setMetaIdsMessage(data.message || t('common.serverError'));
                setSnackbar({ open: true, message: data.message || t('common.serverError'), severity: 'error' });
            }
        } catch (err) {
            console.error(err);
            setMetaIdsMessage(t('common.serverError'));
            setSnackbar({ open: true, message: t('common.serverError'), severity: 'error' });
        } finally {
            setLoadingMetaIds(false);
        }
    };

    const handleMigrateRecordType = async () => {
        if (!hasAccess) return;
        setLoadingRecordType(true);
        setResultRecordType(null);
        try {
            const res = await fetch('/api/accountancy/migrate-transaction-record-type', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                setResultRecordType({
                    expensesUpdated: data.expensesUpdated,
                    incomesUpdated: data.incomesUpdated,
                });
                setSnackbar({ open: true, message: data.message, severity: 'success' });
            } else {
                setSnackbar({ open: true, message: data.message || t('common.serverError'), severity: 'error' });
            }
        } catch (err) {
            console.error(err);
            setSnackbar({ open: true, message: t('common.serverError'), severity: 'error' });
        } finally {
            setLoadingRecordType(false);
        }
    };

    if (!hasAccess) {
        return (
            <Box>
                <Typography variant="h4" sx={{ mb: 2 }}>
                    {t('accountancy.migrationPageTitle')}
                </Typography>
                <Alert severity="warning">{t('accountancy.noAccess')}</Alert>
                <Link href="/dashboard/accountancy" style={{ marginTop: 16, display: 'inline-block' }}>
                    <Button variant="outlined" startIcon={<ArrowBackIcon />}>
                        {t('common.back')}
                    </Button>
                </Link>
            </Box>
        );
    }

    return (
        <Box>
            <Typography variant="h4" sx={{ mb: 2 }}>
                Числовые ID транзакций
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Проставляет существующим расходам и доходам номера 1, 2, 3… Новые транзакции получают номер сами.
            </Alert>
            <Box sx={{ mb: 4 }}>
                <Link href="/dashboard/accountancy/migration/transaction-numbers">
                    <Button variant="contained">Открыть миграцию номеров</Button>
                </Link>
            </Box>

            <Typography variant="h4" sx={{ mb: 2 }}>
                Автотранзакции с сентября 2026
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Запускает автоучёт для броней с заездом с 1 сентября 2026 и дальше, только если по брони
                автоучёт ещё не запускался. Транзакции групп без брони («Общие расходы» и остальные)
                не создаются.
            </Alert>
            <Box sx={{ mb: 4 }}>
                <Link href="/dashboard/accountancy/migration/auto-transactions">
                    <Button variant="contained">Открыть миграцию автотранзакций</Button>
                </Link>
            </Box>

            <Typography variant="h4" sx={{ mb: 2 }}>
                Автотранзакции по диапазону месяцев
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Выберите месяцы «от» и «до»: автоучёт для всех броней, пересекающих период, создаёт
                проводки только с месяцем отчёта внутри этого диапазона (частичное пересечение с
                соседним месяцем его не создаёт).
            </Alert>
            <Box sx={{ mb: 4 }}>
                <Link href="/dashboard/accountancy/migration/auto-transactions-range">
                    <Button variant="contained">Открыть запуск по диапазону</Button>
                </Link>
            </Box>

            <Typography variant="h4" sx={{ mb: 2 }}>
                Удаление автотранзакций с декабря 2026
            </Typography>
            <Alert severity="warning" sx={{ mb: 2 }}>
                Удаляет автотранзакции с месяцем отчёта декабрь 2026 и позже, если они остались
                черновиками и их не редактировали. Подтверждённые и изменённые вручную записи не
                затрагиваются.
            </Alert>
            <Box sx={{ mb: 4 }}>
                <Link href="/dashboard/accountancy/migration/delete-auto-drafts">
                    <Button variant="contained" color="error" startIcon={<DeleteForeverIcon />}>
                        Открыть удаление автотранзакций
                    </Button>
                </Link>
            </Box>

            <Typography variant="h4" sx={{ mb: 2 }}>
                Комнаты автоучёта за ноябрь 2026
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Переносит уже созданные автотранзакции за ноябрь 2026 на комнату из брони. Нужно для
                мультиобъектов, где брони с одинаковым unitId попали на первый юнит, например CD412 у
                777 Beach Condo.
            </Alert>
            <Box sx={{ mb: 4 }}>
                <Link href="/dashboard/accountancy/migration/fix-auto-rooms">
                    <Button variant="contained">Открыть исправление комнат</Button>
                </Link>
            </Box>

            <Typography variant="h4" sx={{ mb: 2 }}>
                Комнаты броней с ноября 2026
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Переносит транзакции с месяцем отчёта ноябрь 2026 и позже на юнит из брони Beds24.
                Комната определяется по типу номера и unitId. Если юнит не однозначен, запись не
                меняется.
            </Alert>
            <Box sx={{ mb: 4 }}>
                <Link href="/dashboard/accountancy/migration/fix-booking-rooms">
                    <Button variant="contained">Открыть привязку к комнате брони</Button>
                </Link>
            </Box>

            <Typography variant="h4" sx={{ mb: 2 }}>
                Миграция: комнаты (unit id → имя)
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Переводит привязку к комнатам с числового unit id на стабильное имя юнита по данным коллекции{' '}
                <strong>objects</strong>: <strong>expenses</strong>, <strong>incomes</strong>,{' '}
                <strong>objectRoomMetadata_rooms</strong>, <strong>autoAccountingRules</strong>,{' '}
                <strong>users</strong>. Строки «От кого»/«Кому» вида{' '}
                <code>room:objectId:число</code> переписываются на формат с именем. Коллекцию{' '}
                <strong>objectRoomMetadata_objects</strong> не трогаем.
            </Alert>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
                <Button
                    variant="contained"
                    color="primary"
                    onClick={handleMigrateRoomNames}
                    disabled={loadingRoomNames || loading || loadingRecordType}
                    startIcon={loadingRoomNames ? <CircularProgress size={20} color="inherit" /> : null}
                >
                    {loadingRoomNames ? 'Выполняется…' : 'Запустить миграцию комнат'}
                </Button>
            </Box>
            {roomNamesMessage && !roomNamesFailed && (
                <Alert severity={roomNamesStats?.errors.length ? 'warning' : 'success'} sx={{ mt: 2, mb: 4 }}>
                    <Typography variant="body2" component="div" sx={{ mb: roomNamesStats ? 1 : 0 }}>
                        {roomNamesMessage}
                    </Typography>
                    {roomNamesStats && (
                        <Stack component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2' }} spacing={0.5}>
                            <li>
                                Расходы: обновлено {roomNamesStats.expenses.updated} из{' '}
                                {roomNamesStats.expenses.scanned}
                            </li>
                            <li>
                                Доходы: {roomNamesStats.incomes.updated} / {roomNamesStats.incomes.scanned}
                            </li>
                            <li>
                                Метаданные комнат: {roomNamesStats.objectRoomMetadataRooms.updated} /{' '}
                                {roomNamesStats.objectRoomMetadataRooms.scanned}
                            </li>
                            <li>
                                Правила автоучёта: {roomNamesStats.autoAccountingRules.updated} /{' '}
                                {roomNamesStats.autoAccountingRules.scanned}
                            </li>
                            <li>
                                Пользователи: {roomNamesStats.users.updated} / {roomNamesStats.users.scanned}
                            </li>
                            {roomNamesStats.objectRoomMetadataObjects.skipped ? (
                                <li>{roomNamesStats.objectRoomMetadataObjects.note}</li>
                            ) : null}
                        </Stack>
                    )}
                </Alert>
            )}
            {!roomNamesFailed && roomNamesStats && roomNamesStats.errors.length > 0 ? (
                <Alert severity="warning" sx={{ mb: 4 }}>
                    <Typography variant="subtitle2" sx={{ mb: 1 }}>
                        Предупреждения ({roomNamesStats.errors.length})
                    </Typography>
                    <Stack component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2', maxHeight: 240, overflow: 'auto' }}>
                        {roomNamesStats.errors.map((err, i) => (
                            <li key={i}>
                                {err}
                            </li>
                        ))}
                    </Stack>
                </Alert>
            ) : null}
            {roomNamesFailed && roomNamesMessage ? (
                <Alert severity="error" sx={{ mt: 2, mb: 4 }}>
                    {roomNamesMessage}
                </Alert>
            ) : null}

            <Typography variant="h4" sx={{ mb: 2, mt: 4 }}>
                Миграция: метаданные (propertyId вместо roomType.id)
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Приводит <strong>objectRoomMetadata_objects</strong> и <strong>objectRoomMetadata_rooms</strong> к
                единому ключу <code>objectId = propertyId</code> (Beds24). Записи с roomType.id сливаются с
                каноническими; дубликаты удаляются. Подробнее —{' '}
                <Link href="/dashboard/options/migrate-metadata-ids">отдельная страница</Link>.
            </Alert>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
                <Button
                    variant="contained"
                    color="secondary"
                    onClick={handleMigrateMetadataPropertyIds}
                    disabled={loadingMetaIds || loadingRoomNames || loading || loadingRecordType}
                    startIcon={loadingMetaIds ? <CircularProgress size={20} color="inherit" /> : null}
                >
                    {loadingMetaIds ? 'Выполняется…' : 'Запустить миграцию метаданных'}
                </Button>
            </Box>
            {metaIdsMessage && metaIdsStats ? (
                <Alert
                    severity={metaIdsStats.errors.length > 0 ? 'warning' : 'success'}
                    sx={{ mt: 2, mb: 4 }}
                >
                    <Typography variant="body2" component="div" sx={{ mb: 1 }}>
                        {metaIdsMessage}
                    </Typography>
                    <Stack component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2' }} spacing={0.5}>
                        <li>
                            objectRoomMetadata_objects: слито {metaIdsStats.objectMetadata.merged}, переключено{' '}
                            {metaIdsStats.objectMetadata.rekeyed}
                        </li>
                        <li>
                            objectRoomMetadata_rooms: слито {metaIdsStats.roomMetadata.merged}, переключено{' '}
                            {metaIdsStats.roomMetadata.rekeyed}
                        </li>
                    </Stack>
                </Alert>
            ) : null}

            <Typography variant="h4" sx={{ mb: 2 }}>
                Миграция: Контрагент и Кэшфлоу → Кому
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                Эта миграция переносит значения из полей «Контрагент» и «Кэшфлоу» в поле «Кому» для всех
                расходов и доходов. Контрагент становится получателем вида «Контрагент: ...», кэшфлоу-сотрудник —
                «Пользователь: ...». После миграции поля «Контрагент» и «Кэшфлоу» будут очищены.
            </Alert>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button
                    variant="contained"
                    onClick={handleMigrate}
                    disabled={loading || loadingRoomNames}
                    startIcon={loading ? <CircularProgress size={20} color="inherit" /> : null}
                >
                    {loading ? 'Выполняется...' : 'Выполнить миграцию'}
                </Button>
                <Link href="/dashboard/accountancy">
                    <Button variant="outlined" startIcon={<ArrowBackIcon />} disabled={loading || loadingRoomNames}>
                        {t('common.back')}
                    </Button>
                </Link>
            </Box>
            {result && (
                <Alert severity="success" sx={{ mt: 2 }}>
                    Обновлено расходов: {result.expensesUpdated}, доходов: {result.incomesUpdated}.
                </Alert>
            )}

            <Typography variant="h5" sx={{ mt: 4, mb: 2 }}>
                {t('accountancy.migrateTransactionRecordTypeTitle')}
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                {t('accountancy.migrateTransactionRecordTypeDescription')}
            </Alert>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button
                    variant="contained"
                    color="secondary"
                    onClick={handleMigrateRecordType}
                    disabled={loadingRecordType || loading || loadingRoomNames}
                    startIcon={loadingRecordType ? <CircularProgress size={20} color="inherit" /> : null}
                >
                    {loadingRecordType ? '…' : t('accountancy.migrateTransactionRecordTypeButton')}
                </Button>
            </Box>
            {resultRecordType && (
                <Alert severity="success" sx={{ mt: 2 }}>
                    Обновлено расходов: {resultRecordType.expensesUpdated}, доходов:{' '}
                    {resultRecordType.incomesUpdated}.
                </Alert>
            )}

            <Typography variant="h5" sx={{ mt: 4, mb: 2 }}>
                {t('accountancy.migrateClosedReports.title')}
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                {t('accountancy.migrateClosedReports.description')}
            </Alert>
            <Link href="/dashboard/accountancy/migration/closed-reports">
                <Button variant="contained">{t('accountancy.migrateClosedReports.button')}</Button>
            </Link>

            <Typography variant="h5" sx={{ mt: 4, mb: 2 }}>
                {t('accountancy.migrateOwnerReportV2.title')}
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
                {t('accountancy.migrateOwnerReportV2.description')}
            </Alert>
            <Link href="/dashboard/accountancy/migration/owner-report-v2">
                <Button variant="contained">{t('accountancy.migrateOwnerReportV2.button')}</Button>
            </Link>

            <Typography variant="h5" sx={{ mt: 4, mb: 2 }}>
                {t('accountancy.deleteBeforeDec2025Title')}
            </Typography>
            <Alert severity="warning" sx={{ mb: 2 }}>
                {t('accountancy.deleteBeforeDec2025Description')}
            </Alert>
            <Link href="/dashboard/accountancy/transactions/delete-before-dec-2025">
                <Button variant="contained" color="error" startIcon={<DeleteForeverIcon />}>
                    {t('accountancy.deleteBeforeDec2025Menu')}
                </Button>
            </Link>
        </Box>
    );
}
