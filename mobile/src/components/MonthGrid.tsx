import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';

import { ColorTokens } from '../theme/colorways';
import { useTheme } from '../theme/ThemeContext';
import { FONT, RADIUS } from '../constants/theme';
import { getMonthMatrix, ymdStr } from '../utils/dateUtils';
import { PressableScale } from './PressableScale';

interface Props {
  year:    number;
  /** 0-based month */
  month:   number;
  /** 'YYYY-MM-DD' → exercises logged that day */
  counts:  Record<string, number>;
  /** 'compact' for the 12-up year view, 'full' for the month screen */
  size:    'compact' | 'full';
  /** Only given for 'full': tapping a day opens it */
  onDayPress?: (dateStr: string, day: number) => void;
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function MonthGrid({ year, month, counts, size, onDayPress }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors, size), [colors, size]);
  const rows = useMemo(() => getMonthMatrix(year, month), [year, month]);
  const now = new Date();
  const todayStr = ymdStr(now.getFullYear(), now.getMonth(), now.getDate());

  return (
    <View>
      <View style={styles.row}>
        {WEEKDAYS.map((w, i) => (
          <View key={i} style={styles.weekdayWrap}>
            <Text style={styles.weekday}>{w}</Text>
          </View>
        ))}
      </View>
      {rows.map((row, ri) => (
        <View key={ri} style={styles.row}>
          {row.map((day, ci) => {
            if (day === null) return <View key={ci} style={styles.cellWrap} />;
            const ds = ymdStr(year, month, day);
            const n = counts[ds] ?? 0;
            const cell = (
              <View style={[
                styles.cell,
                n > 0 && styles.cellActive,
                ds === todayStr && styles.cellToday,
              ]}>
                <Text style={[styles.dayText, n > 0 && styles.dayTextActive]}>{day}</Text>
              </View>
            );
            return (
              <View key={ci} style={styles.cellWrap}>
                {onDayPress ? (
                  <PressableScale
                    style={styles.pressFill}
                    onPress={() => onDayPress(ds, day)}
                    pressScale={0.92}
                    accessibilityRole="button"
                    accessibilityLabel={`${day}, ${n > 0 ? `${n} ${n === 1 ? 'exercise' : 'exercises'} logged` : 'nothing logged'}`}
                  >
                    {cell}
                  </PressableScale>
                ) : cell}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ColorTokens, size: 'compact' | 'full') => {
  const full = size === 'full';
  return StyleSheet.create({
    row:      { flexDirection: 'row' },
    cellWrap: { flex: 1, aspectRatio: 1, padding: full ? 3 : 1 },
    weekdayWrap: { flex: 1 },
    pressFill:   { flex: 1 },
    weekday: {
      textAlign:  'center',
      fontFamily: FONT.semibold,
      fontSize:   full ? 12 : 8,
      color:      colors.textMuted,
      paddingBottom: full ? 4 : 0,
    },
    cell: {
      flex:           1,
      alignItems:     'center',
      justifyContent: 'center',
      borderRadius:   full ? RADIUS.sm : RADIUS.pill,
    },
    cellActive: { backgroundColor: colors.primary },
    cellToday:  { borderWidth: full ? 2 : 1, borderColor: colors.text },
    dayText: {
      fontFamily: FONT.medium,
      fontSize:   full ? 15 : 9,
      color:      colors.textSub,
    },
    dayTextActive: { color: '#FFFFFF', fontFamily: FONT.bold },
  });
};
