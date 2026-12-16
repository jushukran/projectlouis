import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ClassesView } from '@/components/classes-view';
import { AccessChips, Paywall } from '@/components/paywall';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Icon, Loading, MultiChips, Segmented, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccess } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { labelOf, PHASES } from '@/lib/cycle';
import {
  AUDIENCES,
  isHttpUrl,
  openResource,
  pickResourceFile,
  RESOURCE_TOPICS,
  RESOURCES_BUCKET,
  uploadResourceFile,
  type PickedFile,
} from '@/lib/materials';
import { supabase } from '@/lib/supabase';
import type { CyclePhase, OrgPerson, Resource, ResourceAudience, ResourceTopic } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

type View_ = 'library' | 'classes';
const VIEWS: readonly { value: View_; label: string }[] = [
  { value: 'library', label: 'Library' },
  { value: 'classes', label: 'Classes' },
];

/** Both roles: the business's resource library and its class schedule. */
export function LibraryTab() {
  const [view, setView] = useState<View_>('library');
  return (
    <>
      <Segmented options={VIEWS} value={view} onChange={setView} />
      {view === 'library' ? <Library /> : <ClassesView />}
    </>
  );
}

type TopicFilter = ResourceTopic | 'any';
const TOPIC_FILTER: readonly { value: TopicFilter; label: string }[] = [{ value: 'any', label: 'All' }, ...RESOURCE_TOPICS];

function Library() {
  const { role, org } = useAuth();
  const team = role === 'owner' || role === 'staff';
  const { locked } = useAccess();
  const [topic, setTopic] = useState<TopicFilter>('any');
  const [editing, setEditing] = useState<Resource | 'new' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(
    async () => must(await supabase.from('resources').select('*').order('created_at', { ascending: false })) as Resource[],
    [],
  );

  async function open(r: Resource) {
    setNote(null);
    try {
      await openResource(r);
    } catch (e) {
      console.error('[library] open failed', r.id, e);
      setNote(e instanceof Error ? e.message : String(e));
    }
  }

  if (loading && !data) return <Loading />;
  const sheet = (
    <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add to the library' : 'Edit item'}>
      {editing ? (
        <ResourceForm
          resource={editing === 'new' ? null : editing}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      ) : null}
    </Sheet>
  );
  const items = (data ?? []).filter((r) => topic === 'any' || r.topics.includes(topic));
  // Premium previews: titles only (locked_content); RLS hides the rows and their files.
  const previews = topic === 'any' ? locked.filter((i) => i.kind === 'resource') : [];

  return (
    <>
      {sheet}
      <ThemedText type="small" themeColor="textSecondary">
        {team ? 'Guides, recipes and replays you share with clients.' : 'Guides, recipes and replays from your coach.'}
      </ThemedText>
      {team ? <Button title="Add resource" icon="plus" onPress={() => setEditing('new')} /> : null}
      <ErrorText>{error ?? note}</ErrorText>
      <Chips options={TOPIC_FILTER} value={topic} onChange={setTopic} />
      {!items.length && !previews.length ? <Empty icon="library">Nothing here yet.</Empty> : null}
      {items.map((r) => (
        <Card key={r.id}>
          <View style={styles.row}>
            <Icon name={r.kind === 'link' ? 'link' : r.mime_type === 'application/pdf' ? 'file-text' : 'image'} size={18} />
            <ThemedText type="smallBold" style={styles.flex} numberOfLines={2}>
              {r.title}
            </ThemedText>
            {team && org?.paywall && r.access === 'premium' ? <Badge label="Premium" tone="info" /> : null}
            {team ? <Badge label={labelOf(AUDIENCES, r.audience)} tone={r.audience === 'draft' ? 'warning' : 'info'} /> : null}
          </View>
          {r.description ? (
            <ThemedText type="small" themeColor="textSecondary">
              {r.description}
            </ThemedText>
          ) : null}
          <View style={styles.badges}>
            {r.phase ? <Badge label={labelOf(PHASES, r.phase)} tone="success" /> : null}
            {r.topics.map((t) => (
              <Badge key={t} label={labelOf(RESOURCE_TOPICS, t)} />
            ))}
          </View>
          <Button
            title={r.kind === 'link' ? 'Open link' : 'Open file'}
            icon={r.kind === 'link' ? 'external-link' : 'file-down'}
            variant="secondary"
            onPress={() => open(r)}
          />
          {team ? <Button title="Edit" icon="pencil" variant="secondary" onPress={() => setEditing(r)} /> : null}
        </Card>
      ))}
      {previews.length ? <Paywall feature="library" items={previews} /> : null}
    </>
  );
}

type PhasePick = CyclePhase | 'any';
const PHASE_PICK: readonly { value: PhasePick; label: string }[] = [{ value: 'any', label: 'Any phase' }, ...PHASES];
const KINDS: readonly { value: Resource['kind']; label: string }[] = [
  { value: 'file', label: 'File' },
  { value: 'link', label: 'Link' },
];

/** A random v4 id: the app names the Storage folder before the row exists (ids aren't secrets; RLS guards rows). */
function newId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const n = (Math.random() * 16) | 0;
    return (ch === 'x' ? n : (n & 0x3) | 0x8).toString(16);
  });
}

function ResourceForm({ resource, onDone }: { resource: Resource | null; onDone: () => void }) {
  const { org } = useAuth();
  const [kind, setKind] = useState<Resource['kind']>(resource?.kind ?? 'file');
  const [title, setTitle] = useState(resource?.title ?? '');
  const [description, setDescription] = useState(resource?.description ?? '');
  const [url, setUrl] = useState(resource?.url ?? '');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [topics, setTopics] = useState<ResourceTopic[]>(resource?.topics ?? []);
  const [phase, setPhase] = useState<PhasePick>(resource?.phase ?? 'any');
  const [audience, setAudience] = useState<ResourceAudience>(resource?.audience ?? 'draft');
  const [access, setAccess] = useState(resource?.access ?? 'premium');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: people } = useLoad(async () => {
    const clients = must(await supabase.from('org_people').select('*').eq('role', 'customer').order('full_name')) as OrgPerson[];
    const shares = resource
      ? (must(await supabase.from('resource_shares').select('user_id').eq('resource_id', resource.id)) as { user_id: string }[])
      : [];
    return { clients, shared: shares.map((s) => s.user_id) };
  }, [resource?.id ?? null]);
  const chosen = picked ?? people?.shared ?? [];

  const valid =
    title.trim().length >= 2 &&
    (kind === 'link' ? isHttpUrl(url) : !!resource?.file_path || !!file) &&
    (audience !== 'selected' || chosen.length > 0);

  async function choose() {
    setErr(null);
    try {
      const f = await pickResourceFile();
      if (f) setFile(f);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function save() {
    if (!org) return;
    setBusy(true);
    setErr(null);
    const id = resource?.id ?? newId();
    const fields = {
      title: title.trim(),
      description: description.trim() || null,
      topics,
      phase: phase === 'any' ? null : phase,
      audience,
      access,
    };
    try {
      if (resource) {
        must(await supabase.from('resources').update(fields).eq('id', id).select('id'));
      } else if (kind === 'link') {
        must(await supabase.from('resources').insert({ id, kind, url: url.trim(), ...fields }).select('id'));
      } else if (file) {
        const path = `${org.id}/${id}/${file.name}`;
        must(
          await supabase
            .from('resources')
            .insert({ id, kind, file_path: path, file_name: file.name, mime_type: file.mime, ...fields })
            .select('id'),
        );
        try {
          await uploadResourceFile(path, file);
        } catch (e) {
          const { error: undo } = await supabase.from('resources').delete().eq('id', id);
          if (undo) console.error('[library] removing resource after failed upload failed', id, undo);
          throw e;
        }
      }
      // Shares: replace with the current pick (none unless the audience is "selected").
      must(await supabase.from('resource_shares').delete().eq('resource_id', id).select('id'));
      if (audience === 'selected' && chosen.length) {
        must(
          await supabase
            .from('resource_shares')
            .insert(chosen.map((user_id) => ({ resource_id: id, user_id })))
            .select('id'),
        );
      }
      onDone();
    } catch (e) {
      console.error('[library] save failed', id, e);
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  async function remove() {
    if (!resource) return;
    setBusy(true);
    setErr(null);
    try {
      if (resource.file_path) {
        const { error: e } = await supabase.storage.from(RESOURCES_BUCKET).remove([resource.file_path]);
        if (e) throw new Error(e.message);
      }
      must(await supabase.from('resources').delete().eq('id', resource.id).select('id'));
      onDone();
    } catch (e) {
      console.error('[library] delete failed', resource.id, e);
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <>
      <ThemedText type="subtitle">{resource ? 'Edit resource' : 'Add resource'}</ThemedText>
      {resource ? null : <Segmented options={KINDS} value={kind} onChange={setKind} />}
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={120} placeholder="Luteal phase recipes" />
      <Field
        label="Short description"
        value={description}
        onChangeText={setDescription}
        maxLength={500}
        multiline
        hint="Optional"
      />
      {kind === 'link' ? (
        <Field
          label="Link"
          value={url}
          onChangeText={setUrl}
          editable={!resource}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="https://…"
          hint={resource ? 'To change the link, add a new resource.' : 'A webinar replay, video or web page.'}
        />
      ) : resource ? (
        <ThemedText type="small" themeColor="textSecondary">
          File: {resource.file_name}
        </ThemedText>
      ) : (
        <>
          <Button title={file ? 'Choose a different file' : 'Choose file'} icon="upload" variant="secondary" onPress={choose} />
          <ThemedText type="small" themeColor="textSecondary">
            {file ? file.name : 'PDF or image, up to 20 MB.'}
          </ThemedText>
        </>
      )}
      <ThemedText type="smallBold">Topics</ThemedText>
      <MultiChips options={RESOURCE_TOPICS} value={topics} onChange={setTopics} />
      <ThemedText type="smallBold">Cycle phase</ThemedText>
      <Chips options={PHASE_PICK} value={phase} onChange={setPhase} />
      <AccessChips value={access} onChange={setAccess} />
      <ThemedText type="smallBold">Who can see it</ThemedText>
      <Segmented options={AUDIENCES} value={audience} onChange={setAudience} />
      {audience === 'selected' ? (
        people?.clients.length ? (
          <MultiChips
            options={people.clients.map((p) => ({ value: p.id, label: p.full_name || p.email }))}
            value={chosen}
            onChange={setPicked}
          />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            No clients yet.
          </ThemedText>
        )
      ) : null}
      <ErrorText>{err}</ErrorText>
      <Button title="Save" icon="check" onPress={save} disabled={!valid} busy={busy} />
      <Button title="Cancel" variant="secondary" onPress={onDone} disabled={busy} />
      {resource ? <Button title="Delete" icon="trash-2" variant="danger" onPress={remove} disabled={busy} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
});
