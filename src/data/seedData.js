import { getTodayIsoDate, offsetIsoDate } from '../utils/timeUtils.js';

export const TABLE_STATUSES = ['AVAILABLE', 'RESERVED', 'OCCUPIED', 'CLEANING'];

export const RESERVATION_STATUSES = [
  'CONFIRMED',
  'SEATED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'WAITLISTED',
];

export const TABLE_STATUS_STYLES = {
  AVAILABLE: {
    label: 'Available',
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    dot: 'bg-emerald-500',
    cardBorder: 'border-emerald-200 hover:border-emerald-300',
    cardBg: 'bg-white',
    chairColor: 'bg-emerald-200',
  },
  RESERVED: {
    label: 'Reserved',
    badge: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20',
    dot: 'bg-amber-500',
    cardBorder: 'border-amber-200 hover:border-amber-300',
    cardBg: 'bg-amber-50/30',
    chairColor: 'bg-amber-200',
  },
  OCCUPIED: {
    label: 'Occupied',
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20',
    dot: 'bg-rose-500',
    cardBorder: 'border-rose-200 hover:border-rose-300',
    cardBg: 'bg-rose-50/35',
    chairColor: 'bg-rose-200',
  },
  CLEANING: {
    label: 'Cleaning',
    badge: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20',
    dot: 'bg-sky-500',
    cardBorder: 'border-sky-200 hover:border-sky-300',
    cardBg: 'bg-sky-50/35',
    chairColor: 'bg-sky-200',
  },
};

export const RESERVATION_STATUS_STYLES = {
  CONFIRMED: {
    label: 'Confirmed',
    badge: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20',
    dot: 'bg-amber-500',
  },
  SEATED: {
    label: 'Seated',
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    dot: 'bg-emerald-500',
  },
  COMPLETED: {
    label: 'Completed',
    badge: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/20',
    dot: 'bg-slate-400',
  },
  CANCELLED: {
    label: 'Cancelled',
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20',
    dot: 'bg-rose-500',
  },
  NO_SHOW: {
    label: 'No-Show',
    badge: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20',
    dot: 'bg-orange-500',
  },
  WAITLISTED: {
    label: 'Waitlisted',
    badge: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20',
    dot: 'bg-violet-500',
  },
};

export const DINING_ZONES = [
  'Window View',
  'Main Dining',
  'Corner Booths',
  'Patio Lounge',
];

export function getInitialTables() {
  return [
    { id: 't1', tableNumber: 'T1', capacity: 2, zone: 'Window View', status: 'OCCUPIED', shape: 'round' },
    { id: 't2', tableNumber: 'T2', capacity: 2, zone: 'Window View', status: 'AVAILABLE', shape: 'round' },
    { id: 't3', tableNumber: 'T3', capacity: 4, zone: 'Window View', status: 'RESERVED', shape: 'rect' },
    { id: 't4', tableNumber: 'T4', capacity: 4, zone: 'Main Dining', status: 'AVAILABLE', shape: 'rect' },
    { id: 't5', tableNumber: 'T5', capacity: 4, zone: 'Main Dining', status: 'OCCUPIED', shape: 'rect' },
    { id: 't6', tableNumber: 'T6', capacity: 6, zone: 'Main Dining', status: 'RESERVED', shape: 'rect' },
    { id: 't7', tableNumber: 'T7', capacity: 2, zone: 'Corner Booths', status: 'CLEANING', shape: 'booth' },
    { id: 't8', tableNumber: 'T8', capacity: 6, zone: 'Corner Booths', status: 'AVAILABLE', shape: 'booth' },
    { id: 't9', tableNumber: 'T9', capacity: 8, zone: 'Patio Lounge', status: 'RESERVED', shape: 'rect' },
    { id: 't10', tableNumber: 'T10', capacity: 4, zone: 'Patio Lounge', status: 'AVAILABLE', shape: 'round' },
  ];
}

export function getInitialReservations() {
  const today = getTodayIsoDate();
  const tomorrow = offsetIsoDate(1);

  return [
    {
      id: 'res-1',
      customerName: 'Elena Rostova',
      mobileNumber: '9876543210',
      guests: 2,
      date: today,
      startTime: '18:30',
      endTime: '20:00',
      tableId: 't1',
      specialRequests: 'Window seat for anniversary toast.',
      status: 'SEATED',
      createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    },
    {
      id: 'res-2',
      customerName: 'Marcus Vance',
      mobileNumber: '9823456711',
      guests: 4,
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't5',
      specialRequests: 'Nut allergy in party.',
      status: 'SEATED',
      createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    },
    {
      id: 'res-3',
      customerName: 'Priya Nair',
      mobileNumber: '9811223344',
      guests: 4,
      date: today,
      startTime: '19:30',
      endTime: '21:00',
      tableId: 't3',
      specialRequests: 'High chair needed for toddler.',
      status: 'CONFIRMED',
      createdAt: new Date(Date.now() - 3600000 * 6).toISOString(),
    },
    {
      id: 'res-4',
      customerName: 'David Kim',
      mobileNumber: '9899887766',
      guests: 6,
      date: today,
      startTime: '20:00',
      endTime: '21:30',
      tableId: 't6',
      specialRequests: 'Birthday dessert surprise after mains.',
      status: 'CONFIRMED',
      createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
    },
    {
      id: 'res-5',
      customerName: 'Sophia Chen',
      mobileNumber: '9845012398',
      guests: 8,
      date: today,
      startTime: '19:00',
      endTime: '21:00',
      tableId: 't9',
      specialRequests: 'Corporate team dinner, separate beverage bill.',
      status: 'CONFIRMED',
      createdAt: new Date(Date.now() - 3600000 * 7).toISOString(),
    },
    {
      id: 'res-6',
      customerName: 'Liam Gallagher',
      mobileNumber: '9871230987',
      guests: 2,
      date: today,
      startTime: '17:00',
      endTime: '18:15',
      tableId: 't7',
      specialRequests: 'Quiet corner booth.',
      status: 'COMPLETED',
      createdAt: new Date(Date.now() - 3600000 * 9).toISOString(),
    },
    {
      id: 'res-7',
      customerName: 'Ananya Verma',
      mobileNumber: '9833445566',
      guests: 8,
      date: today,
      startTime: '19:30',
      endTime: '21:00',
      tableId: null,
      specialRequests: 'Joined waitlist for patio 8-top.',
      status: 'WAITLISTED',
      createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    },
    {
      id: 'res-8',
      customerName: 'Oliver Grant',
      mobileNumber: '9866778899',
      guests: 4,
      date: tomorrow,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't4',
      specialRequests: 'Vegetarian tasting menu inquiry.',
      status: 'CONFIRMED',
      createdAt: new Date(Date.now() - 3600000 * 1).toISOString(),
    },
  ];
}
