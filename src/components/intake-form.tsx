import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chips, ErrorText, Field, Heading, MultiChips, Notice, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  ACTIVITY,
  answersOf,
  cmToFtIn,
  DAYS_PER_WEEK,
  EXPERIENCE,
  FIELD_LABEL,
  ftInToCm,
  GOALS,
  INJURIES,
  kgToLb,
  lbToKg,
  LOCATIONS,
  PARQ,
  SESSION_MINUTES,
  SEX,
  TIMES,
  WEEKDAYS,
} from '@/lib/intake';
import { supabase } from '@/lib/supabase';
import type { ClientAnswers, ClientProfile, RpcResult, Units } from '@/lib/types';

const STEPS = ['Your goals', 'Health check', 'Measurements', 'Your week'] as const;
const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
] as const;
const UNITS = [
  { value: 'metric', label: 'cm · kg' },
  { value: 'imperial', label: 'ft · lb' },
] as const;

/** Text boxes for the numbers, in the client's units (the server stores metric). */
type NumberText = { year: string; cm: string; ft: string; inch: string; weight: string; fat: string };

function numberText(a: ClientAnswers): NumberText {
  const fi = a.height_cm == null ? null : cmToFtIn(a.height_cm);
  return {
    year: a.birth_year?.toString() ?? '',
    cm: a.height_cm?.toString() ?? '',
    ft: fi?.ft.toString() ?? '',
    inch: fi?.inch.toString() ?? '',
    weight: a.weight_kg == null ? '' : String(a.units === 'metric' ? a.weight_kg : kgToLb(a.weight_kg)),
    fat: a.body_fat_pct?.toString() ?? '',
  };
}

/** '' → null; '72,5' → 72.5; junk → NaN (reported before saving). */
function num(s: string) {
  const t = s.trim().replace(',', '.');
  return t === '' ? null : Number(t);
}

function withNumbers(a: ClientAnswers, t: NumberText): { answers: ClientAnswers; bad: string | null } {
  const year = num(t.year);
  const fat = num(t.fat);
  const weight = num(t.weight);
  let height: number | null;
  if (a.units === 'metric') {
    height = num(t.cm);
  } else {
    const ft = num(t.ft);
    const inch = num(t.inch);
    height = ft == null && inch == null ? null : ftInToCm(ft ?? 0, inch ?? 0);
  }
  const bad =
    [
      ['birth_year', year],
      ['height_cm', height],
      ['weight_kg', weight],
      ['body_fat_pct', fat],
    ].find(([, v]) => v != null && !Number.isFinite(v))?.[0] ?? null;
  return {
    answers: {
      ...a,
      birth_year: year == null ? null : Math.round(year),
      height_cm: height,
      weight_kg: weight == null ? null : a.units === 'metric' ? weight : lbToKg(weight),
      body_fat_pct: fat,
    },
    bad: bad as string | null,
  };
}

function refusal(r: Extract<RpcResult, { ok: false }>) {
  if (r.reason === 'incomplete' && r.missing?.length) {
    return `Please answer ${r.missing.map((m) => FIELD_LABEL[m] ?? m).join(', ')}.`;
  }
  if (r.reason === 'invalid') return `Please check ${FIELD_LABEL[r.field ?? ''] ?? 'your answers'}.`;
  if (r.reason === 'not_client') return 'Only clients fill in this form.';
  return r.reason;
}

/**
 * The client's intake, in four steps. Each Next saves a draft (so a closed app loses nothing); the last step
 * submits. A finished intake reopens here for edits, and must stay complete.
 */
export function IntakeForm({ profile, onDone }: { profile: ClientProfile | null; onDone: () => void }) {
  const theme = useTheme();
  const [answers, setAnswers] = useState<ClientAnswers>(() => answersOf(profile));
  const [text, setText] = useState<NumberText>(() => numberText(answersOf(profile)));
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = step === STEPS.length - 1;
  const set = <K extends keyof ClientAnswers>(k: K, v: ClientAnswers[K]) => setAnswers((a) => ({ ...a, [k]: v }));
  const setT = (k: keyof NumberText, v: string) => setText((t) => ({ ...t, [k]: v }));

  async function save(submit: boolean) {
    const { answers: full, bad } = withNumbers(answers, text);
    if (bad) {
      setError(`Please check ${FIELD_LABEL[bad]}: numbers only.`);
      return false;
    }
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc('save_client_profile', { p_answers: full, p_submit: submit });
    setBusy(false);
    if (error) {
      console.error('[intake] save_client_profile failed', error);
      setError(error.message);
      return false;
    }
    const r = data as RpcResult;
    if (!r.ok) {
      setError(refusal(r));
      return false;
    }
    return true;
  }

  async function next() {
    if (!(await save(last))) return;
    if (last) onDone();
    else setStep(step + 1);
  }

  const anyYes = PARQ.some((q) => answers[q.key] === true);

  return (
    <>
      <View style={styles.steps}>
        {STEPS.map((s, i) => (
          <View key={s} style={[styles.stepBar, { backgroundColor: i <= step ? theme.tint : theme.border }]} />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Step {step + 1} of {STEPS.length}
      </ThemedText>
      <ThemedText type="subtitle">{STEPS[step]}</ThemedText>

      {step === 0 ? (
        <>
          <Heading>What do you want from training?</Heading>
          <MultiChips options={GOALS} value={answers.goals} onChange={(v) => set('goals', v)} />
          <Field
            label="Anything specific? (optional)"
            value={answers.goal_note ?? ''}
            onChangeText={(v) => set('goal_note', v)}
            placeholder="e.g. run 5 km by June, feel strong after baby"
            maxLength={500}
            multiline
          />
          <Heading>Training experience</Heading>
          <Chips options={EXPERIENCE} value={answers.experience} onChange={(v) => set('experience', v)} />
          <Heading>Day to day you are…</Heading>
          <Chips options={ACTIVITY} value={answers.activity_level} onChange={(v) => set('activity_level', v)} />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            A standard pre-exercise screen. Only your coach sees your answers.
          </ThemedText>
          {PARQ.map((q) => (
            <Card key={q.key}>
              <ThemedText type="small">{q.question}</ThemedText>
              <Chips
                options={YES_NO}
                value={answers[q.key] == null ? null : answers[q.key] ? 'yes' : 'no'}
                onChange={(v) => set(q.key, v === 'yes')}
              />
            </Card>
          ))}
          {anyYes ? (
            <Notice tone="warning">
              Thanks for telling us. Your coach will talk this through with you, and may ask for your doctor&apos;s OK
              before you start.
            </Notice>
          ) : null}
          <Heading>Injuries or pain (past or present)</Heading>
          <MultiChips options={INJURIES} value={answers.injury_areas} onChange={(v) => set('injury_areas', v)} />
          <Field
            label="Anything else your coach should know? (optional)"
            value={answers.health_notes ?? ''}
            onChangeText={(v) => set('health_notes', v)}
            placeholder="Surgeries, pregnancy, conditions, medication…"
            maxLength={1000}
            multiline
          />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            All optional. They give your coach a starting point to measure progress from.
          </ThemedText>
          <Segmented<Units>
            options={UNITS}
            value={answers.units}
            onChange={(u) => {
              const { answers: cur } = withNumbers(answers, text);
              const next = { ...cur, units: u };
              setAnswers(next);
              setText(numberText(next));
            }}
          />
          <Heading>Sex</Heading>
          <Chips options={SEX} value={answers.sex} onChange={(v) => set('sex', v)} />
          <Field label="Birth year" value={text.year} onChangeText={(v) => setT('year', v)} keyboardType="number-pad" maxLength={4} placeholder="1990" />
          {answers.units === 'metric' ? (
            <Field label="Height (cm)" value={text.cm} onChangeText={(v) => setT('cm', v)} keyboardType="decimal-pad" maxLength={5} />
          ) : (
            <View style={styles.row}>
              <View style={styles.flex}>
                <Field label="Height (ft)" value={text.ft} onChangeText={(v) => setT('ft', v)} keyboardType="number-pad" maxLength={1} />
              </View>
              <View style={styles.flex}>
                <Field label="(in)" value={text.inch} onChangeText={(v) => setT('inch', v)} keyboardType="number-pad" maxLength={2} />
              </View>
            </View>
          )}
          <Field
            label={answers.units === 'metric' ? 'Weight (kg)' : 'Weight (lb)'}
            value={text.weight}
            onChangeText={(v) => setT('weight', v)}
            keyboardType="decimal-pad"
            maxLength={5}
          />
          <Field
            label="Body fat % (if you know it)"
            value={text.fat}
            onChangeText={(v) => setT('fat', v)}
            keyboardType="decimal-pad"
            maxLength={4}
          />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Heading>Days a week you can train</Heading>
          <Chips options={DAYS_PER_WEEK} value={answers.days_per_week} onChange={(v) => set('days_per_week', v)} />
          <Heading>Time per session</Heading>
          <Chips options={SESSION_MINUTES} value={answers.session_minutes} onChange={(v) => set('session_minutes', v)} />
          <Heading>Days that usually work</Heading>
          <MultiChips options={WEEKDAYS} value={answers.available_days} onChange={(v) => set('available_days', v)} />
          <Heading>Best times</Heading>
          <MultiChips options={TIMES} value={answers.preferred_times} onChange={(v) => set('preferred_times', v)} />
          <Heading>Where</Heading>
          <MultiChips options={LOCATIONS} value={answers.locations} onChange={(v) => set('locations', v)} />
        </>
      ) : null}

      <ErrorText>{error}</ErrorText>
      <Button title={last ? 'Finish' : 'Next'} icon={last ? 'check' : 'arrow-right'} busy={busy} onPress={next} />
      {step > 0 ? (
        <Button
          title="Back"
          variant="secondary"
          disabled={busy}
          onPress={() => {
            setError(null);
            setStep(step - 1);
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.two },
  steps: { flexDirection: 'row', gap: 6 },
  stepBar: { flex: 1, height: 4, borderRadius: 2 },
});
