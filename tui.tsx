import { Plugin } from '@opencode/plugin/tui';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import type { ScrollBoxRenderable } from '@opentui/core';
import { basename } from 'node:path';
import { getPanelRegistry } from '../shared/panels/registry.ts';
import type { PanelContext } from '../shared/panels/contract.ts';
import { getDocumentRegistry } from '../shared/documents.ts';
import { onLeftClick } from '../shared/mouse.ts';
import { clean, history, detail, difference, type History, type CommitDetail, type ChangedFile } from './git.ts';
import { Difference } from './views.tsx';
import { explorerColors, fileIcon } from '../archivos-panel/colors.mjs';

const ID = 'personal.git';
export default Plugin.define({ id: 'personal.git-panel', setup(context) {
  const registry = getPanelRegistry(context.renderer), documents = getDocumentRegistry(context.renderer);
  const [root, setRoot] = createSignal('');
  const [data, setData] = createSignal<History>({ branch: '', commits: [], more: false });
  const [selected, select] = createSignal('');
  const [commit, setCommit] = createSignal<CommitDetail>();
  const [fileIndex, setFileIndex] = createSignal(0);
  const sections = [{ id: 'history', title: 'Gráfico' }, { id: 'files', title: 'Cambios' }, { id: 'info', title: 'Info' }] as const;
  const [section, setSection] = createSignal<'history' | 'files' | 'info'>('history');
  const [query, setQuery] = createSignal('');
  const [status, setStatus] = createSignal('');
  const [detailStatus, setDetailStatus] = createSignal('');
  const [loading, setLoading] = createSignal(false);
  let disposed = false, generation = 0, detailGeneration = 0, openGeneration = 0, limit = 100;
  let running = false, pending = false;
  const opened = new Set<string>();
  const report = (error: unknown) => { if (!disposed) context.ui.toast.show({ title: 'Git', message: error instanceof Error ? error.message : String(error), variant: 'error' }); };
  const sessionID = () => { const route = context.ui.router.current(); return route.type === 'session' ? route.sessionID : ''; };
  const rows = createMemo(() => {
    const value = query().toLowerCase();
    return data().commits.filter(row => !value || `${row.subject} ${row.hash} ${row.refs}`.toLowerCase().includes(value));
  });
  async function loadDetail(id: string) {
    const token = ++detailGeneration, base = root(); ++openGeneration;
    setCommit(undefined); setFileIndex(0);
    if (!id) { setDetailStatus(''); return; }
    setDetailStatus('Cargando commit…');
    try {
      const value = await detail(base, id);
      if (disposed || token !== detailGeneration || base !== root()) return;
      setCommit(value); setDetailStatus('');
    } catch (error) { if (!disposed && token === detailGeneration) setDetailStatus(String(error)); }
  }
  createEffect(() => { const id = selected(); void loadDetail(id); });
  async function refresh() {
    if (disposed || !root()) return;
    if (running) { pending = true; return; }
    running = true;
    const base = root(), token = generation;
    setLoading(true);
    try {
      const result = await history(base, limit);
      if (disposed || token !== generation) return;
      if (JSON.stringify(data()) !== JSON.stringify(result)) setData(result);
      setStatus('');
      const next = rows().some(row => row.hash === selected()) ? selected() : rows()[0]?.hash ?? '';
      select(next);
    } catch (error) {
      if (!disposed && token === generation) { setStatus(String(error)); setData({ branch: '', commits: [], more: false }); select(''); }
    } finally {
      running = false;
      if (!disposed) { setLoading(false); if (pending) { pending = false; void refresh(); } }
    }
  }
  async function search() {
    const result = await context.ui.dialog.prompt({ title: 'Buscar en los commits cargados', value: query(), placeholder: 'Mensaje, rama o hash' });
    if (disposed) return;
    registry.focus(ID);
    if (result === undefined) return;
    setQuery(result.trim()); select(rows()[0]?.hash ?? ''); setSection('history');
  }
  async function openFile(file?: ChangedFile) {
    const value = commit(), sid = sessionID(), base = root(), token = ++openGeneration;
    if (!value || !file || !sid) return;
    try {
      const text = await difference(base, value, file);
      if (disposed || token !== openGeneration || sid !== sessionID() || base !== root()) return;
      const id = `personal.git.diff:${sid}`;
      opened.add(id);
      documents.open({ id, sessionID: sid, title: 'Diferencias', render: panel => <Difference context={context} panel={panel} text={text} path={file.path} commit={value.hash} parent={value.parents[0]}/> });
    } catch (error) { if (token === openGeneration) report(error); }
  }
  const remove = context.ui.slot({ append: 'app', render: () => {
    createEffect(() => {
      const sid = sessionID();
      const directory = (sid ? context.data.session.get(sid)?.location?.directory : undefined) ?? context.location?.directory ?? context.data.location.default().directory;
      if (directory !== root()) {
        generation++; detailGeneration++; openGeneration++; limit = 100;
        setRoot(directory); setData({ branch: '', commits: [], more: false }); select(''); setCommit(undefined); setQuery(''); setSection('history');
        void refresh();
      }
    });
    return null;
  } });
  function Panel(props: { panel: PanelContext }) {
    let logScroll: ScrollBoxRenderable | undefined, filesScroll: ScrollBoxRenderable | undefined, infoScroll: ScrollBoxRenderable | undefined;
    const text = () => context.theme.text.base, muted = () => context.theme.text.muted;
    const colors = () => explorerColors(context.themeMode);
    const selection = () => props.panel.focused ? colors().selected : colors().inactive;
    const statusColor = (file: ChangedFile) => colors().git[file.status[0] as keyof ReturnType<typeof explorerColors>['git']] ?? text();
    const cycle = (delta: number) => setSection(sections[(sections.findIndex(item => item.id === section()) + delta + sections.length) % sections.length].id);
    function move(delta: number) {
      if (section() === 'info') { infoScroll?.scrollBy(delta); return; }
      if (section() === 'files') {
        const next = Math.max(0, Math.min((commit()?.files.length ?? 1) - 1, fileIndex() + delta));
        setFileIndex(next); filesScroll?.scrollTo(Math.max(0, next - 1)); return;
      }
      const list = rows(), index = Math.max(0, Math.min(list.length - 1, list.findIndex(row => row.hash === selected()) + delta));
      select(list[index]?.hash ?? '');
      logScroll?.scrollTo(Math.max(0, list.slice(0, index).reduce((sum, row) => sum + (query() ? 1 : row.graph.length), 0) - 1));
    }
    context.keymap.layer(() => ({ mode: 'base', priority: 50, enabled: () => props.panel.focused, commands: [
      { bind: 'up', run: () => move(-1) }, { bind: 'down', run: () => move(1) },
      { bind: 'pageup', run: () => move(-10) }, { bind: 'pagedown', run: () => move(10) },
      { bind: 'm', run: () => { if (data().more && limit < 2000) { limit += 100; void refresh(); } } },
      { bind: 'tab', run: () => cycle(1) }, { bind: 'shift+tab', run: () => cycle(-1) },
      { bind: 'left', run: () => cycle(-1) }, { bind: 'right', run: () => cycle(1) },
      { bind: '1', run: () => setSection('history') }, { bind: '2', run: () => setSection('files') }, { bind: '3', run: () => setSection('info') },
      { bind: 'return', run: () => { if (section() !== 'files') setSection('files'); else void openFile(commit()?.files[fileIndex()]); } },
      { bind: '/', run: search }, { bind: 'ctrl+f', run: search }, { bind: 'f5', run: refresh },
      { bind: 'escape', run: () => registry.returnToChat() },
      { bind: '?', run: () => context.ui.dialog.alert({ title: 'Git · ayuda', message: '1: Gráfico · 2: Cambios · 3: Información · Tab/Mayús+Tab o ←/→: cambiar vista · ↑/↓: seleccionar o desplazar información · Enter: ir a Cambios/abrir diferencias · /: buscar en commits cargados · F5: actualizar · Esc: volver al chat. En diferencias: N/P: cambio siguiente/anterior, flechas y RePág/AvPág: desplazar, Q: cerrar.' }) },
    ] }));
    const totals = () => commit()?.files.reduce((sum, file) => ({ additions: sum.additions + file.additions, deletions: sum.deletions + file.deletions }), { additions: 0, deletions: 0 });
    return <box height="100%" width="100%" minHeight={0} paddingLeft={1} paddingRight={1} backgroundColor={context.theme.background.raised.base}>
      <box height={1} flexShrink={0} flexDirection="row" gap={1} overflow="hidden">
        <For each={sections}>{item => <text id={'git-view-' + item.id} width={(props.panel.width < 30 ? 1 : item.title.length) + 2} flexShrink={0} fg={section() === item.id ? colors().accent : muted()}
          onMouseUp={onLeftClick(() => setSection(item.id))}>{section() === item.id ? '[' : ' '}{props.panel.width < 30 ? item.title[0] : item.title}{section() === item.id ? ']' : ' '}</text>}</For>
      </box>
      <text height={1} flexShrink={0} wrapMode="none" truncate={false} minWidth={0} width="100%" fg={text()}>{clean(basename(root()))} · {data().branch || 'Git'}</text>
      <Show when={status()}><text fg={muted()} wrapMode="word">{status()}</text></Show>
      <box visible={section() === 'history'} flexGrow={1} minHeight={0}>
      <box height={1} flexShrink={0} flexDirection="row" gap={1} overflow="hidden">
        <text fg={muted()} onMouseUp={onLeftClick(() => void search())}>[Buscar]</text><text fg={muted()} onMouseUp={onLeftClick(() => void refresh())}>[Actualizar]</text>
      </box>
      <Show when={query()}><text height={1} fg={muted()} truncate={false} minWidth={0} width="100%" wrapMode="none" onMouseUp={onLeftClick(() => { setQuery(''); select(rows()[0]?.hash ?? ''); })}>Filtro: {query()} [×]</text></Show>
      <Show when={!status() && !rows().length}><text fg={muted()}>{loading() ? 'Cargando historial…' : data().commits.length ? 'Sin resultados' : 'Sin commits todavía'}</text></Show>
      <scrollbox id="git-history" ref={value => { logScroll = value; }} flexGrow={1} minHeight={0} scrollX={false}>
        <For each={rows()}>{row => <box flexShrink={0}>
          <text height={1} wrapMode="none" truncate={false} minWidth={0} width="100%" fg={text()} bg={selected() === row.hash ? selection() : undefined}
            onMouseUp={onLeftClick(() => { select(row.hash); setSection('history'); })}>
            <span style={{ fg: colors().accent }}>{query() ? '● ' : row.graph[0].replace('*', '●')}{row.short} </span>{row.refs ? '[' + row.refs + '] ' : ''}{row.subject}
          </text>
          <Show when={!query()}><For each={row.graph.slice(1)}>{line => <text height={1} fg={colors().accent}>{line}</text>}</For></Show>
        </box>}</For>
      </scrollbox>
      <Show when={data().more && limit < 2000}><text height={1} flexShrink={0} fg={muted()} onMouseUp={onLeftClick(() => { limit += 100; void refresh(); })}>[Cargar 100 más · M]</text></Show>
      <text height={1} flexShrink={0} fg={muted()} wrapMode="none" truncate={false}>Gráfico · {rows().length} commits · Enter: cambios</text>
      </box>
      <box visible={section() === 'files'} flexGrow={1} minHeight={0}>
      <Show when={commit()} fallback={<text fg={muted()} wrapMode="word">{detailStatus() || 'Selecciona un commit en Gráfico.'}</text>}>{value => <box flexGrow={1} minHeight={0}>
        <text height={1} flexShrink={0} fg={text()} wrapMode="none" truncate={false}><b>Cambios · {value().hash.slice(0, 7)}</b></text>
        <text height={1} flexShrink={0} fg={muted()} wrapMode="none" truncate={false}>{value().files.length} archivos{value().parents.length > 1 ? ' · contra primer padre' : ''}</text>
        <scrollbox id="git-changes" ref={node => { filesScroll = node; }} flexGrow={1} minHeight={0} scrollX={false}>
          <For each={value().files}>{(file, i) => <box height={1} flexShrink={0} flexDirection="row" backgroundColor={fileIndex() === i() ? selection() : undefined}
            onMouseUp={onLeftClick(() => { setFileIndex(i()); void openFile(file); })}>
            <text id={'git-status-' + i()} width={2} flexShrink={0} fg={statusColor(file)}>{file.status[0]} </text>
            <text width={3} flexShrink={0} fg={fileIcon(file.path, colors()).color ?? muted()}>{fileIcon(file.path, colors()).text} </text>
            <text flexGrow={1} minWidth={0} wrapMode="none" truncate={false} fg={fileIndex() === i() ? colors().selectedText : statusColor(file)}>{clean(file.path)}{file.binary ? ' [binario]' : ''}</text>
          </box>}</For>
          <Show when={!value().files.length}><text fg={muted()}>Sin archivos cambiados</text></Show>
        </scrollbox>
        <text height={1} flexShrink={0} fg={muted()} wrapMode="none" truncate={false}><span style={{ fg: colors().git.A }}>+{totals()?.additions ?? 0}</span> <span style={{ fg: colors().git.D }}>−{totals()?.deletions ?? 0}</span> · Enter: diferencias</text>
      </box>}</Show>
      </box>
      <box visible={section() === 'info'} flexGrow={1} minHeight={0}>
      <text height={1} flexShrink={0} fg={text()}><b>Información</b></text>
      <scrollbox id="git-info" ref={node => { infoScroll = node; }} flexGrow={1} minHeight={0} scrollX={false}>
        <text fg={muted()} wrapMode="word">Rama actual: {data().branch}{'\n'}Proyecto: {clean(basename(root()))}</text>
        <Show when={commit()} fallback={<text fg={muted()} wrapMode="word">{detailStatus() || 'Selecciona un commit en Gráfico.'}</text>}>{value => <box flexShrink={0} gap={1}>
          <text fg={text()} wrapMode="word"><b>Commit {value().hash.slice(0, 7)}</b></text>
          <text fg={text()} wrapMode="word">{value().message}</text>
          <text fg={muted()} wrapMode="word">Autor: {value().author}{'\n'}Fecha: {value().date}{'\n'}Padres: {value().parents.map(id => id.slice(0, 7)).join(' + ') || 'ninguno'}</text>
          <Show when={data().commits.find(row => row.hash === selected())?.refs}><text fg={colors().accent} wrapMode="word">Referencias: {data().commits.find(row => row.hash === selected())?.refs}</text></Show>
        </box>}</Show>
      </scrollbox>
      <text height={1} flexShrink={0} fg={muted()} wrapMode="none" truncate={false}>↑/↓: desplazar · 1: gráfico · 2: cambios</text>
      </box>
    </box>;
  }
  const unregister = registry.register({ id: ID, title: 'Git', render: panel => <Panel panel={panel}/> });
  context.keymap.layer(() => ({ mode: 'global', commands: [{ id: 'personal.git.show', title: 'Mostrar historial Git', palette: true, slash: { name: 'git' }, run: async () => {
    if (!sessionID()) { context.ui.toast.show({ message: 'Abre un chat para mostrar Git.', variant: 'info' }); return; }
    if (!registry.available()) { report('Activa el gestor de paneles.'); return; }
    registry.reveal(); await registry.setVisible(ID, true); registry.focus(ID); void refresh();
  } }] }));
  const poll = setInterval(() => { if (sessionID() && registry.displayed() && registry.visible(ID)) void refresh(); }, 5000);
  const stop = context.data.listen(({ details }) => { if (['vcs.branch.updated', 'session.idle', 'session.execution.succeeded'].includes(details.type)) void refresh(); });
  return async () => { disposed = true; generation++; detailGeneration++; openGeneration++; clearInterval(poll); stop(); remove(); for (const id of opened) documents.close(id); await unregister(); };
} });
