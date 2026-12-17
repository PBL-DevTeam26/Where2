import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { router } from 'expo-router';
import { request } from '../../src/api';
import { Action, ErrorText, Loading, Page, Panel, useTheme } from '../../src/ui';

const endpoint = '/api/v1/preference-profile';

export default function PreferenceQuiz() {
  const { s } = useTheme();
  const [state, setState] = useState(null);
  const [choices, setChoices] = useState({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function run(operation) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      setState(await operation());
      setChoices({});
    } catch (failure) {
      setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const load = () => run(() => request(endpoint));
  useEffect(() => { load(); }, []);

  const quiz = state?.quizzes.find(step => !state.completedQuizIds.includes(step.id));

  return <Page>
    <Text style={s.heading}>Præferencequiz</Text>
    {!state ? (busy ? <Loading /> : <Action title="Prøv igen" onPress={load} />) : quiz ? <>
      <Text style={s.title}>{quiz.title}</Text>
      <Text style={s.subtitle}>Del {quiz.roundNumber} af 2 · 100 XP pr. gennemført del</Text>
      {quiz.questions.map(question => <Panel key={question.id}>
        <Text style={s.text}>{question.prompt}</Text>
        {question.hint ? <Text style={s.subtitle}>{question.hint}</Text> : null}
        {question.options.map(option => {
          const selected = choices[question.id] === option.id;
          return <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ selected, disabled: busy }}
            disabled={busy} onPress={() => setChoices(previous => ({ ...previous, [question.id]: option.id }))}
            style={[s.choice, selected && s.choiceSelected]}>
            <Text style={s.choiceText}>{option.label}</Text>
          </Pressable>;
        })}
      </Panel>)}
      <Action title={busy ? 'Gemmer…' : 'Gem quiz'} disabled={busy || quiz.questions.some(question => !choices[question.id])}
        onPress={() => run(() => request(endpoint + '/quizzes/' + quiz.id, {
          method: 'PUT',
          body: JSON.stringify({ answers: quiz.questions.map(question => ({
            questionId: question.id, optionId: choices[question.id],
          })) }),
        }))} />
    </> : <Panel>
      <Text style={s.title}>Din præferencequiz er gemt</Text>
      {state.profileStatus === 'no_signals' &&
        <Text style={s.subtitle}>Dine svar giver ikke grundlag for personlig rangering. Du kan stadig udforske kataloget.</Text>}
      <Action title="Udforsk steder" onPress={() => router.replace('/explore')} />
      <Action title="Se din profil" onPress={() => router.replace('/profile')} />
    </Panel>}
    <ErrorText message={error} />
  </Page>;
}
