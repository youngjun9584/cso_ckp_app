/**
 * 선택 상자 (문자열 선택지 목록에서 하나를 고른다). 거래처·제약사 필터처럼 "전체" 가 있는 필터에 쓴다.
 *   <SelectField label="거래처" value={hospital} options={hospitals} onChange={setHospital} allLabel="전체 거래처" />
 * - 입력란 모양의 버튼을 누르면 목록(모바일 전체 화면 / 넓은 웹 가운데 대화상자)이 열린다.
 * - 선택지가 많으면(기본 8개 초과) 검색창을 보여 준다. value=null 은 "전체"(필터 없음).
 */
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, controlHeight, focusRing, radius, shadow, spacing, useIsWide } from '@/theme';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { asInteraction } from './pressable-state';
import { SearchBar } from './SearchBar';
import { NoResults } from './States';
import { Text } from './Text';

export interface SelectFieldProps {
  label?: string;
  /** 선택된 값 (null = 전체/선택 없음) */
  value: string | null;
  options: readonly string[];
  onChange: (value: string | null) => void;
  /** "전체" 항목 문구. null 이면 전체 항목 없음(반드시 하나를 골라야 함) */
  allLabel?: string | null;
  placeholder?: string;
  icon?: IconName;
  disabled?: boolean;
  /** 선택지가 이 수를 넘으면 검색창 표시 (기본 8) */
  searchFrom?: number;
  /** 목록 제목 (기본 label) */
  title?: string;
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  allLabel = '전체',
  placeholder = '선택하세요',
  icon = 'list-outline',
  disabled = false,
  searchFrom = 8,
  title,
}: SelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const selectedLabel = value ?? allLabel ?? null;
  const name = label || title || '항목';

  function show() {
    if (disabled) return;
    setSession((s) => s + 1);
    setOpen(true);
  }

  function select(next: string | null) {
    setOpen(false);
    if (next !== value) onChange(next);
  }

  return (
    <View style={styles.container}>
      {label ? <Text variant="label">{label}</Text> : null}
      <Pressable
        onPress={show}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${name}: ${selectedLabel ?? placeholder}`}
        accessibilityHint="눌러서 목록에서 고릅니다"
        accessibilityState={{ disabled }}
        style={(state) => {
          const { hovered, focused, pressed } = asInteraction(state);
          return [
            styles.trigger,
            { borderColor: focused ? colors.primary : colors.border },
            disabled ? styles.triggerDisabled : hovered || pressed ? styles.triggerHover : null,
            focused ? focusRing : null,
          ];
        }}
      >
        <Icon name={icon} size={20} color={value ? colors.primary : colors.textMuted} />
        <Text variant="body" tone={selectedLabel ? 'default' : 'muted'} numberOfLines={1} style={styles.flex}>
          {selectedLabel ?? placeholder}
        </Text>
        <Icon name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>
      <SelectModal
        key={session}
        visible={open}
        title={title ?? label ?? '선택'}
        value={value}
        options={options}
        allLabel={allLabel}
        searchable={options.length > searchFrom}
        onSelect={select}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

interface SelectModalProps {
  visible: boolean;
  title: string;
  value: string | null;
  options: readonly string[];
  allLabel: string | null;
  searchable: boolean;
  onSelect: (value: string | null) => void;
  onClose: () => void;
}

interface Row {
  key: string;
  value: string | null;
  label: string;
}

function SelectModal({ visible, title, value, options, allLabel, searchable, onSelect, onClose }: SelectModalProps) {
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const rows = useMemo<Row[]>(() => {
    const list: Row[] = options.filter((o) => !q || o.toLowerCase().includes(q)).map((o) => ({ key: `v:${o}`, value: o, label: o }));
    if (allLabel !== null && !q) list.unshift({ key: 'all', value: null, label: allLabel });
    return list;
  }, [options, q, allLabel]);

  const panel = (
    <View
      style={[styles.panel, wide ? styles.panelWide : [styles.panelFull, { paddingTop: insets.top, paddingBottom: insets.bottom }]]}
      role="dialog"
      aria-modal
      accessibilityViewIsModal
      aria-label={`${title} 선택`}
    >
      <View style={styles.header}>
        <Text variant="heading" role="heading" style={styles.flex}>
          {title}
        </Text>
        <IconButton icon="close" accessibilityLabel="닫기" onPress={onClose} />
      </View>
      {searchable ? (
        <View style={styles.searchWrap}>
          <SearchBar value={query} onChangeText={setQuery} onClear={() => setQuery('')} placeholder={`${title} 검색`} accessibilityLabel={`${title} 검색`} autoFocus={wide} />
        </View>
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={({ item }) => {
          const selected = item.value === value;
          return (
            <Pressable
              onPress={() => onSelect(item.value)}
              accessibilityRole="radio"
              accessibilityLabel={item.label}
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              style={(state) => {
                const { hovered, pressed } = asInteraction(state);
                return [styles.row, selected ? styles.rowSelected : hovered || pressed ? styles.rowHover : null];
              }}
            >
              <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <Icon name="checkmark" size={14} color={colors.white} /> : null}</View>
              <Text variant={item.value === null ? 'bodyStrong' : 'body'} numberOfLines={2} style={styles.flex}>
                {item.label}
              </Text>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <NoResults query={query} description="다른 이름으로 검색해 보세요." onClear={() => setQuery('')} compact />
          </View>
        }
        keyboardShouldPersistTaps="handled"
        style={styles.flex}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {wide ? (
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={`${title} 선택 닫기`} importantForAccessibility="no" tabIndex={-1} />
          {panel}
        </View>
      ) : (
        <View style={styles.fullscreen}>{panel}</View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs + 2, minWidth: 0 },
  flex: { flex: 1, minWidth: 0 },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: controlHeight.input,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.card,
  },
  triggerHover: { backgroundColor: '#F8FAFC' },
  triggerDisabled: { backgroundColor: colors.disabledBg },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  fullscreen: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.card },
  panel: { backgroundColor: colors.card },
  panelFull: { flex: 1 },
  panelWide: { width: '100%', maxWidth: 480, height: '80%', maxHeight: 640, borderRadius: radius.card + 2, overflow: 'hidden', ...shadow.overlay },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56, paddingLeft: spacing.lg, paddingRight: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  searchWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  listContent: { flexGrow: 1, paddingVertical: spacing.sm },
  emptyWrap: { padding: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  rowHover: { backgroundColor: '#F6F8FB' },
  rowSelected: { backgroundColor: colors.primarySoft },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  radioOn: { borderColor: colors.primary, backgroundColor: colors.primary },
});
