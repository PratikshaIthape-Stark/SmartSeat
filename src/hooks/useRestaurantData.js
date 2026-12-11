import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getInitialReservations, getInitialTables } from '../data/seedData';
import {
  fetchNotificationLogs,
  fetchServerHealth,
  retryNotificationLog,
  syncReservationsToServer,
  syncTablesToServer,
  triggerCancelledNotification,
  triggerCreatedNotification,
  triggerModifiedNotification,
} from '../services/notificationApi';
import {
  RESERVATIONS_STORAGE_KEY,
  TABLES_STORAGE_KEY,
  createValidatedReservation,
  persistReservations,
  persistTables,
  updateValidatedReservation,
} from '../services/reservationService';
import { allocateBestTable } from '../utils/tableAllocation';
import { getTodayIsoDate } from '../utils/timeUtils';

function loadFromStorage(key, fallbackFactory) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallbackFactory();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : fallbackFactory();
  } catch {
    return fallbackFactory();
  }
}

function buildTableLabel(tableId, tables) {
  if (!tableId) return '';
  const t = tables.find((item) => item.id === tableId);
  return t ? `Table ${t.tableNumber} (${t.capacity} seats, ${t.zone})` : '';
}

export function useRestaurantData() {
  const [tables, setTables] = useState(() =>
    loadFromStorage(TABLES_STORAGE_KEY, getInitialTables)
  );
  const [reservations, setReservations] = useState(() =>
    loadFromStorage(RESERVATIONS_STORAGE_KEY, getInitialReservations)
  );
  const [notificationLogs, setNotificationLogs] = useState([]);
  const [serverInfo, setServerInfo] = useState({
    online: false,
    restaurant: {
      name: 'SmartSeat Bistro',
      address: '42 Harborview Avenue, Suite 100',
      phone: '+1-555-019-2834',
      timezone: 'Asia/Kolkata',
    },
    providerReadiness: {
      emailConfigured: false,
      smsEnabled: false,
      smsConfigured: false,
      whatsappConfigured: false,
    },
    features: {
      smsEnabled: false,
    },
  });

  // Synchronous refs eliminate stale-closure race conditions on rapid double-clicks
  const tablesRef = useRef(tables);
  const reservationsRef = useRef(reservations);

  const refreshNotificationLogs = useCallback(async () => {
    const res = await fetchNotificationLogs();
    if (res?.ok && Array.isArray(res.logs)) {
      setNotificationLogs(res.logs);
    }
    return res;
  }, []);

  function scheduleLogsRefresh() {
    refreshNotificationLogs();
    window.setTimeout(() => {
      refreshNotificationLogs();
    }, 650);
  }

  useEffect(() => {
    let active = true;
    async function initServerSync() {
      const health = await fetchServerHealth();
      if (active && health?.ok) {
        setServerInfo({
          online: true,
          restaurant: health.restaurant,
          providerReadiness: health.providerReadiness,
          features: health.features || { smsEnabled: false },
        });
      }
      const enriched = reservationsRef.current.map((r) => ({
        ...r,
        tableLabel: buildTableLabel(r.tableId, tablesRef.current),
      }));
      await syncReservationsToServer(enriched, tablesRef.current);
      if (active) {
        await refreshNotificationLogs();
      }
    }
    initServerSync();
    return () => {
      active = false;
    };
  }, [refreshNotificationLogs]);

  function commitTables(nextTables) {
    tablesRef.current = nextTables;
    persistTables(nextTables);
    setTables(nextTables);
    syncTablesToServer(nextTables);
  }

  function commitReservations(nextReservations) {
    reservationsRef.current = nextReservations;
    persistReservations(nextReservations);
    setReservations(nextReservations);
  }

  const tableMap = useMemo(() => {
    const map = new Map();
    tables.forEach((t) => map.set(t.id, t));
    return map;
  }, [tables]);

  const logsByReservation = useMemo(() => {
    const grouped = new Map();
    for (const log of notificationLogs) {
      const list = grouped.get(log.reservationId) || [];
      list.push(log);
      grouped.set(log.reservationId, list);
    }
    return grouped;
  }, [notificationLogs]);

  const stats = useMemo(() => {
    const today = getTodayIsoDate();
    const totalTables = tables.length;
    const availableTables = tables.filter((t) => t.status === 'AVAILABLE').length;
    const reservedTables = tables.filter((t) => t.status === 'RESERVED').length;
    const occupiedTables = tables.filter((t) => t.status === 'OCCUPIED').length;
    const cleaningTables = tables.filter((t) => t.status === 'CLEANING').length;

    const todaysActiveReservations = reservations.filter(
      (r) => r.date === today && r.status !== 'CANCELLED'
    );
    const todaysReservations = todaysActiveReservations.length;
    const todaysConfirmed = todaysActiveReservations.filter(
      (r) => r.status === 'CONFIRMED'
    ).length;
    const todaysSeated = todaysActiveReservations.filter(
      (r) => r.status === 'SEATED'
    ).length;
    const waitlistedCount = reservations.filter(
      (r) => r.status === 'WAITLISTED'
    ).length;

    const totalSeats = tables.reduce((sum, t) => sum + t.capacity, 0);
    const seatedGuests = reservations
      .filter((r) => r.status === 'SEATED')
      .reduce((sum, r) => sum + Number(r.guests || 0), 0);
    const occupiedCapacity = tables
      .filter((t) => t.status === 'OCCUPIED')
      .reduce((sum, t) => sum + t.capacity, 0);

    const occupancyRate =
      totalTables > 0 ? Math.round((occupiedTables / totalTables) * 100) : 0;
    const utilizationRate =
      totalTables > 0
        ? Math.round(((occupiedTables + reservedTables) / totalTables) * 100)
        : 0;

    return {
      totalTables,
      availableTables,
      reservedTables,
      occupiedTables,
      cleaningTables,
      todaysReservations,
      todaysConfirmed,
      todaysSeated,
      waitlistedCount,
      totalSeats,
      seatedGuests,
      occupiedCapacity,
      occupancyRate,
      utilizationRate,
    };
  }, [tables, reservations]);

  function updateTableStatus(tableId, nextStatus) {
    const nextTables = tablesRef.current.map((table) =>
      table.id === tableId ? { ...table, status: nextStatus } : table
    );
    commitTables(nextTables);
  }

  function createReservation(input) {
    const currentTables = tablesRef.current;
    const currentReservations = reservationsRef.current;

    const result = createValidatedReservation({
      input,
      tables: currentTables,
      reservations: currentReservations,
    });

    if (!result.ok) {
      return result;
    }

    commitReservations(result.reservations);

    const today = getTodayIsoDate();
    const { reservation } = result;
    if (
      reservation.status !== 'WAITLISTED' &&
      reservation.date === today &&
      reservation.tableId
    ) {
      const nextTables = currentTables.map((t) =>
        t.id === reservation.tableId && t.status === 'AVAILABLE'
          ? { ...t, status: 'RESERVED' }
          : t
      );
      commitTables(nextTables);
    }

    const enriched = {
      ...reservation,
      tableLabel: buildTableLabel(reservation.tableId, currentTables),
      timezone: serverInfo.restaurant?.timezone || 'Asia/Kolkata',
    };
    triggerCreatedNotification({
      reservation: enriched,
      preferences: input.preferences,
    }).then(() => scheduleLogsRefresh());

    return result;
  }

  function updateReservation(reservationId, updates) {
    const currentTables = tablesRef.current;
    const currentReservations = reservationsRef.current;
    const previous = currentReservations.find((r) => r.id === reservationId);

    const result = updateValidatedReservation({
      reservationId,
      updates,
      tables: currentTables,
      reservations: currentReservations,
    });

    if (!result.ok) {
      return result;
    }

    commitReservations(result.reservations);

    const today = getTodayIsoDate();
    const { reservation } = result;
    if (
      reservation.date === today &&
      reservation.tableId &&
      reservation.status === 'CONFIRMED'
    ) {
      const nextTables = currentTables.map((t) =>
        t.id === reservation.tableId && t.status === 'AVAILABLE'
          ? { ...t, status: 'RESERVED' }
          : t
      );
      commitTables(nextTables);
    }

    if (previous) {
      const enrichedUpdated = {
        ...reservation,
        tableLabel: buildTableLabel(reservation.tableId, currentTables),
        timezone: serverInfo.restaurant?.timezone || 'Asia/Kolkata',
      };
      const enrichedPrev = {
        ...previous,
        tableLabel: buildTableLabel(previous.tableId, currentTables),
      };
      triggerModifiedNotification({
        previous: enrichedPrev,
        updated: enrichedUpdated,
        preferences: updates.preferences,
      }).then(() => scheduleLogsRefresh());
    }

    return result;
  }

  function checkInReservation(reservationId) {
    const currentReservations = reservationsRef.current;
    const currentTables = tablesRef.current;
    const target = currentReservations.find((r) => r.id === reservationId);
    if (!target) return { ok: false, error: 'Reservation not found.' };
    if (target.status !== 'CONFIRMED') {
      return { ok: false, error: 'Only confirmed reservations can be checked in.' };
    }
    if (!target.tableId) {
      return { ok: false, error: 'Assign a table before checking in this party.' };
    }

    const table = currentTables.find((t) => t.id === target.tableId);
    if (!table) return { ok: false, error: 'Assigned table not found.' };

    const otherSeated = currentReservations.find(
      (r) =>
        r.id !== reservationId &&
        r.tableId === target.tableId &&
        r.status === 'SEATED'
    );
    if (otherSeated || table.status === 'OCCUPIED') {
      return {
        ok: false,
        error: `Table ${table.tableNumber} is currently OCCUPIED. Check out the previous party first.`,
      };
    }

    if (table.status === 'CLEANING') {
      return {
        ok: false,
        error: `Table ${table.tableNumber} is marked CLEANING. Update it to Available before check-in.`,
      };
    }

    const nextReservations = currentReservations.map((r) =>
      r.id === reservationId ? { ...r, status: 'SEATED' } : r
    );
    const nextTables = currentTables.map((t) =>
      t.id === target.tableId ? { ...t, status: 'OCCUPIED' } : t
    );

    commitReservations(nextReservations);
    commitTables(nextTables);

    const seatedRecord = nextReservations.find((r) => r.id === reservationId);
    if (seatedRecord) {
      syncReservationsToServer([
        {
          ...seatedRecord,
          tableLabel: buildTableLabel(seatedRecord.tableId, nextTables),
        },
      ]);
    }

    return { ok: true, table };
  }

  function checkOutReservation(reservationId) {
    const currentReservations = reservationsRef.current;
    const currentTables = tablesRef.current;
    const target = currentReservations.find((r) => r.id === reservationId);
    if (!target) return { ok: false, error: 'Reservation not found.' };
    if (target.status !== 'SEATED') {
      return { ok: false, error: 'Only seated parties can be checked out.' };
    }

    const nextReservations = currentReservations.map((r) =>
      r.id === reservationId ? { ...r, status: 'COMPLETED' } : r
    );
    commitReservations(nextReservations);

    if (target.tableId) {
      const nextTables = currentTables.map((t) =>
        t.id === target.tableId ? { ...t, status: 'CLEANING' } : t
      );
      commitTables(nextTables);
    }

    const completedRecord = nextReservations.find((r) => r.id === reservationId);
    if (completedRecord) {
      syncReservationsToServer([
        {
          ...completedRecord,
          tableLabel: buildTableLabel(completedRecord.tableId, currentTables),
        },
      ]);
    }

    return { ok: true, table: currentTables.find((t) => t.id === target.tableId) };
  }

  function cancelReservation(reservationId, cancellationReason = '') {
    const currentReservations = reservationsRef.current;
    const currentTables = tablesRef.current;
    const target = currentReservations.find((r) => r.id === reservationId);
    if (!target) return { ok: false, error: 'Reservation not found.' };

    const cleanReason = String(cancellationReason || '').trim();
    const nextReservations = currentReservations.map((r) =>
      r.id === reservationId
        ? { ...r, status: 'CANCELLED', cancellationReason: cleanReason }
        : r
    );
    commitReservations(nextReservations);

    const today = getTodayIsoDate();
    if (target.tableId && target.date === today) {
      const hasOtherTodayConfirmed = nextReservations.some(
        (r) =>
          r.id !== reservationId &&
          r.tableId === target.tableId &&
          r.date === today &&
          r.status === 'CONFIRMED'
      );
      if (!hasOtherTodayConfirmed) {
        const nextTables = currentTables.map((t) =>
          t.id === target.tableId && t.status === 'RESERVED'
            ? { ...t, status: 'AVAILABLE' }
            : t
        );
        commitTables(nextTables);
      }
    }

    const cancelledRecord = {
      ...target,
      status: 'CANCELLED',
      cancellationReason: cleanReason,
      tableLabel: buildTableLabel(target.tableId, currentTables),
      timezone: serverInfo.restaurant?.timezone || 'Asia/Kolkata',
    };
    triggerCancelledNotification({
      reservation: cancelledRecord,
      cancellationReason: cleanReason,
    }).then(() => scheduleLogsRefresh());

    return { ok: true };
  }

  function promoteWaitlistReservation(reservationId) {
    const currentReservations = reservationsRef.current;
    const currentTables = tablesRef.current;
    const target = currentReservations.find((r) => r.id === reservationId);
    if (!target || target.status !== 'WAITLISTED') {
      return { ok: false, error: 'Waitlisted reservation not found.' };
    }

    const allocation = allocateBestTable({
      tables: currentTables,
      reservations: currentReservations,
      guests: target.guests,
      date: target.date,
      startTime: target.startTime,
      endTime: target.endTime,
      excludeReservationId: target.id,
    });

    if (!allocation.bestTable) {
      return {
        ok: false,
        error: `No free table for ${target.guests} guests on ${target.date} (${target.startTime}–${target.endTime}) yet.`,
      };
    }

    const assignedTable = allocation.bestTable;
    const updateResult = updateValidatedReservation({
      reservationId,
      updates: { status: 'CONFIRMED', tableId: assignedTable.id },
      tables: currentTables,
      reservations: currentReservations,
    });

    if (!updateResult.ok) {
      return updateResult;
    }

    commitReservations(updateResult.reservations);

    if (target.date === getTodayIsoDate()) {
      const nextTables = currentTables.map((t) =>
        t.id === assignedTable.id && t.status === 'AVAILABLE'
          ? { ...t, status: 'RESERVED' }
          : t
      );
      commitTables(nextTables);
    }

    triggerModifiedNotification({
      previous: { ...target, tableLabel: '' },
      updated: {
        ...updateResult.reservation,
        tableLabel: buildTableLabel(assignedTable.id, currentTables),
        timezone: serverInfo.restaurant?.timezone || 'Asia/Kolkata',
      },
    }).then(() => scheduleLogsRefresh());

    return { ok: true, table: assignedTable };
  }

  function markNoShowReservation(reservationId) {
    const currentReservations = reservationsRef.current;
    const currentTables = tablesRef.current;
    const target = currentReservations.find((r) => r.id === reservationId);
    if (!target) return { ok: false, error: 'Reservation not found.' };
    if (target.status !== 'CONFIRMED') {
      return {
        ok: false,
        error: 'Only confirmed reservations can be marked No-Show.',
      };
    }

    const nextReservations = currentReservations.map((r) =>
      r.id === reservationId ? { ...r, status: 'NO_SHOW' } : r
    );
    commitReservations(nextReservations);

    const today = getTodayIsoDate();
    if (target.tableId && target.date === today) {
      const hasOtherTodayConfirmed = nextReservations.some(
        (r) =>
          r.id !== reservationId &&
          r.tableId === target.tableId &&
          r.date === today &&
          r.status === 'CONFIRMED'
      );
      if (!hasOtherTodayConfirmed) {
        const nextTables = currentTables.map((t) =>
          t.id === target.tableId && t.status === 'RESERVED'
            ? { ...t, status: 'AVAILABLE' }
            : t
        );
        commitTables(nextTables);
      }
    }

    const updatedRecord = nextReservations.find((r) => r.id === reservationId);
    if (updatedRecord) {
      syncReservationsToServer([
        {
          ...updatedRecord,
          tableLabel: buildTableLabel(updatedRecord.tableId, currentTables),
        },
      ]);
    }

    return { ok: true };
  }

  async function retryNotification(logId) {
    const res = await retryNotificationLog(logId);
    await refreshNotificationLogs();
    return res;
  }

  function resetDemoData() {
    const freshTables = getInitialTables();
    const freshReservations = getInitialReservations();
    commitTables(freshTables);
    commitReservations(freshReservations);
    syncReservationsToServer(
      freshReservations.map((r) => ({
        ...r,
        tableLabel: buildTableLabel(r.tableId, freshTables),
      })),
      freshTables
    ).then(() => refreshNotificationLogs());
  }

  return {
    tables,
    tableMap,
    reservations,
    stats,
    serverInfo,
    notificationLogs,
    logsByReservation,
    refreshNotificationLogs,
    retryNotification,
    updateTableStatus,
    createReservation,
    updateReservation,
    checkInReservation,
    checkOutReservation,
    cancelReservation,
    markNoShowReservation,
    promoteWaitlistReservation,
    resetDemoData,
  };
}
