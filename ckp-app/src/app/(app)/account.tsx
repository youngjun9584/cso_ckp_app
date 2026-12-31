import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';

import { AppHeader, Button, Card, InfoRow, Screen, SectionTitle, Text, confirm, toast } from '@/components/ui';
import { DocumentsSection } from '@/features/account/DocumentsSection';
import { signOutWarning } from '@/features/edi/draft/progress';
import { ediDraftStore } from '@/features/edi/draft/store';
import { getApi, getErrorMessage } from '@/lib/api';
import { sampleSettings, useSampleSettings } from '@/lib/api/sample';
import { useAuth } from '@/lib/auth';
import { config } from '@/lib/config';
import { colors, spacing, useIsWide } from '@/theme';

export default function AccountScreen() {
  const wide = useIsWide();
  const { user, signOut } = useAuth();
  const sample = useSampleSettings();
  const [signingOut, setSigningOut] = useState(false);

  async function openPrivacyPage(path: 'privacy.html' | 'delete-account.html') {
    try {
      await Linking.openURL(`https://api.ckpno1.com/${path}`);
    } catch {
      toast.info('페이지를 열지 못했습니다. ckpno1.com에서 다시 시도하거나 peopleusdeveloper@gmail.com으로 문의해 주세요.');
    }
  }

  const [deleting, setDeleting] = useState(false);
  async function deleteMyAccount() {
    if (deleting) return;
    const ok = await confirm({
      title: '계정을 영구 삭제할까요?',
      message: '계정 정보와 로그인 권한이 삭제되며 복구할 수 없습니다. 작성 중인 내용도 사라집니다. 정산 자료는 생성일부터 1년, EDI 사진은 등록일부터 6개월 동안 업무 확인을 위해 계정 식별 정보를 분리하여 보관한 후 삭제합니다.',
      confirmText: '영구 삭제', tone: 'danger',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await getApi().deleteAccount();
      await signOut();
      toast.info('계정이 영구 삭제되었습니다.');
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setDeleting(false); }
  }

  async function logout() {
    // EDI 작성 건은 작성 화면을 떠나 있어도 메모리에 남아 있고, 로그아웃하면 버려진다 → 작성 건 상태로 직접 확인
    const pending = signOutWarning(ediDraftStore.get());
    const ok = await confirm({
      title: '로그아웃할까요?',
      message: pending ?? '다시 이용하려면 아이디와 비밀번호로 로그인해야 합니다.',
      confirmText: '로그아웃',
      tone: 'danger',
    });
    if (!ok) return;
    setSigningOut(true);
    try {
      await signOut();
      toast.info('로그아웃되었습니다.');
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Screen header={<AppHeader title="계정" back={!wide} backHref="/home" maxWidth={720} />} scroll maxWidth={720}>
      <View style={styles.stack}>
        <Card>
          <View style={styles.profile}>
            <View style={styles.avatar}>
              <Text variant="title" color={colors.white}>
                {(user?.name ?? user?.usrId ?? '?').slice(0, 1)}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text variant="heading">{user?.name ?? user?.usrId}</Text>
              <Text variant="secondary" tone="secondary">
                {user?.companyName ?? '소속 정보 없음'}
              </Text>
            </View>
          </View>
          <View style={styles.rows}>
            <InfoRow label="아이디" value={user?.usrId} />
            <InfoRow label="이름" value={user?.name} />
            <InfoRow label="회사" value={user?.companyName} />
            <InfoRow label="연락처" value={user?.phone} />
            <InfoRow label="이메일" value={user?.email} divider={false} />
          </View>
        </Card>

        <DocumentsSection disabled={signingOut || deleting} />

        {config.apiMode === 'sample' ? (
          <>
            <SectionTitle title="샘플 모드 설정" description="샘플 모드에서만 보이는 시험용 설정입니다. 앱을 다시 시작하면 초기화됩니다." />
            <Card padded={false}>
              <SwitchRow
                title="업로드 실패 흉내"
                description="새 사진 3장 중 1장꼴로 업로드가 실패합니다. 실패한 사진을 다시 보내면 성공합니다."
                value={sample.simulateUploadFailure}
                onValueChange={(v) => sampleSettings.set({ simulateUploadFailure: v })}
                divider
              />
              <SwitchRow
                title="EDI 등록 차단 흉내"
                description="관리자가 EDI 등록을 막아 둔 상태를 확인할 수 있습니다."
                value={sample.simulateEdiDisabled}
                onValueChange={(v) => sampleSettings.set({ simulateEdiDisabled: v })}
              />
            </Card>
          </>
        ) : null}

        <SectionTitle title="보안" />
        <Card>
          <Button
            title="비밀번호 변경"
            variant="secondary"
            icon="lock-closed-outline"
            fullWidth
            disabled={signingOut || deleting}
            onPress={() => router.push('/change-password')}
          />
        </Card>

        <SectionTitle title="개인정보 및 계정 관리" />
        <Card>
          <Button title="개인정보처리방침" variant="secondary" fullWidth onPress={() => void openPrivacyPage('privacy.html')} />
          <Text variant="secondary" tone="secondary">계정과 개인정보를 영구 삭제할 수 있습니다. 이메일이나 전화 요청 없이 처리됩니다. 정산 자료는 생성일부터 1년, EDI 사진은 등록일부터 6개월 보관 후 삭제됩니다.</Text>
          <Button title="계정 영구 삭제" variant="secondary" fullWidth loading={deleting} disabled={signingOut} onPress={() => void deleteMyAccount()} />
        </Card>

        <Button title="로그아웃" variant="secondary" icon="log-out-outline" fullWidth loading={signingOut} disabled={deleting} onPress={() => void logout()} />
      </View>
    </Screen>
  );
}

interface SwitchRowProps {
  title: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  divider?: boolean;
}

function SwitchRow({ title, description, value, onValueChange, divider }: SwitchRowProps) {
  return (
    <View style={[styles.switchRow, divider && styles.divider]}>
      <View style={styles.flex}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="secondary" tone="secondary">
          {description}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        accessibilityLabel={title}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={colors.white}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.lg,
  },
  flex: {
    flex: 1,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rows: {
    marginTop: spacing.xs,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
