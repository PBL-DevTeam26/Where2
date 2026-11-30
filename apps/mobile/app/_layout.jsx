import React from 'react';
import {Pressable, Text, View} from 'react-native';
import {DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider, router} from 'expo-router';
import {StatusBar} from 'expo-status-bar';
import {NavBar, ThemeProvider, useTheme} from '../src/ui';
import {ParticipantProvider,useParticipant} from '../src/ParticipantContext';
<<<<<<< HEAD
function Screens() {
  const {person} = useParticipant();
  const {colors, mode, s} = useTheme();
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: {...base.colors, background: colors.bg, card: colors.bg, text: colors.text, primary: colors.accent, border: colors.border},
  };

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <View style={s.screen}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'}/>
        <Stack key={person.id} initialRouteName="index" screenOptions={{
          animation: 'fade',
          animationDuration: 160,
          contentStyle: {backgroundColor: colors.bg},
          headerStyle: {backgroundColor: colors.bg},
          headerTintColor: colors.text,
          headerShadowVisible: false,
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Indstillinger" onPress={() => router.push('/settings')} style={{paddingHorizontal: 8, paddingVertical: 4}}>
              <Text style={{color: colors.accent, fontSize: 24}}>⚙</Text>
            </Pressable>
          ),
        }}>
          <Stack.Screen name="index" options={{title: `ExploreXP · Person ${person.number}`}}/>
          <Stack.Screen name="quiz/index" options={{title: 'Quizpakker'}}/>
          <Stack.Screen name="quiz/[id]" options={{title: 'Quiz'}}/>
          <Stack.Screen name="explore" options={{title: 'Udforsk kortet'}}/>
          <Stack.Screen name="profile" options={{title: `Person ${person.number} · Min profil`}}/>
          <Stack.Screen name="settings" options={{title: 'Indstillinger', headerRight: () => null}}/>
        </Stack>
        <NavBar/>
      </View>
    </NavigationThemeProvider>
  );
=======
function Screens(){
 const {person}=useParticipant();
 return <Stack key={person.id} initialRouteName="index" screenOptions={{headerStyle:{backgroundColor:colors.bg},headerTintColor:colors.text,contentStyle:{backgroundColor:colors.bg}}}>
  <Stack.Screen name="index" options={{title:`ExploreXP · Person ${person.number}`}}/>
  <Stack.Screen name="quiz/index" options={{title:'Quizpakker'}}/>
  <Stack.Screen name="quiz/[id]" options={{title:'Quiz'}}/>
  <Stack.Screen name="explore" options={{title:'Udforsk kortet'}}/>
  <Stack.Screen name="profile" options={{title:`Person ${person.number} · Min profil`}}/>
  <Stack.Screen name="pilot" options={{title:'ExploreXP · Pilot 2'}}/>
  <Stack.Screen name="mvp-pilot" options={{title:'ExploreXP · MVP-pilot'}}/>
 </Stack>;
<<<<<<< HEAD
>>>>>>> codex/explorexp-pilot-2-readiness
=======
>>>>>>> origin/codex/explorexp-pilot-2-readiness
>>>>>>> 38607754522772d30686d63240feca89e64d3785
}
export default function RootLayout(){return <ThemeProvider><ParticipantProvider><Screens/></ParticipantProvider></ThemeProvider>}
