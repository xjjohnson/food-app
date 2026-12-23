/**
 * Search and the plus button, in the top corner of every tab. The plus button
 * opens a short list of "start something" choices; each one opens the same
 * screen as before, ready to fill in, so saves still go through the offline
 * queue. Someone with nothing to start sees only search.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { plusChoices } from '../lib/tabs';
import { useBrand } from '../lib/useBrand';
import { useRoles } from '../lib/useRoles';

export function TabTools() {
  const { colors } = useBrand();
  const { roles } = useRoles();
  const [open, setOpen] = useState(false);
  const choices = plusChoices(roles);
  return (
    <View style={styles.tools}>
      <Pressable onPress={() => router.push('/search')} accessibilityRole="button" accessibilityLabel="Search" testID="open-search-top" style={[styles.round, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
        <Text style={{ fontSize: 20, color: colors.onHead }}>⌕</Text>
      </Pressable>
      {choices.length ? (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="New" testID="plus-button" style={[styles.round, { backgroundColor: colors.onHead }]}>
          <Text style={{ fontSize: 28, fontWeight: '700', lineHeight: 32, color: colors.head }}>+</Text>
        </Pressable>
      ) : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.shade} onPress={() => setOpen(false)} testID="plus-shade">
          <View style={[styles.sheet, { backgroundColor: colors.card }]}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>Start something</Text>
            {choices.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => {
                  setOpen(false);
                  router.push(c.href as never);
                }}
                accessibilityRole="button"
                accessibilityLabel={c.label}
                testID={`plus-${c.id}`}
                style={[styles.choice, { backgroundColor: colors.tint }]}
              >
                <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>{c.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  shade: { flex: 1, backgroundColor: '#00000066', justifyContent: 'flex-end' },
  sheet: { padding: 16, gap: 10, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  choice: { minHeight: 56, borderRadius: 14, paddingHorizontal: 16, justifyContent: 'center' },
});
