import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { request } from '../src/api';
import { Action, ErrorText, Loading, Page, Panel, useTheme } from '../src/ui';

const interestLabels = ['Slet ikke', 'Lidt', 'Noget', 'Meget', 'Rigtig meget'];
const preferenceLabels = ['Meget mindre tilbøjelig', 'Lidt mindre tilbøjelig', 'Ingen forskel',
  'Lidt mere tilbøjelig', 'Meget mere tilbøjelig'];

export default function Profile() {
  const { s, colors } = useTheme();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setError('');
    request('/api/v1/me/progress').then(progress => {
      if (active) setData(progress);
    }).catch(failure => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, []));

  return <Page>
    <Text style={s.heading}>Min profil</Text>
    <ErrorText message={error} />
    {!data ? (!error && <Loading />) : <>
      <Panel hero>
        <Text style={s.eyebrow}>LEVEL {data.level}</Text>
        <Text style={{ fontSize: 36, fontWeight: '800', color: colors.accent }}>{data.xp} XP</Text>
        <Text style={s.subtitle}>{data.completedRounds} af 2 quizdele gennemført</Text>
        {data.profileStatus === 'incomplete' &&
          <Action title={data.completedQuizIds.length ? 'Fortsæt quizzen' : 'Start præferencequizzen'}
            onPress={() => router.push('/quiz')} />}
      </Panel>
      <Text style={s.title}>Dine præferencesignaler</Text>
      {data.preferences.length === 0 && <Text style={s.subtitle}>
        {data.profileStatus === 'incomplete' ? 'Gem dine quizsvar for at se dine præferencer.' : 'Dine svar gav ingen præferencesignaler.'}
      </Text>}
      {data.preferences.map(({ code, label, score }) => <Panel key={code}>
        <Text style={s.title}>{label}</Text>
        <Text style={s.subtitle}>{code.startsWith('interest_') ? interestLabels[score] : preferenceLabels[score + 2]}</Text>
      </Panel>)}
    </>}
  </Page>;
}
