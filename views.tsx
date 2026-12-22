import { createMemo, For } from 'solid-js';
import type { Context } from '@opencode/plugin/tui/context';
import type { ScrollBoxRenderable } from '@opentui/core';
import type { DocumentContext } from '../shared/documents.ts';
import { onLeftClick } from '../shared/mouse.ts';
import { clean, diffRows } from './git.ts';

export function Difference(props: { context: Context; panel: DocumentContext; text: string; path: string; commit: string; parent?: string }) {
  let scroll: ScrollBoxRenderable | undefined;
  const rows = createMemo(() => diffRows(props.text));
  const hunks = createMemo(() => rows().flatMap((row, i) => row.kind === 'hunk' ? [i] : []));
  function change(delta: number) {
    const position = scroll?.scrollTop ?? 0;
    const target = delta > 0 ? hunks().find(i => i > position) : hunks().findLast(i => i < position);
    if (target !== undefined) scroll?.scrollTo(target);
  }
  const light = () => props.context.themeMode === 'light';
  const color = (kind: string) => kind === 'add' ? light() ? '#e6ffed' : '#15351f' : kind === 'remove' ? light() ? '#ffeef0' : '#3c1c24' : kind === 'hunk' ? light() ? '#d9eaff' : '#21384b' : undefined;
  props.context.keymap.layer(() => ({ mode: 'base', priority: 50, enabled: () => props.panel.focused, commands: [
    { bind: 'escape', run: props.panel.chat }, { bind: 'q', run: props.panel.close },
    { bind: 'down', run: () => scroll?.scrollBy(1) }, { bind: 'up', run: () => scroll?.scrollBy(-1) },
    { bind: 'pagedown', run: () => scroll?.scrollBy(Math.max(1, props.panel.height - 6)) },
    { bind: 'pageup', run: () => scroll?.scrollBy(-Math.max(1, props.panel.height - 6)) },
    { bind: 'left', run: () => scroll?.scrollBy({ x: -8, y: 0 }) }, { bind: 'right', run: () => scroll?.scrollBy({ x: 8, y: 0 }) },
    { bind: 'n', run: () => change(1) }, { bind: 'p', run: () => change(-1) },
  ] }));
  return <box width="100%" height="100%" minHeight={0} paddingLeft={1} paddingRight={1}>
    <text height={1} flexShrink={0} wrapMode="none" truncate={false} minWidth={0} width="100%" fg={props.context.theme.text.base}>{props.commit.slice(0, 7)} · {clean(props.path)}</text>
    <text height={1} flexShrink={0} wrapMode="none" truncate={false} minWidth={0} width="100%" fg={props.context.theme.text.muted}>Comparado con {props.parent?.slice(0, 7) ?? 'árbol vacío · commit inicial'}</text>
    <scrollbox ref={value => { scroll = value; }} flexGrow={1} minHeight={0} scrollX scrollY>
      <For each={rows()}>{row => <box height={1} flexShrink={0} flexDirection="row" backgroundColor={color(row.kind)}>
        <text width={12} flexShrink={0} fg={props.context.theme.text.muted}>{row.old.padStart(5)} {row.next.padStart(5)} </text>
        <text wrapMode="none" fg={props.context.theme.text.base}>{row.text.replace(/\t/g, '    ') || ' '}</text>
      </box>}</For>
    </scrollbox>
    <box height={1} flexShrink={0} flexDirection="row" gap={1} overflow="hidden">
      <text fg={props.context.theme.text.muted} onMouseUp={onLeftClick(() => change(-1))}>[Anterior · P]</text><text fg={props.context.theme.text.muted} onMouseUp={onLeftClick(() => change(1))}>[Siguiente · N]</text><text fg={props.context.theme.text.muted} onMouseUp={onLeftClick(props.panel.chat)}>[Chat · Esc]</text><text fg={props.context.theme.text.muted} onMouseUp={onLeftClick(props.panel.close)}>[Cerrar · Q]</text>
    </box>
  </box>;
}
