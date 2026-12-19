import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import {
  REACT_CHUNK_FILES,
  asarCandidates,
  browserCandidates,
  findReactChunks,
  flattenAsarEntries,
  parseAsarHeader,
  parseCliArgs,
  resolveAsarPath,
  resolveBrowser,
  summarizeSmoke,
} from '../scripts/local-browser-regression.mjs'

test('CLI arguments: defaults, flags, env require and validation', () => {
  assert.deepEqual(parseCliArgs([], {}), {
    help: false, json: false, quiet: false, require: false, timeoutMs: 8000, screenshots: true,
  })
  assert.equal(parseCliArgs([], { WP_SMOKE_REQUIRE: '1' }).require, true)
  assert.deepEqual(parseCliArgs(['--help'], {}).help, true)
  const parsed = parseCliArgs(['--json', '--quiet', '--require', '--no-screenshots', '--timeout', '2500'], {})
  assert.equal(parsed.json, true)
  assert.equal(parsed.quiet, true)
  assert.equal(parsed.require, true)
  assert.equal(parsed.screenshots, false)
  assert.equal(parsed.timeoutMs, 2500)
  assert.equal(parseCliArgs(['--timeout=4000'], {}).timeoutMs, 4000)
  assert.throws(() => parseCliArgs(['--nope'], {}), /unknown option: --nope/)
  assert.throws(() => parseCliArgs(['--timeout'], {}), /--timeout requires a value/)
  assert.throws(() => parseCliArgs(['--timeout', '0'], {}), /between 1000 and 120000/)
  assert.throws(() => parseCliArgs(['--timeout=abc'], {}), /between 1000 and 120000/)
})

test('browser discovery: WP_BROWSER wins, Windows/macOS/PATH candidates exist', () => {
  const override = browserCandidates({ WP_BROWSER: '/custom/edge' }, 'win32')
  assert.deepEqual(override, [{ path: '/custom/edge', source: 'WP_BROWSER' }])
  assert.equal(resolveBrowser({ WP_BROWSER: '/missing/edge' }, 'win32', path => path.endsWith('msedge.exe')), null)

  const winEnv = { ProgramFiles: join('/pf'), 'ProgramFiles(x86)': join('/pf86'), LOCALAPPDATA: join('/local') }
  const winCandidates = browserCandidates(winEnv, 'win32')
  assert.equal(winCandidates[0].path, join('/pf86', 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
  assert.ok(winCandidates.some(candidate => candidate.path === join('/pf', 'Google', 'Chrome', 'Application', 'chrome.exe')))
  const winChrome = join('/pf', 'Google', 'Chrome', 'Application', 'chrome.exe')
  assert.deepEqual(resolveBrowser(winEnv, 'win32', path => path === winChrome), { path: winChrome, source: 'Chrome' })

  const macCandidates = browserCandidates({}, 'darwin')
  assert.ok(macCandidates.some(candidate => candidate.path.includes('Google Chrome.app')))
  assert.ok(macCandidates.some(candidate => candidate.path.includes('Microsoft Edge.app')))

  const linuxChrome = join('/usr/bin', 'google-chrome')
  const linux = resolveBrowser({ PATH: '/usr/bin' }, 'linux', path => path === linuxChrome)
  assert.deepEqual(linux, { path: linuxChrome, source: 'PATH' })
  assert.equal(resolveBrowser({ PATH: '/nowhere' }, 'linux', () => false), null)
})

test('asar discovery: WP_DSH_ASAR wins; executable and install-dir env hints are understood', () => {
  assert.deepEqual(asarCandidates({ WP_DSH_ASAR: '/explicit/app.asar' }, 'win32'), [
    { path: '/explicit/app.asar', source: 'WP_DSH_ASAR' },
  ])
  assert.equal(resolveAsarPath({ WP_DSH_ASAR: '/missing/app.asar' }, 'win32', path => path.endsWith('resources/app.asar')), null)
  assert.equal(resolveAsarPath({ WP_DSH_ASAR: '/missing/app.asar' }, 'win32', () => false), null)

  const exe = join('/opt/DeepSeek Harness', 'DeepSeek Harness.exe')
  const fromExe = asarCandidates({ DSH_NODE_EXECUTABLE: exe }, 'linux')
  assert.ok(fromExe.some(candidate => candidate.path === join('/opt/DeepSeek Harness', 'resources', 'app.asar')))

  const installDir = join('/opt/DeepSeek Harness', 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh')
  const fromInstall = asarCandidates({ DSH_INSTALL_DIR: installDir }, 'linux')
  const expectedAsar = join('/opt/DeepSeek Harness', 'resources', 'app.asar').replaceAll('\\', '/')
  assert.equal(fromInstall[0].path, expectedAsar)
  assert.equal(fromInstall[0].source, 'DSH_INSTALL_DIR')

  const local = join('/local')
  const defaults = asarCandidates({ LOCALAPPDATA: local, ProgramFiles: join('/pf'), 'ProgramFiles(x86)': join('/pf86') }, 'win32')
  assert.ok(defaults.some(candidate => candidate.path === join(local, 'Programs', 'DeepSeekHarness', 'resources', 'app.asar')))
  assert.ok(defaults.some(candidate => candidate.path === join('/pf', 'DeepSeekHarness', 'resources', 'app.asar')))
  const first = resolveAsarPath({ LOCALAPPDATA: local }, 'win32', path => path.replaceAll('\\', '/').endsWith('DeepSeekHarness/resources/app.asar'))
  assert.equal(first.path, join(local, 'Programs', 'DeepSeekHarness', 'resources', 'app.asar'))
})

test('asar header parsing and entry flattening', () => {
  const header = { files: { dsh: { files: { 'a.js': { size: 10, offset: '5' } } } } }
  const json = Buffer.from(JSON.stringify(header), 'utf8')
  const fixed = Buffer.alloc(16)
  fixed.writeUInt32LE(4, 0)
  fixed.writeUInt32LE(100, 4)
  fixed.writeUInt32LE(json.length, 12)
  const parsed = parseAsarHeader(fixed, json)
  assert.equal(parsed.baseOffset, 108)
  assert.deepEqual(parsed.header, header)

  const badMagic = Buffer.from(fixed); badMagic.writeUInt32LE(3, 0)
  assert.throws(() => parseAsarHeader(badMagic, json), /does not start with 4/)
  assert.throws(() => parseAsarHeader(fixed, Buffer.from('{}')), /length does not match/)
  assert.throws(() => parseAsarHeader(Buffer.alloc(8), json), /shorter than 16 bytes/)
  assert.throws(() => parseAsarHeader(fixed, Buffer.from('not json')), /length does not match/)
  const invalidJson = Buffer.from('not json')
  fixed.writeUInt32LE(invalidJson.length, 12)
  assert.throws(() => parseAsarHeader(fixed, invalidJson), /not valid JSON/)
  const emptyHeader = Buffer.from('{}')
  fixed.writeUInt32LE(emptyHeader.length, 12)
  assert.throws(() => parseAsarHeader(fixed, emptyHeader), /no files table/)

  const tree = {
    files: {
      dsh: {
        files: {
          'a.js': { size: 10, offset: '5' },
          dir: { files: { 'b.js': { size: 20, offset: '15' } } },
          'unpacked.js': { size: 3, unpacked: true },
        },
      },
    },
  }
  assert.deepEqual(flattenAsarEntries(tree), [
    { path: 'dsh/a.js', size: 10, offset: 5, unpacked: false },
    { path: 'dsh/dir/b.js', size: 20, offset: 15, unpacked: false },
    { path: 'dsh/unpacked.js', size: 3, offset: null, unpacked: true },
  ])
})

test('React chunk lookup finds a complete dsh-client-ui-react lib and prefers the scoped package', () => {
  const scoped = 'dsh/node_modules/@deepseek-ai/dsh-client-ui-react/lib/'
  const unscoped = 'dsh/node_modules/dsh-client-ui-react/lib/'
  const make = dir => REACT_CHUNK_FILES.map(name => dir + name)
  const paths = [
    ...make(scoped),
    ...make(unscoped),
    'dsh/node_modules/other/lib/client.react.js',
  ]
  const found = findReactChunks(paths)
  assert.equal(found.libDir, scoped)
  assert.deepEqual(Object.keys(found.chunks).sort(), [...REACT_CHUNK_FILES].sort())
  assert.equal(found.chunks['client.react-dom-client.js'], scoped + 'client.react-dom-client.js')
  assert.equal(findReactChunks([{ path: scoped + 'client.react.js' }]), null)

  const incompleteScoped = make(scoped).filter(path => !path.endsWith('client.react-dom.js'))
  const fallback = findReactChunks([...incompleteScoped, ...make(unscoped)])
  assert.equal(fallback.libDir, unscoped)
  assert.equal(findReactChunks([]), null)
  assert.equal(findReactChunks([scoped + 'client.react.js']), null)
})

function validObserved() {
  return {
    layout: {
      stacked: true, sideBySide: true, zoneSigns: 'tea,fitness,rest,standby',
      noOverflow: true, fullscreen: true, themeContrast: true, deskNameplates: '6,6,6',
      nameplatesAligned: true, twoLine: 9, screenCards: '6,0,0', activityInView: true, rosterEndReachable: true,
      compactActivity: true, compactZones: true, queueShown: true, standbyPlates: 'foxtrot,golf,hotel',
      tooltipFollows: true, tooltipWithdraws: true,
      roomSizes: [[360, 336], [768, 744], [923, 899], [924, 900], [960, 936], [1280, 940]],
    },
    art: {
      decoded: 18, icon: true, preview: true, actors: 9, layersAligned: true, chairsAnchored: true, responsive: true,
      sampleCount: 2268, actorClicks: 126, labelClicks: 14, badgeClicks: 14, nameplateClicks: 9, touchRoster: true,
      touchZones: true, touchClicks: 18,
      pointerBlocked: [], labelsWrong: [], depthOrder: true, paused: true, resumed: true,
    },
    initial: {
      reactVersion: '19.3.1', scene: 1, backdrop: 1, actors: 9, desks: 6, chairs: 6, screens: 6, screensLit: 6,
      duty: { waiting: 2, working: 8, recent: 0, state: 'normal' },
      rosterRows: 10, rosterIds: ['root', 'child-1', 'child-2', 'child-3', 'child-4', 'child-5', 'child-6', 'child-7', 'child-8', 'child-9'],
      overflowRow: true,
      actorPlacements: {
        '主智能体': 'seat', alpha: 'seat', bravo: 'seat', charlie: 'seat', delta: 'seat', echo: 'seat',
        foxtrot: 'standby', golf: 'standby', hotel: 'standby',
      },
      actorNames: ['主智能体', 'alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel'],
      waitingNotice: true, waitingNoticeText: 'bravo 正在等待你处理 · 等待批准\nfoxtrot 正在等待你处理 · 等待回答',
      shortcutCommandId: 'workPets.focusRoster', startButton: true,
      workspaceTitleVisible: true, reducedAtStart: false,
    },
    detail: {
      opened: true, id: 'wp-office-detail', role: 'dialog', activeElementIsCard: true, activityInView: true,
      name: 'alpha', cardText: 'alpha 已完成 00:00:01', activeElementClass: 'wp-detail-card',
    },
    closeDetail: { closed: true, focusRestored: true, activeElementClass: 'wp-actor-button' },
    roster: {
      queryRows: 1, queryText: 'charlie 写入中', clearedRows: 10,
      waitingRows: 2, waitingTonesOk: true, workingRows: 8, workingTonesOk: true, allRows: 10,
      filterCounts: { all: '10', waiting: '2', working: '8' },
      shortcutResolveStatus: 'handled', shortcutFocusOk: true, slashFocusOk: true,
    },
    helpOpen: {
      triggerPresent: true, panelOpen: true, panelId: 'wp-shortcut-help', rows: 7,
      globalRow: true, note: true, focusInPanel: true, ariaExpanded: 'true',
    },
    helpClose: { closed: true, focusRestored: true, questionOpened: true, questionClosed: true, questionFocusRestored: true },
    finish: {
      observedPhases: ['cheer', 'leave'],
      stable: {
        actors: 9, desks: 6, rosterRows: 9,
        rosterIds: ['root', 'child-2', 'child-3', 'child-4', 'child-5', 'child-6', 'child-7', 'child-8', 'child-9'],
        placements: {
          '主智能体': 'seat', alpha: undefined, bravo: 'seat', charlie: 'seat', delta: 'seat', echo: 'seat',
          foxtrot: 'seat', golf: 'standby', hotel: 'standby', india: 'standby',
        },
        allPresent: true, duty: { waiting: 2, working: 7, recent: 1, state: 'normal' },
        noticeVisible: true, waitingNotice: true, queueCleared: true,
      },
    },
    reduced: {
      mediaMatches: true, artStill: true, beforeNonPresent: 0, charliePhases: [],
      stable: {
        actors: 8, desks: 6, rosterRows: 8,
        placements: {
          '主智能体': 'seat', bravo: 'seat', delta: 'seat', echo: 'seat',
          foxtrot: 'seat', golf: 'seat', hotel: 'standby', india: 'standby',
        },
        allPresent: true, duty: { waiting: 2, working: 6, recent: 2, state: 'normal' },
        noticeVisible: true,
      },
    },
    errors: [],
  }
}

test('scenario summary accepts a complete passing observation', () => {
  const observed = validObserved()
  const summary = summarizeSmoke(observed)
  assert.equal(summary.ok, true, summary.checks.filter(check => !check.ok).map(check => check.name + ': ' + check.detail).join('\n'))
  assert.ok(summary.checks.length >= 50)
  assert.equal(summary.checks.every(check => check.ok), true)
  assert.equal(summary.metrics.reactVersion, '19.3.1')
  assert.equal(summary.metrics.initialActors, 9)
  assert.equal(summary.metrics.finishActors, 9)
  assert.equal(summary.metrics.reducedActors, 8)
  assert.equal(summary.metrics.errorCount, 0)
})

test('scenario summary rejects each failed invariant with a readable check name and detail', () => {
  const cases = [
    ['initial.actors', o => { o.initial.actors = 8 }, /initial stage has 9 actors/],
    ['initial.chairs', o => { o.initial.chairs = 5 }, /initial stage has 6 chairs/],
    ['initial.screens', o => { o.initial.screens = 5 }, /initial stage has 6 desk screens/],
    ['initial.screensLit', o => { o.initial.screensLit = 5 }, /occupied desks light their screens/],
    ['initial.duty waiting', o => { o.initial.duty.waiting = 1 }, /initial DutyBar waiting count/],
    ['initial.roster overflow', o => { o.initial.rosterIds = o.initial.rosterIds.filter(id => id !== 'child-9') }, /initial roster contains the overflow row/],
    ['initial.standby', o => { o.initial.actorPlacements.foxtrot = 'seat' }, /three standby actors are on stage/],
    ['initial.waiting reminder', o => { o.initial.waitingNoticeText = 'bravo 正在等待你处理' }, /waiting reminder lists the waiting agents/],
    ['initial.shortcut', o => { o.initial.shortcutCommandId = null }, /shortcut command registered/],
    ['art.chairs', o => { o.art.chairsAnchored = false }, /six chairs render inside the room/],
    ['art.body', o => { o.art.pointerBlocked = [{ width: 300, actor: 'alpha' }] }, /each painted actor is reachable/],
    ['art.labels', o => { o.art.labelsWrong = ['360px bravo'] }, /waiting labels are visible/],
    ['art.sampleCount', o => { o.art.sampleCount-- }, /all motion samples/],
    ['art.actorClicks', o => { o.art.actorClicks-- }, /body and foot clicks/],
    ['art.labelClicks', o => { o.art.labelClicks-- }, /waiting label clicks/],
    ['art.nameplateClicks', o => { o.art.nameplateClicks-- }, /wide desk nameplates/],
    ['art.badgeClicks', o => { o.art.badgeClicks-- }, /waiting badge clicks/],
    ['art.touchRoster', o => { o.art.touchRoster = false }, /44px roster targets/],
    ['art.touchZones', o => { o.art.touchZones = false }, /never intercept a neighbour/],
    ['art.touchClicks', o => { o.art.touchClicks-- }, /touching the margins/],
    ['finish.queue', o => { o.finish.stable.queueCleared = false }, /clears the queue count/],
    ['layout.stacked', o => { o.layout.stacked = false }, /one column/],
    ['layout.wide', o => { o.layout.sideBySide = false }, /side by side/],
    ['layout.deskNameplates', o => { o.layout.deskNameplates = '1,1,6' }, /every occupied desk shows its nameplate/],
    ['layout.nameplateHits', o => { o.layout.nameplatesAligned = false }, /cover their own click targets/],
    ['layout.twoLine', o => { o.layout.twoLine = 3 }, /wide nameplates show the current work/],
    ['layout.screenCards', o => { o.layout.screenCards = '0,0,0' }, /narrow panes list each desk screen/],
    ['layout.activityInView', o => { o.layout.activityInView = false }, /activity heading visible/],
    ['layout.rosterEnd', o => { o.layout.rosterEndReachable = false }, /last roster entry/],
    ['layout.shrink', o => { o.layout.roomSizes[3][1] = 576 }, /never shrinks/],
    ['layout.tooltip', o => { o.layout.tooltipFollows = false }, /focus tooltip is anchored/],
    ['layout.scroll', o => { o.layout.tooltipWithdraws = false }, /clears its tooltip/],
    ['layout.standby', o => { o.layout.standbyPlates = 'foxtrot' }, /standby animals/],
    ['layout.queue', o => { o.layout.queueShown = false }, /queued agent/],
    ['layout.compact', o => { o.layout.compactActivity = false }, /narrow pane shows recent/],
    ['layout.fullscreen', o => { o.layout.fullscreen = false }, /host fullscreen controller/],
    ['detail.focus', o => { o.detail.activeElementIsCard = false }, /detail card receives focus/],
    ['closeDetail.focus', o => { o.closeDetail.focusRestored = false }, /restores focus to the actor trigger/],
    ['roster.search', o => { o.roster.queryRows = 3 }, /roster search narrows to charlie/],
    ['roster.waiting', o => { o.roster.waitingRows = 3 }, /roster waiting filter shows 2 rows/],
    ['roster.shortcut', o => { o.roster.shortcutFocusOk = false }, /global shortcut command resolves and focuses roster search/],
    ['help.rows', o => { o.helpOpen.rows = 2 }, /help panel lists shortcut rows/],
    ['help.global', o => { o.helpOpen.globalRow = false }, /help panel shows the registered global shortcut row/],
    ['help.close', o => { o.helpClose.questionClosed = false }, /\? opens help and Escape closes it/],
    ['finish.cheer', o => { o.finish.observedPhases = ['leave'] }, /finish observes the cheer phase/],
    ['finish.leave', o => { o.finish.observedPhases = ['cheer'] }, /finish observes the leave phase/],
    ['finish.promote', o => { o.finish.stable.placements.foxtrot = 'standby' }, /standby actor promotes into the freed seat/],
    ['finish.overflow', o => { o.finish.stable.placements.india = 'standby-x' }, /overflow actor backfills standby/],
    ['finish.notice', o => { o.finish.stable.noticeVisible = false }, /completion notice is visible after finish/],
    ['reduced.media', o => { o.reduced.mediaMatches = false }, /reduced-motion media emulation is active/],
    ['reduced.phase', o => { o.reduced.charliePhases = ['cheer'] }, /reduced motion finish skips cheer\/leave phases/],
    ['reduced.promote', o => { o.reduced.stable.placements = { ...o.reduced.stable.placements, golf: 'standby' } }, /reduced motion promotes a standby actor/],
    ['reduced.settle', o => { o.reduced.stable.allPresent = false }, /reduced finish settles with 8 present actors/],
    ['errors', o => { o.errors = ['console.error: boom'] }, /no console errors or uncaught exceptions/],
  ]
  for (const [label, mutate, pattern] of cases) {
    const observed = validObserved()
    mutate(observed)
    const summary = summarizeSmoke(observed)
    assert.equal(summary.ok, false, label)
    const failed = summary.checks.filter(check => !check.ok)
    assert.ok(failed.length >= 1, label)
    assert.ok(failed.some(check => pattern.test(check.name)), label + ' -> ' + failed.map(check => check.name).join(', '))
    if (label === 'errors') assert.match(failed[0].detail, /boom/)
    if (label === 'initial.actors') assert.match(failed[0].detail, /expected 9, got 8/)
  }
})
