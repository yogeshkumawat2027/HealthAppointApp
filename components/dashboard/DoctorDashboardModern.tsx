import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';

import { API_BASE_URL } from '@/constants/api';
import type { AuthSession } from '@/lib/auth-session';

import { type Appointment, formatDate, specializationOptions } from './types';

const socketIoClient = require('socket.io-client/dist/socket.io.js') as typeof import('socket.io-client');
const { io } = socketIoClient;
type Socket = import('socket.io-client').Socket;

type DoctorTab = 'home' | 'create' | 'profile';

type DoctorDashboardProps = {
  session: AuthSession;
  onLogout: () => Promise<void> | void;
};

const apiAppointments = `${API_BASE_URL}/api/appointments`;

const formatFilterDate = (value: Date) => value.toISOString().slice(0, 10);

const theme = {
  bg: '#F2FBF8',
  panel: '#FFFFFF',
  panelRaised: '#F4FAF8',
  border: '#D9EEE9',
  text: '#12312C',
  muted: '#61717A',
  accent: '#0B6B5C',
  accentStrong: '#16423C',
  gold: '#F1AA37',
  danger: '#D95C5C',
};

export function DoctorDashboard({ session, onLogout }: DoctorDashboardProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<DoctorTab>('home');
  const [dateFilter, setDateFilter] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showCreateDatePicker, setShowCreateDatePicker] = useState(false);
  const [showCreateSpecializationDropdown, setShowCreateSpecializationDropdown] = useState(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [markDoneBookingId, setMarkDoneBookingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState('');
  const [specialization, setSpecialization] = useState(session.user.specialization || 'General Physician');
  const [description, setDescription] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('14:00');
  const [slotDuration, setSlotDuration] = useState('10');
  const [consultFees, setConsultFees] = useState('500');

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${session.token}`,
    }),
    [session.token]
  );

  const selectedAppointment = useMemo(
    () => appointments.find((item) => item._id === selectedAppointmentId) || null,
    [appointments, selectedAppointmentId]
  );

  const selectedSlotBookings = useMemo(() => {
    if (!selectedAppointment) {
      return new Map<string, { patientName: string; status: 'booked' | 'done' | 'canceled' }>();
    }

    const map = new Map<string, { patientName: string; status: 'booked' | 'done' | 'canceled' }>();
    selectedAppointment.bookings.forEach((booking) => {
      if (booking.status !== 'canceled') {
        map.set(booking.slotStartTime, {
          patientName: booking.patientName,
          status: booking.status,
        });
      }
    });

    return map;
  }, [selectedAppointment]);

  const userInitials = useMemo(() => {
    const parts = session.user.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      return 'D';
    }
    return parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }, [session.user.name]);

  const doctorDisplayName = useMemo(() => {
    const trimmedName = session.user.name.trim();

    if (!trimmedName) {
      return 'Dr. Doctor';
    }

    if (trimmedName.toLowerCase().startsWith('dr. ') || trimmedName.toLowerCase().startsWith('dr ')) {
      return trimmedName;
    }

    return `Dr. ${trimmedName}`;
  }, [session.user.name]);

  const bookedCount = useMemo(
    () => appointments.reduce((sum, item) => sum + item.bookings.filter((booking) => booking.status === 'booked').length, 0),
    [appointments]
  );

  const doneCount = useMemo(
    () => appointments.reduce((sum, item) => sum + item.bookings.filter((booking) => booking.status === 'done').length, 0),
    [appointments]
  );

  const ratingSummary = useMemo(() => {
    const ratedAppointment = appointments.find((item) => typeof item.doctorRating === 'number');

    if (!ratedAppointment || typeof ratedAppointment.doctorRating !== 'number') {
      return null;
    }

    return {
      rating: ratedAppointment.doctorRating,
      count: ratedAppointment.doctorRatingCount || ratedAppointment.doctorReviews?.length || 0,
    };
  }, [appointments]);

  const loadDoctorAppointments = async (dateValue: string) => {
    const query = dateValue ? `?date=${encodeURIComponent(dateValue)}` : '';
    const response = await fetch(`${apiAppointments}/doctor/my${query}`, { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Could not load appointments');
    }

    const nextAppointments = (data.appointments || []) as Appointment[];
    setAppointments(nextAppointments);
    setSelectedAppointmentId((previous) => {
      if (nextAppointments.length === 0) {
        return null;
      }
      if (previous && nextAppointments.some((item) => item._id === previous)) {
        return previous;
      }
      return nextAppointments[0]._id;
    });
  };

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        await loadDoctorAppointments('');
      } catch (error) {
        Alert.alert('Doctor dashboard', error instanceof Error ? error.message : 'Failed to load appointments');
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    init();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (loading) {
      return;
    }

    const timer = setTimeout(() => {
      loadDoctorAppointments(dateFilter).catch(() => {
        setMessage('Could not refresh appointments');
      });
    }, 300);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilter, loading]);

  useEffect(() => {
    if (loading) {
      return;
    }

    const socket: Socket = io(API_BASE_URL, { transports: ['websocket'] });
    socket.on('appointments:updated', () => {
      loadDoctorAppointments(dateFilter).catch(() => {
        setMessage('Realtime sync failed');
      });
    });

    return () => {
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, dateFilter]);

  useEffect(() => {
    if (loading) {
      return;
    }

    const interval = setInterval(() => {
      loadDoctorAppointments(dateFilter).catch(() => {
        // Silent fallback refresh if socket update is missed.
      });
    }, 10000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, dateFilter]);

  const handleMarkDone = async (appointmentId: string, bookingId: string) => {
    try {
      setMarkDoneBookingId(bookingId);
      const response = await fetch(`${apiAppointments}/${appointmentId}/bookings/${bookingId}/done`, {
        method: 'PATCH',
        headers: authHeaders,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not update booking');
      }

      setMessage('Booking marked as done');
      await loadDoctorAppointments(dateFilter);
    } catch (error) {
      Alert.alert('Doctor action', error instanceof Error ? error.message : 'Please try again');
    } finally {
      setMarkDoneBookingId(null);
    }
  };

  const handleCreateAppointment = async () => {
    if (!title.trim() || !description.trim() || !clinicAddress.trim() || !date.trim()) {
      Alert.alert('Missing details', 'Please fill all required fields.');
      return;
    }

    setCreating(true);
    try {
      const response = await fetch(apiAppointments, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          title: title.trim(),
          specialization: specialization.trim() || 'General Physician',
          description: description.trim(),
          clinicAddress: clinicAddress.trim(),
          date: date.trim(),
          startTime: startTime.trim(),
          endTime: endTime.trim(),
          slotDuration: Number(slotDuration),
          consultFees: Number(consultFees),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not create appointment');
      }

      setMessage('Appointment created successfully');
      setTitle('');
      setDescription('');
      setClinicAddress('');
      setDate('');
      setStartTime('09:00');
      setEndTime('14:00');
      setSlotDuration('10');
      setConsultFees('500');
      setTab('home');
      await loadDoctorAppointments(dateFilter);
    } catch (error) {
      Alert.alert('Create appointment', error instanceof Error ? error.message : 'Please try again');
    } finally {
      setCreating(false);
    }
  };

  const avatar = session.user.imageUrl ? (
    <Image source={{ uri: session.user.imageUrl }} style={styles.avatarImage} />
  ) : (
    <View style={styles.avatarFallback}>
      <Text style={styles.avatarFallbackText}>{userInitials}</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loaderScreen}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.loaderText}>Loading dashboard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 112,
          gap: 14,
        }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View style={styles.brandBlock}>
            <Image source={require('../../assets/logo/HealthAppoint.png')} style={styles.logoImage} resizeMode="contain" />
            <View>
              <Text style={styles.brandTitle}>HealthAppoint</Text>
              <Text style={styles.brandSubtitle}>Welcome back {doctorDisplayName}</Text>
            </View>
          </View>
          <Pressable onPress={() => setTab('profile')} style={styles.avatarWrap}>
            {avatar}
          </Pressable>
        </View>

        {tab === 'home' ? (
          <View style={styles.heroStatsRow}>
            <View style={[styles.heroStatPill, styles.heroStatNeutral]}>
              <Text style={styles.heroStatValue}>{appointments.length}</Text>
              <Text style={styles.heroStatLabel}>Total appointments</Text>
            </View>
            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{bookedCount}</Text>
              <Text style={styles.heroStatLabel}>Booked patients</Text>
            </View>
            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{doneCount}</Text>
              <Text style={styles.heroStatLabel}>Done sessions</Text>
            </View>
          </View>
        ) : null}

        {message ? <Text style={styles.messageText}>{message}</Text> : null}

        {tab === 'home' ? (
          <>
            <View style={styles.surfaceCard}>
              <Text style={styles.sectionLabel}>FILTER BY DATE</Text>
              <View style={styles.filterRow}>
                <Pressable onPress={() => setShowDatePicker(true)} style={styles.calendarField}>
                  <Ionicons name="calendar-outline" size={18} color={theme.accent} />
                  <Text style={[styles.calendarFieldText, !dateFilter && styles.calendarFieldPlaceholder]}>
                    {dateFilter || 'Select date'}
                  </Text>
                </Pressable>
                <Pressable onPress={() => setDateFilter('')} style={styles.clearButton}>
                  <Text style={styles.clearText}>Clear</Text>
                </Pressable>
              </View>
            </View>

            {showDatePicker ? (
              <DateTimePicker
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                value={dateFilter ? new Date(dateFilter) : new Date()}
                onChange={(event, selectedDate) => {
                  if (Platform.OS !== 'ios') {
                    setShowDatePicker(false);
                  }

                  if (event.type === 'dismissed' || !selectedDate) {
                    return;
                  }

                  setDateFilter(formatFilterDate(selectedDate));
                }}
              />
            ) : null}

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionHeaderTitle}>Appointments</Text>
              <Text style={styles.sectionHeaderMeta}>{dateFilter ? `For ${dateFilter}` : 'All active sessions'}</Text>
            </View>

            {appointments.length === 0 ? (
              <View style={styles.emptySurface}>
                <Text style={styles.emptyTitle}>No appointments found</Text>
                <Text style={styles.emptyText}>Create your first appointment from the Create tab.</Text>
              </View>
            ) : (
              appointments.map((appointment) => {
                const selected = selectedAppointmentId === appointment._id;
                const availableSlots = appointment.slots.filter((slot) => slot.status === 'available').length;
                const bookedSlots = appointment.bookings.filter((booking) => booking.status === 'booked').length;

                return (
                  <Pressable
                    key={appointment._id}
                    onPress={() => setSelectedAppointmentId(appointment._id)}
                    style={[styles.appointmentCard, selected && styles.appointmentCardSelected]}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.cardTitleBlock}>
                        <Text style={styles.cardTitle}>{appointment.title}</Text>
                        <Text style={styles.cardMeta}>{appointment.specialization}</Text>
                      </View>
                      <View style={styles.cardDatePill}>
                        <Text style={styles.cardDatePillText}>{formatDate(appointment.date)}</Text>
                      </View>
                    </View>
                    <Text style={styles.cardMeta}>
                      {appointment.startTime} - {appointment.endTime} • Fees {appointment.consultFees}
                    </Text>
                    <Text style={styles.cardMeta}>{appointment.clinicAddress}</Text>
                    <View style={styles.cardStatsRow}>
                      <View style={styles.cardStat}>
                        <Text style={styles.cardStatValue}>{availableSlots}</Text>
                        <Text style={styles.cardStatLabel}>Available</Text>
                      </View>
                      <View style={styles.cardStat}>
                        <Text style={styles.cardStatValue}>{bookedSlots}</Text>
                        <Text style={styles.cardStatLabel}>Booked</Text>
                      </View>
                      <View style={styles.cardStat}>
                        <Text style={styles.cardStatValue}>{appointment.bookings.length}</Text>
                        <Text style={styles.cardStatLabel}>Patients</Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })
            )}

            {selectedAppointment ? (
              <View style={styles.surfaceCard}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionHeaderTitle}>Session details</Text>
                  <Text style={styles.sectionHeaderMeta}>{selectedAppointment.title}</Text>
                </View>

                {selectedAppointment.bookings.length === 0 ? (
                  <View style={styles.emptySurface}>
                    <Text style={styles.emptyTitle}>No bookings yet</Text>
                    <Text style={styles.emptyText}>Patients will appear here once they book a slot.</Text>
                  </View>
                ) : (
                  selectedAppointment.bookings.map((booking) => (
                    <View key={booking._id} style={styles.bookingItem}>
                      <View style={styles.bookingHeader}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.bookingName}>{booking.patientName}</Text>
                          <Text style={styles.bookingMeta}>
                            Age {booking.patientAge} • {booking.patientMobile}
                          </Text>
                          <Text style={styles.bookingMeta}>
                            Slot: {booking.slotStartTime} - {booking.slotEndTime}
                          </Text>
                        </View>
                        <View style={styles.bookingActions}>
                          <View
                            style={[
                              styles.statusPill,
                              booking.status === 'booked'
                                ? styles.statusBooked
                                : booking.status === 'done'
                                  ? styles.statusDone
                                  : styles.statusCanceled,
                            ]}>
                            <Text style={styles.statusText}>{booking.status}</Text>
                          </View>
                          {booking.status === 'booked' ? (
                            <Pressable
                              onPress={() => handleMarkDone(selectedAppointment._id, booking._id)}
                              disabled={markDoneBookingId === booking._id}
                              style={[styles.compactDoneButton, markDoneBookingId === booking._id && styles.compactDoneButtonDisabled]}>
                              {markDoneBookingId === booking._id ? (
                                <ActivityIndicator color="#FFFFFF" size="small" />
                              ) : (
                                <Text style={styles.compactDoneButtonText}>Mark done</Text>
                              )}
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                    </View>
                  ))
                )}

                <View style={styles.slotBlock}>
                  <Text style={styles.slotBlockTitle}>Slots</Text>
                  <View style={styles.slotGrid}>
                    {selectedAppointment.slots.map((slot) => {
                      const slotBooking = selectedSlotBookings.get(slot.startTime);
                      const isBooked = slot.status === 'booked';

                      return (
                        <View key={`${selectedAppointment._id}-${slot.startTime}`} style={[styles.slotItem, isBooked && styles.slotItemBooked]}>
                          <Text style={[styles.slotItemTime, isBooked && styles.slotItemTimeBooked]}>{slot.startTime}</Text>
                          {slotBooking ? (
                            <Text style={[styles.slotItemSub, isBooked && styles.slotItemSubBooked]} numberOfLines={1}>
                              {slotBooking.patientName}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </View>
              </View>
            ) : null}
          </>
        ) : null}

        {tab === 'create' ? (
          <View style={styles.surfaceCard}>
            <Text style={styles.sectionLabel}>CREATE APPOINTMENT</Text>
            <Text style={styles.surfaceTitle}>Build a new clinic slot</Text>
            <Text style={styles.surfaceHint}>Patients will see this session card exactly as it appears here.</Text>

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title"
              style={styles.input}
              placeholderTextColor="#89A39A"
            />
            <Text style={styles.fieldLabel}>Specialization</Text>
            <Pressable onPress={() => setShowCreateSpecializationDropdown((prev) => !prev)} style={styles.input}>
              <Text style={[styles.dropdownValueText, !specialization && styles.dropdownPlaceholderText]}>
                {specialization || 'Select specialization'}
              </Text>
            </Pressable>
            {showCreateSpecializationDropdown ? (
              <View style={styles.dropdownList}>
                {specializationOptions
                  .filter((item) => item)
                  .map((item) => {
                    const selected = item === specialization;
                    return (
                      <Pressable
                        key={item}
                        onPress={() => {
                          setSpecialization(item);
                          setShowCreateSpecializationDropdown(false);
                        }}
                        style={[styles.dropdownItem, selected && styles.dropdownItemActive]}>
                        <Text style={[styles.dropdownItemText, selected && styles.dropdownItemTextActive]}>{item}</Text>
                      </Pressable>
                    );
                  })}
              </View>
            ) : null}
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Description"
              style={[styles.input, styles.multilineInput]}
              multiline
              placeholderTextColor="#89A39A"
            />
            <TextInput
              value={clinicAddress}
              onChangeText={setClinicAddress}
              placeholder="Clinic address"
              style={styles.input}
              placeholderTextColor="#89A39A"
            />
            <Text style={styles.fieldLabel}>Date</Text>
            <Pressable onPress={() => setShowCreateDatePicker(true)} style={styles.calendarField}>
              <Ionicons name="calendar-outline" size={18} color={theme.accent} />
              <Text style={[styles.calendarFieldText, !date && styles.calendarFieldPlaceholder]}>{date || 'Select date'}</Text>
            </Pressable>
            {showCreateDatePicker ? (
              <DateTimePicker
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                value={date ? new Date(date) : new Date()}
                onChange={(event, selectedDate) => {
                  if (Platform.OS !== 'ios') {
                    setShowCreateDatePicker(false);
                  }

                  if (event.type === 'dismissed' || !selectedDate) {
                    return;
                  }

                  setDate(formatFilterDate(selectedDate));
                }}
              />
            ) : null}

            <View style={styles.doubleRow}>
              <View style={styles.halfInputWrap}>
                <Text style={styles.fieldLabel}>Start time</Text>
              <TextInput
                value={startTime}
                onChangeText={setStartTime}
                placeholder="Start time"
                style={[styles.input, styles.halfInput]}
                placeholderTextColor="#89A39A"
              />
              </View>
              <View style={styles.halfInputWrap}>
                <Text style={styles.fieldLabel}>End time</Text>
              <TextInput
                value={endTime}
                onChangeText={setEndTime}
                placeholder="End time"
                style={[styles.input, styles.halfInput]}
                placeholderTextColor="#89A39A"
              />
              </View>
            </View>

            <View style={styles.doubleRow}>
              <View style={styles.halfInputWrap}>
                <Text style={styles.fieldLabel}>Slot duration (min)</Text>
              <TextInput
                value={slotDuration}
                onChangeText={setSlotDuration}
                placeholder="Slot duration"
                keyboardType="number-pad"
                style={[styles.input, styles.halfInput]}
                placeholderTextColor="#89A39A"
              />
              </View>
              <View style={styles.halfInputWrap}>
                <Text style={styles.fieldLabel}>Price</Text>
                <View style={styles.priceInputWrap}>
                  <Text style={styles.pricePrefix}>Rs.</Text>
                  <TextInput
                    value={consultFees}
                    onChangeText={setConsultFees}
                    placeholder="Consult fees"
                    keyboardType="number-pad"
                    style={[styles.input, styles.halfInput, styles.priceInput]}
                    placeholderTextColor="#89A39A"
                  />
                </View>
              </View>
            </View>

            <Pressable onPress={handleCreateAppointment} disabled={creating} style={styles.primaryButton}>
              {creating ? <ActivityIndicator color={theme.bg} size="small" /> : <Text style={styles.primaryButtonText}>Create appointment</Text>}
            </Pressable>
          </View>
        ) : null}

        {tab === 'profile' ? (
          <View style={styles.profileCard}>
            <View style={styles.profileTopRow}>
              <View style={styles.profileAvatarWrap}>{avatar}</View>
              <View style={styles.profileTopText}>
                <Text style={styles.profileDoctorName}>Dr. {session.user.name}</Text>
                <Text style={styles.profileTopHint}>Professional profile and account details</Text>
                <Text style={styles.profileTopEmail}>{session.user.email}</Text>
              </View>
            </View>

            <View style={styles.profileInfoGrid}>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Rating</Text>
                <Text style={styles.profileInfoValue}>
                  {ratingSummary ? `${ratingSummary.rating.toFixed(1)} / 5` : 'No ratings yet'}
                </Text>
                <Text style={styles.profileInfoHint}>
                  {ratingSummary ? `${ratingSummary.count} reviews` : 'Ratings will appear after patient reviews'}
                </Text>
              </View>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Name</Text>
                <Text style={styles.profileInfoValue}>{session.user.name}</Text>
              </View>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Mobile</Text>
                <Text style={styles.profileInfoValue}>{session.user.mobileNumber || 'Not available'}</Text>
              </View>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Specialization</Text>
                <Text style={styles.profileInfoValue}>{session.user.specialization || 'General Physician'}</Text>
              </View>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Experience</Text>
                <Text style={styles.profileInfoValue}>{session.user.yearsOfExperience ?? 0} years</Text>
              </View>
            </View>

            {session.user.bio ? (
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Bio</Text>
                <Text style={styles.profileInfoValue}>{session.user.bio}</Text>
              </View>
            ) : null}

            <View style={styles.profileActionsRow}>
              <Pressable onPress={() => router.push('/complete-profile')} style={styles.profileEditButton}>
                <Text style={styles.profileEditText}>Edit profile</Text>
              </Pressable>
              <Pressable onPress={() => void onLogout()} style={styles.profileLogoutButton}>
                <Text style={styles.profileLogoutText}>Logout</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.bottomWrap, { paddingBottom: insets.bottom + 8 }]}> 
        <View style={styles.bottomBar}>
          {[
            { key: 'home', label: 'Home', icon: 'home-outline' },
            { key: 'create', label: 'Create', icon: 'add-circle-outline' },
            { key: 'profile', label: 'Profile', icon: 'person-outline' },
          ].map((item) => {
            const active = tab === item.key;
            return (
              <Pressable key={item.key} onPress={() => setTab(item.key as DoctorTab)} style={[styles.navItem, active && styles.navItemActive]}>
                <Ionicons name={item.icon as any} size={20} color={active ? theme.accent : '#8BA79F'} />
                <Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg,
  },
  loaderScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: theme.bg,
  },
  loaderText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  logoImage: {
    width: 56,
    height: 56,
  },
  brandTitle: {
    color: '#0B6B5C',
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 26,
  },
  brandSubtitle: {
    color: theme.muted,
    fontSize: 12,
    marginTop: 2,
    fontWeight: '600',
  },
  avatarWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#0B6B5C',
    backgroundColor: '#D9EEE9',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B6B5C',
  },
  avatarFallbackText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  heroCard: {
    borderRadius: 24,
    backgroundColor: theme.panel,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 16,
    gap: 14,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    alignItems: 'flex-start',
  },
  heroHeaderText: {
    flex: 1,
    gap: 4,
  },
  heroKicker: {
    color: theme.gold,
    letterSpacing: 2.4,
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  heroTitle: {
    color: theme.text,
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '900',
  },
  heroCopy: {
    color: theme.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  heroStatsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  heroStatPill: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: theme.panelRaised,
    borderWidth: 1,
    borderColor: theme.border,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 4,
  },
  heroStatNeutral: {
    backgroundColor: '#FFFFFF',
  },
  heroStatValue: {
    color: theme.text,
    fontSize: 22,
    lineHeight: 24,
    fontWeight: '900',
  },
  heroStatLabel: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  slotBlock: {
    gap: 10,
  },
  slotBlockTitle: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '800',
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotItem: {
    width: '31%',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    backgroundColor: '#F4FAF8',
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  slotItemBooked: {
    borderColor: '#CFD5D2',
    backgroundColor: '#ECEFEE',
  },
  slotItemTime: {
    color: '#0B6B5C',
    fontWeight: '800',
    fontSize: 13,
  },
  slotItemTimeBooked: {
    color: '#495B54',
  },
  slotItemSub: {
    color: '#61717A',
    fontSize: 10,
    fontWeight: '700',
  },
  slotItemSubBooked: {
    color: '#5D6A65',
  },
  messageText: {
    color: theme.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  surfaceCard: {
    borderRadius: 24,
    backgroundColor: theme.panel,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 14,
    gap: 12,
  },
  sectionLabel: {
    color: theme.accent,
    fontSize: 10,
    letterSpacing: 2.4,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  surfaceTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '900',
  },
  surfaceHint: {
    color: theme.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  calendarField: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  calendarFieldText: {
    flex: 1,
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },
  calendarFieldPlaceholder: {
    color: theme.muted,
    fontWeight: '600',
  },
  filterInput: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    color: theme.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  clearButton: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  clearText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 10,
  },
  sectionHeaderTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '900',
  },
  sectionHeaderMeta: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  appointmentCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    overflow: 'hidden',
  },
  appointmentCardSelected: {
    borderColor: 'rgba(30, 158, 103, 0.28)',
    backgroundColor: '#F7FCF9',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  cardTitleBlock: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '900',
  },
  cardMeta: {
    color: theme.muted,
    fontSize: 12,
    lineHeight: 16,
  },
  cardStatsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  cardStat: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: '#F4FAF8',
    borderWidth: 1,
    borderColor: theme.border,
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 2,
  },
  cardStatValue: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '900',
  },
  cardStatLabel: {
    color: theme.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  cardDatePill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(11, 107, 92, 0.14)',
    backgroundColor: 'rgba(11, 107, 92, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cardDatePillText: {
    color: theme.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  emptySurface: {
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.border,
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
  },
  emptyTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '800',
  },
  emptyText: {
    color: theme.muted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  bookingItem: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    padding: 12,
    gap: 8,
  },
  bookingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  bookingActions: {
    alignItems: 'flex-end',
    gap: 8,
  },
  bookingName: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '900',
  },
  bookingMeta: {
    color: theme.muted,
    fontSize: 12,
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  statusBooked: {
    backgroundColor: 'rgba(11, 107, 92, 0.08)',
    borderColor: 'rgba(11, 107, 92, 0.16)',
  },
  statusDone: {
    backgroundColor: 'rgba(17, 94, 81, 0.08)',
    borderColor: 'rgba(17, 94, 81, 0.16)',
  },
  statusCanceled: {
    backgroundColor: 'rgba(217, 92, 92, 0.08)',
    borderColor: 'rgba(217, 92, 92, 0.16)',
  },
  statusText: {
    color: theme.text,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  primaryButton: {
    marginTop: 2,
    borderRadius: 16,
    backgroundColor: theme.accent,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: theme.bg,
    fontSize: 14,
    fontWeight: '900',
  },
  compactDoneButton: {
    borderRadius: 12,
    backgroundColor: theme.accent,
    paddingVertical: 6,
    paddingHorizontal: 10,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactDoneButtonDisabled: {
    opacity: 0.7,
  },
  compactDoneButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    color: theme.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  dropdownValueText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  dropdownPlaceholderText: {
    color: '#89A39A',
  },
  dropdownList: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    marginTop: -4,
  },
  dropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#E7F2EE',
  },
  dropdownItemActive: {
    backgroundColor: '#EAF5F2',
  },
  dropdownItemText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  dropdownItemTextActive: {
    color: theme.accent,
    fontWeight: '800',
  },
  fieldLabel: {
    color: theme.text,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
  },
  multilineInput: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  doubleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfInputWrap: {
    flex: 1,
  },
  halfInput: {
    flex: 1,
  },
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
  },
  pricePrefix: {
    color: theme.text,
    fontSize: 13,
    fontWeight: '800',
    marginRight: 6,
  },
  priceInput: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
  },
  profileCard: {
    borderRadius: 26,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.panel,
    padding: 14,
    gap: 14,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  profileTopText: {
    flex: 1,
    gap: 4,
  },
  profileDoctorName: {
    color: theme.text,
    fontSize: 20,
    fontWeight: '900',
  },
  profileTopHint: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  profileTopEmail: {
    color: theme.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  profileAvatarWrap: {
    width: 72,
    height: 72,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#E9F6F2',
  },
  profileInfoGrid: {
    gap: 10,
  },
  profileInfoBlock: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#F6FAF8',
    padding: 12,
    gap: 4,
  },
  profileInfoLabel: {
    color: theme.accent,
    fontSize: 11,
    letterSpacing: 1.4,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  profileInfoValue: {
    color: theme.text,
    fontSize: 13,
    lineHeight: 19,
  },
  profileInfoHint: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  profileActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  profileEditButton: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  profileEditText: {
    color: theme.text,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  bottomWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 0,
    gap: 8,
  },
  bottomBar: {
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.98)',
    borderWidth: 1,
    borderColor: theme.border,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    paddingHorizontal: 8,
    shadowColor: '#A6DCC5',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  navItem: {
    alignItems: 'center',
    gap: 4,
    minWidth: 78,
    borderRadius: 18,
    paddingVertical: 8,
  },
  navItemActive: {
    backgroundColor: 'rgba(11, 107, 92, 0.08)',
  },
  navText: {
    color: '#7A8793',
    fontSize: 12,
    fontWeight: '700',
  },
  navTextActive: {
    color: theme.accent,
    fontWeight: '900',
  },
  profileLogoutButton: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: theme.accent,
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 4,
  },
  profileLogoutText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
