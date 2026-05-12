export type DoctorReview = {
  _id: string;
  patientName: string;
  rating: number;
  review: string;
};

export type Slot = {
  startTime: string;
  endTime: string;
  status: 'available' | 'booked';
};

export type DoctorBooking = {
  _id: string;
  patientName: string;
  patientAge: number;
  patientMobile: string;
  slotStartTime: string;
  slotEndTime: string;
  status: 'booked' | 'done' | 'canceled';
};

export type Appointment = {
  _id: string;
  doctorName: string;
  doctorImageUrl?: string;
  doctorRating?: number;
  doctorRatingCount?: number;
  doctorReviews?: DoctorReview[];
  title: string;
  specialization: string;
  description: string;
  clinicAddress: string;
  date: string;
  startTime: string;
  endTime: string;
  slotDuration: number;
  consultFees: number;
  slots: Slot[];
  bookings: DoctorBooking[];
};

export type MyBooking = {
  appointmentId: string;
  bookingId: string;
  doctorName: string;
  doctorImageUrl?: string;
  title: string;
  specialization: string;
  clinicAddress: string;
  date: string;
  slotStartTime: string;
  slotEndTime: string;
  status: 'booked' | 'canceled' | 'done';
  reviewed?: boolean;
  consultFees: number;
};

export type PatientNotification = {
  notificationId: string;
  appointmentId: string;
  bookingId: string;
  title: string;
  doctorName: string;
  doctorImageUrl?: string;
  specialization: string;
  clinicAddress: string;
  date: string;
  slotStartTime: string;
  slotEndTime: string;
  status: 'done';
  reviewed?: boolean;
  message: string;
};

export type ReviewDraft = {
  rating: string;
  review: string;
};

export const specializationOptions = [
  '',
  'Cardiologist',
  'Dermatologist',
  'Dentist',
  'ENT',
  'General Physician',
  'Gynecologist',
  'Neurologist',
  'Orthopedic',
  'Pediatrician',
  'Psychiatrist',
];

export const formatDate = (rawDate: string) => {
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return rawDate;
  }
  return parsed.toLocaleDateString();
};
