import React, {useCallback, useMemo, useState} from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import {DocCard} from '../components/DocCard';
import {DocRow, groupByDate} from '../components/DocRow';
import {Icon} from '../components/Icon';
import {InviteRow} from '../components/InviteRow';
import {TypingDots} from '../components/TypingDots';
import {
  acceptDoc,
  createDoc,
  declineDoc,
  DocEntry,
  refreshDocs,
  useStore,
} from '../pagesStore';
import type {DocKind} from '../crypto';
import {platformConfirm} from '../platformConfirm';
import type {Route} from '../routes';
import {session} from '../session';
import {useSetting} from '../settings';
import {Theme, useTheme} from '../theme';

/** Home: every page you can open, newest first, as a grid of squares or a list under date headings. */
export function DocsScreen({
  onNavigate,
}: {
  onNavigate: (r: Route) => void;
}): React.JSX.Element {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const all = useStore(s => s.docs);
  // Pages shared with me by email wait in "Shared with me" until I accept
  // them, so nobody can fill my pages by sharing at me.
  const docs = useMemo(
    () => all.filter(e => e.summary.accepted !== false),
    [all],
  );
  const invites = useMemo(
    () =>
      all
        .filter(e => e.summary.accepted === false)
        .sort((a, b) => b.summary.added_at - a.summary.added_at),
    [all],
  );
  const loaded = useStore(s => s.loaded);
  const error = useStore(s => s.error);
  const [tab, setTab] = useState<'mine' | 'shared'>('mine');
  const [pulling, setPulling] = useState(false);
  const [creating, setCreating] = useState(false);
  // The new-page button's choice: a page of text, a canvas or a deck.
  const [choosing, setChoosing] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const {width} = useWindowDimensions();
  // Two columns on a phone, more on a wide browser window.
  const columns = width >= 1100 ? 4 : width >= 760 ? 3 : 2;
  const me = session.get()?.me?.id;
  const view = useSetting('docsView');
  const sections = useMemo(
    () => (view === 'list' ? groupByDate(docs) : []),
    [view, docs],
  );

  const onRefresh = useCallback(() => {
    setPulling(true);
    refreshDocs().finally(() => setPulling(false));
  }, []);

  const newDoc = async (kind: DocKind) => {
    setChoosing(false);
    if (creating) return;
    setCreating(true);
    try {
      const id = await createDoc('', '', kind);
      onNavigate({name: 'doc', id, fresh: true});
    } finally {
      setCreating(false);
    }
  };

  if (!loaded) {
    return (
      <View style={styles.center}>
        <TypingDots color={theme.textMuted} />
      </View>
    );
  }

  const open = (e: DocEntry) => () =>
    onNavigate({name: 'doc', id: e.summary.id});
  // Locked and unreadable pages too: settings is where they can be left.
  const settingsFor = (e: DocEntry) => () =>
    onNavigate({name: 'docSettings', id: e.summary.id, fromHome: true});

  const answer = async (e: DocEntry, f: (id: string) => Promise<void>) => {
    setInviteError(null);
    setAnswering(e.summary.id);
    try {
      await f(e.summary.id);
    } catch (err) {
      setInviteError((err as Error).message);
    } finally {
      setAnswering(null);
    }
  };
  const accept = (e: DocEntry) => answer(e, acceptDoc);
  const decline = (e: DocEntry) =>
    platformConfirm(
      'Decline page',
      'Decline this page? It goes away, and you lose access until someone shares it with you again.',
      'Decline',
      () => answer(e, declineDoc),
    );

  const tabs = (
    <View style={styles.tabs} accessibilityRole="tablist">
      {(
        [
          ['mine', 'My pages'],
          ['shared', 'Shared with me'],
        ] as const
      ).map(([key, label]) => (
        <Pressable
          key={key}
          style={[styles.tab, tab === key && styles.tabActive]}
          onPress={() => setTab(key)}
          accessibilityRole="tab"
          accessibilityState={{selected: tab === key}}>
          <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
            {label}
          </Text>
          {key === 'shared' && invites.length > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{invites.length}</Text>
            </View>
          )}
        </Pressable>
      ))}
    </View>
  );

  const refreshControl = (
    <RefreshControl
      refreshing={pulling}
      onRefresh={onRefresh}
      tintColor={theme.textMuted}
      colors={[theme.primary]}
    />
  );
  const header = error ? (
    <Pressable style={styles.error} onPress={onRefresh}>
      <Text style={styles.errorText}>{error} · Tap to retry</Text>
    </Pressable>
  ) : null;
  const empty = (
    <View style={styles.empty}>
      <Icon name="file" size={36} color={theme.textMuted} />
      <Text style={styles.emptyTitle}>No pages yet</Text>
      <Text style={styles.emptyBody}>
        Start one with the + button. Only you and the people you share it with
        can read it.
      </Text>
    </View>
  );

  if (tab === 'shared') {
    return (
      <View style={styles.container}>
        {tabs}
        <FlatList
          data={invites}
          keyExtractor={d => d.summary.id}
          contentContainerStyle={[
            styles.flat,
            invites.length === 0 && styles.listEmpty,
          ]}
          refreshControl={refreshControl}
          ListHeaderComponent={
            <>
              {header}
              {inviteError && (
                <Pressable
                  style={styles.error}
                  onPress={() => setInviteError(null)}>
                  <Text style={styles.errorText}>{inviteError}</Text>
                </Pressable>
              )}
            </>
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Icon name="invite" size={36} color={theme.textMuted} />
              <Text style={styles.emptyTitle}>Nothing new</Text>
              <Text style={styles.emptyBody}>
                When someone shares a page with you, it waits here until you
                accept it.
              </Text>
            </View>
          }
          renderItem={({item}) => (
            <InviteRow
              entry={item}
              busy={answering === item.summary.id}
              onOpen={open(item)}
              onAccept={() => accept(item)}
              onDecline={() => decline(item)}
            />
          )}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {tabs}
      {view === 'list' ? (
        <SectionList
          sections={sections}
          keyExtractor={d => d.summary.id}
          stickySectionHeadersEnabled
          contentContainerStyle={[
            styles.flat,
            docs.length === 0 && styles.listEmpty,
          ]}
          refreshControl={refreshControl}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          renderSectionHeader={({section}) => (
            <Text style={styles.section}>{section.title}</Text>
          )}
          renderItem={({item}) => (
            <DocRow
              entry={item}
              me={me}
              onPress={open(item)}
              onLongPress={settingsFor(item)}
            />
          )}
        />
      ) : (
        <FlatList
          key={columns}
          data={docs}
          keyExtractor={d => d.summary.id}
          numColumns={columns}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[
            styles.list,
            docs.length === 0 && styles.listEmpty,
          ]}
          refreshControl={refreshControl}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          renderItem={({item}) => (
            <View style={[styles.cell, {maxWidth: `${100 / columns}%`}]}>
              <DocCard
                entry={item}
                me={me}
                onPress={open(item)}
                onLongPress={settingsFor(item)}
              />
            </View>
          )}
        />
      )}
      {choosing && (
        <>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setChoosing(false)}
            accessibilityLabel="Close"
          />
          <View style={styles.newMenu}>
            {(
              [
                ['page', 'pencil', 'Page'],
                ['canvas', 'canvas', 'Canvas'],
                ['deck', 'deck', 'Deck'],
              ] as const
            ).map(([kind, icon, label]) => (
              <Pressable
                key={kind}
                style={({pressed}) => [
                  styles.newItem,
                  pressed && styles.fabPressed,
                ]}
                onPress={() => newDoc(kind)}
                accessibilityRole="button"
                accessibilityLabel={`New ${label.toLowerCase()}`}>
                <Icon name={icon} size={18} color={theme.text} />
                <Text style={styles.newItemText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <Pressable
        style={({pressed}) => [styles.fab, pressed && styles.fabPressed]}
        onPress={() => setChoosing(c => !c)}
        accessibilityRole="button"
        accessibilityLabel="New page, canvas or deck"
        disabled={creating}>
        {creating ? (
          <TypingDots color={theme.primaryText} />
        ) : (
          <Icon
            name={choosing ? 'close' : 'plus'}
            size={26}
            color={theme.primaryText}
          />
        )}
      </Pressable>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    container: {flex: 1, backgroundColor: theme.bg},
    tabs: {
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 4,
      maxWidth: 1200,
      width: '100%',
      alignSelf: 'center',
    },
    tab: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.border,
    },
    tabActive: {backgroundColor: theme.surface, borderColor: theme.text},
    tabText: {fontSize: 14, fontWeight: '600', color: theme.textMuted},
    tabTextActive: {color: theme.text},
    badge: {
      minWidth: 18,
      height: 18,
      paddingHorizontal: 5,
      borderRadius: 9,
      backgroundColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: {
      color: theme.primaryText,
      fontSize: 11,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg,
    },
    list: {
      padding: 8,
      paddingBottom: 96,
      maxWidth: 1200,
      width: '100%',
      alignSelf: 'center',
    },
    flat: {
      paddingBottom: 96,
      maxWidth: 760,
      width: '100%',
      alignSelf: 'center',
    },
    section: {
      paddingHorizontal: 16,
      paddingTop: 20,
      paddingBottom: 6,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: theme.textMuted,
      backgroundColor: theme.bg,
    },
    listEmpty: {flexGrow: 1},
    row: {gap: 0},
    cell: {flex: 1, padding: 6},
    error: {
      margin: 6,
      padding: 10,
      borderRadius: 8,
      backgroundColor: theme.dangerBg,
    },
    errorText: {
      color: theme.danger,
      fontSize: 13,
      fontWeight: '600',
      textAlign: 'center',
    },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 8,
    },
    emptyTitle: {fontSize: 17, fontWeight: '700', color: theme.text},
    emptyBody: {
      fontSize: 14,
      color: theme.textMuted,
      textAlign: 'center',
      lineHeight: 20,
      maxWidth: 320,
    },
    fab: {
      position: 'absolute',
      right: 20,
      bottom: 24,
      width: 58,
      height: 58,
      borderRadius: 29,
      backgroundColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 6,
      shadowColor: '#000',
      shadowOpacity: 0.3,
      shadowRadius: 8,
      shadowOffset: {width: 0, height: 3},
    },
    fabPressed: {opacity: 0.85},
    newMenu: {
      position: 'absolute',
      right: 20,
      bottom: 94,
      gap: 8,
      alignItems: 'flex-end',
    },
    newItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 11,
      borderRadius: 22,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      elevation: 4,
      shadowColor: '#000',
      shadowOpacity: 0.2,
      shadowRadius: 6,
      shadowOffset: {width: 0, height: 2},
    },
    newItemText: {color: theme.text, fontSize: 15, fontWeight: '600'},
  });
}
