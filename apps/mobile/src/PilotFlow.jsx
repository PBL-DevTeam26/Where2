import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { router } from 'expo-router';
import { request } from './api';
import { placeDetails } from './placeDetails';
import { PlaceDetails } from './PlaceDetails';
import { Action, ErrorText, Loading, Page, Panel, useTheme } from './ui';

const minimumRatingInterval = 450;
const ratingLabels = ['Slet ikke', 'Lidt', 'Noget', 'Meget', 'Rigtig meget'];

export function PilotFlow({ path, mvp = false, preferences = false }) {
  const { s, colors } = useTheme();
  const write = (route, method, data) => request(path + route, { method, body: JSON.stringify(data) });
  const [state, setState] = useState(null);
  const [choices, setChoices] = useState({});
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reflectionPlace, setReflectionPlace] = useState(null);
  const [reflectionNote, setReflectionNote] = useState('');
  const pending = useRef(false);
  const lastRating = useRef(0);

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

  useEffect(() => { run(() => request(path)); }, []);

  const ordinal = preferences || state?.ratingScale === 'ordinal-v2';
  let content;
  if (!state) {
    content = busy ? <Loading /> : <Action title="Prøv igen" onPress={() => run(() => request(path))} />;
  } else if (!preferences && !state.consented) {
    content = <Panel>
      <Text style={s.title}>Information og samtykke</Text>
      <Text style={s.subtitle}>{state.consent}</Text>
      <Action title="Jeg vil gerne deltage" disabled={busy}
        onPress={() => run(() => write('/consent', 'POST', { accepted: true, version: state.version }))} />
      <Action title="Tilbage" onPress={() => router.back()} />
    </Panel>;
  } else if (state.completedQuizIds.length < state.quizzes.length) {
    const quiz = state.quizzes.find(item => !state.completedQuizIds.includes(item.id));
    content = <>
      <Text style={s.title}>{quiz.title}</Text>
      <Text style={s.subtitle}>{ordinal ? `Runde ${quiz.roundNumber} af 2` :
        `Quiz ${state.completedQuizIds.length + 1} af ${state.quizzes.length}`}</Text>
      {quiz.questions.map(question => <Panel key={question.id}>
        <Text style={s.text}>{question.prompt}</Text>
        {question.hint ? <Text style={s.subtitle}>{question.hint}</Text> : null}
        {question.options.map(option => {
          const selected = choices[question.id] === option.id;
          return <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ selected, disabled: busy }}
            disabled={busy} onPress={() => setChoices(old => ({ ...old, [question.id]: option.id }))}
            style={[s.choice, selected && s.choiceSelected]}><Text style={s.choiceText}>{option.label}</Text></Pressable>;
        })}
      </Panel>)}
      <Action title="Gem quiz" disabled={busy || quiz.questions.some(question => !choices[question.id])}
        onPress={() => run(() => write('/quizzes/' + quiz.id, 'PUT', {
          answers: quiz.questions.map(question => ({ questionId: question.id, optionId: choices[question.id] })),
        }))} />
    </>;
  } else if (preferences) {
    content = <Panel>
      <Text style={s.title}>Din præferencequiz er gemt</Text>
      {state.profileStatus === 'no_signals' &&
        <Text style={s.subtitle}>Dine svar giver ikke grundlag for personlig rangering. Du kan stadig udforske kataloget.</Text>}
      <Action title="Udforsk steder" onPress={() => router.replace('/explore')} />
    </Panel>;
  } else if (!state.nextPlace && state.reflection?.choices.length && !state.reflection.saved) {
    content = <Panel>
      <Text style={s.title}>Vælg et sted, du gav en høj eller lav vurdering</Text>
      {state.reflection.choices.map(place => <Pressable key={place.id} accessibilityRole="radio"
        accessibilityState={{ selected: reflectionPlace === place.id }} onPress={() => setReflectionPlace(place.id)}
        style={[s.choice, reflectionPlace === place.id && s.choiceSelected]}>
        <Text style={s.choiceText}>{place.name} · {place.rating}/5</Text>
      </Pressable>)}
      <Text style={s.text}>Hvad var afgørende for dit svar? (Frivilligt)</Text>
      <TextInput value={reflectionNote} onChangeText={setReflectionNote} multiline maxLength={2000}
        accessibilityLabel="Hvad var afgørende for dit svar?" placeholder="Skriv din begrundelse"
        placeholderTextColor={colors.muted} style={[s.choice, s.choiceText]} />
      <Action title="Afslut" disabled={busy || !reflectionPlace}
        onPress={() => run(() => write('/reflection', 'PUT', { placeId: reflectionPlace, note: reflectionNote }))} />
    </Panel>;
  } else if (!state.nextPlace) {
    content = <Panel><Text style={s.title}>Tak for din deltagelse</Text>
      <Text style={s.subtitle}>Du har gennemgået alle {state.total} steder.</Text>
      <Action title="Til forsiden" onPress={() => router.replace('/')} /></Panel>;
  } else if (!ordinal && !started && state.answered === 0) {
    content = <Panel><Text style={s.title}>Din præferenceprofil</Text>
      {state.quizzes.flatMap(quiz => quiz.questions).filter(question => Object.hasOwn(state.preferences, question.id))
        .map(question => <Text key={question.id} style={s.text}>{question.prompt}{'\n'}
          {state.preferences[question.id] === 0 ? 'Ingen præference' : state.preferences[question.id] > 0 ? 'Mere attraktivt' : 'Mindre attraktivt'}</Text>)}
      {!Object.keys(state.preferences).length && <Text style={s.subtitle}>{mvp
        ? 'Du sprang præferencespørgsmålene over. Du kan stadig vurdere stederne.'
        : 'Du har valgt neutrale svar. Du kan se og springe steder over.'}</Text>}
      <Action title="Se steder" onPress={() => setStarted(true)} />
    </Panel>;
  } else {
    const place = state.nextPlace;
    const rated = mvp || Object.keys(state.preferences).length > 0;
    const address = mvp ? placeDetails(place).address : '';
    const respond = (response, rating) => {
      const now = Date.now();
      if (pending.current || now - lastRating.current < minimumRatingInterval) return;
      lastRating.current = now;
      run(() => write('/ratings/' + place.position, 'PUT', { response, rating }));
    };
    content = <Panel>
      <Text style={s.subtitle}>Sted {place.position} af {state.total} · {place.kind === 'museum' ? 'Museum' : 'Restaurant'}</Text>
      <Text style={s.title}>{place.name}</Text>
      {ordinal ? <>
        <PlaceDetails place={place} onError={setError}/>
        <Text style={s.text}>Hvor meget har du lyst til at besøge dette sted?</Text>
        {ratingLabels.map((label, index) => <Action key={label} title={`${index + 1} · ${label}`}
          disabled={busy} onPress={() => respond('rated', index + 1)} />)}
        <Action title="Ved ikke" disabled={busy} onPress={() => respond('unknown')} />
        <Action title="Spring over" disabled={busy} onPress={() => respond('skip')} />
      </> : <>
        <Text style={s.text}>{place.description}</Text>
        {address ? <Text style={s.subtitle}>{address}</Text> : null}
        <Action title="Interesseret" disabled={busy || !rated} onPress={() => respond('yes')} />
        <Action title="Ikke interesseret" disabled={busy || !rated} onPress={() => respond('no')} />
        <Action title="Ved ikke / spring over" disabled={busy} onPress={() => respond('skip')} />
      </>}
    </Panel>;
  }

  return <Page>{content}<ErrorText message={error} /></Page>;
}
