import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { API_BASE_URL } from '@/constants/api';
import type { AuthSession } from '@/lib/auth-session';

import { type Appointment, formatDate } from './types';

const socketIoClient = require('socket.io-client/dist/socket.io.js') as typeof import('socket.io-client');
const { io } = socketIoClient;
type Socket = import('socket.io-client').Socket;

type DoctorTab = 'home' | 'create' | 'profile';

type DoctorDashboardProps = {
  session: AuthSession;
  onLogout: () => Promise<void> | void;
};

const apiAppointments = `${API_BASE_URL}/api/appointments`;

export function DoctorDashboard({ session, onLogout }: DoctorDashboardProps) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<DoctorTab>('home');
  const [dateFilter, setDateFilter] = useState('');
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

  const bookedCount = useMemo(
    () => appointments.reduce((sum, item) => sum + item.bookings.filter((b) => b.status === 'booked').length, 0),
    [appointments]
  );

  const doneCount = useMemo(
    () => appointments.reduce((sum, item) => sum + item.bookings.filter((b) => b.status === 'done').length, 0),
    [appointments]
  );

  const loadDoctorAppointments = async (dateValue: string) => {
    const query = dateValue ? `?date=${encodeURIComponent(dateValue)}` : '';
    const response = await fetch(`${apiAppointments}/doctor/my${query}`, { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Could not load appointments');
    }

    const next = (data.appointments || []) as Appointment[];
    setAppointments(next);
    setSelectedAppointmentId((previous) => {
      if (next.length === 0) {
        return null;
      }
      if (previous && next.some((item) => item._id === previous)) {
        return previous;
      }
      return next[0]._id;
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
        <ActivityIndicator size="large" color="#0C8A6A" />
        <Text style={styles.loaderText}>Loading doctor dashboard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 106,
          gap: 12,
        }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <Image source={require('../../assets/logo/HealthAppoint.png')} style={styles.logoImage} resizeMode="contain" />
            <View>
              <Text style={styles.brandTop}>HEALTHAPPOINT</Text>
              <Text style={styles.brandName}>Dr. {session.user.name}</Text>
            </View>
          </View>
          <View style={styles.avatarWrap}>{avatar}</View>
        </View>

        {message ? <Text style={styles.messageText}>{message}</Text> : null}

        {tab === 'home' ? (
          <>
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { backgroundColor: '#0E98B6' }]}>
                <Text style={styles.statTitle}>TOTAL</Text>
                <Text style={styles.statValue}>{appointments.length}</Text>
                <Text style={styles.statSub}>Appointments</Text>
              </View>
              <View style={[styles.statCard, { backgroundColor: '#255FEA' }]}>
                <Text style={styles.statTitle}>BOOKED</Text>
                <Text style={styles.statValue}>{bookedCount}</Text>
                <Text style={styles.statSub}>Patients</Text>
              </View>
              <View style={[styles.statCard, { backgroundColor: '#08A269' }]}>
                <Text style={styles.statTitle}>DONE</Text>
                <Text style={styles.statValue}>{doneCount}</Text>
                <Text style={styles.statSub}>Sessions</Text>
              </View>
            </View>

            <View style={styles.filterCard}>
              <Text style={styles.filterLabel}>Filter by date</Text>
              <View style={styles.filterRow}>
                <TextInput
                  value={dateFilter}
                  onChangeText={setDateFilter}
                  placeholder="yyyy-mm-dd"
                  style={styles.filterInput}
                  placeholderTextColor="#8C9AA4"
                />
                <Pressable onPress={() => setDateFilter('')} style={styles.clearButton}>
                  <Text style={styles.clearText}>Clear</Text>
                </Pressable>
              </View>
            </View>

            {appointments.map((appointment) => {
              const selected = selectedAppointmentId === appointment._id;
              return (
                <Pressable
                  key={appointment._id}
                  onPress={() => setSelectedAppointmentId(appointment._id)}
                  style={[styles.appointmentCard, selected && styles.appointmentCardSelected]}>
                  <Text style={styles.cardTitle}>{appointment.title}</Text>
                  <Text style={styles.cardMeta}>{appointment.specialization}</Text>
                  <Text style={styles.cardMeta}>
                    {formatDate(appointment.date)} | {appointment.startTime} - {appointment.endTime}
                  </Text>
                </Pressable>
              );
            })}

            {appointments.length === 0 ? <Text style={styles.emptyText}>No appointments for selected filter.</Text> : null}

            {selectedAppointment ? (
              <View style={styles.bookingCard}>
                <Text style={styles.bookingTitle}>Booking details</Text>
                {selectedAppointment.bookings.length === 0 ? (
                  <Text style={styles.emptyText}>No bookings yet.</Text>
                ) : (
                  selectedAppointment.bookings.map((booking) => (
                    <View key={booking._id} style={styles.bookingItem}>
                      <Text style={styles.bookingName}>{booking.patientName}</Text>
                      <Text style={styles.bookingMeta}>
                        Age {booking.patientAge} | {booking.patientMobile}
                      </Text>
                      <Text style={styles.bookingMeta}>
                        {booking.slotStartTime} - {booking.slotEndTime} | {booking.status}
                      </Text>
                      {booking.status === 'booked' ? (
                        <Pressable
                          onPress={() => handleMarkDone(selectedAppointment._id, booking._id)}
                          disabled={markDoneBookingId === booking._id}
                          style={styles.primaryButton}>
                          {markDoneBookingId === booking._id ? (
                            <ActivityIndicator color="#FFFFFF" size="small" />
                          ) : (
                            <Text style={styles.primaryButtonText}>Mark done</Text>
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </>
        ) : null}

        {tab === 'create' ? (
          <View style={styles.createCard}>
            <Text style={styles.createTitle}>Create appointment</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title"
              style={styles.input}
              placeholderTextColor="#8C9AA4"
            />
            <TextInput
              value={specialization}
              onChangeText={setSpecialization}
              placeholder="Specialization"
              style={styles.input}
              placeholderTextColor="#8C9AA4"
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Description"
              style={[styles.input, styles.multilineInput]}
              multiline
              placeholderTextColor="#8C9AA4"
            />
            <TextInput
              value={clinicAddress}
              onChangeText={setClinicAddress}
              placeholder="Clinic address"
              style={styles.input}
              placeholderTextColor="#8C9AA4"
            />
            <TextInput
              value={date}
              onChangeText={setDate}
              placeholder="Date (yyyy-mm-dd)"
              style={styles.input}
              placeholderTextColor="#8C9AA4"
            />

            <View style={styles.doubleRow}>
              <TextInput
                value={startTime}
                onChangeText={setStartTime}
                placeholder="Start time"
                style={[styles.input, styles.halfInput]}
                placeholderTextColor="#8C9AA4"
              />
              <TextInput
                value={endTime}
                onChangeText={setEndTime}
                placeholder="End time"
                style={[styles.input, styles.halfInput]}
                placeholderTextColor="#8C9AA4"
              />
            </View>

            <View style={styles.doubleRow}>
              <TextInput
                value={slotDuration}
                onChangeText={setSlotDuration}
                placeholder="Slot duration"
                keyboardType="number-pad"
                style={[styles.input, styles.halfInput]}
                placeholderTextColor="#8C9AA4"
              />
              <TextInput
                value={consultFees}
                onChangeText={setConsultFees}
                placeholder="Consult fees"
                keyboardType="number-pad"
                style={[styles.input, styles.halfInput]}
                placeholderTextColor="#8C9AA4"
              />
            </View>

            <Pressable onPress={handleCreateAppointment} disabled={creating} style={styles.primaryButton}>
              {creating ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.primaryButtonText}>Create appointment</Text>}
            </Pressable>
          </View>
        ) : null}

        {tab === 'profile' ? (
          <View style={styles.profileCard}>
            <Text style={styles.createTitle}>Doctor profile</Text>
            <Text style={styles.profileLine}>Name: {session.user.name}</Text>
            <Text style={styles.profileLine}>Email: {session.user.email}</Text>
            <Text style={styles.profileLine}>Specialization: {session.user.specialization || 'Not set'}</Text>
            <Text style={styles.profileLine}>Experience: {session.user.yearsOfExperience || 0} years</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.bottomWrap, { paddingBottom: insets.bottom + 8 }]}> 
        <View style={styles.bottomBar}>
          {[
            { key: 'home', label: 'Home', icon: 'home-outline' },
            { key: 'create', label: 'Create', icon: 'add' },
            { key: 'profile', label: 'Profile', icon: 'person-outline' },
          ].map((item) => {
            const active = tab === item.key;
            return (
              <Pressable key={item.key} onPress={() => setTab(item.key as DoctorTab)} style={styles.navItem}>
                <Ionicons name={item.icon as any} size={20} color={active ? '#0B8A6C' : '#687984'} />
                <Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable onPress={() => void onLogout()} style={styles.logoutButton}>
          <Text style={styles.logoutText}>Logout</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#EFF4F8',
  },
  loaderScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF4F8',
    gap: 10,
  },
  loaderText: {
    color: '#3E4E5A',
    fontSize: 14,
    fontWeight: '600',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoImage: {
    width: 52,
    height: 52,
  },
  brandTop: {
    color: '#066D85',
    letterSpacing: 2.2,
    fontSize: 12,
    fontWeight: '700',
  },
  brandName: {
    color: '#102235',
    fontSize: 34,
    fontWeight: '800',
    lineHeight: 38,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0D1722',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D1722',
  },
  avatarFallbackText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  messageText: {
    color: '#1A7F66',
    fontSize: 13,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  statTitle: {
    color: '#D8F0F8',
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '700',
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '800',
    lineHeight: 40,
  },
  statSub: {
    color: '#DDF7F2',
    fontSize: 14,
  },
  filterCard: {
    borderRadius: 14,
    backgroundColor: '#E9EFF4',
    borderWidth: 1,
    borderColor: '#D6E1EA',
    padding: 10,
    gap: 8,
  },
  filterLabel: {
    color: '#516777',
    fontSize: 13,
    letterSpacing: 2,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  filterInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#B8C6D2',
    backgroundColor: '#F8FBFD',
    color: '#1E3444',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 18,
    letterSpacing: 2,
  },
  clearButton: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#B8C6D2',
    backgroundColor: '#EDEFF2',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  clearText: {
    color: '#2D3E4B',
    fontSize: 18,
  },
  appointmentCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D5DFE7',
    backgroundColor: '#F5FAFE',
    padding: 12,
    gap: 4,
  },
  appointmentCardSelected: {
    borderColor: '#0F8DB3',
    backgroundColor: '#E8F5FD',
  },
  cardTitle: {
    color: '#102235',
    fontSize: 16,
    fontWeight: '700',
  },
  cardMeta: {
    color: '#526575',
    fontSize: 13,
  },
  emptyText: {
    color: '#526575',
    fontSize: 22,
    textAlign: 'center',
    paddingVertical: 12,
  },
  bookingCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D6E1EA',
    backgroundColor: '#F6FBFF',
    padding: 12,
    gap: 10,
  },
  bookingTitle: {
    color: '#102235',
    fontSize: 16,
    fontWeight: '700',
  },
  bookingItem: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D8E3EB',
    backgroundColor: '#FFFFFF',
    padding: 10,
    gap: 3,
  },
  bookingName: {
    color: '#132536',
    fontSize: 15,
    fontWeight: '700',
  },
  bookingMeta: {
    color: '#576A78',
    fontSize: 13,
  },
  primaryButton: {
    marginTop: 6,
    borderRadius: 10,
    backgroundColor: '#0B8A6C',
    paddingVertical: 10,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  createCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D6E1EA',
    backgroundColor: '#F6FBFF',
    padding: 12,
    gap: 10,
  },
  createTitle: {
    color: '#102235',
    fontSize: 18,
    fontWeight: '700',
  },
  input: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C9D7E3',
    backgroundColor: '#FFFFFF',
    color: '#1D3342',
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 86,
    textAlignVertical: 'top',
  },
  doubleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  halfInput: {
    flex: 1,
  },
  profileCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D6E1EA',
    backgroundColor: '#F6FBFF',
    padding: 12,
    gap: 8,
  },
  profileLine: {
    color: '#4D606E',
    fontSize: 14,
  },
  bottomWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 0,
    gap: 8,
  },
  bottomBar: {
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6E1EA',
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 8,
  },
  navItem: {
    alignItems: 'center',
    gap: 4,
    minWidth: 68,
  },
  navText: {
    color: '#687984',
    fontSize: 12,
    fontWeight: '600',
  },
  navTextActive: {
    color: '#0B8A6C',
    fontWeight: '700',
  },
  logoutButton: {
    borderRadius: 14,
    backgroundColor: '#102235',
    alignItems: 'center',
    paddingVertical: 11,
  },
  logoutText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
