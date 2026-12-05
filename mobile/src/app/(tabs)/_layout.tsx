import { Tabs, router } from 'expo-router';
import { Home, MessageCircle, Plus, User, Users } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, GRAD } from '@/ui/kit';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: C.brand,
      tabBarInactiveTintColor: '#9a93b3',
      tabBarStyle: { backgroundColor: '#fff', borderTopColor: C.line, height: 64, paddingTop: 6 },
      tabBarLabelStyle: { fontWeight: '700', fontSize: 11 },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Home color={color} size={24} /> }} />
      <Tabs.Screen name="clubs" options={{ title: 'Chat', tabBarIcon: ({ color }) => <Users color={color} size={24} /> }} />
      <Tabs.Screen name="create" options={{
        title: '',
        tabBarIcon: () => (
          <LinearGradient colors={GRAD} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
            <Plus color="#fff" size={26} strokeWidth={3} />
          </LinearGradient>
        ),
      }} listeners={{ tabPress: (e) => { e.preventDefault(); router.push('/new'); } }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages', tabBarIcon: ({ color }) => <MessageCircle color={color} size={24} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <User color={color} size={24} /> }} />
    </Tabs>
  );
}
