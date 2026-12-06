import { Stack } from 'expo-router';

import { stackScreenOptions } from '@/components/shell/stack-options';

export const unstable_settings = {
  initialRouteName: 'index',
};

export default function SalesLayout() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: '매출 확인' }} />
      <Stack.Screen name="[ym]" options={{ title: '매출 상세' }} />
    </Stack>
  );
}
