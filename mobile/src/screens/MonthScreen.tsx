import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, ActivityIndicator, RefreshControl,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { ColorTokens } from '../theme/colorways';
import { useTheme } from '../theme/ThemeContext';
import { FONT, RADIUS } from '../constants/theme';
import { RootStackParamList } from '../types';
import { workoutApi } from '../services/api';
import { MonthGrid } from '../components/MonthGrid';
import { PressableScale } from '../components/PressableScale';
import { EmptyState } from '../components/EmptyState';
import { getMonthName, parseDateStr, getDayFull, ymdStr } from '../utils/dateUtils';
import { haptics } from '../utils/haptics';

type Nav   = NativeStackNavigationProp<RootStackParamList, 'Month'>;
type Route = RouteProp<RootStackParamList, 'Month'>;
interface Props { navigation: Nav; route: Route }

/** One month, large: tap a day to open its logged exercises. */
export function MonthScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [{ year, month }, setYm] = useState(route.params);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Drop responses from superseded requests (fast arrow tapping) so an old
  // period's data can't overwrite the one on screen.
  const reqId = useRef(0);

  const load = useCallback(async (full = false) => {
    const id = ++reqId.current;
    if (full) setLoading(true);
    setError(null);
    try {
      const last = new Date(year, month + 1, 0).getDate();
      const c = await workoutApi.getActiveDates(ymdStr(year, month, 1), ymdStr(year, month, last));
      if (id === reqId.current) setCounts(c);
    } catch (e) {
      if (id === reqId.current) setError((e as Error).message ?? 'Failed to load workouts');
    } finally {
      if (id === reqId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [year, month]);

  useFocusEffect(useCallback(() => { load(true); }, [load]));

  const step = (d: number) => {
    haptics.tap();
    setYm(({ year: y, month: m }) => {
      const t = new Date(y, m + d, 1);
      return { year: t.getFullYear(), month: t.getMonth() };
    });
  };

  const activeDays = Object.keys(counts).length;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <View style={styles.safe}>
      <View style={styles.header}>
        <PressableScale
          onPress={() => step(-1)}
          style={styles.arrowBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          pressScale={0.9}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
        >
          <Feather name="chevron-left" size={22} color={colors.textSub} />
        </PressableScale>
        <View style={styles.middle}>
          <Text style={styles.title}>{getMonthName(month)} {year}</Text>
          {!loading && !error && (
            <Text style={styles.sub}>
              {activeDays} {activeDays === 1 ? 'day' : 'days'} · {total} {total === 1 ? 'exercise' : 'exercises'}
            </Text>
          )}
        </View>
        <PressableScale
          onPress={() => step(1)}
          style={styles.arrowBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          pressScale={0.9}
          accessibilityRole="button"
          accessibilityLabel="Next month"
        >
          <Feather name="chevron-right" size={22} color={colors.textSub} />
        </PressableScale>
      </View>

      {loading ? (
        <View style={styles.centred}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={error ? styles.errorContent : styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); load(false); }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {error ? (
            <EmptyState
              emoji="⚠️"
              message="Could not load workouts"
              subMessage={`${error}\n\nCheck your connection and pull to retry.`}
            />
          ) : (
            <MonthGrid
              year={year}
              month={month}
              counts={counts}
              size="full"
              onDayPress={(ds) =>
                navigation.navigate('DayDetail', {
                  date:    ds,
                  dayFull: getDayFull(parseDateStr(ds)),
                })
              }
            />
          )}
        </ScrollView>
      )}
    </View>
  );
}

const createStyles = (colors: ColorTokens) => StyleSheet.create({
  safe:    { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection:     'row',
    alignItems:        'center',
    marginHorizontal:  16,
    marginTop:         12,
    marginBottom:      14,
    paddingHorizontal: 14,
    paddingVertical:   12,
    backgroundColor:   colors.bgAlt,
    borderRadius:      RADIUS.lg,
    borderWidth:       1,
    borderColor:       colors.cardBorder,
  },
  arrowBtn: {
    width:           40,
    height:          40,
    borderRadius:    RADIUS.pill,
    backgroundColor: colors.card,
    borderWidth:     1,
    borderColor:     colors.border,
    alignItems:      'center',
    justifyContent:  'center',
  },
  middle: { flex: 1, alignItems: 'center' },
  title:  { fontFamily: FONT.bold, fontSize: 22, color: colors.text },
  sub:    { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  content: { paddingHorizontal: 12, paddingBottom: 32 },
  errorContent: { flexGrow: 1 },
});
