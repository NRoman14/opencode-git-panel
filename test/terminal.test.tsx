import { test, expect } from 'bun:test';
import { createTestRenderer } from '@opentui/core/testing';
import { TextareaRenderable, TextRenderable, RGBA } from '@opentui/core';
import { render } from '@opentui/solid';
import { createSignal, onCleanup } from 'solid-js';
import { createStore, produce } from 'solid-js/store';
import type { Context } from '@opencode/plugin/tui/context';
import manager from '../../panel-manager/tui.tsx';
import gitPlugin from '../tui.tsx';
import { getPanelRegistry } from '../../shared/panels/registry.ts';
import { getDocumentRegistry } from '../../shared/documents.ts';
import { presets } from '../../panel-manager/layout.ts';

test('Git integrado: tres vistas independientes, colores, diferencias, borrador y geometría estable', async () => {
  const terminal = await createTestRenderer({ width: 160, height: 45 });
  const registry = getPanelRegistry(terminal.renderer), documents = getDocumentRegistry(terminal.renderer);
  const initial = { global: { templates: presets(['projects', 'files'], 160), selected: 'default' }, projects: {} };
  const states: Record<string, any> = {}, slots: any[] = [], layers: Array<() => any> = [], disposers: any[] = [], errors: string[] = [];
  const [route, setRoute] = createSignal({ type: 'session', sessionID: 'git-test' });
  const removeProject = registry.register({ id: 'projects', title: 'Proyectos', render: () => <text>Proyectos</text> });
  const removeFiles = registry.register({ id: 'files', title: 'Archivos', render: () => <text>Archivos</text> });
  function App() {
    const context = {
      renderer: terminal.renderer, options: {}, app: { version: '2.6.4' }, themeMode: 'dark',
      theme: { text: { base: '#eeeeee', muted: '#888888' }, background: { base: '#101010', raised: { base: '#181818' } } },
      location: { directory: process.cwd() },
      data: { session: { get: () => ({ location: { directory: process.cwd() } }) }, location: { default: () => ({ directory: process.cwd() }) }, listen: () => () => {} },
      ui: { router: { current: route }, toast: { show: (value: any) => errors.push(value.message) },
        slot: (claim: any) => { slots.push(claim); return () => {}; } },
      keymap: { mode: { current: () => 'base' }, dispatch: () => {}, layer: (factory: () => any) => {
        layers.push(factory); onCleanup(() => { const i = layers.indexOf(factory); if (i >= 0) layers.splice(i, 1); });
      } },
      storage: { store: (key: string, options: any) => {
        const [state, setState] = createStore(structuredClone(key === 'layouts.v1' ? initial : options.initial));
        states[key] = state; return [state, async (fn: any) => setState(produce(fn))];
      } },
    } as unknown as Context;
    disposers.push(manager.setup(context), gitPlugin.setup(context));
    return <box width="100%" height="100%"><box flexGrow={1} minHeight={0}>
      <box id="native-content" width="100%" height="100%" flexGrow={1} minHeight={0}>
        <box id="session-pane" flexGrow={1} minHeight={0}>
          <text flexGrow={1}>Conversación conservada</text><textarea id="git-test-composer" height={4} flexShrink={0}/>
        </box>
      </box>
      {slots.filter(slot => slot.append === 'app').map(slot => slot.render())}
    </box></box>;
  }
  const settle = async () => { await new Promise(resolve => setTimeout(resolve, 30)); await terminal.renderOnce(); await terminal.renderOnce(); };
  const command = async (bind: string) => {
    const layer = layers.map(fn => fn()).filter(layer => !layer.enabled || layer.enabled()).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
      .find(layer => layer.commands.some((item: any) => item.bind === bind && (!item.enabled || item.enabled())));
    expect(layer).toBeDefined(); await layer.commands.find((item: any) => item.bind === bind).run(); await settle();
  };
  try {
    await render(() => <App/>, terminal.renderer); await settle();
    const composer = terminal.renderer.root.findDescendantById('git-test-composer') as TextareaRenderable;
    composer.focus(); composer.insertText('Borrador local sin enviar');
    const layoutsBefore = JSON.stringify(states['layouts.v1']);
    const native = terminal.renderer.root.findDescendantById('native-content')!;
    const geometry = [native.x, native.width];
    registry.focus('personal.git'); await settle();
    expect(terminal.captureCharFrame()).toContain('[Gráfico]');
    expect(terminal.captureCharFrame()).not.toContain('Autor:');
    expect(terminal.renderer.root.findDescendantById('git-history')!.height).toBeGreaterThan(30);
    const infoTab = terminal.renderer.root.findDescendantById('git-view-info')!;
    await terminal.mockMouse.click(infoTab.x + 1, infoTab.y); await settle();
    for (let i = 0; i < 50 && !terminal.captureCharFrame().includes('Autor:'); i++) await settle();
    let frame = terminal.captureCharFrame();
    expect(frame).toContain('[Git]'); expect(frame).toContain('[Info]'); expect(frame).toContain('Autor:'); expect(frame).toContain('Rama actual:');
    expect(frame).not.toContain('[Buscar]'); expect(frame).not.toContain('Enter: diferencias');
    const hash = /Commit ([a-f0-9]+)/.exec(frame)![1];
    await command('right'); expect(terminal.captureCharFrame()).toContain('[Gráfico]');
    await command('left'); expect(terminal.captureCharFrame()).toContain('[Info]');
    await command('1'); await command('return');
    frame = terminal.captureCharFrame();
    expect(frame).toContain('[Cambios]'); expect(frame).toContain('Cambios · ' + hash); expect(frame).not.toContain('Autor:'); expect(frame).not.toContain('[Buscar]');
    expect(terminal.renderer.root.findDescendantById('git-changes')!.height).toBeGreaterThan(30);
    const marker = terminal.renderer.root.findDescendantById('git-status-0') as TextRenderable;
    expect(marker.fg.equals(RGBA.fromHex('#eeeeee'))).toBe(false);
    await command('tab'); expect(terminal.captureCharFrame()).toContain('[Info]');
    await command('shift+tab'); expect(terminal.captureCharFrame()).toContain('[Cambios]');
    await command('return'); await settle();
    expect(documents.list('git-test').length).toBe(1);
    frame = terminal.captureCharFrame();
    expect(frame).toContain('[Diferencias]'); expect(frame).toContain('Comparado con');
    expect(frame).not.toContain('Borrador local sin enviar');
    expect([native.x, native.width]).toEqual(geometry);
    expect(JSON.stringify(states['layouts.v1'])).toBe(layoutsBefore);
    await command('escape');
    expect(terminal.captureCharFrame()).toContain('Borrador local sin enviar');
    expect(composer.focused).toBe(true);
    documents.select('git-test', documents.list('git-test')[0].id); await settle();
    terminal.resize(80, 24); await settle();
    expect(terminal.captureCharFrame()).toContain('Comparado con');
    await command('q');
    expect(documents.list('git-test').length).toBe(0);
    expect(composer.y + composer.height).toBeLessThanOrEqual(24);
    expect(JSON.stringify(states['layouts.v1'])).toBe(layoutsBefore);
    registry.focus('personal.git'); await settle(); await command('1');
    expect(terminal.captureCharFrame()).toContain('[G]'); expect(terminal.captureCharFrame()).not.toContain('Autor:');
    await command('2'); expect(terminal.captureCharFrame()).toContain('[C]');
    await command('3'); expect(terminal.captureCharFrame()).toContain('[I]'); expect(terminal.captureCharFrame()).toContain('Información');
    documents.open({ id: 'other', sessionID: 'other', title: 'Otra sesión', render: () => <text>Contenido ajeno</text> });
    await settle(); expect(terminal.captureCharFrame()).not.toContain('Contenido ajeno');
    setRoute({ type: 'session', sessionID: 'other' }); await settle(); expect(terminal.captureCharFrame()).toContain('Contenido ajeno');
    documents.close('other');
    expect(errors).toEqual([]);
  } finally {
    for (const dispose of disposers.reverse()) if (typeof dispose === 'function') await dispose();
    await removeProject(); await removeFiles(); await terminal.dispose();
  }
});
