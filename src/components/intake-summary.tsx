import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Heading, Notice } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatDay } from '@/lib/format';
import {
  ACTIVITY,
  EXPERIENCE,
  formatHeight,
  formatWeight,
  GOALS,
  INJURIES,
  labelOf,
  labelsOf,
  LOCATIONS,
  PARQ,
  SEX,
  TIMES,
  WEEKDAYS,
} from '@/lib/intake';
import type { ClientProfile } from '@/lib/types';

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <View style={styles.row}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
        {label}
      </ThemedText>
      <ThemedText type="small" style={styles.flex}>
        {value || '—'}
      </ThemedText>
    </View>
  );
}

/** A client's intake answers, read-only: the client's own "Me" tab and the coach's client screen. */
export function IntakeSummary({ profile: p, forCoach }: { profile: ClientProfile; forCoach?: boolean }) {
  const yes = PARQ.filter((q) => p[q.key] === true);
  const age = p.birth_year ? new Date(p.updated_at).getFullYear() - p.birth_year : null;
  return (
    <>
      {p.parq_flag ? (
        <Notice tone="warning">
          {forCoach
            ? 'Health screen: answered yes below. Follow up (and consider medical clearance) before programming.'
            : 'You answered yes on the health check. Your coach will follow up with you.'}
        </Notice>
      ) : null}

      <Heading>Goals</Heading>
      <Card>
        <View style={styles.badges}>
          {labelsOf(GOALS, p.goals).map((g) => (
            <Badge key={g} label={g} tone="info" />
          ))}
        </View>
        {p.goal_note ? <ThemedText type="small">“{p.goal_note}”</ThemedText> : null}
        <Row label="Experience" value={labelOf(EXPERIENCE, p.experience)} />
        <Row label="Day to day" value={labelOf(ACTIVITY, p.activity_level)} />
      </Card>

      <Heading>Health</Heading>
      <Card>
        {yes.length ? (
          yes.map((q) => (
            <View key={q.key} style={styles.row}>
              <Badge label="Yes" tone="warning" />
              <ThemedText type="small" style={styles.flex}>
                {q.question}
              </ThemedText>
            </View>
          ))
        ) : (
          <Row label="Health screen" value={PARQ.every((q) => p[q.key] === false) ? 'No to every question' : 'Not finished'} />
        )}
        <Row label="Injuries" value={labelsOf(INJURIES, p.injury_areas).join(', ') || 'None'} />
        {p.health_notes ? <Row label="Notes" value={p.health_notes} /> : null}
      </Card>

      <Heading>Measurements</Heading>
      <Card>
        <Row label="Sex" value={labelOf(SEX, p.sex)} />
        <Row label="Age" value={age ? `${age} (born ${p.birth_year})` : null} />
        <Row label="Height" value={formatHeight(p.height_cm, p.units)} />
        <Row label="Weight" value={formatWeight(p.weight_kg, p.units)} />
        <Row label="Body fat" value={p.body_fat_pct == null ? null : `${p.body_fat_pct}%`} />
      </Card>

      <Heading>Availability</Heading>
      <Card>
        <Row
          label="Per week"
          value={
            p.days_per_week
              ? `${p.days_per_week} day${p.days_per_week > 1 ? 's' : ''}${p.session_minutes ? ` · ${p.session_minutes} min` : ''}`
              : null
          }
        />
        <Row label="Days" value={labelsOf(WEEKDAYS, p.available_days).join(', ')} />
        <Row label="Times" value={labelsOf(TIMES, p.preferred_times).join(', ')} />
        <Row label="Where" value={labelsOf(LOCATIONS, p.locations).join(', ')} />
      </Card>

      <ThemedText type="small" themeColor="textSecondary">
        {p.submitted_at ? `Onboarded ${formatDay(p.submitted_at)} · ` : ''}Updated {formatDay(p.updated_at)}
      </ThemedText>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  label: { width: 96 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
