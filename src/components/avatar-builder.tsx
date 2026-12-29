import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/portrait';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Segmented, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  BACKDROPS, BEARDS, FABRICS, HAIRSTYLES, hairColors, isFabric, JEWEL_STYLES, LIPS, MUSE_LOOK, READY_LOOKS, SKINS, surprise, TOP_STYLES,
  type Look, type LookPart,
} from '@/lib/look';
import { saveLook, type AvatarState } from '@/lib/milestones';

type Step = 'start' | 'face' | 'hair' | 'top' | 'extras';
const STEPS: readonly { value: Step; label: string }[] = [
  { value: 'start', label: 'Looks' },
  { value: 'face', label: 'Face' },
  { value: 'hair', label: 'Hair' },
  { value: 'top', label: 'Top' },
  { value: 'extras', label: 'Extras' },
];

/** The client's own avatar, or the invitation to make one. */
export function AvatarCard({ state }: { state: AvatarState }) {
  const [open, setOpen] = useState(false);
  if (!state.available) return null;
  return (
    <>
      <Card>
        <View style={styles.row}>
          <Avatar look={state.look ?? MUSE_LOOK} size={84} />
          <View style={styles.flex}>
            <ThemedText type="smallBold">{state.look ? 'Your avatar' : 'Make your avatar'}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {state.look ? 'The star of every milestone you reach. Your coach sees it too.' : 'Start from a ready-made look and make it yours. It stars in every milestone you reach.'}
            </ThemedText>
          </View>
        </View>
        <Button title={state.look ? 'Change it' : 'Make it yours'} icon="sparkles" variant={state.look ? 'secondary' : 'primary'} onPress={() => setOpen(true)} />
      </Card>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Your avatar">
        {open ? (
          <Builder
            start={state.look ?? MUSE_LOOK}
            onSaved={async () => {
              await state.reload();
              setOpen(false);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function Builder({ start, onSaved }: { start: Look; onSaved: () => Promise<void> }) {
  const [look, setLook] = useState(start);
  const [step, setStep] = useState<Step>('start');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (part: LookPart) => (value: string) => setLook((l) => ({ ...l, [part]: value }));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await saveLook(look);
      await onSaved();
    } catch (e) {
      console.error('[avatar] saving failed', e);
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <>
      <View style={styles.stage}>
        <Avatar look={look} size={184} />
      </View>
      <Segmented options={STEPS} value={step} onChange={setStep} />
      {step === 'start' ? (
        <>
          <View style={styles.grid}>
            {READY_LOOKS.map((l, i) => (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Ready-made look ${i + 1}`} onPress={() => setLook(l)} style={styles.tile}>
                <Avatar look={l} size={76} />
              </Pressable>
            ))}
          </View>
          <Button title="Surprise me" icon="dices" variant="secondary" onPress={() => setLook(surprise)} />
        </>
      ) : step === 'face' ? (
        <>
          <Swatches label="Skin" options={SKINS} value={look.skin} onChange={set('skin')} />
          <Pick label="Lips" options={LIPS} look={look} part="lips" onChange={set('lips')} />
          <Pick label="Beard" options={BEARDS} look={look} part="beard" onChange={set('beard')} />
        </>
      ) : step === 'hair' ? (
        <>
          {look.hair === 'bald' ? null : (
            <Swatches label={isFabric(look.hair) ? 'Fabric' : 'Colour'} options={hairColors(look.hair)} value={look.hair_color} onChange={set('hair_color')} />
          )}
          <Pick label="Style" options={HAIRSTYLES} look={look} part="hair" onChange={set('hair')} />
        </>
      ) : step === 'top' ? (
        <>
          <Swatches label="Colour" options={FABRICS} value={look.top_color} onChange={set('top_color')} />
          <Pick label="Style" options={TOP_STYLES} look={look} part="top" onChange={set('top')} />
        </>
      ) : (
        <>
          <Swatches label="Backdrop" options={BACKDROPS} value={look.backdrop} onChange={set('backdrop')} />
          {look.hair === 'hijab' ? null : <Pick label="Jewellery" options={JEWEL_STYLES} look={look} part="jewels" onChange={set('jewels')} />}
        </>
      )}
      <ErrorText>{error}</ErrorText>
      <Button title="Save" icon="check" busy={busy} onPress={save} />
    </>
  );
}

type Options = readonly { value: string; label: string; colors?: readonly string[] }[];
type PickProps = { label: string; options: Options; onChange: (value: string) => void };

/** The one chosen; a value that isn't in the list shows as the first, like the drawing does. */
const chosen = (options: Options, value: string) => (options.some((o) => o.value === value) ? value : options[0].value);

function Swatches({ label, options, value, onChange }: PickProps & { value: string }) {
  const theme = useTheme();
  const on = chosen(options, value);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={styles.swatches}>
        {options.map((o) => (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            aria-checked={o.value === on}
            onPress={() => onChange(o.value)}
            style={[styles.swatch, { borderColor: o.value === on ? theme.primary : 'transparent' }]}>
            <View style={[styles.color, { backgroundColor: o.colors?.[o.colors.length === 3 && label === 'Colour' ? 1 : 0], borderColor: theme.border }]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Each choice shown on the client's own portrait. */
function Pick({ label, options, look, part, onChange }: PickProps & { look: Look; part: LookPart }) {
  const theme = useTheme();
  const on = chosen(options, look[part]);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={styles.grid}>
        {options.map((o) => (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            aria-checked={o.value === on}
            onPress={() => onChange(o.value)}
            style={[styles.tile, { borderColor: o.value === on ? theme.primary : 'transparent', backgroundColor: o.value === on ? theme.tintSoft : undefined }]}>
            <Avatar look={{ ...look, [part]: o.value }} size={72} />
            <ThemedText type="small">{o.label}</ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  stage: { alignItems: 'center' },
  group: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.two },
  tile: { width: '33.33%', alignItems: 'center', gap: 2, paddingVertical: 6, borderRadius: Radius.md, borderWidth: 1.5, borderColor: 'transparent' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  swatch: { padding: 3, borderRadius: 24, borderWidth: 2 },
  color: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
});
