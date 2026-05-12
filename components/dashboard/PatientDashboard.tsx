import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { API_BASE_URL } from '@/constants/api';
import type { AuthSession } from '@/lib/auth-session';

import {
  type Appointment,
  formatDate,
  type MyBooking,
  type PatientNotification,
  type ReviewDraft,
  specializationOptions,
} from './types';

import { GROQ_API_KEY, GROQ_API_URL, GROQ_MODEL } from '@/constants/api';

const socketIoClient = require('socket.io-client/dist/socket.io.js') as typeof import('socket.io-client');
const { io } = socketIoClient;
type Socket = import('socket.io-client').Socket;

const apiAppointments = `${API_BASE_URL}/api/appointments`;

type PatientTab = 'home' | 'appointments' | 'alerts' | 'profile';

type PatientDashboardProps = {
  session: AuthSession;
  onLogout: () => Promise<void> | void;
};

type ChatRole = 'user' | 'assistant';

type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  recommendedSpecialization?: string;
};

export function PatientDashboard({ session, onLogout }: PatientDashboardProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<PatientTab>('home');

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [dateFilterDate, setDateFilterDate] = useState<Date | null>(null);
  const [specializationFilter, setSpecializationFilter] = useState('');
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [specializationPickerVisible, setSpecializationPickerVisible] = useState(false);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [myBookings, setMyBookings] = useState<MyBooking[]>([]);
  const [notifications, setNotifications] = useState<PatientNotification[]>([]);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, ReviewDraft>>({});
  const [submittedReviews, setSubmittedReviews] = useState<Record<string, ReviewDraft>>({});
  const [chatbotVisible, setChatbotVisible] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [expandedSuggestionMessageId, setExpandedSuggestionMessageId] = useState<string | null>(null);
  const chatRequestInFlightRef = useRef(false);
  const chatMessageCounterRef = useRef(0);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'intro',
      role: 'assistant',
      text:
        'Hi, I am your AI Doctor assistant. First, please share your age and main symptoms. Example: Age 27, fever + sore throat since 2 days. I can guide you, but this is not a final diagnosis.',
    },
  ]);

  const [bookingModalVisible, setBookingModalVisible] = useState(false);
  const [bookingAppointment, setBookingAppointment] = useState<Appointment | null>(null);
  const [bookingLoading, setBookingLoading] = useState(false);

  const [patientName, setPatientName] = useState(session.user.name || '');
  const [patientAge, setPatientAge] = useState('');
  const [patientMobile, setPatientMobile] = useState(session.user.mobileNumber || '');
  const [slotStartTime, setSlotStartTime] = useState('');
  const [reviewSubmittingId, setReviewSubmittingId] = useState<string | null>(null);

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${session.token}`,
    }),
    [session.token]
  );

  const firstName = useMemo(() => session.user.name.split(' ')[0] || 'Patient', [session.user.name]);
  const dateLabel = useMemo(() => {
    if (!dateFilterDate) {
      return 'Select date';
    }

    return dateFilterDate.toLocaleDateString();
  }, [dateFilterDate]);

  const specializationLabel = useMemo(() => {
    if (!specializationFilter) {
      return 'All specializations';
    }

    return specializationFilter;
  }, [specializationFilter]);

  const sortedAppointments = useMemo(() => {
    return [...appointments].sort((a, b) => {
      const ratingDiff = (b.doctorRating || 0) - (a.doctorRating || 0);
      if (ratingDiff !== 0) {
        return ratingDiff;
      }

      const ratingCountDiff = (b.doctorRatingCount || 0) - (a.doctorRatingCount || 0);
      if (ratingCountDiff !== 0) {
        return ratingCountDiff;
      }

      return new Date(a.date).getTime() - new Date(b.date).getTime();
    });
  }, [appointments]);

  const userInitials = useMemo(() => {
    const parts = session.user.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      return 'P';
    }
    return parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }, [session.user.name]);

  const profileImage = session.user.imageUrl ? (
    <Image source={{ uri: session.user.imageUrl }} style={styles.profileAvatarImage} />
  ) : (
    <View style={styles.profileAvatarFallback}>
      <Text style={styles.profileAvatarFallbackText}>{userInitials}</Text>
    </View>
  );

  const loadPatientData = async (searchValue: string, dateValue: string, specializationValue: string) => {
    const query = new URLSearchParams();
    if (searchValue.trim()) {
      query.set('search', searchValue.trim());
    }
    if (dateValue.trim()) {
      query.set('date', dateValue.trim());
    }
    if (specializationValue.trim()) {
      query.set('specialization', specializationValue.trim());
    }

    const availableResponse = await fetch(`${apiAppointments}?${query.toString()}`, {
      headers: authHeaders,
    });
    const availableData = await availableResponse.json();
    if (!availableResponse.ok) {
      throw new Error(availableData.message || 'Could not load appointments');
    }
    setAppointments((availableData.appointments || []) as Appointment[]);

    const myBookingsResponse = await fetch(`${apiAppointments}/patient/my`, { headers: authHeaders });
    const myBookingsData = await myBookingsResponse.json();
    if (!myBookingsResponse.ok) {
      throw new Error(myBookingsData.message || 'Could not load bookings');
    }
    setMyBookings((myBookingsData.bookings || []) as MyBooking[]);

    const notificationsResponse = await fetch(`${apiAppointments}/patient/notifications`, {
      headers: authHeaders,
    });
    const notificationsData = await notificationsResponse.json();
    if (!notificationsResponse.ok) {
      throw new Error(notificationsData.message || 'Could not load alerts');
    }
    setNotifications((notificationsData.notifications || []) as PatientNotification[]);
  };

  const loadBookingDetails = async (appointmentId: string) => {
    const response = await fetch(`${apiAppointments}/${appointmentId}`, { headers: authHeaders });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || 'Could not load appointment details');
    }
    return data.appointment as Appointment;
  };

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        await loadPatientData('', '', '');
      } catch (error) {
        Alert.alert('Patient dashboard', error instanceof Error ? error.message : 'Failed to load data');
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
      loadPatientData(search, dateFilter, specializationFilter).catch(() => {
        setMessage('Could not refresh data');
      });
    }, 350);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, dateFilter, specializationFilter, loading]);

  useEffect(() => {
    if (loading) {
      return;
    }

    const socket: Socket = io(API_BASE_URL, { transports: ['websocket'] });
    socket.on('appointments:updated', () => {
      loadPatientData(search, dateFilter, specializationFilter).catch(() => {
        setMessage('Realtime sync failed');
      });
    });

    return () => {
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, search, dateFilter, specializationFilter]);

  const handleOpenBooking = async (appointmentId: string) => {
    try {
      const detail = await loadBookingDetails(appointmentId);
      setBookingAppointment(detail);
      const firstAvailable = detail.slots.find((slot) => slot.status === 'available');
      setSlotStartTime(firstAvailable?.startTime || '');
      setPatientAge('');
      setBookingModalVisible(true);
    } catch (error) {
      Alert.alert('Booking', error instanceof Error ? error.message : 'Could not open booking modal');
    }
  };

  const handleDateChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setDatePickerVisible(false);
    }

    if (!selectedDate) {
      return;
    }

    setDateFilterDate(selectedDate);
    const year = selectedDate.getFullYear();
    const month = `${selectedDate.getMonth() + 1}`.padStart(2, '0');
    const day = `${selectedDate.getDate()}`.padStart(2, '0');
    setDateFilter(`${year}-${month}-${day}`);
  };

  const clearDateFilter = () => {
    setDateFilter('');
    setDateFilterDate(null);
  };

  const clearSpecializationFilter = () => {
    setSpecializationFilter('');
  };

  const hasAgeInText = (value: string) => /(?:\bage\s*[:\-]?\s*\d{1,3}\b|\bage\d{1,3}\b|\b\d{1,3}\s*(?:years?|yrs?|y)\b)/i.test(value);

  const hasSymptomInText = (value: string) => {
    const lower = value.toLowerCase();
    const symptomWords = [
      'pain',
      'fever',
      'cough',
      'cold',
      'headache',
      'vomit',
      'nausea',
      'throat',
      'rash',
      'burning',
      'breath',
      'chest',
      'dizziness',
      'weakness',
      'stomach',
      'diarrhea',
      'constipation',
      'anxiety',
      'stress',
      'skin',
      'itching',
    ];
    return symptomWords.some((word) => lower.includes(word));
  };

  const extractRecommendedSpecializationFromText = (value: string) => {
    const normalized = value.replace(/\s+/g, ' ').trim();
    const explicitPatterns = [
      /recommended doctor(?: type)?\s*[:\-]\s*([^\n.]+)/i,
      /consult\s+(?:a|an)\s+([^\n.]+)/i,
      /see\s+(?:a|an)\s+([^\n.]+)/i,
      /specialist\s*[:\-]\s*([^\n.]+)/i,
    ];

    for (const pattern of explicitPatterns) {
      const match = normalized.match(pattern);
      if (match?.[1]) {
        const mapped = normalizeSpecialization(match[1]);
        if (mapped) {
          return mapped;
        }
      }
    }

    return undefined;
  };

  const resolveRecommendedSpecialization = (userPrompt: string, aiReply: string) => {
    const extracted = extractRecommendedSpecializationFromText(aiReply);
    const combined = `${userPrompt} ${aiReply}`.toLowerCase();

    const hasFever = /\bfever|temperature|viral\b/.test(combined);
    const hasEntSpecific = /\b(earache|ear pain|ear discharge|sinus|sinusitis|tonsil|tonsillitis|throat pain|sore throat|hoarseness|voice loss|nose block|nasal congestion|running nose)\b/.test(
      combined
    );

    if (hasFever && !hasEntSpecific) {
      return 'General Physician';
    }

    if (extracted) {
      return extracted;
    }

    if (hasEntSpecific && !hasFever) {
      return 'ENT';
    }

    if (hasFever) {
      return 'General Physician';
    }

    return undefined;
  };

  const createChatMessageId = (prefix: string) => {
    chatMessageCounterRef.current += 1;
    return `${prefix}-${Date.now()}-${chatMessageCounterRef.current}`;
  };

  const normalizeSpecialization = (value: string | undefined) => {
    if (!value) {
      return '';
    }
    const raw = value.toLowerCase().trim();
    const synonymMap: Record<string, string> = {
      cardiology: 'Cardiologist',
      cardiologist: 'Cardiologist',
      heart: 'Cardiologist',
      dermatology: 'Dermatologist',
      dermatologist: 'Dermatologist',
      skin: 'Dermatologist',
      dental: 'Dentist',
      dentistry: 'Dentist',
      dentist: 'Dentist',
      ent: 'ENT',
      'ear nose throat': 'ENT',
      otolaryngologist: 'ENT',
      gynecology: 'Gynecologist',
      gynecologist: 'Gynecologist',
      gynaecologist: 'Gynecologist',
      pregnancy: 'Gynecologist',
      neurology: 'Neurologist',
      neurologist: 'Neurologist',
      neuro: 'Neurologist',
      orthopedics: 'Orthopedic',
      orthopaedic: 'Orthopedic',
      orthopedic: 'Orthopedic',
      ortho: 'Orthopedic',
      pediatrics: 'Pediatrician',
      paediatrician: 'Pediatrician',
      pediatrician: 'Pediatrician',
      child: 'Pediatrician',
      psychiatrist: 'Psychiatrist',
      psychiatry: 'Psychiatrist',
      mental: 'Psychiatrist',
      'general physician': 'General Physician',
      physician: 'General Physician',
      general: 'General Physician',
    };

    const direct = specializationOptions.find((option) => option && option.toLowerCase() === raw);
    if (direct) {
      return direct;
    }

    for (const [key, mapped] of Object.entries(synonymMap)) {
      if (raw.includes(key)) {
        return mapped;
      }
    }

    const match = specializationOptions.find((option) => option && raw.includes(option.toLowerCase()));
    return match || '';
  };

  const getSuggestedDoctors = (specialization: string) => {
    return sortedAppointments
      .filter((appointment) => appointment.specialization.toLowerCase() === specialization.toLowerCase())
      .slice(0, 3);
  };

  const callSymptomsChatbot = async (nextMessages: ChatMessage[]) => {
    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You are an Indian medical triage assistant for HealthAppoint. Reply in normal plain text only, never JSON, never markdown table. Keep it concise and safe. Do not use the word Assessment. Use these labels only if needed: Problem, Home Care, Next Steps, Red Flags, Recommended Doctor. In Recommended Doctor, provide exactly one of: Cardiologist, Dermatologist, Dentist, ENT, General Physician, Gynecologist, Neurologist, Orthopedic, Pediatrician, Psychiatrist. Critical routing rule: if symptoms are mostly fever, viral, body ache, weakness, cold, or non-specific infection signs, prefer General Physician. Suggest ENT only when clear ear/nose/throat-localized symptoms dominate.',
          },
          ...nextMessages.slice(-8).map((message) => ({
            role: message.role,
            content: message.text,
          })),
        ],
      }),
    });

    const rawBody = await response.text();
    if (!rawBody) {
      throw new Error('Empty response from Groq API.');
    }

    let data: any = null;
    try {
      data = JSON.parse(rawBody);
    } catch {
      throw new Error('Groq API response parse failed.');
    }

    if (!response.ok) {
      throw new Error(data?.error?.message || data?.message || 'Chatbot could not respond.');
    }

    const reply = data?.choices?.[0]?.message?.content;
    if (!reply || typeof reply !== 'string') {
      throw new Error('Invalid chatbot response format.');
    }

    return reply.trim();
  };

  const handleSendChatMessage = async () => {
    const prompt = chatInput.trim();
    if (!prompt || chatLoading || chatRequestInFlightRef.current) {
      return;
    }

    if (chatMessages.length <= 1 && (!hasAgeInText(prompt) || !hasSymptomInText(prompt))) {
      setChatMessages((previous) => [
        ...previous,
        {
          id: createChatMessageId('assistant-intake'),
          role: 'assistant',
          text:
            'Please send age and main symptoms together first. Example: Age 35, headache and fever since 2 days, no diabetes.',
        },
      ]);
      return;
    }

    chatRequestInFlightRef.current = true;

    const userMessage: ChatMessage = {
      id: createChatMessageId('user'),
      role: 'user',
      text: prompt,
    };

    const optimistic = [...chatMessages, userMessage];
    setChatMessages(optimistic);
    setChatInput('');
    setChatLoading(true);

    const assistantPlaceholderId = createChatMessageId('assistant-pending');
    setChatMessages((previous) => [
      ...previous,
      {
        id: assistantPlaceholderId,
        role: 'assistant',
        text: 'Thinking...',
      },
    ]);

    try {
      const aiReply = await callSymptomsChatbot(optimistic);
      const recommendedSpecialization = resolveRecommendedSpecialization(prompt, aiReply);

      setChatMessages((previous) =>
        previous.map((message) =>
          message.id === assistantPlaceholderId ? { ...message, text: aiReply, recommendedSpecialization } : message
        )
      );
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
      setChatMessages((previous) => [
        ...previous.filter((message) => message.id !== assistantPlaceholderId),
        {
          id: createChatMessageId('assistant-error'),
          role: 'assistant',
          text: `Error: ${errorMsg}. If issue persists, check your internet connection or try simpler symptoms.`,
        },
      ]);
    } finally {
      setChatLoading(false);
      chatRequestInFlightRef.current = false;
    }
  };

  const availableSpecializations = specializationOptions.filter(Boolean);

  const handleBookAppointment = async () => {
    if (!bookingAppointment || !slotStartTime || !patientName.trim() || !patientAge.trim() || !patientMobile.trim()) {
      Alert.alert('Missing fields', 'Please fill all details and select a slot.');
      return;
    }

    setBookingLoading(true);
    try {
      const response = await fetch(`${apiAppointments}/${bookingAppointment._id}/book`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          patientName: patientName.trim(),
          patientAge: Number(patientAge),
          patientMobile: patientMobile.trim(),
          slotStartTime,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not complete booking');
      }

      setMessage('Appointment booked successfully');
      setBookingModalVisible(false);
      setTab('appointments');
      await loadPatientData(search, dateFilter, specializationFilter);
    } catch (error) {
      Alert.alert('Booking failed', error instanceof Error ? error.message : 'Please try again');
    } finally {
      setBookingLoading(false);
    }
  };

  const handleCancelBooking = async (appointmentId: string, bookingId: string) => {
    try {
      const response = await fetch(`${apiAppointments}/${appointmentId}/bookings/${bookingId}/cancel`, {
        method: 'PATCH',
        headers: authHeaders,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not cancel booking');
      }

      setMessage('Booking canceled');
      await loadPatientData(search, dateFilter, specializationFilter);
    } catch (error) {
      Alert.alert('Cancel booking', error instanceof Error ? error.message : 'Please try again');
    }
  };

  const handleSubmitReview = async (item: PatientNotification) => {
    const draft = reviewDrafts[item.bookingId] || { rating: '5', review: '' };
    if (!draft.rating) {
      Alert.alert('Review', 'Please select a rating');
      return;
    }

    try {
      setReviewSubmittingId(item.bookingId);
      const response = await fetch(`${apiAppointments}/${item.appointmentId}/bookings/${item.bookingId}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          rating: Number(draft.rating),
          review: draft.review,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not submit review');
      }

      setMessage('Review submitted successfully');
      setSubmittedReviews((previous) => ({
        ...previous,
        [item.bookingId]: { ...draft },
      }));
      await loadPatientData(search, dateFilter, specializationFilter);
    } catch (error) {
      Alert.alert('Submit review', error instanceof Error ? error.message : 'Please try again');
    } finally {
      setReviewSubmittingId(null);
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
        <ActivityIndicator size="large" color="#0B6B5C" />
        <Text style={styles.loaderText}>Loading patient dashboard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 95,
          gap: 12,
        }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View style={styles.brandBlock}>
            <Image source={require('../../assets/logo/HealthAppoint.png')} style={styles.logoImage} resizeMode="contain" />
            <View>
              <Text style={styles.brandTitle}>HealthAppoint</Text>
              <Text style={styles.brandSubtitle}>Welcome back {firstName}</Text>
            </View>
          </View>
          <View style={styles.avatarWrap}>{avatar}</View>
        </View>

        {message ? <Text style={styles.messageText}>{message}</Text> : null}

        {tab === 'home' ? (
          <View style={styles.homeSection}>
            <View style={styles.searchCard}>
              <Ionicons name="search" size={18} color="#72838E" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search doctor name or speciality"
                style={styles.searchInput}
                placeholderTextColor="#8A969F"
              />
            </View>

            <Text style={styles.sectionLabel}>Filters</Text>
            <View style={styles.filterRow}>
              <View style={styles.filterGroup}>
                <Text style={styles.filterGroupLabel}>Date</Text>
                <Pressable style={[styles.input, styles.filterPicker]} onPress={() => setDatePickerVisible(true)}>
                  <Text style={[styles.filterPickerText, !dateFilter && styles.filterPickerPlaceholder]}>{dateLabel}</Text>
                  <Ionicons name="calendar-outline" size={18} color="#0B6B5C" />
                </Pressable>
              </View>
              <View style={styles.filterGroup}>
                <Text style={styles.filterGroupLabel}>Specialization</Text>
                <Pressable style={[styles.input, styles.filterPicker]} onPress={() => setSpecializationPickerVisible(true)}>
                  <Text style={[styles.filterPickerText, !specializationFilter && styles.filterPickerPlaceholder]}>
                    {specializationLabel}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color="#0B6B5C" />
                </Pressable>
              </View>
            </View>

            <View style={styles.filterActionsRow}>
              <Pressable onPress={clearDateFilter} style={styles.filterActionButton}>
                <Text style={styles.filterActionText}>Clear date</Text>
              </Pressable>
              <Pressable onPress={clearSpecializationFilter} style={styles.filterActionButton}>
                <Text style={styles.filterActionText}>Clear specialization</Text>
              </Pressable>
            </View>

            <View style={styles.cardsList}>
            {sortedAppointments.map((appointment) => {
              const isBookable = appointment.slots.some((slot) => slot.status === 'available');
              const availableCount = appointment.slots.filter((slot) => slot.status === 'available').length;
              const bookedCount = appointment.slots.filter((slot) => slot.status === 'booked').length;
              const ratingValue = appointment.doctorRating ? appointment.doctorRating.toFixed(1) : '0.0';
              const ratingCount = appointment.doctorRatingCount || 0;
              const latestReview = appointment.doctorReviews?.[0];
              const doctorInitials = appointment.doctorName
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase())
                .join('');
              const doctorAvatar = appointment.doctorImageUrl ? (
                <Image source={{ uri: appointment.doctorImageUrl }} style={styles.doctorAvatarImage} />
              ) : (
                <View style={styles.doctorAvatarFallback}>
                  <Text style={styles.doctorAvatarFallbackText}>{doctorInitials || 'D'}</Text>
                </View>
              );

              return (
                <View key={appointment._id} style={styles.appointmentCard}>
                  <View style={styles.appointmentTopRow}>
                    <View style={styles.doctorIdentityRow}>
                      <View style={styles.doctorAvatarWrap}>{doctorAvatar}</View>
                      <View style={styles.doctorIdentityText}>
                        <Text style={styles.cardTitle}>Dr. {appointment.doctorName}</Text>
                        <Text style={styles.cardSubtitle}>{appointment.specialization}</Text>
                        <View style={styles.cardRatingRow}>
                          <Ionicons name="star" size={13} color="#F1AA37" />
                          <Text style={styles.cardRatingText}>{ratingValue}</Text>
                          <Text style={styles.cardRatingMeta}>
                            ({ratingCount} {ratingCount === 1 ? 'rating' : 'ratings'})
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.feeChip}>
                      <Text style={styles.feeChipText}>Rs. {appointment.consultFees}</Text>
                    </View>
                  </View>

                  <Text style={styles.cardMeta}>{appointment.title}</Text>

                  <View style={styles.cardInfoRow}>
                    <View style={styles.cardInfoPill}>
                      <Ionicons name="calendar-outline" size={14} color="#0B6B5C" />
                      <Text style={styles.cardInfoText}>{formatDate(appointment.date)}</Text>
                    </View>
                    <View style={styles.cardInfoPill}>
                      <Ionicons name="time-outline" size={14} color="#0B6B5C" />
                      <Text style={styles.cardInfoText}>
                        {appointment.startTime}-{appointment.endTime}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.cardInfoRow}>
                    <View style={styles.cardInfoPillSoft}>
                      <Text style={styles.cardInfoText}>Available: {availableCount}</Text>
                    </View>
                    <View style={styles.cardInfoPillSoft}>
                      <Text style={styles.cardInfoText}>Booked: {bookedCount}</Text>
                    </View>
                  </View>

                  <Text style={styles.cardMeta}>{appointment.clinicAddress}</Text>

                  {latestReview?.review ? (
                    <Text style={styles.cardReviewText} numberOfLines={2}>
                      "{latestReview.review}"
                    </Text>
                  ) : null}

                  <Pressable
                    onPress={() => handleOpenBooking(appointment._id)}
                    disabled={!isBookable}
                    style={[styles.primaryButton, !isBookable && styles.disabledButton]}>
                    <Text style={styles.primaryButtonText}>Book now</Text>
                  </Pressable>
                </View>
              );
            })}

            {appointments.length === 0 ? <Text style={styles.emptyText}>No appointments found.</Text> : null}
            </View>
          </View>
        ) : null}

        {tab === 'appointments' ? (
          <View style={styles.cardsList}>
            {myBookings.map((booking) => (
              <View key={booking.bookingId} style={styles.appointmentCard}>
                <View style={styles.appointmentTopRow}>
                  <View style={styles.doctorIdentityRow}>
                    <View style={styles.doctorAvatarWrap}>
                      {booking.doctorImageUrl ? (
                        <Image source={{ uri: booking.doctorImageUrl }} style={styles.doctorAvatarImage} />
                      ) : (
                        <View style={styles.doctorAvatarFallback}>
                          <Text style={styles.doctorAvatarFallbackText}>
                            {booking.doctorName?.[0]?.toUpperCase() || 'D'}
                          </Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.doctorIdentityText}>
                      <Text style={styles.cardTitle}>Dr. {booking.doctorName}</Text>
                      <Text style={styles.cardSubtitle}>{booking.specialization}</Text>
                    </View>
                  </View>
                  <View style={styles.feeChip}>
                    <Text style={styles.feeChipText}>Rs. {booking.consultFees}</Text>
                  </View>
                </View>
                <Text style={styles.cardMeta}>{booking.title}</Text>
                <Text style={styles.cardMeta}>
                  {formatDate(booking.date)} | {booking.slotStartTime}-{booking.slotEndTime}
                </Text>
                <Text style={styles.cardMeta}>{booking.clinicAddress}</Text>
                <Text style={styles.cardMeta}>Status: {booking.status}</Text>

                {booking.status === 'booked' ? (
                  <Pressable
                    onPress={() => handleCancelBooking(booking.appointmentId, booking.bookingId)}
                    style={styles.dangerButton}>
                    <Text style={styles.primaryButtonText}>Cancel booking</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}

            {myBookings.length === 0 ? <Text style={styles.emptyText}>No bookings yet.</Text> : null}
          </View>
        ) : null}

        {tab === 'alerts' ? (
          <View style={styles.cardsList}>
            {notifications.map((item) => {
              const draft = reviewDrafts[item.bookingId] || { rating: '5', review: '' };

              return (
                <View key={item.notificationId} style={styles.appointmentCard}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardSubtitle}>Dr. {item.doctorName}</Text>
                  <Text style={styles.cardMeta}>Your appointment has been completed by the doctor.</Text>
                  <Text style={styles.cardMeta}>
                    {formatDate(item.date)} | {item.slotStartTime}-{item.slotEndTime}
                  </Text>
                  <Text style={styles.cardMeta}>{item.clinicAddress}</Text>

                  {item.reviewed ? (
                    <View style={styles.reviewSubmittedWrap}>
                      <Text style={styles.reviewDoneText}>Review already submitted</Text>
                      {submittedReviews[item.bookingId] ? (
                        <Text style={styles.reviewDoneText}>
                          Your rating: {submittedReviews[item.bookingId].rating}/5
                        </Text>
                      ) : null}
                      {submittedReviews[item.bookingId]?.review ? (
                        <Text style={styles.cardReviewText}>"{submittedReviews[item.bookingId].review}"</Text>
                      ) : null}
                    </View>
                  ) : (
                    <>
                      <View style={styles.ratingRow}>
                        {['1', '2', '3', '4', '5'].map((value) => {
                          const selected = draft.rating === value;
                          return (
                            <Pressable
                              key={value}
                              onPress={() =>
                                setReviewDrafts((previous) => ({
                                  ...previous,
                                  [item.bookingId]: {
                                    rating: value,
                                    review: previous[item.bookingId]?.review || '',
                                  },
                                }))
                              }
                              style={[styles.ratingChip, selected && styles.ratingChipActive]}>
                              <Text style={[styles.ratingChipText, selected && styles.ratingChipTextActive]}>{value}</Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      <TextInput
                        value={draft.review}
                        onChangeText={(value) =>
                          setReviewDrafts((previous) => ({
                            ...previous,
                            [item.bookingId]: {
                              rating: previous[item.bookingId]?.rating || '5',
                              review: value,
                            },
                          }))
                        }
                        placeholder="Write your review"
                        style={[styles.input, styles.reviewInput]}
                        multiline
                        placeholderTextColor="#8A969F"
                      />

                      <Pressable
                        onPress={() => handleSubmitReview(item)}
                        disabled={reviewSubmittingId === item.bookingId}
                        style={styles.primaryButton}>
                        {reviewSubmittingId === item.bookingId ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={styles.primaryButtonText}>Submit review</Text>
                        )}
                      </Pressable>
                    </>
                  )}
                </View>
              );
            })}

            {notifications.length === 0 ? <Text style={styles.emptyText}>No alerts right now.</Text> : null}
          </View>
        ) : null}

        {tab === 'profile' ? (
          <View style={styles.profileCard}>
            <View style={styles.patientProfileTop}>
              <View style={styles.patientProfileAvatarWrap}>{profileImage}</View>
              <View style={styles.patientProfileNameBlock}>
                <Text style={styles.profileTitle}>Patient profile</Text>
                <Text style={styles.patientProfileName}>{session.user.name}</Text>
                <Text style={styles.patientProfileHint}>{session.user.email}</Text>
              </View>
            </View>

            <View style={styles.profileInfoGrid}>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Name</Text>
                <Text style={styles.profileInfoValue}>{session.user.name}</Text>
              </View>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Email</Text>
                <Text style={styles.profileInfoValue}>{session.user.email}</Text>
              </View>
              <View style={styles.profileInfoBlock}>
                <Text style={styles.profileInfoLabel}>Mobile</Text>
                <Text style={styles.profileInfoValue}>{session.user.mobileNumber || 'Not set'}</Text>
              </View>
            </View>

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

      {datePickerVisible ? (
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerCard}>
            <Text style={styles.pickerTitle}>Choose date</Text>
            <DateTimePicker
              value={dateFilterDate || new Date()}
              mode="date"
              display={Platform.OS === 'ios' ? 'inline' : 'calendar'}
              onChange={handleDateChange}
              themeVariant="light"
            />
            <View style={styles.modalButtons}>
              <Pressable onPress={() => setDatePickerVisible(false)} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Done</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  clearDateFilter();
                  setDatePickerVisible(false);
                }}
                style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Clear</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      <Modal
        visible={specializationPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSpecializationPickerVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.profileTitle}>Select specialization</Text>
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }} showsVerticalScrollIndicator={false}>
              <Pressable
                onPress={() => {
                  setSpecializationFilter('');
                  setSpecializationPickerVisible(false);
                }}
                style={styles.specializationOption}>
                <Text style={styles.specializationOptionText}>All specializations</Text>
              </Pressable>
              {availableSpecializations.map((value) => {
                const selected = specializationFilter === value;
                return (
                  <Pressable
                    key={value}
                    onPress={() => {
                      setSpecializationFilter(value);
                      setSpecializationPickerVisible(false);
                    }}
                    style={[styles.specializationOption, selected && styles.specializationOptionActive]}>
                    <Text style={[styles.specializationOptionText, selected && styles.specializationOptionTextActive]}>
                      {value}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable onPress={() => setSpecializationPickerVisible(false)} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={bookingModalVisible} transparent animationType="slide" onRequestClose={() => setBookingModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.profileTitle}>Book appointment</Text>
            <View style={styles.bookingDoctorHeader}>
              <View style={styles.bookingDoctorAvatarWrap}>
                {bookingAppointment?.doctorImageUrl ? (
                  <Image source={{ uri: bookingAppointment.doctorImageUrl }} style={styles.bookingDoctorAvatarImage} />
                ) : (
                  <View style={styles.bookingDoctorAvatarFallback}>
                    <Text style={styles.bookingDoctorAvatarFallbackText}>{bookingAppointment?.doctorName?.[0]?.toUpperCase() || 'D'}</Text>
                  </View>
                )}
              </View>
              <View style={styles.bookingDoctorTextBlock}>
                <Text style={styles.bookingDoctorName}>{bookingAppointment?.doctorName ? `Dr. ${bookingAppointment.doctorName}` : ''}</Text>
                <Text style={styles.bookingDoctorMeta}>{bookingAppointment?.specialization || ''}</Text>
                <Text style={styles.bookingDoctorMeta}>{bookingAppointment?.clinicAddress || ''}</Text>
              </View>
            </View>

            <View style={styles.bookingRatingRow}>
              <View style={styles.bookingRatingPill}>
                <Ionicons name="star" size={14} color="#F1AA37" />
                <Text style={styles.bookingRatingText}>
                  {bookingAppointment?.doctorRating ? bookingAppointment.doctorRating.toFixed(1) : '0.0'}
                </Text>
              </View>
              <Text style={styles.bookingRatingMeta}>
                {bookingAppointment?.doctorRatingCount ? `${bookingAppointment.doctorRatingCount} ratings` : 'No ratings yet'}
              </Text>
            </View>

            <Text style={styles.bookingDoctorDetailLine}>{bookingAppointment?.title || ''}</Text>
            <Text style={styles.bookingDoctorDetailLine}>
              {bookingAppointment ? `${formatDate(bookingAppointment.date)} | ${bookingAppointment.startTime} - ${bookingAppointment.endTime}` : ''}
            </Text>
            <Text style={styles.bookingDoctorDetailLine}>Consult fees: Rs. {bookingAppointment?.consultFees || 0}</Text>

            <View style={styles.modalFieldGroup}>
              <Text style={styles.modalFieldLabel}>Patient name</Text>
              <TextInput
                value={patientName}
                onChangeText={setPatientName}
                placeholder="Patient name"
                style={styles.input}
                placeholderTextColor="#8A969F"
              />
            </View>
            <View style={styles.modalFieldGroup}>
              <Text style={styles.modalFieldLabel}>Age</Text>
              <TextInput
                value={patientAge}
                onChangeText={setPatientAge}
                placeholder="Age"
                keyboardType="number-pad"
                style={styles.input}
                placeholderTextColor="#8A969F"
              />
            </View>
            <View style={styles.modalFieldGroup}>
              <Text style={styles.modalFieldLabel}>Mobile number</Text>
              <TextInput
                value={patientMobile}
                onChangeText={setPatientMobile}
                placeholder="Mobile number"
                keyboardType="phone-pad"
                style={styles.input}
                placeholderTextColor="#8A969F"
              />
            </View>

            <Text style={styles.modalLabel}>Select slot</Text>
            <View style={styles.ratingRow}>
              {(bookingAppointment?.slots || []).map((slot) => {
                const selected = slotStartTime === slot.startTime;
                const disabled = slot.status === 'booked';
                return (
                  <Pressable
                    key={slot.startTime}
                    onPress={() => {
                      if (!disabled) {
                        setSlotStartTime(slot.startTime);
                      }
                    }}
                    style={[styles.slotChip, selected && styles.slotChipActive, disabled && styles.slotChipDisabled]}>
                    <Text style={[styles.slotChipText, selected && styles.slotChipTextActive]}>{slot.startTime}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modalButtons}>
              <Pressable onPress={() => setBookingModalVisible(false)} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Close</Text>
              </Pressable>
              <Pressable onPress={handleBookAppointment} style={styles.primaryButton} disabled={bookingLoading}>
                {bookingLoading ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.primaryButtonText}>Confirm</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={chatbotVisible} transparent animationType="slide" onRequestClose={() => setChatbotVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.chatbotCard}>
            <View style={styles.chatbotHeaderRow}>
              <View>
                <Text style={styles.chatbotTitle}>AI Doctor</Text>
                <Text style={styles.chatbotSubTitle}>Describe symptoms clearly for better guidance</Text>
              </View>
              <Pressable onPress={() => setChatbotVisible(false)} style={styles.chatbotCloseButton}>
                <Ionicons name="close" size={18} color="#355059" />
              </Pressable>
            </View>

            <ScrollView
              style={styles.chatList}
              contentContainerStyle={styles.chatListContent}
              showsVerticalScrollIndicator={false}>
              {chatMessages.map((message) => {
                const mine = message.role === 'user';
                const canSuggest = !mine && !!message.recommendedSpecialization;
                const shouldShowSuggestions = expandedSuggestionMessageId === message.id;
                const suggestedDoctors = canSuggest ? getSuggestedDoctors(message.recommendedSpecialization || '') : [];

                return (
                  <View key={message.id} style={styles.chatMessageWrap}>
                    <View style={[styles.chatBubble, mine ? styles.chatBubbleUser : styles.chatBubbleBot]}>
                      <Text style={[styles.chatBubbleText, mine && styles.chatBubbleTextUser]}>{message.text}</Text>
                    </View>

                    {canSuggest ? (
                      <Pressable
                        style={styles.chatBookingButton}
                        onPress={() =>
                          setExpandedSuggestionMessageId((previous) => (previous === message.id ? null : message.id))
                        }>
                        <Text style={styles.chatBookingButtonText}>Suggest doctors</Text>
                      </Pressable>
                    ) : null}

                    {canSuggest && shouldShowSuggestions ? (
                      <View style={styles.chatBookingCard}>
                        <View style={styles.chatBookingHeader}>
                          <Ionicons name="medkit-outline" size={16} color="#0B6B5C" />
                          <Text style={styles.chatBookingTitle}>Suggested: {message.recommendedSpecialization}</Text>
                        </View>

                        {suggestedDoctors.length === 0 ? (
                          <Text style={styles.chatBookingText}>No doctors available right now for this specialization.</Text>
                        ) : (
                          suggestedDoctors.map((doctor) => (
                            <View key={`${message.id}-${doctor._id}`} style={styles.chatDoctorCard}>
                              <Text style={styles.chatDoctorName}>Dr. {doctor.doctorName}</Text>
                              <Text style={styles.chatDoctorMeta}>
                                {formatDate(doctor.date)} | {doctor.startTime}-{doctor.endTime}
                              </Text>
                              <Text style={styles.chatDoctorMeta}>Fees: Rs. {doctor.consultFees}</Text>
                              <Pressable style={styles.chatDoctorBookButton} onPress={() => handleOpenBooking(doctor._id)}>
                                <Text style={styles.chatDoctorBookText}>Book now</Text>
                              </Pressable>
                            </View>
                          ))
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>

            <View style={styles.chatInputRow}>
              <TextInput
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Ex: fever since 2 days, sore throat, body pain"
                style={styles.chatInput}
                placeholderTextColor="#8A969F"
                multiline
              />
              <Pressable
                onPress={handleSendChatMessage}
                disabled={chatLoading}
                hitSlop={10}
                style={({ pressed }) => [styles.chatSendButton, pressed && styles.chatSendButtonPressed]}>
                {chatLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Ionicons name="send" size={16} color="#FFFFFF" />
                )}
              </Pressable>
            </View>

            <Text style={styles.chatbotDisclaimer}>
              Emergency symptoms? Please seek immediate medical care or call emergency services.
            </Text>
          </View>
        </View>
      </Modal>

      <Pressable style={[styles.chatbotFab, { bottom: insets.bottom + 86 }]} onPress={() => setChatbotVisible(true)}>
        <Ionicons name="chatbubbles" size={22} color="#FFFFFF" />
      </Pressable>

      <View style={[styles.bottomWrap, { paddingBottom: insets.bottom + 8 }]}> 
        <View style={styles.bottomBar}>
          {[
            { key: 'home', label: 'Home', icon: 'home-outline' },
            { key: 'appointments', label: 'Appointments', icon: 'calendar-outline' },
            { key: 'alerts', label: 'Alerts', icon: 'notifications-outline' },
            { key: 'profile', label: 'Profile', icon: 'person-outline' },
          ].map((item) => {
            const active = tab === item.key;
            return (
              <Pressable key={item.key} onPress={() => setTab(item.key as PatientTab)} style={[styles.navItem, active && styles.navItemActive]}>
                <Ionicons name={item.icon as any} size={18} color={active ? '#0B6B5C' : '#6A7A82'} />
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
    backgroundColor: '#F2FBF8',
  },
  loaderScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    backgroundColor: '#F2FBF8',
  },
  loaderText: {
    fontSize: 16,
    color: '#16423C',
    fontWeight: '600',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    fontWeight: '800',
    lineHeight: 26,
  },
  brandSubtitle: {
    color: '#4D5E68',
    fontSize: 13,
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
    fontWeight: '800',
  },
  messageText: {
    color: '#0B6B5C',
    fontWeight: '700',
    fontSize: 13,
  },
  searchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#D9EEE9',
  },
  searchInput: {
    flex: 1,
    color: '#12312C',
    fontSize: 15,
    paddingVertical: 0,
  },
  sectionLabel: {
    color: '#0B6B5C',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'column',
    gap: 10,
  },
  filterGroup: {
    flex: 1,
    gap: 6,
  },
  filterGroupLabel: {
    color: '#50646D',
    fontSize: 12,
    fontWeight: '700',
  },
  filterInput: {
    flex: 1,
  },
  filterPicker: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  filterPickerText: {
    flex: 1,
    color: '#12312C',
    fontSize: 14,
    fontWeight: '700',
  },
  filterPickerPlaceholder: {
    color: '#8A969F',
    fontWeight: '600',
  },
  filterActionsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  filterActionButton: {
    borderWidth: 1,
    borderColor: '#D9EEE9',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
  },
  filterActionText: {
    color: '#0B6B5C',
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    backgroundColor: '#F4FAF8',
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#12312C',
  },
  cardsList: {
    gap: 10,
  },
  homeSection: {
    gap: 12,
  },
  appointmentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    gap: 10,
  },
  appointmentTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  doctorIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  doctorAvatarWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#D9EEE9',
    backgroundColor: '#F4FAF8',
  },
  doctorAvatarImage: {
    width: '100%',
    height: '100%',
  },
  doctorAvatarFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D9EEE9',
  },
  doctorAvatarFallbackText: {
    color: '#0B6B5C',
    fontSize: 18,
    fontWeight: '800',
  },
  doctorIdentityText: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    color: '#12312C',
    fontSize: 15,
    fontWeight: '800',
  },
  cardSubtitle: {
    color: '#61717A',
    fontSize: 13,
    fontWeight: '600',
  },
  cardMeta: {
    color: '#4D5E68',
    fontSize: 12,
    fontWeight: '600',
  },
  cardInfoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cardInfoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    backgroundColor: '#F4FAF8',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cardInfoPillSoft: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E3EEEA',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cardInfoText: {
    color: '#355059',
    fontSize: 12,
    fontWeight: '700',
  },
  cardRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cardRatingText: {
    color: '#8F6515',
    fontSize: 12,
    fontWeight: '800',
  },
  cardRatingMeta: {
    color: '#5A6D76',
    fontSize: 11,
    fontWeight: '600',
  },
  cardReviewText: {
    color: '#355059',
    fontSize: 12,
    fontStyle: 'italic',
  },
  feeChip: {
    borderRadius: 999,
    backgroundColor: '#EAF7F3',
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  feeChipText: {
    color: '#0B6B5C',
    fontSize: 12,
    fontWeight: '800',
  },
  primaryButton: {
    marginTop: 2,
    backgroundColor: '#0B6B5C',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 110,
  },
  dangerButton: {
    marginTop: 2,
    backgroundColor: '#D23A3A',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 110,
  },
  disabledButton: {
    opacity: 0.45,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  emptyText: {
    color: '#5C6E78',
    fontSize: 13,
  },
  ratingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  ratingChip: {
    minWidth: 36,
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
  },
  ratingChipActive: {
    backgroundColor: '#0B6B5C',
    borderColor: '#0B6B5C',
  },
  ratingChipText: {
    color: '#355059',
    fontSize: 12,
    fontWeight: '700',
  },
  ratingChipTextActive: {
    color: '#FFFFFF',
  },
  reviewInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  reviewDoneText: {
    marginTop: 4,
    color: '#0B6B5C',
    fontSize: 12,
    fontWeight: '700',
  },
  reviewSubmittedWrap: {
    gap: 2,
  },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    padding: 14,
    gap: 10,
  },
  patientProfileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  patientProfileAvatarWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#D9EEE9',
    backgroundColor: '#F4FAF8',
  },
  profileAvatarImage: {
    width: '100%',
    height: '100%',
  },
  profileAvatarFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B6B5C',
  },
  profileAvatarFallbackText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
  patientProfileNameBlock: {
    flex: 1,
    gap: 4,
  },
  patientProfileName: {
    color: '#12312C',
    fontSize: 18,
    fontWeight: '900',
  },
  patientProfileHint: {
    color: '#61717A',
    fontSize: 12,
    fontWeight: '600',
  },
  profileInfoGrid: {
    gap: 8,
  },
  profileInfoBlock: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E3EEEA',
    backgroundColor: '#F7FCF9',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  profileInfoLabel: {
    color: '#5D726D',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  profileInfoValue: {
    color: '#12312C',
    fontSize: 14,
    fontWeight: '700',
  },
  profileActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  profileEditButton: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: '#0B6B5C',
    paddingVertical: 12,
    alignItems: 'center',
  },
  profileEditText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  profileLogoutButton: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: '#12312C',
    paddingVertical: 12,
    alignItems: 'center',
  },
  profileLogoutText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  profileTitle: {
    color: '#12312C',
    fontSize: 18,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  bookingDoctorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    backgroundColor: '#F7FCF9',
  },
  bookingDoctorAvatarWrap: {
    width: 60,
    height: 60,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#D9EEE9',
    backgroundColor: '#FFFFFF',
  },
  bookingDoctorAvatarImage: {
    width: '100%',
    height: '100%',
  },
  bookingDoctorAvatarFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5F2',
  },
  bookingDoctorAvatarFallbackText: {
    color: '#0B6B5C',
    fontSize: 20,
    fontWeight: '900',
  },
  bookingDoctorTextBlock: {
    flex: 1,
    gap: 3,
  },
  bookingDoctorName: {
    color: '#12312C',
    fontSize: 16,
    fontWeight: '900',
  },
  bookingDoctorMeta: {
    color: '#61717A',
    fontSize: 12,
    fontWeight: '600',
  },
  bookingRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bookingRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    backgroundColor: '#F7F1E5',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bookingRatingText: {
    color: '#8F6515',
    fontSize: 13,
    fontWeight: '800',
  },
  bookingRatingMeta: {
    color: '#61717A',
    fontSize: 12,
    fontWeight: '600',
  },
  bookingDoctorDetailLine: {
    color: '#40535D',
    fontSize: 13,
    fontWeight: '600',
  },
  modalFieldGroup: {
    gap: 6,
  },
  modalFieldLabel: {
    color: '#3F525B',
    fontSize: 12,
    fontWeight: '700',
  },
  pickerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 23, 20, 0.22)',
    justifyContent: 'center',
    padding: 18,
  },
  pickerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#D9EEE9',
  },
  pickerTitle: {
    color: '#12312C',
    fontSize: 18,
    fontWeight: '800',
  },
  modalLabel: {
    color: '#3F525B',
    fontSize: 12,
    fontWeight: '700',
  },
  slotChip: {
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#F4FAF8',
  },
  slotChipActive: {
    borderColor: '#0B6B5C',
    backgroundColor: '#0B6B5C',
  },
  slotChipDisabled: {
    opacity: 0.45,
  },
  slotChipText: {
    color: '#36515B',
    fontSize: 12,
    fontWeight: '700',
  },
  slotChipTextActive: {
    color: '#FFFFFF',
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  secondaryButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 12,
    alignItems: 'center',
    paddingVertical: 10,
  },
  secondaryButtonText: {
    color: '#355059',
    fontSize: 12,
    fontWeight: '700',
  },
  specializationOption: {
    borderWidth: 1,
    borderColor: '#D9EEE9',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: '#F4FAF8',
  },
  specializationOptionActive: {
    backgroundColor: '#EAF7F3',
    borderColor: '#0B6B5C',
  },
  specializationOptionText: {
    color: '#12312C',
    fontSize: 13,
    fontWeight: '700',
  },
  specializationOptionTextActive: {
    color: '#0B6B5C',
  },
  bottomWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 0,
  },
  bottomBar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 4,
    borderRadius: 20,
  },
  navItemActive: {
    backgroundColor: '#EAF7F3',
  },
  navText: {
    color: '#6A7A82',
    fontSize: 11,
    fontWeight: '700',
  },
  navTextActive: {
    color: '#0B6B5C',
  },
  chatbotFab: {
    position: 'absolute',
    right: 18,
    zIndex: 40,
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B6B5C',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#0A5E51',
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  chatbotCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    gap: 10,
    maxHeight: '78%',
  },
  chatbotHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  chatbotTitle: {
    color: '#12312C',
    fontSize: 17,
    fontWeight: '900',
  },
  chatbotSubTitle: {
    color: '#61717A',
    fontSize: 12,
    fontWeight: '600',
  },
  chatbotCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4FAF8',
  },
  chatList: {
    maxHeight: 300,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    borderRadius: 16,
    backgroundColor: '#F7FCF9',
  },
  chatListContent: {
    padding: 10,
    gap: 8,
  },
  chatMessageWrap: {
    gap: 6,
  },
  chatBubble: {
    maxWidth: '92%',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chatBubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: '#0B6B5C',
  },
  chatBubbleBot: {
    alignSelf: 'flex-start',
    backgroundColor: '#EAF7F3',
    borderWidth: 1,
    borderColor: '#D9EEE9',
  },
  chatBubbleText: {
    color: '#24424B',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  chatBubbleTextUser: {
    color: '#FFFFFF',
  },
  chatBookingCard: {
    alignSelf: 'flex-start',
    width: '92%',
    borderWidth: 1,
    borderColor: '#CDE8E1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  chatBookingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatBookingTitle: {
    color: '#12312C',
    fontSize: 13,
    fontWeight: '800',
  },
  chatBookingText: {
    color: '#4D5E68',
    fontSize: 12,
    fontWeight: '600',
  },
  chatBookingButton: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    backgroundColor: '#0B6B5C',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chatBookingButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  chatDoctorCard: {
    borderWidth: 1,
    borderColor: '#D9EEE9',
    borderRadius: 10,
    padding: 10,
    gap: 4,
    backgroundColor: '#F7FCF9',
  },
  chatDoctorName: {
    color: '#12312C',
    fontSize: 13,
    fontWeight: '800',
  },
  chatDoctorMeta: {
    color: '#4D5E68',
    fontSize: 12,
    fontWeight: '600',
  },
  chatDoctorBookButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    borderRadius: 8,
    backgroundColor: '#0B6B5C',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  chatDoctorBookText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  chatInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    zIndex: 2,
  },
  chatInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    maxHeight: 84,
    backgroundColor: '#F4FAF8',
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#12312C',
    fontSize: 13,
    textAlignVertical: 'top',
  },
  chatSendButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#0B6B5C',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
    elevation: 3,
  },
  chatSendButtonPressed: {
    opacity: 0.85,
  },
  chatbotDisclaimer: {
    color: '#5A6D76',
    fontSize: 11,
    fontWeight: '600',
  },
});
