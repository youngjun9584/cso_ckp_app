/**
 * 비밀번호 변경 — 로그인 상태에서 현재 비밀번호 확인 후 새 비밀번호로 교체.
 * 서버 POST /v1/auth/change-password · 규칙은 회원가입과 동일(4~64자, 앞뒤 공백 불가).
 */
import { useRef, useState } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';
import { router } from 'expo-router';

import { AppHeader, Button, Card, Screen, Text, TextField, toast } from '@/components/ui';
import { FormBanner } from '@/features/auth/FormBanner';
import { SIGNUP_LIMITS, SIGNUP_MESSAGES, validatePassword } from '@/features/auth/signup-validation';
import { ApiError, getApi, getErrorMessage } from '@/lib/api';
import { spacing, useIsWide } from '@/theme';

interface Errors {
  currentPassword?: string;
  newPassword?: string;
  newPasswordConfirm?: string;
}

export default function ChangePasswordScreen() {
  const wide = useIsWide();
  const api = getApi();
  const newRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function clearFieldError(field: keyof Errors) {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (notice) setNotice(null);
  }

  async function submit() {
    if (submitting) return;
    const next: Errors = {};
    if (!currentPassword) next.currentPassword = '현재 비밀번호를 입력해 주세요.';
    const newErr = validatePassword(newPassword);
    if (newErr) next.newPassword = newErr;
    if (!newPasswordConfirm) next.newPasswordConfirm = '새 비밀번호를 한 번 더 입력해 주세요.';
    else if (newPassword !== newPasswordConfirm) next.newPasswordConfirm = SIGNUP_MESSAGES.passwordMismatch;
    if (!next.newPassword && currentPassword && currentPassword === newPassword) {
      next.newPassword = '새 비밀번호가 현재 비밀번호와 같습니다.';
    }
    setErrors(next);
    setNotice(null);
    if (Object.values(next).some(Boolean)) {
      if (next.currentPassword) {
        // focus is already here
      } else if (next.newPassword) {
        newRef.current?.focus();
      } else if (next.newPasswordConfirm) {
        confirmRef.current?.focus();
      }
      return;
    }

    setSubmitting(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      toast.success('비밀번호가 변경되었습니다.');
      router.back();
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setErrors({
          currentPassword: error.fields.currentPassword,
          newPassword: error.fields.newPassword,
        });
      }
      setNotice(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen header={<AppHeader title="비밀번호 변경" back backHref="/account" maxWidth={520} />} scroll maxWidth={520}>
      <View style={styles.stack}>
        <Card>
          <Text variant="secondary" tone="secondary">
            보안을 위해 현재 비밀번호를 한 번 더 확인합니다. 새 비밀번호는 {SIGNUP_LIMITS.passwordMin}~{SIGNUP_LIMITS.passwordMax}자이며, 앞뒤 공백은 허용되지 않습니다.
          </Text>
          <View style={styles.fields}>
            <TextField
              label="현재 비밀번호"
              placeholder="현재 비밀번호"
              value={currentPassword}
              onChangeText={(t) => { setCurrentPassword(t); clearFieldError('currentPassword'); }}
              error={errors.currentPassword}
              leftIcon="lock-closed-outline"
              secureToggle
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="next"
              maxLength={SIGNUP_LIMITS.passwordMax}
              onSubmitEditing={() => newRef.current?.focus()}
              submitBehavior="submit"
              editable={!submitting}
            />
            <TextField
              ref={newRef}
              label="새 비밀번호"
              placeholder={`새 비밀번호 (${SIGNUP_MESSAGES.passwordHint})`}
              value={newPassword}
              onChangeText={(t) => { setNewPassword(t); clearFieldError('newPassword'); }}
              error={errors.newPassword}
              leftIcon="lock-closed-outline"
              secureToggle
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              maxLength={SIGNUP_LIMITS.passwordMax}
              onSubmitEditing={() => confirmRef.current?.focus()}
              submitBehavior="submit"
              editable={!submitting}
            />
            <TextField
              ref={confirmRef}
              label="새 비밀번호 확인"
              placeholder="새 비밀번호를 다시 입력"
              value={newPasswordConfirm}
              onChangeText={(t) => { setNewPasswordConfirm(t); clearFieldError('newPasswordConfirm'); }}
              error={errors.newPasswordConfirm}
              leftIcon="lock-closed-outline"
              secureToggle
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              maxLength={SIGNUP_LIMITS.passwordMax}
              onSubmitEditing={() => void submit()}
              editable={!submitting}
            />
          </View>
          {notice ? <FormBanner tone="danger" message={notice} live /> : null}
          <View style={styles.actions}>
            <Button
              title={submitting ? '변경 중…' : '비밀번호 변경'}
              icon="checkmark-outline"
              fullWidth
              loading={submitting}
              onPress={() => void submit()}
            />
            <Button
              title="취소"
              variant="secondary"
              fullWidth
              disabled={submitting}
              onPress={() => router.back()}
            />
          </View>
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.lg },
  fields: { gap: spacing.md, marginTop: spacing.md },
  actions: { gap: spacing.sm, marginTop: spacing.md },
});
