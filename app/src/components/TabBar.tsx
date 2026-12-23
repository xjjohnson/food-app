/** The bottom tab bar: words only, with a red count where something waits. Colors come from the company brand. */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TABS, tabVisible, TabId } from '../lib/tabs';
import { Badge } from './ui';
import { useBadges } from '../lib/useBadges';
import { useBrand } from '../lib/useBrand';
import { useRoles } from '../lib/useRoles';

/** The parts of the tab navigator's props this bar uses. */
export interface TabBarProps {
  state: { routes: { name: string; key: string }[]; index: number };
  navigateToTab: (routeKey: string) => void;
}

export function TabBar({ state, navigateToTab }: TabBarProps) {
  const { colors } = useBrand();
  const { roles } = useRoles();
  const badges = useBadges().tabs;
  const current = state.routes[state.index]?.name as TabId | undefined;
  return (
    <View>
      <View style={[styles.bar, { backgroundColor: colors.card }]} testID="tab-bar">
        {TABS.filter((t) => tabVisible(t.id, roles)).map((t) => {
          const on = current === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => navigateToTab(state.routes.find((r) => r.name === t.id)?.key ?? t.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.label}
              testID={`tab-${t.id}`}
              style={[styles.tab, on && { backgroundColor: colors.tint }]}
            >
              <View>
                <Text style={{ fontSize: 16, fontWeight: on ? '800' : '600', color: on ? colors.accent : colors.muted }}>{t.label}</Text>
                <Badge count={badges[t.id]} testID={`tab-badge-${t.id}`} style={{ position: 'absolute', top: -8, right: -20 }} />
              </View>
              
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', marginHorizontal: 12, marginBottom: 8, marginTop: 4, borderRadius: 26, padding: 5, gap: 4, shadowColor: '#1E143C', shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  tab: { flex: 1, minHeight: 48, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
