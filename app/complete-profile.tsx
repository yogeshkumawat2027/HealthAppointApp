import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';

import { API_BASE_URL } from '@/constants/api';
import { loadAuthSession, saveAuthSession, type AuthSession, isDoctor } from '@/lib/auth-session';

const doctorSpecializations = [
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

export default function CompleteProfileScreen() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [name, setName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState('');
  const [bio, setBio] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [showSpecializationDropdown, setShowSpecializationDropdown] = useState(false);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/dashboard');
  };

  useEffect(() => {
    const bootstrap = async () => {
      const storedSession = await loadAuthSession();

      if (!storedSession?.token || !storedSession.user) {
        router.replace('/');
        return;
      }

      setSession(storedSession);
      setName(storedSession.user.name ?? '');
      setMobileNumber(storedSession.user.mobileNumber ?? '');
      setSpecialization(storedSession.user.specialization ?? doctorSpecializations[0]);
      setYearsOfExperience(
        storedSession.user.yearsOfExperience !== undefined ? String(storedSession.user.yearsOfExperience) : ''
      );
      setBio(storedSession.user.bio ?? '');
      setImageUri(storedSession.user.imageUrl ?? null);
      setIsLoading(false);
    };

    bootstrap();
  }, []);

  const handlePickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission needed', 'Please allow photo access to upload a profile image.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      setImageUri(result.assets[0].uri);
    }
  };

  const handleSubmit = async () => {
    if (!session) {
      return;
    }

    if (!name.trim() || !mobileNumber.trim()) {
      Alert.alert('Missing fields', 'Name and mobile number are required.');
      return;
    }

    if (isDoctor(session.user)) {
      if (!specialization.trim() || !yearsOfExperience.trim() || !bio.trim()) {
        Alert.alert('Missing fields', 'Specialization, years of experience, and bio are required for doctors.');
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('name', name.trim());
      formData.append('mobileNumber', mobileNumber.trim());

      if (isDoctor(session.user)) {
        formData.append('specialization', specialization.trim());
        formData.append('yearsOfExperience', yearsOfExperience.trim());
        formData.append('bio', bio.trim());
      }

      if (imageUri) {
        const extension = imageUri.split('.').pop()?.toLowerCase() || 'jpg';
        const type = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';

        formData.append('image', {
          uri: imageUri,
          name: `profile.${extension}`,
          type,
        } as any);
      }

      const response = await fetch(`${API_BASE_URL}/api/auth/complete-profile`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${session.token}`,
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Profile update failed');
      }

      await saveAuthSession({
        token: session.token,
        user: data.user,
      });

      router.replace('/dashboard');
    } catch (error) {
      Alert.alert('Profile update failed', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loaderScreen}>
        <ActivityIndicator size="large" color="#0B6B5C" />
        <Text style={styles.loaderText}>Loading profile...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.pageHeader}>
            <Pressable onPress={handleBack} style={styles.backButton}>
              <Text style={styles.backButtonText}>Back</Text>
            </Pressable>
            <Text style={styles.pageTitle}>Complete your profile</Text>
            <Text style={styles.pageCopy}>Add your details to continue.</Text>
          </View>

          <View style={styles.formCard}>
            <View style={styles.imageSection}>
              <Pressable onPress={handlePickImage} style={styles.avatarButton}>
                {imageUri ? (
                  <Image source={{ uri: imageUri }} style={styles.avatarImage} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarPlaceholderIcon}>👤</Text>
                  </View>
                )}
                <View style={styles.plusBadge}>
                  <Text style={styles.plusBadgeText}>+</Text>
                </View>
              </Pressable>
              <Text style={styles.imageHint}>Upload profile photo</Text>
            </View>

            <Text style={styles.inputLabel}>Full name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Full name"
              style={styles.input}
              placeholderTextColor="#7A8793"
            />

            <Text style={styles.inputLabel}>Mobile number</Text>
            <TextInput
              value={mobileNumber}
              onChangeText={setMobileNumber}
              placeholder="Mobile number"
              keyboardType="phone-pad"
              style={styles.input}
              placeholderTextColor="#7A8793"
            />

            {session?.user.role === 'doctor' ? (
              <>
                <Text style={styles.inputLabel}>Specialization</Text>
                <Pressable
                  onPress={() => setShowSpecializationDropdown((prev) => !prev)}
                  style={styles.selectInput}>
                  <Text style={[styles.selectText, !specialization && styles.selectPlaceholder]}>
                    {specialization || 'Select specialization'}
                  </Text>
                </Pressable>

                {showSpecializationDropdown ? (
                  <View style={styles.dropdownList}>
                    {doctorSpecializations.map((item) => {
                      const selected = item === specialization;

                      return (
                        <Pressable
                          key={item}
                          onPress={() => {
                            setSpecialization(item);
                            setShowSpecializationDropdown(false);
                          }}
                          style={[styles.dropdownItem, selected && styles.dropdownItemActive]}>
                          <Text style={[styles.dropdownItemText, selected && styles.dropdownItemTextActive]}>{item}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}

                <Text style={styles.inputLabel}>Years of experience</Text>
                <TextInput
                  value={yearsOfExperience}
                  onChangeText={setYearsOfExperience}
                  placeholder="Years of experience"
                  keyboardType="number-pad"
                  style={styles.input}
                  placeholderTextColor="#7A8793"
                />

                <Text style={styles.inputLabel}>Short bio</Text>
                <TextInput
                  value={bio}
                  onChangeText={setBio}
                  placeholder="Short bio"
                  multiline
                  style={[styles.input, styles.textArea]}
                  placeholderTextColor="#7A8793"
                />
              </>
            ) : null}

            <Pressable
              onPress={handleSubmit}
              disabled={isSubmitting}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}>
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Continue to dashboard</Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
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
  scrollContent: {
    flexGrow: 1,
    padding: 20,
    justifyContent: 'center',
    gap: 16,
  },
  pageHeader: {
    gap: 6,
    alignItems: 'center',
    width: '100%',
  },
  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9EEE9',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  backButtonText: {
    color: '#0B6B5C',
    fontSize: 14,
    fontWeight: '700',
  },
  pageTitle: {
    color: '#12312C',
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 36,
  },
  pageCopy: {
    color: '#4D5E68',
    fontSize: 14,
    lineHeight: 20,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    gap: 14,
  },
  imageSection: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  avatarButton: {
    width: 104,
    height: 104,
  },
  avatarImage: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 1,
    borderColor: '#D8E7E3',
  },
  avatarPlaceholder: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#EAF5F2',
    borderWidth: 1,
    borderColor: '#D8E7E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholderIcon: {
    fontSize: 34,
  },
  plusBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#0B6B5C',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  plusBadgeText: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    marginTop: -1,
  },
  imageHint: {
    color: '#61717A',
    fontSize: 13,
    fontWeight: '600',
  },
  inputLabel: {
    color: '#2E4A44',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: -4,
  },
  input: {
    backgroundColor: '#F4FAF8',
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: '#12312C',
  },
  selectInput: {
    backgroundColor: '#F4FAF8',
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  selectText: {
    color: '#12312C',
    fontSize: 15,
    fontWeight: '600',
  },
  selectPlaceholder: {
    color: '#7A8793',
  },
  dropdownList: {
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 14,
    overflow: 'hidden',
  },
  dropdownItem: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#E8F0ED',
  },
  dropdownItemActive: {
    backgroundColor: '#EAF5F2',
  },
  dropdownItemText: {
    color: '#2E4A44',
    fontSize: 14,
    fontWeight: '600',
  },
  dropdownItemTextActive: {
    color: '#0B6B5C',
    fontWeight: '800',
  },
  textArea: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  primaryButton: {
    backgroundColor: '#0B6B5C',
    paddingVertical: 15,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonPressed: {
    opacity: 0.88,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});