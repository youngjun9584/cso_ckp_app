/** 모바일/좁은 화면 의약품 카드 */
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Card, Icon, Text } from '@/components/ui';
import { asInteraction } from '@/components/ui/pressable-state';
import type { MedicineSummary } from '@/lib/api';
import { hasValue } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';
import { FEE_LABEL, medicineA11yLabel, medicinePrice } from './format';
import { MedicineThumb } from './MedicineThumb';

export interface MedicineCardProps {
  item: MedicineSummary;
  showFee: boolean;
  onPress: (code: string) => void;
  /** 성분 칩을 눌렀을 때 호출 — 그 성분으로 목록 검색을 다시 건다 */
  onIngredientPress?: (ingredient: string) => void;
}

export function MedicineCard({ item, showFee, onPress, onIngredientPress }: MedicineCardProps) {
  const price = medicinePrice(item);
  const fee = showFee ? item.fee : null;
  const sub = [item.company, item.packing].filter(hasValue).join(' · ');
  const ingredient = item.ingredient?.trim();

  return (
    <Card onPress={() => onPress(item.code)} accessibilityLabel={medicineA11yLabel(item, showFee)} style={styles.card}>
      <View style={styles.top}>
        <MedicineThumb imageUrl={item.imageUrl} size={56} />
        <View style={styles.titleArea}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" numberOfLines={2} style={styles.name}>
              {item.name}
            </Text>
            {item.inHouse ? <Badge label="자사생산" tone="teal" /> : null}
          </View>
          {sub ? (
            <Text variant="secondary" tone="secondary" numberOfLines={2}>
              {sub}
            </Text>
          ) : null}
        </View>
      </View>
      {ingredient ? (
        <View style={styles.ingredientRow}>
          <Pressable
            onPress={(e) => { e.stopPropagation?.(); onIngredientPress?.(ingredient); }}
            disabled={!onIngredientPress}
            accessibilityRole="button"
            accessibilityLabel={`성분 ${ingredient} 으로 검색`}
            style={(state) => {
              const { pressed, hovered } = asInteraction(state);
              return [
                styles.ingredientChip,
                (pressed || hovered) && styles.ingredientChipHover,
                pressed && styles.ingredientChipPressed,
              ];
            }}
          >
            <Icon name="flask-outline" size={14} color={colors.primaryStrong} />
            <Text variant="caption" color={colors.primaryStrong} numberOfLines={2} style={styles.ingredientText}>
              {ingredient}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.bottom}>
        <Text variant="caption" tone="muted" style={styles.code}>
          보험코드 {item.code}
        </Text>
        {price ? (
          <View style={styles.metric}>
            <Text variant="caption" tone="muted">
              약가
            </Text>
            <Text variant="bodyStrong" color={colors.primaryStrong}>
              {price}
            </Text>
          </View>
        ) : null}
        {fee ? (
          <View style={styles.metric}>
            <Text variant="caption" tone="muted">
              {FEE_LABEL}
            </Text>
            <Text variant="bodyStrong" tone="accent">
              {fee.value}
            </Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  titleArea: {
    flex: 1,
    gap: spacing.xs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  name: {
    flex: 1,
  },
  bottom: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: spacing.lg,
    rowGap: spacing.xs,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  code: {
    flexGrow: 1,
  },
  metric: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  ingredientRow: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  ingredientChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    maxWidth: '100%',
  },
  ingredientChipHover: {
    borderColor: colors.primaryStrong,
  },
  ingredientChipPressed: {
    opacity: 0.85,
  },
  ingredientText: {
    flexShrink: 1,
  },
});
