import React from 'react';
import { PilotFlow } from '../../src/PilotFlow';

export default function PreferenceQuiz() {
  return <PilotFlow path="/api/v1/preference-profile" preferences />;
}
