/**
 * 월별 매출 선그래프 (매출 확인 첫 화면, DESIGN §6.5)
 * - 한 계열(내 매출액)만 그리므로 범례는 없다. 선 2px + 점 8px, 매출 없는 달은 0 으로 이어 그린다.
 * - 가로 격자 3~4줄(값은 '1.2억'·'3,500만' 꼴), 세로축 선은 없다. 가장 큰 달에만 값을 직접 적는다.
 * - 그래프 위를 누르거나 끌면 가장 가까운 달이 선택되어 세로 기준선 + 말풍선(월·매출액·수량)이 뜬다. 말풍선을 누르면 그 달 상세.
 * - 숫자 글자는 모두 본문 글자색(계열 색은 선·점에만). 표(MonthTable)가 같은 값을 그대로 보여 주므로 보조 수단은 표다.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Text } from '@/components/ui';
import type { SalesMonthItem } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { formatYm, parseYm } from '@/lib/kst';
import { colors, radius, spacing } from '@/theme';
import { formatQuantity, formatWon } from './format';

const LINE = colors.primary;
const AREA = 'rgba(36, 93, 219, 0.10)';
const GRID = colors.divider;
const AXIS_INK = colors.textMuted;
const LABEL_INK = colors.text;

const PAD = { top: 26, right: 14, bottom: 26, left: 8 } as const;
const MARKER_R = 4;

/** 1억 이상 '1.2억', 1만 이상 '3,500만', 그 밖은 숫자 (축 눈금·직접 표기용) */
export function formatCompactWon(amount: number): string {
  const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
  const abs = Math.abs(amount);
  if (abs >= 1e8) return `${trim(amount / 1e8, 1)}억`;
  if (abs >= 1e4) return `${formatNumber(Math.round(amount / 1e4))}만`;
  return formatNumber(Math.round(amount));
}

/** 0 부터 max 를 덮는 '예쁜' 눈금 (1·2·2.5·5 × 10^k 간격, 최대 4칸) */
export function niceTicks(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => max / s <= 4) ?? pow * 10;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

/** 가로축 글자: 1월(또는 첫 달)은 'YY.M', 나머지는 'M월' */
function xLabel(ym: string, first: boolean): string {
  const p = parseYm(ym);
  if (!p) return ym;
  return first || p.month === 1 ? `${String(p.year).slice(2)}.${p.month}` : `${p.month}월`;
}

export interface SalesTrendChartProps {
  /** 오래된 달 → 최신 달 순 */
  months: readonly string[];
  byYm: ReadonlyMap<string, SalesMonthItem>;
  selectedYm: string | null;
  onSelect: (ym: string | null) => void;
  onOpenMonth: (ym: string) => void;
  wide: boolean;
}

export function SalesTrendChart({ months, byYm, selectedYm, onSelect, onOpenMonth, wide }: SalesTrendChartProps) {
  const [width, setWidth] = useState(0);
  const height = wide ? 260 : 212;

  const values = useMemo(() => months.map((ym) => byYm.get(ym)?.amount ?? 0), [months, byYm]);
  const maxValue = Math.max(0, ...values);
  const ticks = useMemo(() => niceTicks(maxValue), [maxValue]);
  const top = ticks[ticks.length - 1] ?? 1;
  const yLabelWidth = useMemo(() => Math.max(...ticks.map((t) => formatCompactWon(t).length)) * 7 + 8, [ticks]);

  const plotLeft = PAD.left + yLabelWidth;
  const plotRight = Math.max(plotLeft + 1, width - PAD.right);
  const plotTop = PAD.top;
  const plotBottom = height - PAD.bottom;
  const n = months.length;
  const xAt = (i: number) => (n <= 1 ? (plotLeft + plotRight) / 2 : plotLeft + ((plotRight - plotLeft) * i) / (n - 1));
  const yAt = (v: number) => plotBottom - ((plotBottom - plotTop) * v) / top;

  const points = values.map((v, i) => ({ x: xAt(i), y: yAt(v) }));
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = points.length ? `${linePath} L${points[points.length - 1]!.x.toFixed(1)},${plotBottom} L${points[0]!.x.toFixed(1)},${plotBottom} Z` : '';

  const maxIndex = values.indexOf(maxValue);
  const selectedIndex = selectedYm ? months.indexOf(selectedYm) : -1;
  const showMarkers = n <= 13;
  // 가로축 글자 간격: 좁은 화면 12달이면 둘에 하나, 24달이면 넷에 하나 (처음·마지막은 항상)
  const labelEvery = Math.max(1, Math.ceil(n / (wide ? 12 : 6)));

  function pick(e: GestureResponderEvent) {
    if (!n || !width) return;
    const x = e.nativeEvent.locationX;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(xAt(i) - x);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    const ym = months[best]!;
    if (ym !== selectedYm) onSelect(ym);
  }

  const selected: SalesMonthItem | undefined =
    selectedIndex >= 0 ? (byYm.get(months[selectedIndex]!) ?? { ym: months[selectedIndex]!, amount: 0, quantity: 0, lines: 0 }) : undefined;
  const selectedPoint = selectedIndex >= 0 ? points[selectedIndex] : undefined;
  const tooltipWidth = 148;
  const tooltipLeft = selectedPoint ? Math.min(Math.max(selectedPoint.x - tooltipWidth / 2, 0), Math.max(0, width - tooltipWidth)) : 0;

  const a11y = n
    ? `월별 매출 선그래프, ${formatYm(months[0])}부터 ${formatYm(months[n - 1])}까지. 가장 큰 달 ${formatYm(months[maxIndex])} ${formatWon(maxValue)}.`
    : '월별 매출 선그래프';

  return (
    <View
      style={[styles.wrap, { height }]}
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={pick}
      onResponderMove={pick}
      accessible
      accessibilityRole="image"
      accessibilityLabel={a11y}
      accessibilityHint="눌러서 달을 고르면 매출액과 수량이 표시됩니다. 아래 표에서도 같은 값을 볼 수 있습니다."
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {/* 가로 격자 + 세로축 눈금 */}
          {ticks.map((t) => (
            <G key={t}>
              <Line x1={plotLeft} x2={plotRight} y1={yAt(t)} y2={yAt(t)} stroke={GRID} strokeWidth={1} />
              <SvgText x={plotLeft - 6} y={yAt(t) + 4} fontSize={11} fill={AXIS_INK} textAnchor="end">
                {formatCompactWon(t)}
              </SvgText>
            </G>
          ))}
          {/* 면 + 선 */}
          {areaPath ? <Path d={areaPath} fill={AREA} /> : null}
          {linePath ? <Path d={linePath} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {/* 점 */}
          {showMarkers
            ? points.map((p, i) => (
                <Circle key={months[i]} cx={p.x} cy={p.y} r={MARKER_R} fill={colors.card} stroke={LINE} strokeWidth={2} />
              ))
            : null}
          {/* 최대값 직접 표기 (선택 중에는 말풍선이 대신한다) */}
          {selectedIndex < 0 && maxValue > 0 && points[maxIndex] ? (
            <SvgText x={points[maxIndex]!.x} y={points[maxIndex]!.y - 10} fontSize={11} fontWeight="600" fill={LABEL_INK} textAnchor={maxIndex === 0 ? 'start' : maxIndex === n - 1 ? 'end' : 'middle'}>
              {formatCompactWon(maxValue)}
            </SvgText>
          ) : null}
          {/* 선택한 달: 기준선 + 강조 점 */}
          {selectedPoint ? (
            <G>
              <Line x1={selectedPoint.x} x2={selectedPoint.x} y1={plotTop - 4} y2={plotBottom} stroke={LINE} strokeWidth={1} strokeDasharray="3 3" />
              <Circle cx={selectedPoint.x} cy={selectedPoint.y} r={MARKER_R + 3} fill={colors.card} />
              <Circle cx={selectedPoint.x} cy={selectedPoint.y} r={MARKER_R + 1} fill={LINE} />
            </G>
          ) : null}
          {/* 가로축 */}
          <Line x1={plotLeft} x2={plotRight} y1={plotBottom} y2={plotBottom} stroke={colors.border} strokeWidth={1} />
          {months.map((ym, i) =>
            i === 0 || i === n - 1 || i % labelEvery === 0 ? (
              <SvgText key={ym} x={xAt(i)} y={plotBottom + 16} fontSize={11} fill={i === selectedIndex ? LABEL_INK : AXIS_INK} fontWeight={i === selectedIndex ? '600' : '400'} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
                {xLabel(ym, i === 0)}
              </SvgText>
            ) : null,
          )}
          {/* 터치 영역 (투명) */}
          <Rect x={0} y={0} width={width} height={height} fill="transparent" />
        </Svg>
      ) : null}

      {selected && selectedPoint ? (
        <Pressable
          onPress={() => onOpenMonth(selected.ym)}
          disabled={selected.lines === 0}
          accessibilityRole="button"
          accessibilityLabel={`${formatYm(selected.ym)} 매출 ${formatWon(selected.amount)}, 수량 ${formatQuantity(selected.quantity)}. 눌러서 상세 보기`}
          style={[styles.tooltip, { left: tooltipLeft, width: tooltipWidth, top: Math.max(0, selectedPoint.y - 74) }]}
        >
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {formatYm(selected.ym)}
          </Text>
          <Text variant="bodyStrong" numberOfLines={1}>
            {selected.lines > 0 ? formatWon(selected.amount) : '매출 없음'}
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {selected.lines > 0 ? `수량 ${formatQuantity(selected.quantity)} · ${selected.lines}건 · 상세 ›` : '—'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', position: 'relative' },
  tooltip: {
    position: 'absolute',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    gap: 1,
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
