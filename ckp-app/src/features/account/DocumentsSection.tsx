/**
 * 계정 화면 '서류 등록' 섹션 — 교육수료증·판촉영업자신고증·사업자등록증 (contract '계정 서류' 절).
 *  - 종류별 현재(가장 최근) 등록본 1장: 썸네일(누르면 크게 보기) + 등록 시각 + [등록]/[다시 등록]
 *  - 사진은 EDI 와 같은 선택기·처리기(features/edi/media)를 거쳐 JPEG 1장으로 올린다. 삭제는 없다.
 *  - 다시 올리면 서버에 새 행이 추가되고 이전 등록본은 그대로 남는다(관리자 화면 이력) — 앱에는 최신본만 보인다.
 */
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Card, ErrorState, Icon, ImageViewerModal, SectionTitle, Skeleton, Text, confirm, toast } from '@/components/ui';
import { asInteraction } from '@/components/ui/pressable-state';
import { EdiThumb } from '@/features/edi/history/EdiThumb';
import { releaseProcessed, releaseSource } from '@/features/edi/media/cleanup';
import { SOURCE_MAX_BYTES, checkDeclaredType, sourceTooLargeReason, unsupportedReason } from '@/features/edi/media/file-type';
import { captureWithCamera, openAppSettings, pickFromLibrary } from '@/features/edi/media/pick';
import { processPhoto } from '@/features/edi/media/process';
import type { PickOutcome, PickedFile } from '@/features/edi/media/types';
import { USER_DOCUMENT_LABELS, USER_DOCUMENT_TYPES, getApi, getErrorMessage, isApiError, type UserDocument, type UserDocumentType } from '@/lib/api';
import { useLimits } from '@/lib/meta';
import { formatDateTimeShort } from '@/lib/kst';
import { colors, radius, spacing } from '@/theme';

export const MY_DOCUMENTS_QUERY_KEY = ['account', 'documents'] as const;

const THUMB_WIDTH = 72;
const THUMB_HEIGHT = 96;

export interface DocumentsSectionProps {
  /** 로그아웃·삭제 진행 중에는 등록 버튼을 막는다 */
  disabled?: boolean;
}

export function DocumentsSection({ disabled }: DocumentsSectionProps) {
  const api = getApi();
  const queryClient = useQueryClient();
  const limits = useLimits();
  const query = useQuery({
    queryKey: MY_DOCUMENTS_QUERY_KEY,
    queryFn: ({ signal }) => api.listMyDocuments({ signal }),
  });
  const [viewer, setViewer] = useState<UserDocument | null>(null);
  const [progress, setProgress] = useState<{ type: UserDocumentType; fraction: number } | null>(null);

  const upload = useMutation({
    mutationFn: async ({ type, file }: { type: UserDocumentType; file: PickedFile }) => {
      const result = await processPhoto(
        { localId: `doc-${type}`, name: file.name, uri: file.uri, mimeType: file.mimeType, size: file.size, width: file.width, height: file.height, blob: file.blob },
        { minLongSide: limits.photoMinLongSide, maxBytes: limits.photoMaxBytes },
      );
      const usesSource = result.ok && (result.processed.uri === file.uri || result.processed.thumbUri === file.uri);
      if (!usesSource) releaseSource(file.uri);
      if (!result.ok) throw new Error(result.reason);
      const processed = result.processed;
      try {
        setProgress({ type, fraction: 0 });
        return await api.uploadMyDocument(
          { uri: processed.uri, name: `${type}.jpg`, type: 'image/jpeg', width: processed.width, height: processed.height, bytes: processed.bytes },
          type,
          (p) => setProgress({ type, fraction: p.fraction }),
        );
      } finally {
        setProgress(null);
        // 샘플 모드(native)는 응답 URL 이 이 처리 파일을 그대로 가리키므로 남겨 둔다
        releaseProcessed(processed, { keepFiles: api.mode === 'sample' && Platform.OS !== 'web' });
      }
    },
    onSuccess: (res) => {
      queryClient.setQueryData(MY_DOCUMENTS_QUERY_KEY, (prev: { items: UserDocument[] } | undefined) => {
        const items = (prev?.items ?? []).filter((d) => d.type !== res.document.type);
        items.push(res.document);
        items.sort((a, b) => USER_DOCUMENT_TYPES.indexOf(a.type) - USER_DOCUMENT_TYPES.indexOf(b.type));
        return { items };
      });
      void queryClient.invalidateQueries({ queryKey: MY_DOCUMENTS_QUERY_KEY });
      toast.success(`${USER_DOCUMENT_LABELS[res.document.type]}을(를) 등록했습니다.`);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });

  async function handleOutcome(type: UserDocumentType, outcome: PickOutcome) {
    if (outcome.kind === 'picked') {
      const file = outcome.files[0];
      if (!file) return;
      // 여러 장을 골랐어도 1장만 쓴다 — 나머지 원본 복사본은 바로 정리
      outcome.files.slice(1).forEach((f) => releaseSource(f.uri));
      const reason = precheck(file);
      if (reason) {
        releaseSource(file.uri);
        toast.error(reason);
        return;
      }
      upload.mutate({ type, file });
    } else if (outcome.kind === 'error') {
      toast.error(outcome.message);
    } else if (outcome.kind === 'denied') {
      const camera = outcome.target === 'camera';
      const ok = await confirm({
        title: camera ? '카메라 권한이 필요합니다' : '사진 접근 권한이 필요합니다',
        message: camera ? '서류를 촬영하려면 설정에서 카메라 접근을 허용해 주세요.' : '서류 사진을 선택하려면 설정에서 사진 접근을 허용해 주세요.',
        confirmText: '설정 열기',
        cancelText: '닫기',
      });
      if (ok) openAppSettings();
    }
  }

  function open(type: UserDocumentType, source: 'camera' | 'library') {
    if (upload.isPending || disabled) return;
    void (source === 'camera' ? captureWithCamera() : pickFromLibrary(1)).then((outcome) => handleOutcome(type, outcome));
  }

  const byType = new Map((query.data?.items ?? []).map((d) => [d.type, d]));
  const schemaNotReady = isApiError(query.error) && query.error.code === 'SCHEMA_NOT_READY';

  return (
    <>
      <SectionTitle title="서류 등록" description="교육수료증, 판촉영업자신고증, 사업자등록증 사진을 등록합니다. 다시 올리면 새 사진으로 바뀝니다." />
      <Card padded={false}>
        {query.isPending ? (
          <View style={styles.loading}>
            {USER_DOCUMENT_TYPES.map((type) => (
              <View key={type} style={styles.row}>
                <Skeleton width={THUMB_WIDTH} height={THUMB_HEIGHT} radius={radius.control} />
                <View style={styles.flex}>
                  <Skeleton width="50%" />
                  <Skeleton width="35%" />
                </View>
              </View>
            ))}
          </View>
        ) : query.isError ? (
          <ErrorState
            compact
            error={query.error}
            title={schemaNotReady ? '서류 등록을 아직 사용할 수 없습니다' : '서류 정보를 불러오지 못했습니다'}
            onRetry={schemaNotReady ? undefined : () => void query.refetch()}
            retrying={query.isFetching}
          />
        ) : (
          USER_DOCUMENT_TYPES.map((type, i) => (
            <DocumentRow
              key={type}
              type={type}
              document={byType.get(type) ?? null}
              divider={i < USER_DOCUMENT_TYPES.length - 1}
              busy={upload.isPending}
              uploading={upload.isPending && upload.variables?.type === type}
              progress={progress?.type === type ? progress.fraction : null}
              disabled={!!disabled}
              onPick={(source) => open(type, source)}
              onOpen={() => setViewer(byType.get(type) ?? null)}
              onImageError={() => void query.refetch()}
            />
          ))
        )}
      </Card>
      <ImageViewerModal
        visible={viewer !== null}
        index={0}
        images={viewer ? [{ uri: api.resolveUrl(viewer.imageUrl) ?? '', label: USER_DOCUMENT_LABELS[viewer.type] }] : []}
        onClose={() => setViewer(null)}
      />
    </>
  );
}

/** 선택 직후 1차 확인(형식·크기). 문제가 있으면 한국어 사유 */
function precheck(file: PickedFile): string | null {
  if (file.assetType === 'video' || file.assetType === 'pairedVideo') return unsupportedReason('video');
  const type = checkDeclaredType(file.name, file.mimeType);
  if (!type.supported) return type.reason ?? unsupportedReason('other');
  if (file.size !== null && file.size > SOURCE_MAX_BYTES) return sourceTooLargeReason(file.size);
  return null;
}

interface DocumentRowProps {
  type: UserDocumentType;
  document: UserDocument | null;
  divider: boolean;
  /** 어떤 종류든 업로드 중 (다른 줄의 버튼도 막는다) */
  busy: boolean;
  /** 이 줄이 업로드 중 */
  uploading: boolean;
  progress: number | null;
  disabled: boolean;
  onPick: (source: 'camera' | 'library') => void;
  onOpen: () => void;
  onImageError: () => void;
}

function DocumentRow({ type, document, divider, busy, uploading, progress, disabled, onPick, onOpen, onImageError }: DocumentRowProps) {
  const label = USER_DOCUMENT_LABELS[type];
  const inactive = busy || disabled;
  const status = uploading
    ? progress !== null && progress > 0
      ? `올리는 중 ${Math.round(progress * 100)}%`
      : '사진 처리 중…'
    : document
      ? `등록 ${formatDateTimeShort(document.createdAt)}`
      : '등록된 사진이 없습니다';

  return (
    <View style={[styles.row, divider && styles.divider]}>
      <Pressable
        disabled={!document}
        onPress={onOpen}
        accessibilityRole={document ? 'imagebutton' : 'image'}
        accessibilityLabel={document ? `${label} 사진. 눌러서 크게 보기` : `${label} 사진 없음`}
        style={(state) => {
          const { hovered, focused, pressed } = asInteraction(state);
          return [styles.thumb, !document && styles.thumbEmpty, document && (hovered || focused) && styles.thumbActive, pressed && styles.thumbPressed];
        }}
      >
        {document ? (
          <EdiThumb uri={document.thumbUrl} style={StyleSheet.absoluteFill} onError={onImageError} />
        ) : (
          <Icon name="document-outline" size={24} color={colors.textMuted} />
        )}
      </Pressable>
      <View style={styles.flex}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="secondary" tone={document || uploading ? 'secondary' : 'muted'}>
          {status}
        </Text>
        <View style={styles.actions}>
          {Platform.OS === 'web' ? (
            <Button
              title={document ? '다시 등록' : '사진 선택'}
              variant="secondary"
              size="sm"
              icon="image-outline"
              loading={uploading}
              disabled={inactive && !uploading}
              onPress={() => onPick('library')}
            />
          ) : (
            <>
              <Button title="촬영" variant="secondary" size="sm" icon="camera-outline" loading={uploading} disabled={inactive && !uploading} onPress={() => onPick('camera')} />
              <Button title="앨범" variant="secondary" size="sm" icon="images-outline" disabled={inactive} onPress={() => onPick('library')} />
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    gap: spacing.xs,
  },
  loading: {
    gap: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.lg,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  thumb: {
    width: THUMB_WIDTH,
    height: THUMB_HEIGHT,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.divider,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbEmpty: {
    borderStyle: 'dashed',
    backgroundColor: colors.bg,
  },
  thumbActive: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  thumbPressed: {
    opacity: 0.85,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
