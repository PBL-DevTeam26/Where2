import React from 'react';
import {Text} from 'react-native';
import {router} from 'expo-router';
import {Page,Panel,Action,ErrorText,useTheme} from '../src/ui';
import {useParticipant} from '../src/ParticipantContext';
export default function Home() {
  const {person, busy, error, startNext} = useParticipant();
  const {s} = useTheme();

  return (
    <Page>
      <Panel hero>
        <Text style={s.heading}>Find dit næste yndlingssted.</Text>
        <Text style={s.subtitle}>Brug menuen nederst til at udforske København.</Text>
        <Text style={s.text}><Text style={{fontWeight: '700'}}>Quiz</Text> · Svar på spørgsmål om dine interesser og optjen XP.</Text>
        <Text style={s.text}><Text style={{fontWeight: '700'}}>Udforsk</Text> · Se anbefalede steder på kortet, og vælg dem, du har lyst til at besøge.</Text>
        <Text style={s.text}><Text style={{fontWeight: '700'}}>Profil</Text> · Se dine XP, dit niveau og de interesser, dine svar peger på.</Text>
        {(process.env.EXPO_PUBLIC_MVP_PILOT ?? '1') === '1' && (
          <Action title="Åbn MVP-piloten" onPress={() => router.push('/mvp-pilot')}/>
        )}
      </Panel>

      <Panel>
        <Text style={s.title}>Aktiv deltager · Person {person.number}</Text>
        <Text style={s.subtitle}>Når du giver telefonen videre, kan du oprette en ny deltager. Hver person har sine egne quizsvar og XP.</Text>
        <Action title={busy ? 'Opretter...' : `Opret ny person · Person ${person.total + 1}`} disabled={busy} onPress={startNext}/>
        <ErrorText message={error}/>
      </Panel>
    </Page>
  );
}
