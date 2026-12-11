import { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { BookingConfirmationModal } from './components/BookingConfirmationModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { CustomerNotificationsModal } from './components/CustomerNotificationsModal';
import { DashboardView } from './components/DashboardView';
import { FloorPlanView } from './components/FloorPlanView';
import { ReservationModal } from './components/ReservationModal';
import { ReservationsView } from './components/ReservationsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useRestaurantData } from './hooks/useRestaurantData';

const CANCEL_REASON_PRESETS = [
  'Customer requested cancellation',
  'Schedule conflict',
  'Party size change',
  'No-show',
];

export default function App() {
  const {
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
  } = useRestaurantData();

  const [activeView, setActiveView] = useState('dashboard');
  const [analyticsSyncVersion, setAnalyticsSyncVersion] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalState, setModalState] = useState({
    open: false,
    reservation: null,
    preselectedTableId: null,
  });

  const [confirmedReceipt, setConfirmedReceipt] = useState(null);
  const [notifModalState, setNotifModalState] = useState({
    open: false,
    mobile: '',
    email: '',
    customerName: '',
    reservationId: '',
  });

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASON_PRESETS[0]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [toast, setToast] = useState(null);

  function showToast(message, type = 'success') {
    setToast({ message, type });
    window.clearTimeout(window.__smartSeatToastTimer);
    window.__smartSeatToastTimer = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }

  function handleSearchChange(value) {
    setSearchQuery(value);
    if (
      value.trim() !== '' &&
      (activeView === 'dashboard' || activeView === 'floor')
    ) {
      setActiveView('reservations');
    }
  }

  function handleOpenNewReservation(preselectedTableId = null) {
    setModalState({
      open: true,
      reservation: null,
      preselectedTableId,
    });
  }

  function handleOpenEditReservation(reservation) {
    setModalState({
      open: true,
      reservation,
      preselectedTableId: null,
    });
  }

  function handleCloseModal() {
    setModalState({
      open: false,
      reservation: null,
      preselectedTableId: null,
    });
  }

  function handleOpenNotifications(reservation = null) {
    setNotifModalState({
      open: true,
      mobile: reservation?.mobileNumber || '',
      email: reservation?.email || '',
      customerName: reservation?.customerName || '',
      reservationId: reservation?.id || '',
    });
  }

  function handleSaveReservation(payload) {
    const isEdit = Boolean(modalState.reservation);
    const result = isEdit
      ? updateReservation(modalState.reservation.id, payload)
      : createReservation(payload);

    if (!result.ok) {
      return result;
    }

    handleCloseModal();
    if (isEdit) {
      showToast(`Reservation for ${payload.customerName} updated.`);
    } else {
      setConfirmedReceipt(result.reservation);
      if (payload.status === 'WAITLISTED') {
        showToast(`${payload.customerName} added to the waitlist.`);
      } else {
        const assigned = tableMap.get(result.reservation.tableId);
        showToast(
          assigned
            ? `Confirmed ${payload.customerName} at Table ${assigned.tableNumber}.`
            : `Reservation created for ${payload.customerName}.`
        );
      }
    }
    return result;
  }

  function handleUpdateTableStatus(tableId, nextStatus) {
    const table = tableMap.get(tableId);
    updateTableStatus(tableId, nextStatus);
    if (table) {
      showToast(`Table ${table.tableNumber} marked as ${nextStatus}.`);
    }
  }

  function handleCheckIn(reservationId) {
    const result = checkInReservation(reservationId);
    if (!result.ok) {
      showToast(result.error, 'error');
      return;
    }
    showToast(
      `Guest checked in — Table ${result.table.tableNumber} is now OCCUPIED.`
    );
  }

  function handleCheckOut(reservationId) {
    const result = checkOutReservation(reservationId);
    if (!result.ok) {
      showToast(result.error, 'error');
      return;
    }
    showToast(
      result.table
        ? `Guest checked out — Table ${result.table.tableNumber} marked CLEANING.`
        : 'Guest checked out.'
    );
  }

  function handleMarkNoShow(reservationId) {
    const result = markNoShowReservation(reservationId);
    if (!result.ok) {
      showToast(result.error, 'error');
      return;
    }
    setAnalyticsSyncVersion((v) => v + 1);
    showToast('Reservation marked as No-Show.');
  }

  function handlePromoteWaitlist(reservationId) {
    const result = promoteWaitlistReservation(reservationId);
    if (!result.ok) {
      showToast(result.error, 'error');
      return;
    }
    showToast(
      `Waitlisted party confirmed at Table ${result.table.tableNumber}!`
    );
  }

  async function handleRetryNotification(logId) {
    const res = await retryNotification(logId);
    if (!res?.ok) {
      showToast(res?.error || 'Retry failed.', 'error');
      return res;
    }
    if (res.log?.status === 'FAILED') {
      showToast(res.log.failureReason || 'Retry failed.', 'error');
    } else {
      showToast(`Notification ${res.log?.status?.toLowerCase() || 'retried'}.`);
    }
    return res;
  }

  function handleRequestCancel(reservation) {
    setCancelReason(CANCEL_REASON_PRESETS[0]);
    setCancelTarget(reservation);
  }

  function handleConfirmCancel() {
    if (!cancelTarget) return;
    cancelReservation(cancelTarget.id, cancelReason);
    showToast(`Reservation for ${cancelTarget.customerName} cancelled.`);
    setCancelTarget(null);
  }

  function handleConfirmReset() {
    resetDemoData();
    setSearchQuery('');
    setDateFilter('');
    setStatusFilter('ALL');
    setResetConfirmOpen(false);
    setMobileNavOpen(false);
    showToast('Sample tables and reservations restored.');
  }

  const smsFeatureEnabled = Boolean(serverInfo.features?.smsEnabled);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        stats={stats}
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        onRequestReset={() => setResetConfirmOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeView={activeView}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          onNewReservation={() => handleOpenNewReservation(null)}
          onOpenPreferences={() => handleOpenNotifications(null)}
          onOpenMobileMenu={() => setMobileNavOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeView === 'dashboard' && (
            <DashboardView
              stats={stats}
              tables={tables}
              tableMap={tableMap}
              reservations={reservations}
              logsByReservation={logsByReservation}
              smsFeatureEnabled={smsFeatureEnabled}
              onNavigate={setActiveView}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
              onEditReservation={handleOpenEditReservation}
              onNewReservation={() => handleOpenNewReservation(null)}
              onRetryNotification={handleRetryNotification}
              onOpenNotifications={handleOpenNotifications}
            />
          )}

          {activeView === 'floor' && (
            <FloorPlanView
              tables={tables}
              reservations={reservations}
              onUpdateTableStatus={handleUpdateTableStatus}
              onBookTable={(tableId) => handleOpenNewReservation(tableId)}
            />
          )}

          {(activeView === 'reservations' || activeView === 'waitlist') && (
            <ReservationsView
              mode={activeView === 'waitlist' ? 'waitlist' : 'all'}
              reservations={reservations}
              tableMap={tableMap}
              logsByReservation={logsByReservation}
              smsFeatureEnabled={smsFeatureEnabled}
              searchQuery={searchQuery}
              dateFilter={dateFilter}
              statusFilter={statusFilter}
              onDateFilterChange={setDateFilter}
              onStatusFilterChange={setStatusFilter}
              onClearFilters={() => {
                setSearchQuery('');
                setDateFilter('');
                setStatusFilter('ALL');
              }}
              onNewReservation={() => handleOpenNewReservation(null)}
              onEditReservation={handleOpenEditReservation}
              onCancelReservation={handleRequestCancel}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
              onMarkNoShow={handleMarkNoShow}
              onPromoteWaitlist={handlePromoteWaitlist}
              onRetryNotification={handleRetryNotification}
              onOpenNotifications={handleOpenNotifications}
            />
          )}

          {activeView === 'analytics' && (
            <AnalyticsView
              restaurantTimezone={serverInfo.restaurant?.timezone || 'Asia/Kolkata'}
              syncVersion={analyticsSyncVersion + reservations.length + tables.length}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Booking / Edit Modal */}
      {modalState.open && (
        <ReservationModal
          key={
            modalState.reservation?.id ||
            `new-${modalState.preselectedTableId || 'auto'}`
          }
          initialReservation={modalState.reservation}
          preselectedTableId={modalState.preselectedTableId}
          tables={tables}
          reservations={reservations}
          smsFeatureEnabled={smsFeatureEnabled}
          onClose={handleCloseModal}
          onSubmit={handleSaveReservation}
        />
      )}

      {/* Booking Confirmation & Notification Status */}
      <BookingConfirmationModal
        reservation={confirmedReceipt}
        table={
          confirmedReceipt?.tableId
            ? tableMap.get(confirmedReceipt.tableId)
            : null
        }
        restaurant={serverInfo.restaurant}
        logs={notificationLogs}
        smsFeatureEnabled={smsFeatureEnabled}
        onRefreshLogs={refreshNotificationLogs}
        onOpenPreferences={(res) => handleOpenNotifications(res)}
        onClose={() => setConfirmedReceipt(null)}
      />

      {/* Customer Notification Preferences & History */}
      {notifModalState.open && (
        <CustomerNotificationsModal
          key={`${notifModalState.reservationId}-${notifModalState.mobile}`}
          initialMobile={notifModalState.mobile}
          initialEmail={notifModalState.email}
          initialCustomerName={notifModalState.customerName}
          reservationId={notifModalState.reservationId}
          smsFeatureEnabled={smsFeatureEnabled}
          onRetryNotification={handleRetryNotification}
          onClose={() => {
            setNotifModalState({
              open: false,
              mobile: '',
              email: '',
              customerName: '',
              reservationId: '',
            });
            refreshNotificationLogs();
          }}
        />
      )}

      {/* Cancel Reservation Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancel Reservation"
        message={
          cancelTarget
            ? `Are you sure you want to cancel the reservation for ${cancelTarget.customerName} (${cancelTarget.guests} guests on ${cancelTarget.date})?`
            : ''
        }
        confirmLabel="Yes, Cancel Reservation"
        cancelLabel="Keep Booking"
        variant="danger"
        reasonLabel="Cancellation Reason (sent to customer)"
        reasonValue={cancelReason}
        onReasonChange={setCancelReason}
        reasonPresets={CANCEL_REASON_PRESETS}
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
      />

      {/* Reset Demo Data Confirmation */}
      <ConfirmDialog
        isOpen={resetConfirmOpen}
        title="Reset Sample Data"
        message="This will restore the default 10 restaurant tables and sample reservations, discarding your local changes."
        confirmLabel="Reset Data"
        cancelLabel="Cancel"
        variant="warning"
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={handleConfirmReset}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 bottom-5 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-xl ${
            toast.type === 'error'
              ? 'border border-rose-200 bg-rose-600 text-white'
              : 'border border-slate-700 bg-slate-900 text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-100" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
