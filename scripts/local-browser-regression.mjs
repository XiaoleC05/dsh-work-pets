#!/usr/bin/env node
/**
 * Optional local real-browser smoke test for the current client.js.
 *
 * Zero npm dependencies. It finds a local Edge/Chrome and the installed DSH
 * app.asar, extracts the host React 19 chunks in memory only (never into the
 * repo), injects them with a tiny window.__ModuleLoader__ shim and a fake ctx,
 * then drives the real OfficeTab in headless Chromium through raw CDP.
 *
 * Missing browser / asar / React chunks or an unusable headless environment
 * print SKIP and exit 0 so this stays optional. UI assertions fail with exit 1.
 */
import { spawn } from 'node:child_process'
import {
  closeSync, existsSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REACT_CHUNK_FILES = Object.freeze([
  'client.rolldown-runtime.js',
  'client.react.js',
  'client.react-dom.js',
  'client.react-dom-client.js',
])

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DEFAULT_TIMEOUT_MS = 8000
const PANE_WIDTHS = [300, 320, 360, 420, 560, 960, 1000]
const PREVIEW_WIDTH = 1280
const THEME_CSS = `
html{color-scheme:light;--dsw-alias-bg-layer-1:#faf9f7;--dsw-alias-bg-layer-2:#fff;--dsw-alias-bg-layer-3:#f4f1ed;--dsw-alias-label-primary:#282725;--dsw-alias-label-secondary:#5b5650;--dsw-alias-label-tertiary:#6f685f;--dsw-alias-label-primary-inverted:#fff;--dsw-alias-border-l2:#ded9d0;--dsw-alias-interactive-bg-hover:#eee9e1;--dsw-alias-button-primary-fill:#3c544e;--dsw-alias-state-business-primary:#326463;--dsw-alias-state-warn-primary:#884821;--dsw-alias-state-error-primary:#9b3a36;--dsw-alias-state-success-primary:#3c6554}
html[data-fixture-theme="dark"]{color-scheme:dark;--dsw-alias-bg-layer-1:#1c1f20;--dsw-alias-bg-layer-2:#25292a;--dsw-alias-bg-layer-3:#2b3030;--dsw-alias-label-primary:#f5f0e9;--dsw-alias-label-secondary:#cac1b6;--dsw-alias-label-tertiary:#ada49a;--dsw-alias-label-primary-inverted:#17211e;--dsw-alias-border-l2:#3e4543;--dsw-alias-interactive-bg-hover:#343a38;--dsw-alias-button-primary-fill:#b1cbba;--dsw-alias-state-business-primary:#a6c6b6;--dsw-alias-state-warn-primary:#e9b77f;--dsw-alias-state-error-primary:#eba398;--dsw-alias-state-success-primary:#9fc6aa}
html{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:14px/1.5 "Segoe UI",system-ui,sans-serif}
body{margin:0}
html{--dsw-radius-sm:5px;--dsw-alias-tooltip-bg:var(--dsw-alias-label-primary);--dsw-alias-tooltip-label:var(--dsw-alias-bg-layer-1);--ds-ease-in-out:ease-in-out}
#root{margin:0 auto;max-width:100%;height:100vh}
`
const POSE_TIMES = [0, 0.28, 0.5, 0.75]
const ACTOR_POINTS = [
  [0.5, 0.17], [0.5, 0.28], [0.5, 0.43], [0.5, 0.5], [0.28, 0.55], [0.72, 0.55],
  [0.5, 0.88], [0.37, 0.94], [0.65, 0.94],
]

const HELP_TEXT = `Usage: node scripts/local-browser-regression.mjs [options]

Optional, zero-dependency smoke test of the current client.js in headless
Edge/Chrome with real React 19 extracted from the installed DSH app.asar.

Options:
  -h, --help           Show this help and exit.
      --json           Print one JSON result object to stdout; no progress text.
  -q, --quiet          Suppress progress lines; still print pass/fail summary.
      --require        Treat SKIP as exit code 2 (default SKIP is exit 0).
      --timeout <ms>   Per-wait timeout for page conditions (default ${DEFAULT_TIMEOUT_MS}).
      --no-screenshots Do not capture PNG screenshots to the temp directory.

Environment:
  WP_BROWSER           Explicit browser executable path (wins over discovery).
  WP_DSH_ASAR          Explicit path to DeepSeek Harness resources/app.asar.
  WP_SMOKE_REQUIRE=1   Same as --require.

Exit codes: 0 pass or optional skip, 1 UI/assertion failure, 2 usage or
--require skip. Screenshots are written under the OS temp directory only.
`

/**
 * @param {string[]} argv arguments after the script path
 * @param {Record<string, string | undefined>} env
 */
export function parseCliArgs(argv = [], env = {}) {
  const options = {
    help: false,
    json: false,
    quiet: false,
    require: env.WP_SMOKE_REQUIRE === '1',
    timeoutMs: DEFAULT_TIMEOUT_MS,
    screenshots: true,
  }
  const parseTimeout = raw => {
    const value = Number(raw)
    if (!Number.isInteger(value) || value < 1000 || value > 120000) {
      throw new Error('--timeout must be an integer between 1000 and 120000 milliseconds')
    }
    return value
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--json') options.json = true
    else if (arg === '--quiet' || arg === '-q') options.quiet = true
    else if (arg === '--require') options.require = true
    else if (arg === '--no-screenshots') options.screenshots = false
    else if (arg === '--timeout') {
      if (i + 1 >= argv.length) throw new Error('--timeout requires a value in milliseconds')
      options.timeoutMs = parseTimeout(argv[++i])
    } else if (arg.startsWith('--timeout=')) {
      options.timeoutMs = parseTimeout(arg.slice('--timeout='.length))
    } else {
      throw new Error(`unknown option: ${arg}`)
    }
  }
  return options
}

function addCandidate(list, seen, path, source, platform) {
  if (typeof path !== 'string' || path.trim() === '') return
  const clean = path.trim()
  const key = platform === 'win32' ? clean.toLowerCase() : clean
  if (seen.has(key)) return
  seen.add(key)
  list.push({ path: clean, source })
}

/** Candidate browser executables, highest priority first. WP_BROWSER wins exclusively. */
export function browserCandidates(env = {}, platform = process.platform) {
  const list = []
  const seen = new Set()
  if (env.WP_BROWSER) {
    addCandidate(list, seen, env.WP_BROWSER, 'WP_BROWSER', platform)
    return list
  }
  if (platform === 'win32') {
    const dirs = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean)
    for (const dir of dirs) {
      addCandidate(list, seen, join(dir, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), 'Edge', platform)
    }
    for (const dir of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean)) {
      addCandidate(list, seen, join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'), 'Chrome', platform)
    }
    return list
  }
  if (platform === 'darwin') {
    addCandidate(list, seen, '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', 'Edge', platform)
    addCandidate(list, seen, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'Chrome', platform)
    addCandidate(list, seen, '/Applications/Chromium.app/Contents/MacOS/Chromium', 'Chromium', platform)
    return list
  }
  const names = ['microsoft-edge', 'microsoft-edge-stable', 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
  const pathDirs = String(env.PATH ?? '').split(delimiter).filter(Boolean)
  for (const name of names) {
    for (const dir of pathDirs) addCandidate(list, seen, join(dir, name), 'PATH', platform)
  }
  return list
}

export function resolveBrowser(env = {}, platform = process.platform, exists = existsSync) {
  for (const candidate of browserCandidates(env, platform)) {
    if (exists(candidate.path)) return candidate
  }
  return null
}

/** Candidate DSH app.asar paths. WP_DSH_ASAR wins exclusively. */
export function asarCandidates(env = {}, platform = process.platform) {
  const list = []
  const seen = new Set()
  const add = (path, source) => addCandidate(list, seen, path, source, platform)
  if (env.WP_DSH_ASAR) {
    add(env.WP_DSH_ASAR, 'WP_DSH_ASAR')
    return list
  }
  add(env.DSH_ASAR, 'DSH_ASAR')
  for (const key of ['DSH_NODE_EXECUTABLE', 'DSH_EXECUTABLE', 'DSH_APP_EXECUTABLE']) {
    if (!env[key]) continue
    const dir = dirname(env[key])
    add(join(dir, 'resources', 'app.asar'), key)
    add(join(dir, 'app.asar'), key)
  }
  if (env.DSH_INSTALL_DIR) {
    const normalized = env.DSH_INSTALL_DIR.replaceAll('\\', '/')
    const at = normalized.toLowerCase().indexOf('.asar')
    if (at > 0) add(normalized.slice(0, at + '.asar'.length), 'DSH_INSTALL_DIR')
  }
  if (platform === 'win32') {
    for (const base of [env.LOCALAPPDATA, env.ProgramFiles, env['ProgramFiles(x86)']]) {
      if (!base) continue
      add(join(base, 'Programs', 'DeepSeekHarness', 'resources', 'app.asar'), 'default')
      add(join(base, 'DeepSeekHarness', 'resources', 'app.asar'), 'default')
      add(join(base, 'Programs', 'deepseek-harness', 'resources', 'app.asar'), 'default')
    }
  } else if (platform === 'darwin') {
    add('/Applications/DeepSeek Harness.app/Contents/Resources/app.asar', 'default')
    add('/Applications/DeepSeekHarness.app/Contents/Resources/app.asar', 'default')
  } else {
    add('/opt/DeepSeekHarness/resources/app.asar', 'default')
    add('/opt/deepseek-harness/resources/app.asar', 'default')
    add('/usr/lib/DeepSeekHarness/resources/app.asar', 'default')
  }
  return list
}

export function resolveAsarPath(env = {}, platform = process.platform, exists = existsSync) {
  for (const candidate of asarCandidates(env, platform)) {
    if (exists(candidate.path)) return candidate
  }
  return null
}

/** Parse the 16-byte asar prefix plus the JSON header bytes already read. */
export function parseAsarHeader(fixed, jsonBytes) {
  if (!Buffer.isBuffer(fixed) || fixed.length < 16) throw new Error('asar header prefix is shorter than 16 bytes')
  if (fixed.readUInt32LE(0) !== 4) throw new Error('asar header prefix does not start with 4')
  if (!Buffer.isBuffer(jsonBytes) || jsonBytes.length === 0) throw new Error('asar header JSON is empty')
  if (jsonBytes.length !== fixed.readUInt32LE(12)) throw new Error('asar header JSON length does not match the prefix')
  let header
  try {
    header = JSON.parse(jsonBytes.toString('utf8'))
  } catch (error) {
    throw new Error('asar header is not valid JSON: ' + error.message)
  }
  if (!header || typeof header !== 'object' || !header.files || typeof header.files !== 'object') {
    throw new Error('asar header has no files table')
  }
  return { header, baseOffset: 8 + fixed.readUInt32LE(4) }
}

/** Flatten an asar header into POSIX paths. */
export function flattenAsarEntries(header) {
  const entries = []
  const walk = (node, prefix) => {
    for (const [name, entry] of Object.entries(node?.files ?? {})) {
      if (!entry || typeof entry !== 'object') continue
      const path = prefix ? prefix + '/' + name : name
      if (entry.files && typeof entry.files === 'object') {
        walk(entry, path)
      } else if (typeof entry.size === 'number') {
        entries.push({
          path,
          size: entry.size,
          offset: entry.offset === undefined || entry.unpacked === true ? null : Number(entry.offset),
          unpacked: entry.unpacked === true,
        })
      }
    }
  }
  walk(header, '')
  return entries
}

/**
 * Find the @deepseek-ai/dsh-client-ui-react lib directory that holds all chunks
 * needed to run React 19 + react-dom/client locally.
 */
export function findReactChunks(entriesOrPaths) {
  const list = []
  for (const item of entriesOrPaths ?? []) {
    const raw = typeof item === 'string' ? item : item?.path
    if (typeof raw === 'string' && raw !== '') list.push(raw.replaceAll('\\', '/'))
  }
  const candidates = []
  for (const path of list) {
    if (!path.endsWith('/dsh-client-ui-react/lib/client.react.js')) continue
    const libDir = path.slice(0, -'client.react.js'.length)
    const chunks = {}
    let complete = true
    for (const name of REACT_CHUNK_FILES) {
      const hit = list.find(candidate => candidate === libDir + name)
      if (!hit) { complete = false; break }
      chunks[name] = hit
    }
    if (complete) candidates.push({ libDir, chunks })
  }
  candidates.sort((a, b) => {
    const scope = dir => (dir.includes('/@deepseek-ai/') ? 0 : 1)
    return scope(a.libDir) - scope(b.libDir) || a.libDir.localeCompare(b.libDir)
  })
  return candidates[0] ?? null
}

function readAsarIndex(file) {
  const fd = openSync(file, 'r')
  try {
    const fixed = Buffer.alloc(16)
    if (readSync(fd, fixed, 0, 16, 0) !== 16) throw new Error('app.asar is too short')
    const stringLength = fixed.readUInt32LE(12)
    if (stringLength <= 0 || stringLength > 128 * 1024 * 1024) throw new Error('app.asar header length looks invalid')
    const jsonBytes = Buffer.alloc(stringLength)
    if (readSync(fd, jsonBytes, 0, stringLength, 16) !== stringLength) throw new Error('app.asar header is truncated')
    const { header, baseOffset } = parseAsarHeader(fixed, jsonBytes)
    const entries = flattenAsarEntries(header)
    const byPath = new Map(entries.map(entry => [entry.path, entry]))
    return {
      entries,
      byPath,
      baseOffset,
      read(path) {
        const entry = byPath.get(path)
        if (!entry || entry.unpacked || entry.offset === null) throw new Error('app.asar entry is not available: ' + path)
        const buffer = Buffer.alloc(entry.size)
        const started = Date.now()
        let read = 0
        while (read < entry.size) {
          const count = readSync(fd, buffer, read, entry.size - read, baseOffset + entry.offset + read)
          if (count <= 0) throw new Error('short read in app.asar: ' + path)
          read += count
        }
        if (Date.now() - started > 15000) throw new Error('reading app.asar entry was too slow: ' + path)
        return buffer.toString('utf8')
      },
      close() {
        try { closeSync(fd) } catch { /* already closed */ }
      },
    }
  } catch (error) {
    try { closeSync(fd) } catch { /* ignore */ }
    throw error
  }
}

function bestEffortChunkProblem(entries) {
  const reactPaths = entries.map(entry => entry.path).filter(path => path.endsWith('/dsh-client-ui-react/lib/client.react.js'))
  if (reactPaths.length === 0) {
    return 'no .../dsh-client-ui-react/lib/client.react.js entry in app.asar (required chunks: ' + REACT_CHUNK_FILES.join(', ') + ')'
  }
  const libDir = reactPaths[0].slice(0, -'client.react.js'.length)
  const present = new Set(entries.map(entry => entry.path))
  const missing = REACT_CHUNK_FILES.filter(name => !present.has(libDir + name))
  return `host React chunks missing in ${libDir}: ${missing.join(', ')}`
}

/**
 * Pure verdict function over the facts gathered by the page harness. Kept
 * free of DOM/browser code so it can be unit-tested quickly.
 */
export function summarizeSmoke(observed = {}) {
  const checks = []
  const check = (name, pass, detail = '') => {
    checks.push({ name, ok: Boolean(pass), ...(pass ? {} : { detail }) })
  }
  const eq = (name, actual, expected) => {
    check(name, Object.is(actual, expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
  const initial = observed.initial ?? {}
  const art = observed.art ?? {}
  const layout = observed.layout ?? {}
  const detail = observed.detail ?? {}
  const closeDetail = observed.closeDetail ?? {}
  const roster = observed.roster ?? {}
  const helpOpen = observed.helpOpen ?? {}
  const helpClose = observed.helpClose ?? {}
  const finish = observed.finish ?? {}
  const reduced = observed.reduced ?? {}
  const finishStable = finish.stable ?? {}
  const reducedStable = reduced.stable ?? {}

  check('React 19 runtime loaded from host chunks', /^19\./.test(String(initial.reactVersion ?? '')), `version=${JSON.stringify(initial.reactVersion)}`)
  eq('initial scene renders once', initial.scene, 1)
  eq('initial backdrop SVG renders', initial.backdrop, 1)
  eq('initial stage has 9 actors (root + 5 seated + 3 standby)', initial.actors, 9)
  eq('initial stage has 6 desks', initial.desks, 6)
  eq('initial stage has 6 chairs', initial.chairs, 6)
  eq('initial stage has 6 desk screens', initial.screens, 6)
  eq('occupied desks light their screens with the current work', initial.screensLit, 6)
  eq('initial DutyBar waiting count', initial.duty?.waiting, 2)
  eq('initial DutyBar working count', initial.duty?.working, 8)
  eq('initial DutyBar recent count', initial.duty?.recent, 0)
  eq('initial DutyBar state', initial.duty?.state, 'normal')
  eq('initial roster has 10 rows (incl. overflow)', initial.rosterRows, 10)
  check('initial roster contains the overflow row', initial.overflowRow === true && Array.isArray(initial.rosterIds) && initial.rosterIds.includes('child-9'), `ids=${JSON.stringify(initial.rosterIds)}`)
  check('overflow agent is not on stage', initial.actorPlacements?.india === undefined || initial.actorPlacements?.india === null, `placement=${JSON.stringify(initial.actorPlacements?.india)}`)
  check('five sub seats plus root are seated on stage', ['主智能体', 'alpha', 'bravo', 'charlie', 'delta', 'echo'].every(name => initial.actorPlacements?.[name] === 'seat'), `placements=${JSON.stringify(initial.actorPlacements)}`)
  check('three standby actors are on stage', ['foxtrot', 'golf', 'hotel'].every(name => initial.actorPlacements?.[name] === 'standby'), `placements=${JSON.stringify(initial.actorPlacements)}`)
  eq('waiting reminder section is visible', initial.waitingNotice, true)
  check('waiting reminder lists the waiting agents', /bravo/.test(String(initial.waitingNoticeText ?? '')) && /foxtrot/.test(String(initial.waitingNoticeText ?? '')), `text=${JSON.stringify(initial.waitingNoticeText)}`)
  check('shortcut command registered with host shortcuts service', initial.shortcutCommandId === 'workPets.focusRoster', `id=${JSON.stringify(initial.shortcutCommandId)}`)
  check('workspace data reached the session controls', initial.startButton === true && initial.workspaceTitleVisible === true, `startButton=${JSON.stringify(initial.startButton)} titleVisible=${JSON.stringify(initial.workspaceTitleVisible)}`)
  eq('motion preference starts as no-preference', initial.reducedAtStart, false)
  eq('all 18 inlined production SVGs decode', art.decoded, 18)
  eq('plugin icon decodes at 36×36', art.icon, true)
  eq('plugin details preview decodes at 640×300', art.preview, true)
  eq('all nine actors use the painted sprites', art.actors, 9)
  eq('foreground and six desk sprites use the stage canvas', art.layersAligned, true)
  eq('six chairs render inside the room with their art anchored at the box origin', art.chairsAnchored, true)
  eq('room keeps its aspect ratio across sidebar widths from 300px to 1000px', art.responsive, true)
  eq('all motion samples were hit-tested', art.sampleCount, PANE_WIDTHS.length * 9 * ACTOR_POINTS.length * POSE_TIMES.length)
  check('each painted actor is reachable by pointer at all tested widths', art.pointerBlocked?.length === 0,
    'blocked points: ' + JSON.stringify(art.pointerBlocked?.slice(0, 8)))
  check('waiting labels are visible and belong to the actor that receives the click', art.labelsWrong?.length === 0,
    'missing or misdirected labels: ' + JSON.stringify(art.labelsWrong))
  eq('body and foot clicks open the intended detail card', art.actorClicks, PANE_WIDTHS.length * 9 * 2)
  eq('waiting label clicks open the intended detail card', art.labelClicks, PANE_WIDTHS.length * 2)
  eq('all nine wide desk nameplates and standby names open the intended detail cards', art.nameplateClicks, 9)
  eq('waiting badge clicks open the intended detail card', art.badgeClicks, PANE_WIDTHS.length * 2)
  eq('coarse-pointer users have 44px roster targets', art.touchRoster, true)
  check('compact touch areas cover 44px and never intercept a neighbour', art.touchZones === true,
    JSON.stringify(art.blockedTouchPoints ?? []))
  eq('touching the margins of the compact actors opens the right detail', art.touchClicks, 18)
  eq('office uses one column at 360 and 768 CSS pixels', layout.stacked, true)
  eq('office and duty console align side by side at 1280 CSS pixels', layout.sideBySide, true)
  eq('facility and standby signs are readable in the wide room', layout.zoneSigns, 'tea,fitness,rest,standby')
  eq('every occupied desk shows its nameplate at every width', layout.deskNameplates, '6,6,6')
  eq('painted nameplates cover their own click targets', layout.nameplatesAligned, true)
  eq('wide nameplates show the current work on a second line', layout.twoLine, 9)
  eq('narrow panes list each desk screen under the room', layout.screenCards, '6,0,0')
  eq('wide roster stays compact with the activity heading visible', layout.activityInView, true)
  eq('narrow pane shows recent activity before the roster', layout.compactActivity, true)
  eq('narrow pane identifies all four areas', layout.compactZones, true)
  eq('header accounts for the extra queued agent', layout.queueShown, true)
  eq('all three standby animals have named plates', layout.standbyPlates, 'foxtrot,golf,hotel')
  check('increasing pane width never shrinks the room', layout.roomSizes?.length > 5
    && layout.roomSizes.every((size, i, sizes) => !i || size[1] >= sizes[i - 1][1] - 1), JSON.stringify(layout.roomSizes))
  eq('focus tooltip is anchored after Escape and pane resize', layout.tooltipFollows, true)
  eq('scrolling the anchor out of view clears its tooltip', layout.tooltipWithdraws, true)
  eq('keyboard can scroll to the last roster entry', layout.rosterEndReachable, true)
  eq('viewport has no horizontal overflow at 360, 768 and 1280 CSS pixels', layout.noOverflow, true)
  eq('expand calls the host fullscreen controller once and hides itself in fullscreen or in a floating pane', layout.fullscreen, true)
  eq('light and dark duty columns inherit contrasting theme tokens', layout.themeContrast, true)
  eq('desk stays behind the seated actor and the chair stays in front', art.depthOrder, true)
  eq('animated poses pause when the office tab is hidden', art.paused, true)
  eq('animated poses resume when the office tab opens', art.resumed, true)

  check('clicking an actor opens the detail card', detail.opened === true && detail.id === 'wp-office-detail' && detail.role === 'dialog', `opened=${detail.opened} id=${JSON.stringify(detail.id)} role=${JSON.stringify(detail.role)}`)
  check('detail card receives focus', detail.activeElementIsCard === true, `activeElement=${JSON.stringify(detail.activeElementClass)}`)
  eq('recent activity remains visible beside the room during detail inspection', detail.activityInView, true)
  check('detail card shows the clicked agent', detail.name === 'alpha' && String(detail.cardText ?? '').includes('alpha'), `name=${JSON.stringify(detail.name)}`)
  check('Escape closes the detail card', closeDetail.closed === true)
  check('Escape restores focus to the actor trigger', closeDetail.focusRestored === true, `activeElement=${JSON.stringify(closeDetail.activeElementClass)}`)

  eq('roster search narrows to charlie', roster.queryRows, 1)
  check('roster search result shows charlie', String(roster.queryText ?? '').includes('charlie'), `text=${JSON.stringify(roster.queryText)}`)
  eq('clearing roster search restores 10 rows', roster.clearedRows, 10)
  eq('roster waiting filter shows 2 rows', roster.waitingRows, 2)
  check('waiting filter rows all carry wait tone', roster.waitingTonesOk === true)
  eq('roster working filter shows 8 rows', roster.workingRows, 8)
  check('working filter rows all carry run tone', roster.workingTonesOk === true)
  eq('roster all filter restores 10 rows', roster.allRows, 10)
  check('roster filter counts match the scenario', roster.filterCounts?.all === '10' && roster.filterCounts?.waiting === '2' && roster.filterCounts?.working === '8', `counts=${JSON.stringify(roster.filterCounts)}`)
  check('global shortcut command resolves and focuses roster search', roster.shortcutResolveStatus === 'handled' && roster.shortcutFocusOk === true, `resolve=${JSON.stringify(roster.shortcutResolveStatus)} focused=${JSON.stringify(roster.shortcutFocusOk)}`)
  check('slash key focuses roster search', roster.slashFocusOk === true)

  check('help trigger opens the shortcut help panel', helpOpen.triggerPresent === true && helpOpen.panelOpen === true && helpOpen.panelId === 'wp-shortcut-help', `open=${JSON.stringify(helpOpen.panelOpen)} id=${JSON.stringify(helpOpen.panelId)}`)
  check('help panel lists shortcut rows', helpOpen.rows >= 6, `rows=${JSON.stringify(helpOpen.rows)}`)
  check('help panel shows the registered global shortcut row', helpOpen.globalRow === true)
  check('help panel takes focus and marks the trigger expanded', helpOpen.focusInPanel === true && helpOpen.ariaExpanded === 'true', `focusInPanel=${JSON.stringify(helpOpen.focusInPanel)} expanded=${JSON.stringify(helpOpen.ariaExpanded)}`)
  check('Escape closes help and restores focus to the trigger', helpClose.closed === true && helpClose.focusRestored === true, `closed=${JSON.stringify(helpClose.closed)} focus=${JSON.stringify(helpClose.focusRestored)}`)
  check('? opens help and Escape closes it with focus restored', helpClose.questionOpened === true && helpClose.questionClosed === true && helpClose.questionFocusRestored === true, `opened=${JSON.stringify(helpClose.questionOpened)} closed=${JSON.stringify(helpClose.questionClosed)} focus=${JSON.stringify(helpClose.questionFocusRestored)}`)

  check('finish observes the cheer phase', Array.isArray(finish.observedPhases) && finish.observedPhases.includes('cheer'), `phases=${JSON.stringify(finish.observedPhases)}`)
  check('finish observes the leave phase', Array.isArray(finish.observedPhases) && finish.observedPhases.includes('leave'), `phases=${JSON.stringify(finish.observedPhases)}`)
  check('standby actor promotes into the freed seat', finishStable.placements?.foxtrot === 'seat', `placements=${JSON.stringify(finishStable.placements)}`)
  check('overflow actor backfills standby', finishStable.placements?.india === 'standby', `placements=${JSON.stringify(finishStable.placements)}`)
  check('finished actor is gone after leaving', finishStable.placements?.alpha === undefined || finishStable.placements?.alpha === null, `placements=${JSON.stringify(finishStable.placements)}`)
  check('roster drops the finished row and keeps 9 rows', finishStable.rosterRows === 9 && Array.isArray(finishStable.rosterIds) && !finishStable.rosterIds.includes('child-1'), `rows=${JSON.stringify(finishStable.rosterRows)} ids=${JSON.stringify(finishStable.rosterIds)}`)
  check('finish settles with 9 present actors and 6 desks', finishStable.actors === 9 && finishStable.desks === 6 && finishStable.allPresent === true, `actors=${finishStable.actors} desks=${finishStable.desks} allPresent=${finishStable.allPresent}`)
  eq('DutyBar after finish waiting count', finishStable.duty?.waiting, 2)
  eq('DutyBar after finish working count', finishStable.duty?.working, 7)
  eq('DutyBar after finish recent count', finishStable.duty?.recent, 1)
  check('completion notice is visible after finish', finishStable.noticeVisible === true)
  eq('waiting reminder remains for waiting agents after finish', finishStable.waitingNotice, true)

  eq('reduced-motion media emulation is active', reduced.mediaMatches, true)
  eq('reduced motion disables the painted pose animation', reduced.artStill, true)
  eq('no actor is left in a transient motion phase before reduced finish', reduced.beforeNonPresent, 0)
  check('reduced motion finish skips cheer/leave phases', Array.isArray(reduced.charliePhases) && reduced.charliePhases.every(phase => phase !== 'cheer' && phase !== 'leave'), `phases=${JSON.stringify(reduced.charliePhases)}`)
  check('reduced motion still applies promotion and removal', reducedStable.placements?.charlie === undefined || reducedStable.placements?.charlie === null, `placements=${JSON.stringify(reducedStable.placements)}`)
  check('reduced motion promotes a standby actor into the freed seat', ['golf', 'hotel', 'india'].some(name => reducedStable.placements?.[name] === 'seat'), `placements=${JSON.stringify(reducedStable.placements)}`)
  check('reduced motion keeps the remaining standby actors on stage', ['golf', 'hotel', 'india'].filter(name => reducedStable.placements?.[name] === 'standby').length === 2, `placements=${JSON.stringify(reducedStable.placements)}`)
  check('reduced finish settles with 8 present actors and 8 roster rows', reducedStable.actors === 8 && reducedStable.allPresent === true && reducedStable.rosterRows === 8 && reducedStable.desks === 6, `actors=${reducedStable.actors} rows=${reducedStable.rosterRows} desks=${reducedStable.desks} allPresent=${reducedStable.allPresent}`)
  eq('DutyBar under reduced finish waiting count', reducedStable.duty?.waiting, 2)
  eq('DutyBar under reduced finish working count', reducedStable.duty?.working, 6)
  eq('DutyBar under reduced finish recent count', reducedStable.duty?.recent, 2)
  check('reduced finish shows a completion notice', reducedStable.noticeVisible === true)

  eq('backfill clears the queue count', finishStable.queueCleared, true)
  const errors = Array.isArray(observed.errors) ? observed.errors : []
  check('no console errors or uncaught exceptions', errors.length === 0, errors.slice(0, 3).join(' | '))

  return {
    ok: checks.every(entry => entry.ok),
    checks,
    metrics: {
      reactVersion: initial.reactVersion ?? null,
      initialActors: initial.actors ?? null,
      initialDesks: initial.desks ?? null,
      initialRosterRows: initial.rosterRows ?? null,
      finishActors: finishStable.actors ?? null,
      finishRosterRows: finishStable.rosterRows ?? null,
      reducedActors: reducedStable.actors ?? null,
      reducedRosterRows: reducedStable.rosterRows ?? null,
      errorCount: errors.length,
      decodedArtwork: art.decoded ?? null,
      actorSamples: art.sampleCount ?? null,
      actorClicks: art.actorClicks ?? null,
      labelClicks: art.labelClicks ?? null,
      nameplateClicks: art.nameplateClicks ?? null,
      touchClicks: art.touchClicks ?? null,
      badgeClicks: art.badgeClicks ?? null,
      previewWidths: layout.widths ?? null,
      roomSizes: layout.roomSizes,
    },
  }
}

/**
 * Installed in the page via Page.addScriptToEvaluateOnNewDocument. Must stay
 * self-contained: it is serialized with Function.prototype.toString().
 */
function installPageHarness() {
  'use strict'
  const TIMEOUT = Number(window.__WP_SMOKE_TIMEOUT__) > 0 ? Number(window.__WP_SMOKE_TIMEOUT__) : 8000
  const noop = () => {}
  const ROOT_ID = 'root'
  const WORKSPACE_ID = 'workspace-smoke'
  const CHILD_NAMES = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india']
  const CHILD_IDS = CHILD_NAMES.map((_, index) => 'child-' + (index + 1))
  const TOOLS = ['read', 'read', 'write', 'net', 'work', 'read', 'terminal', 'read', 'write']
  const WAIT_KINDS = { 'child-2': { kind: 'approval' }, 'child-6': { kind: 'question' } }
  const BASE_TIME = Date.now() - 60000
  const sleep = ms => new Promise(resolveWait => setTimeout(resolveWait, ms))

  function source(initial) {
    let state = initial
    const listeners = new Set()
    return {
      getSnapshot: () => state,
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
      emit(next) { state = next; for (const listener of [...listeners]) listener() },
    }
  }

  function qsa(selector, scope) { return Array.from((scope ?? document).querySelectorAll(selector)) }
  function q(selector, scope) { return (scope ?? document).querySelector(selector) }
  function txt(element) { return (element?.textContent ?? '').trim() }
  function unique(list) { return [...new Set(list)] }
  const tabState = source({ tab: { id: 'smoke-tab', visible: true } })

  let React = null
  let ReactDOM = null
  let plugin = null
  let t = key => key
  let sessions = null
  let status = null
  let workspacesList = null
  let uiWorkspace = null
  let sidebarRight = null
  let fullscreenCalls = 0
  let root = null
  let reactRoot = null
  const locales = new Map()
  const slots = new Map()
  const tabs = []
  const shortcutCommands = []
  const disposers = []
  const uiWorkspaceCalls = []
  const baseViews = new Map()
  let refreshCount = 0
  let catalog = []

  function makeView(id, index, tool) {
    return {
      active: true,
      turnId: index + 1,
      since: BASE_TIME - (index + 1) * 2500,
      tool,
      parallel: 1,
      ended: null,
      endedAt: null,
      callCount: 1,
      failedCount: 0,
      hostTurn: index + 1,
      step: 1,
      stepCount: 2,
      stepSince: BASE_TIME - (index + 1) * 1000,
    }
  }

  function buildInitialData() {
    const rootView = makeView(ROOT_ID, 0, 'terminal')
    baseViews.set(ROOT_ID, rootView)
    catalog = CHILD_IDS.map((id, index) => ({ id, mode: 'one-shot', name: CHILD_NAMES[index], createdAt: BASE_TIME + index + 1 }))
    const byId = {
      [ROOT_ID]: {
        id: ROOT_ID, origin: 'user', displayTitle: 'Smoke workspace session', blank: false,
        updatedAt: BASE_TIME, running: true, projectionValues: { workPets: rootView },
      },
    }
    const projectionsBySession = {
      [ROOT_ID]: { state: 'ready', values: { workPets: rootView, subagentCatalog: catalog, todos: [] } },
    }
    const statusMap = new Map([[ROOT_ID, { running: true, pendingInteraction: null }]])
    for (let index = 0; index < CHILD_IDS.length; index++) {
      const id = CHILD_IDS[index]
      const name = CHILD_NAMES[index]
      const view = makeView(id, index + 1, TOOLS[index])
      baseViews.set(id, view)
      byId[id] = {
        id, origin: 'subagent', parentId: ROOT_ID, mode: 'one-shot', name, label: name,
        createdAt: BASE_TIME + index + 2, running: true, projectionValues: { workPets: view },
      }
      projectionsBySession[id] = {
        state: 'ready',
        values: { workPets: view, todos: index === 0 ? [{ status: 'completed' }, { status: 'in_progress' }] : [] },
      }
      statusMap.set(id, { running: true, pendingInteraction: WAIT_KINDS[id] ?? null })
    }
    return { byId, projectionsBySession, statusMap }
  }

  function setup() {
    React = window.__wpHarness.requireChunk('client.react.js')
    ReactDOM = window.__wpHarness.requireChunk('client.react-dom-client.js')
    const entry = window.__wpHarness.getEntry()
    if (!entry) throw new Error('client.js did not register with window.__ModuleLoader__.load')
    plugin = entry.factory(name => {
      if (name === 'react') return React
      throw new Error('unexpected host require: ' + name)
    })
    const initial = buildInitialData()
    const initialList = { byId: initial.byId, ids: Object.keys(initial.byId), projectionsBySession: initial.projectionsBySession }
    sessions = { list: source(initialList), refreshProjections() { refreshCount++; return Promise.resolve() } }
    status = source(initial.statusMap)
    workspacesList = source({
      items: [{ workspaceId: WORKSPACE_ID, title: 'Smoke Workspace', sessionIds: [ROOT_ID] }],
      archivedSessionIds: [], phase: 'ready',
    })
    uiWorkspace = {
      openWorkspace(id) { uiWorkspaceCalls.push({ type: 'openWorkspace', id }); return Promise.resolve() },
      openSession(id) { uiWorkspaceCalls.push({ type: 'openSession', id }) },
    }
    const openTabs = source([])
    const mounted = source(ROOT_ID)
    sidebarRight = {
      openTabs, mounted,
      registerCloseHandler() { return noop },
      openTab: noop, focus: noop, close: noop,
      isExpanded: () => true, toggleExpanded: noop,
      enterFullscreen() {
        fullscreenCalls++
        tabState.emit({ ...tabState.getSnapshot(), sidebar: { isFullscreen: true } })
      },
      isFullscreen: () => tabState.getSnapshot().sidebar?.isFullscreen === true,
    }
    const shortcuts = {
      register(command) {
        shortcutCommands.push(command)
        return () => {
          const at = shortcutCommands.indexOf(command)
          if (at >= 0) shortcutCommands.splice(at, 1)
        }
      },
    }
    const locale = {
      register(ns, dict) { locales.set(ns, dict); return noop },
      bind(ns) {
        return (key, params = {}) => {
          const dict = locales.get(ns) ?? {}
          const raw = typeof dict.zh?.[key] === 'string' ? dict.zh[key]
            : (typeof dict.en?.[key] === 'string' ? dict.en[key] : key)
          return raw.replace(/\{(\w+)\}/g, (_, name) => (params[name] === undefined || params[name] === null ? '' : String(params[name])))
        }
      },
    }
    const ctx = {
      sidebarRight,
      effect(fn) { const off = fn(); if (typeof off === 'function') disposers.push(off); return off },
      locale,
      shortcuts,
      sidebarRightTabs: { register(tab) { tabs.push(tab); return noop } },
      slots: {
        inject(name, fn) { return fn() },
        register(options, component) { slots.set(options.name, { options, component }); return () => slots.delete(options.name) },
      },
      sessions,
      workspaces: { list: workspacesList },
      uiWorkspace,
      uiSession: { sessionStatus: status },
    }
    plugin.apply(ctx)
    t = locale.bind('workPets')
    const slot = slots.get('sidebar.right.pane.tab')
    if (!slot || typeof slot.component !== 'function') throw new Error('OfficeTab slot was not registered')
    const injected = typeof slot.options.inject === 'function' ? slot.options.inject(ROOT_ID) : {}
    root = document.getElementById('root')
    if (!root) throw new Error('harness root element is missing')
    reactRoot = ReactDOM.createRoot(root)
    reactRoot.render(React.createElement(slot.component, {
      ...injected,
      t,
      useTabInfo: () => React.useSyncExternalStore(tabState.subscribe, tabState.getSnapshot, tabState.getSnapshot),
    }))
  }

  function actorNameOf(button) {
    const label = button.getAttribute('aria-label') ?? ''
    const names = ['主智能体', ...CHILD_NAMES]
    for (const name of names) {
      if (label === name || label.startsWith(name + ' —') || label.startsWith(name + ' - ')) return name
    }
    return (label.split(' — ')[0] || label).trim()
  }

  function actorInfo(button) {
    return {
      name: actorNameOf(button),
      ariaLabel: button.getAttribute('aria-label') ?? '',
      placement: button.getAttribute('data-wp-placement') ?? '',
      phase: button.getAttribute('data-phase') ?? '',
      action: button.getAttribute('data-action') ?? '',
      selected: button.getAttribute('data-selected') === 'true',
    }
  }

  function actorButtons() { return qsa('.wp-actor-button') }
  function stageDesks() { return qsa('.wp-desk-art, .wp-desk-svg') }
  function stageChairs() { return qsa('.wp-chair') }
  function actorArt() { return qsa('.wp-actor-art[data-motion]') }
  function actorMap() {
    const map = {}
    for (const button of actorButtons()) map[actorNameOf(button)] = actorInfo(button)
    return map
  }
  function findActor(name) { return actorButtons().find(button => actorNameOf(button) === name) ?? null }
  function rosterRows() { return qsa('.wp-roster-row') }
  function rosterIds() { return rosterRows().map(row => row.getAttribute('data-wp-roster-id') ?? '') }
  function dutyCounts() {
    const bar = q('.wp-duty-bar')
    const read = kind => {
      const value = txt(q('.wp-duty-stat[data-kind="' + kind + '"] .wp-duty-stat-value', bar ?? document))
      return value === '' ? NaN : Number(value)
    }
    return {
      present: Boolean(bar),
      state: bar?.getAttribute('data-state') ?? '',
      waiting: read('waiting'),
      working: read('working'),
      recent: read('recent'),
    }
  }
  function waitingNoticeElement() {
    return qsa('section').find(element => element.getAttribute('aria-label') === t('waitingAgents')) ?? null
  }
  function placementsOf(map) {
    const out = {}
    for (const [name, info] of Object.entries(map)) out[name] = info.placement
    return out
  }
  function phasesOf(map) {
    const out = {}
    for (const [name, info] of Object.entries(map)) out[name] = info.phase
    return out
  }
  function sceneSummary() {
    return {
      scene: qsa('.wp-office-scene').length,
      actors: actorButtons().map(button => button.getAttribute('data-phase') + ':' + button.getAttribute('data-wp-placement') + ':' + actorNameOf(button)),
      desks: stageDesks().length,
      chairs: stageChairs().length,
      duty: dutyCounts(),
      rosterRows: rosterRows().length,
    }
  }

  async function waitFor(predicate, label, timeout = 3000) {
    const deadline = Date.now() + timeout
    let lastError = null
    while (Date.now() < deadline) {
      try {
        const value = predicate()
        if (value) return value
      } catch (error) {
        lastError = error
      }
      await sleep(30)
    }
    let detail = ''
    try { detail = ' | state: ' + JSON.stringify(sceneSummary()) } catch { /* ignore */ }
    throw new Error('timed out waiting for ' + label + (lastError ? ' (' + lastError.message + ')' : '') + detail)
  }

  function noticeVisibleFor(name) {
    return qsa('[role="status"]').some(element => txt(element).includes(name) && txt(element).includes(t('endedDone')))
  }

  function finishAgent(id) {
    const list = sessions.list.getSnapshot()
    const previousView = list.projectionsBySession[id]?.values?.workPets ?? baseViews.get(id)
    if (!previousView) throw new Error('cannot finish unknown agent: ' + id)
    const endedView = { ...previousView, active: false, ended: 'done', endedAt: Date.now(), parallel: 0 }
    baseViews.set(id, endedView)
    const nextStatus = new Map(status.getSnapshot())
    nextStatus.set(id, { running: false, pendingInteraction: null })
    status.emit(nextStatus)
    const nextBy = {
      ...list.byId,
      [id]: {
        ...list.byId[id], running: false,
        projectionValues: { ...(list.byId[id].projectionValues ?? {}), workPets: endedView },
      },
    }
    const nextProjections = {
      ...list.projectionsBySession,
      [id]: {
        ...list.projectionsBySession[id], state: 'ready',
        values: { ...(list.projectionsBySession[id].values ?? {}), workPets: endedView },
      },
    }
    sessions.list.emit({ ...list, byId: nextBy, projectionsBySession: nextProjections })
  }

  async function init() {
    setup()
    await waitFor(
      () => qsa('.wp-office-scene').length === 1 && actorButtons().length === 9 && rosterRows().length === 10,
      'initial office render with 9 actors and 10 roster rows',
      TIMEOUT,
    )
    await waitFor(
      () => qsa('.wp-stage-frame > .wp-stage-art').length === 1 && stageDesks().length === 6,
      'backdrop and six desks to render',
      TIMEOUT,
    )
    await waitFor(
      () => Boolean(q('.wp-duty-bar')) && actorButtons().every(button => button.getAttribute('data-phase') === 'present'),
      'initial actors to be present with duty bar visible',
      TIMEOUT,
    )
    await sleep(80)
    const map = actorMap()
    const command = shortcutCommands[0] ?? null
    const duty = dutyCounts()
    return {
      reactVersion: React.version,
      reactDomVersion: ReactDOM.version,
      pluginInject: plugin.inject,
      slots: [...slots.keys()],
      tabs: tabs.map(tab => tab.id),
      shortcutCount: shortcutCommands.length,
      shortcutCommandId: command?.id ?? null,
      shortcutLabel: typeof command?.label === 'function' ? command.label() : null,
      reducedAtStart: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      startButton: Boolean(q('.wp-start-button')),
      workspaceTitleVisible: root.innerText.includes('Smoke Workspace'),
      scene: qsa('.wp-office-scene').length,
      backdrop: qsa('.wp-stage-frame > .wp-stage-art').length,
      actors: actorButtons().length,
      desks: stageDesks().length,
      chairs: stageChairs().length,
      screens: qsa('.wp-screen').length,
      screensLit: qsa('.wp-screen').filter(element => element.getAttribute('data-action') !== 'idle').length,
      duty,
      rosterRows: rosterRows().length,
      rosterIds: rosterIds(),
      overflowRow: rosterIds().includes('child-9'),
      actorNames: Object.keys(map),
      actorPlacements: placementsOf(map),
      waitingNotice: Boolean(waitingNoticeElement()),
      waitingNoticeText: (waitingNoticeElement()?.innerText ?? '').slice(0, 200),
      stageHostHeight: q('.wp-stage-host')?.style.height ?? '',
      styles: qsa('style').length,
      refreshCount,
    }
  }

  async function fitPane(width) {
    root.style.width = width + 'px'
    await waitFor(() => {
      const stage = q('.wp-stage-host')
      const bounds = stage.getBoundingClientRect()
      return bounds.width > 0 && bounds.width <= width && Math.abs(bounds.height - bounds.width * 700 / 940) <= 1
        && Math.abs(Number(stage.dataset.scale) * 940 - bounds.width) <= 1
    }, 'art to fit a pane of ' + width + 'px', TIMEOUT)
  }

  async function theme(mode, width) {
    document.documentElement.dataset.fixtureTheme = mode
    await fitPane(width)
    q('.wp-office-scene').scrollTop = 0
  }

  async function officeLayout(wideWidth) {
    const waitForLayout = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const pane = q('.wp-office-scene')
    const roomSizes = []
    for (const width of [360, 768, 923, 924, 960, 1000, 1080, 1248, 1255, 1256, 1257, 1264, wideWidth, 1296]) {
      await fitPane(width)
      const canvas = q('.wp-stage-host').getBoundingClientRect()
      roomSizes.push([width, Math.round(canvas.width)])
      if (pane.scrollWidth > pane.clientWidth + 1) throw new Error('Horizontal overflow at ' + width + 'px')
    }
    await theme('dark', 360)
    const compactActivity = q('.wp-activity-title').getBoundingClientRect().bottom < pane.getBoundingClientRect().bottom
    const compactZones = ['茶室', '运动区', '休息区', '候场区'].every(name => pane.innerText.includes(name))
    const queueShown = /1 位候补/.test(q('.wp-office-heading').innerText)
    const focusActor = findActor('hotel')
    const tooltip = () => q('[role="tooltip"]', focusActor.closest('.wp-world-item'))
    focusActor.focus({ preventScroll: true })
    focusActor.click()
    await openDetail('hotel')
    await closeDetail('hotel')
    // 关闭详情时焦点恢复会把面板滚回角色，滚动会撤回提示框；重新聚焦一次再检查。
    focusActor.blur()
    focusActor.focus({ preventScroll: true })
    await waitFor(() => tooltip()?.style.visibility === 'visible', 'keyboard tooltip')
    await theme('dark', wideWidth)
    await waitForLayout()
    const bubble = tooltip()?.getBoundingClientRect()
    const bounds = focusActor.getBoundingClientRect()
    const tooltipFollows = !bubble || (Math.abs(bubble.left + bubble.width / 2 - bounds.left - bounds.width / 2) < 2
      && Math.abs(bubble.bottom + 8 - bounds.top) < 2)
    await theme('dark', 360)
    const firstActor = findActor('主智能体')
    firstActor.focus({ preventScroll: true })
    await waitFor(() => q('[role="tooltip"]', firstActor.closest('.wp-world-item'))?.style.visibility === 'visible', 'tooltip before scroll')
    pane.scrollTop = pane.scrollHeight
    await waitForLayout()
    const tooltipWithdraws = firstActor.getBoundingClientRect().bottom <= pane.getBoundingClientRect().top
      && !q('[role="tooltip"]', firstActor.closest('.wp-world-item'))
    firstActor.blur()
    pane.scrollTop = 0
    const widths = [360, 768, wideWidth]
    const widthsOkay = []
    const configurations = []
    const deskNameplates = []
    const screenCards = []
    for (const width of widths) {
      await fitPane(width)
      const scene = q('.wp-office-scene')
      const room = q('.wp-stage-host').getBoundingClientRect()
      const console = q('.wp-duty-column').getBoundingClientRect()
      configurations.push({
        stacked: room.bottom < console.top,
        sideBySide: room.right < console.left && Math.abs(room.top - console.top) < 1,
      })
      widthsOkay.push(scene.scrollWidth <= scene.clientWidth + 1)
      deskNameplates.push(qsa('.wp-actor-label[data-nameplate-hit="desk"]').length)
      screenCards.push(qsa('.wp-screen-card').length)
    }
    const zoneSigns = qsa('.wp-room-sign').filter(el => el.getBoundingClientRect().width > 0)
      .map(el => el.dataset.zone).join(',')
    const startingTab = tabState.getSnapshot()
    let fullscreen = false
    try {
      const expand = q('.wp-office-expand')
      if (!expand) throw new Error('Missing office fullscreen button')
      expand.click()
      await waitFor(() => !q('.wp-office-expand'), 'office fullscreen mode')
      const full = sidebarRight.isFullscreen() && fullscreenCalls === 1
      tabState.emit({ ...startingTab, panel: { isFloating: true } })
      await waitFor(() => !sidebarRight.isFullscreen(), 'fullscreen state to clear')
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      fullscreen = full && !q('.wp-office-expand')
    } finally {
      tabState.emit(startingTab)
    }
    const scene = q('.wp-office-scene')
    const duty = q('.wp-office-console-head')
    const colors = []
    for (const mode of ['dark', 'light']) {
      await theme(mode, wideWidth)
      colors.push([getComputedStyle(scene).backgroundColor, getComputedStyle(duty).color])
    }
    const themeContrast = colors[0][0] !== colors[1][0] && colors[0][1] !== colors[1][1]
      && colors.every(([bg, text]) => bg !== text && bg !== 'rgba(0, 0, 0, 0)')
    const nameplates = qsa('.wp-actor-nameplate')
    const twoLine = qsa('.wp-actor-nameplate[data-two-line="true"]').length
    const standbyPlates = actorButtons().filter(button => button.dataset.wpPlacement === 'standby')
      .map(button => txt(q('.wp-actor-nameplate .wp-actor-label-text', button.closest('.wp-world-item')))).sort().join(',')
    const nameplatesAligned = nameplates.length === 9 && nameplates.every(plate => {
      const hit = q('.wp-actor-label[data-nameplate-hit]', plate.parentElement)
      if (!hit) return false
      const painted = plate.getBoundingClientRect()
      const target = hit.getBoundingClientRect()
      return ['left', 'top', 'width', 'height'].every(key => Math.abs(painted[key] - target[key]) < 1)
        && [0.15, 0.5, 0.85].every(portion =>
          document.elementFromPoint(painted.left + painted.width * portion, painted.top + painted.height / 2) === hit)
    })
    const list = q('.wp-roster-list')
    const headingBounds = q('.wp-activity-title').getBoundingClientRect()
    const activityInView = list.scrollHeight > list.clientHeight
      && headingBounds.bottom < Math.min(scene.getBoundingClientRect().bottom, window.innerHeight)
    const rows = rosterRows()
    rows[0].focus({ preventScroll: true })
    rows[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }))
    await waitFor(() => list.scrollTop > 0, 'roster End navigation to scroll the list')
    const endBounds = rows.at(-1).getBoundingClientRect()
    const rosterEndReachable = document.activeElement === rows.at(-1)
      && endBounds.bottom <= list.getBoundingClientRect().bottom + 1
    document.activeElement.blur()
    list.scrollTop = 0
    scene.scrollTop = 0
    return {
      stacked: configurations.slice(0, 2).every(layout => layout.stacked),
      sideBySide: configurations[2].sideBySide, zoneSigns, fullscreen,
      noOverflow: widthsOkay.every(Boolean), themeContrast, widths,
      deskNameplates: deskNameplates.join(','), nameplatesAligned, twoLine, screenCards: screenCards.join(','),
      activityInView, rosterEndReachable,
      compactActivity, compactZones, queueShown, standbyPlates, roomSizes, tooltipFollows, tooltipWithdraws,
    }
  }

  async function artwork(assets, display, paneWidths, poseTimes, points) {
    const decode = async (src, width, height, path) => {
      const image = new Image()
      image.src = src
      await image.decode()
      if (image.naturalWidth !== width || image.naturalHeight !== height) {
        throw new Error(path + ' has dimensions ' + image.naturalWidth + '×' + image.naturalHeight)
      }
      return true
    }
    const decoded = await Promise.all(Object.entries(assets).map(([path, src]) => {
      const stage = path.startsWith('stage/')
      return decode(src, stage ? 940 : 86, stage ? 700 : 110, path)
    }))
    const [icon, preview] = await Promise.all([
      decode(display.icon, 36, 36, 'icon.svg'),
      decode(display.preview, 640, 300, 'docs/preview.svg'),
    ])
    const layers = qsa('.wp-stage-frame > .wp-stage-art, .wp-desk-art, .wp-stage-foreground')
    await Promise.all(layers.map(image => image.decode()))
    await Promise.all(actorArt().map(image => image.decode()))
    const stage = q('.wp-stage-host')
    const near = (a, b) => Math.abs(a - b) <= 1
    const layersAligned = layers.length === 8 && layers.every(image => {
      const bounds = image.getBoundingClientRect()
      const canvas = stage.getBoundingClientRect()
      return near(bounds.x, canvas.x) && near(bounds.y, canvas.y)
        && near(bounds.width, canvas.width) && near(bounds.height, canvas.height)
    })
    const z = node => Number(getComputedStyle(node).zIndex)
    const mainDesk = q('.wp-desk-art[data-wp-desk="main"]')
    const canvasRect = stage.getBoundingClientRect()
    const chairs = stageChairs()
    const chairsAnchored = chairs.length === 6 && chairs.every(chair => {
      const box = chair.getBoundingClientRect()
      const image = q('.wp-chair-art', chair)?.getBoundingClientRect()
      return Boolean(image) && box.width > 0 && box.height > 0
        && near(image.left, box.left) && near(image.top, box.top)
        && box.left >= canvasRect.left - 1 && box.top >= canvasRect.top - 1
        && box.right <= canvasRect.right + 1 && box.bottom <= canvasRect.bottom + 1
    })
    const mainChair = q('.wp-chair[data-wp-chair="main"]')
    const depthOrder = Boolean(mainChair) && z(mainDesk) < z(findActor('主智能体'))
      && z(findActor('主智能体')) < z(mainChair) && z(findActor('主智能体')) < z(findActor('foxtrot'))
      && stageDesks().every(desk => z(desk) < z(q('.wp-stage-foreground')))
    const widths = []
    const pointerBlocked = []
    const labelsWrong = []
    let sampleCount = 0
    try {
      for (const width of paneWidths) {
        await fitPane(width)
        widths.push(root.scrollWidth <= root.clientWidth + 1)
        const animations = actorArt().flatMap(image => image.getAnimations())
        if (animations.length !== 9) throw new Error('Missing animated actors at ' + width + 'px')
        for (const time of poseTimes) {
          for (const animation of animations) animation.currentTime = animation.effect.getTiming().duration * time
          for (const button of actorButtons()) {
            const sprite = q('.wp-actor-art', button).getBoundingClientRect()
            for (const [x, y] of points) {
              const hit = document.elementFromPoint(sprite.x + sprite.width * x, sprite.y + sprite.height * y)
              sampleCount++
              if (hit?.closest('.wp-actor-button') !== button) {
                pointerBlocked.push({ width, time, actor: actorNameOf(button), x, y })
              }
            }
          }
        }
        for (const name of ['bravo', 'foxtrot']) {
          const actor = findActor(name)
          const label = q('.wp-actor-label', actor)?.getBoundingClientRect()
          const reaches = label && [0.18, 0.5, 0.82].every(x =>
            document.elementFromPoint(label.x + label.width * x, label.y + label.height * 0.5)?.closest('.wp-actor-button') === actor,
          )
          if (!reaches) labelsWrong.push(width + 'px ' + name)
        }
      }
    } finally {
      await fitPane(1000)
    }
    const actors = actorArt().length
    const playing = state => actorArt().length > 0 && actorArt().every(image => {
      const style = getComputedStyle(image)
      return style.animationName !== 'none' && style.animationPlayState === state
    })
    let paused = false
    try {
      tabState.emit({ tab: { id: 'smoke-tab', visible: false } })
      await waitFor(() => playing('paused'), 'painted poses to pause', TIMEOUT)
      paused = true
    } finally {
      tabState.emit({ tab: { id: 'smoke-tab', visible: true } })
    }
    await waitFor(() => playing('running'), 'painted poses to resume', TIMEOUT)
    return {
      decoded: decoded.length, icon, preview, actors, layersAligned, chairsAnchored, responsive: widths.every(Boolean),
      sampleCount, pointerBlocked, labelsWrong, depthOrder, paused, resumed: true,
    }
  }

  function detailPoint(name = 'alpha', part = 'body') {
    const button = findActor(name)
    const target = button && q(part === 'label' ? '.wp-actor-label' : '.wp-actor-art', button)
    if (!target) throw new Error('Missing click target on ' + name + ' (' + part + ')')
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    const bounds = target.getBoundingClientRect()
    if (part === 'badge') return { x: bounds.x + bounds.width * 73 / 86, y: bounds.y + bounds.height * 16 / 110 }
    const heightFraction = part === 'label' ? 0.5 : part === 'foot' ? 0.88 : 0.43
    return { x: bounds.x + bounds.width * 0.5, y: bounds.y + bounds.height * heightFraction }
  }

  async function openDetail(name = 'alpha') {
    await waitFor(() => Boolean(q('.wp-detail-card')), 'detail card after clicking ' + name, 2500)
    await waitFor(() => {
      const card = q('.wp-detail-card')
      return Boolean(card && (document.activeElement === card || card.contains(document.activeElement)))
    }, 'detail card to take focus', 1500)
    const card = q('.wp-detail-card')
    const active = document.activeElement
    return {
      opened: Boolean(card),
      activityInView: q('.wp-activity-title').getBoundingClientRect().bottom < window.innerHeight
        && q('.wp-activity-title').getBoundingClientRect().top >= 0,
      id: card?.id ?? '',
      role: card?.getAttribute('role') ?? '',
      name: txt(document.getElementById(card?.getAttribute('aria-labelledby') ?? '')),
      cardText: (card?.innerText ?? '').slice(0, 300),
      triggerAriaLabel: findActor(name)?.getAttribute('aria-label') ?? '',
      activeElementIsCard: Boolean(card && (active === card || card.contains(active))),
      activeElementClass: typeof active?.className === 'string' ? active.className : '',
    }
  }

  async function closeDetail(name = 'alpha') {
    const trigger = findActor(name)
    const active = document.activeElement ?? q('.wp-detail-card') ?? document.body
    active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
    await waitFor(() => !q('.wp-detail-card'), 'detail card to close on Escape', 2500)
    await waitFor(() => document.activeElement === trigger, 'focus to return to ' + name, 1500)
    const current = document.activeElement
    return {
      closed: !q('.wp-detail-card'),
      focusRestored: Boolean(trigger && current === trigger),
      activeElementClass: typeof current?.className === 'string' ? current.className : '',
      activeElementAriaLabel: current?.getAttribute?.('aria-label') ?? '',
    }
  }

  function setInputValue(input, value) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    if (setter) setter.call(input, value)
    else input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  async function roster() {
    const input = q('.wp-roster-input')
    if (!input) throw new Error('roster search input was not found')
    const initialRows = rosterRows().length
    setInputValue(input, 'charlie')
    await waitFor(() => rosterRows().length === 1, 'roster search to narrow to charlie', 2500)
    const queryRows = rosterRows().map(row => ({ id: row.getAttribute('data-wp-roster-id') ?? '', text: txt(row) }))
    const clear = q('.wp-roster-clear')
    if (clear) clear.click()
    else setInputValue(input, '')
    await waitFor(() => rosterRows().length === initialRows, 'roster search clear to restore all rows', 2500)
    const clearedRows = rosterRows().length

    const clickFilter = value => {
      const button = q('.wp-roster-filter[data-wp-roster-filter="' + value + '"]')
      if (!button) throw new Error('roster filter button not found: ' + value)
      button.click()
    }
    clickFilter('waiting')
    await waitFor(() => rosterRows().length === 2, 'roster waiting filter to show two rows', 2500)
    const waitingRows = rosterRows().length
    const waitingTonesOk = rosterRows().every(row => row.getAttribute('data-tone') === 'wait')
    clickFilter('working')
    await waitFor(() => rosterRows().length === 8, 'roster working filter to show eight rows', 2500)
    const workingRows = rosterRows().length
    const workingTonesOk = rosterRows().every(row => row.getAttribute('data-tone') === 'run')
    clickFilter('all')
    await waitFor(() => rosterRows().length === initialRows, 'roster all filter to restore all rows', 2500)
    const allRows = rosterRows().length
    const filterCounts = {}
    for (const value of ['all', 'waiting', 'working']) {
      const button = q('.wp-roster-filter[data-wp-roster-filter="' + value + '"]')
      filterCounts[value] = txt(button?.querySelector('.wp-roster-filter-count'))
    }

    let shortcutResolveStatus = null
    let shortcutFocusOk = false
    const command = shortcutCommands[0]
    if (command && typeof command.resolve === 'function') {
      const resolution = command.resolve({ modal: null })
      shortcutResolveStatus = resolution?.status ?? null
      if (resolution?.status === 'handled' && typeof resolution.run === 'function') {
        resolution.run()
        await sleep(80)
        shortcutFocusOk = document.activeElement === q('.wp-roster-input')
      }
    }

    let slashFocusOk = false
    const title = q('.wp-roster-title')
    const search = q('.wp-roster-input')
    if (title && search) {
      search.blur()
      title.focus()
      title.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Slash', bubbles: true, cancelable: true }))
      await sleep(80)
      slashFocusOk = document.activeElement === search
      search.blur()
    }
    return {
      initialRows,
      queryRows: queryRows.length,
      queryText: queryRows[0]?.text ?? '',
      clearedRows,
      waitingRows,
      waitingTonesOk,
      workingRows,
      workingTonesOk,
      allRows,
      filterCounts,
      shortcutResolveStatus,
      shortcutFocusOk,
      slashFocusOk,
    }
  }

  async function openHelp() {
    const trigger = q('.wp-shortcut-trigger')
    if (!trigger) throw new Error('shortcut help trigger button was not found')
    trigger.click()
    await waitFor(() => Boolean(q('#wp-shortcut-help')), 'shortcut help panel to open', 2500)
    await waitFor(() => {
      const panel = q('#wp-shortcut-help')
      return Boolean(panel && (document.activeElement === panel || panel.contains(document.activeElement)))
    }, 'shortcut help panel to take focus', 1500)
    await sleep(60)
    const panel = q('#wp-shortcut-help')
    return {
      triggerPresent: Boolean(q('.wp-shortcut-trigger')),
      panelOpen: Boolean(panel),
      panelId: panel?.id ?? '',
      rows: qsa('#wp-shortcut-help [data-wp-shortcut-row]').length,
      globalRow: Boolean(q('#wp-shortcut-help [data-wp-shortcut-row="global"]')),
      note: Boolean(q('#wp-shortcut-help .wp-shortcut-note')),
      focusInPanel: Boolean(panel && (document.activeElement === panel || panel.contains(document.activeElement))),
      ariaExpanded: q('.wp-shortcut-trigger')?.getAttribute('aria-expanded') ?? '',
      title: txt(q('#wp-shortcut-help .wp-shortcut-help-title')),
    }
  }

  async function closeHelp() {
    const trigger = q('.wp-shortcut-trigger')
    const active = document.activeElement ?? q('#wp-shortcut-help') ?? document.body
    active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
    await waitFor(() => !q('#wp-shortcut-help'), 'help panel to close on Escape', 2500)
    await sleep(80)
    const focusRestored = Boolean(trigger && document.activeElement === trigger)

    let questionOpened = false
    if (trigger) {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true, cancelable: true }))
      try {
        await waitFor(() => Boolean(q('#wp-shortcut-help')), 'help panel to open with the ? key', 1500)
        questionOpened = true
      } catch {
        questionOpened = false
      }
    }
    let questionClosed = !q('#wp-shortcut-help')
    let questionFocusRestored = false
    if (questionOpened) {
      await sleep(60)
      const panel = q('#wp-shortcut-help')
      const current = document.activeElement ?? panel ?? document.body
      current.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
      await waitFor(() => !q('#wp-shortcut-help'), 'help panel (?) to close on Escape', 2500)
      await sleep(80)
      questionClosed = !q('#wp-shortcut-help')
      questionFocusRestored = Boolean(trigger && document.activeElement === trigger)
    }
    return { closed: !q('#wp-shortcut-help'), focusRestored, questionOpened, questionClosed, questionFocusRestored }
  }

  async function finish() {
    const before = actorMap()
    if (!before.alpha || before.alpha.placement !== 'seat') throw new Error('expected alpha seated before finish; got ' + JSON.stringify(before.alpha ?? null))
    if (before.foxtrot?.placement !== 'standby' || before.india) throw new Error('expected foxtrot on standby and india in overflow before finish')
    const observedPhases = []
    const foxtrotPhases = []
    const startedAt = Date.now()
    let stable = null
    finishAgent('child-1')
    await waitFor(() => {
      const map = actorMap()
      const alpha = map.alpha
      if (alpha?.phase) observedPhases.push(alpha.phase)
      const foxtrot = map.foxtrot
      if (foxtrot?.phase) foxtrotPhases.push(foxtrot.phase)
      const buttons = actorButtons()
      const allPresent = buttons.length === 9 && buttons.every(button => button.getAttribute('data-phase') === 'present')
      const notice = noticeVisibleFor('alpha')
      const ok = !alpha
        && foxtrot?.placement === 'seat'
        && map.india?.placement === 'standby'
        && allPresent
        && rosterRows().length === 9
        && !rosterIds().includes('child-1')
        && notice
      if (ok) {
        stable = {
          actors: buttons.length,
          desks: stageDesks().length,
          rosterRows: rosterRows().length,
          rosterIds: rosterIds(),
          placements: placementsOf(map),
          phases: phasesOf(map),
          allPresent,
          duty: dutyCounts(),
          noticeVisible: notice,
          queueCleared: !q('.wp-room-queue'),
          waitingNotice: Boolean(waitingNoticeElement()),
        }
      }
      return ok
    }, 'finish → cheer/leave → promotion/standby backfill to settle', Math.max(TIMEOUT, 8000))
    return {
      before: {
        alpha: before.alpha?.placement ?? null,
        foxtrot: before.foxtrot?.placement ?? null,
        india: before.india?.placement ?? null,
      },
      observedPhases: unique(observedPhases),
      foxtrotPhases: unique(foxtrotPhases),
      stable,
      waitMs: Date.now() - startedAt,
    }
  }

  async function reduced() {
    await waitFor(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, 'prefers-reduced-motion media emulation', 2500)
    await waitFor(
      () => actorButtons().length > 0 && actorButtons().every(button => button.getAttribute('data-phase') === 'present'),
      'actors to settle to present under reduced motion',
      3000,
    )
    await sleep(80)
    const beforeNonPresent = actorButtons().filter(button => button.getAttribute('data-phase') !== 'present').length
    const charliePhases = []
    const startedAt = Date.now()
    let stable = null
    finishAgent('child-3')
    await sleep(20)
    await waitFor(() => {
      const map = actorMap()
      const charlie = map.charlie
      if (charlie?.phase) charliePhases.push(charlie.phase)
      const buttons = actorButtons()
      const allPresent = buttons.length === 8 && buttons.every(button => button.getAttribute('data-phase') === 'present')
      const notice = noticeVisibleFor('charlie')
      const ok = !charlie
        && allPresent
        && rosterRows().length === 8
        && !rosterIds().includes('child-3')
        && notice
      if (ok) {
        stable = {
          actors: buttons.length,
          desks: stageDesks().length,
          rosterRows: rosterRows().length,
          rosterIds: rosterIds(),
          placements: placementsOf(map),
          phases: phasesOf(map),
          allPresent,
          duty: dutyCounts(),
          noticeVisible: notice,
          waitingNotice: Boolean(waitingNoticeElement()),
        }
      }
      return ok
    }, 'reduced-motion finish to settle with immediate removal/promotion', Math.max(TIMEOUT, 5000))
    return {
      mediaMatches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      artStill: actorArt().length > 0 && actorArt().every(image => getComputedStyle(image).animationName === 'none'),
      beforeNonPresent,
      beforePhases: actorButtons().map(button => button.getAttribute('data-phase') ?? ''),
      charliePhases: unique(charliePhases),
      stable,
      waitMs: Date.now() - startedAt,
    }
  }

  async function touchRoster() {
    await waitFor(() => window.matchMedia('(pointer: coarse)').matches, 'coarse pointer emulation')
    const rows = rosterRows()
    return rows.length === 10 && rows.every(row => row.getBoundingClientRect().height >= 44)
  }

  function touchZones() {
    q('.wp-office-scene').scrollTop = 0
    return actorButtons().map(button => {
      const item = button.closest('.wp-world-item')
      const box = (q('.wp-touch-pad', item) ?? button).getBoundingClientRect()
      const corners = [[1, 1], [43, 1], [1, 43], [43, 43], [22, 22], [1, 22], [43, 22], [22, 43], [22, 1]]
      const missed = []
      for (const [x, y] of corners) {
        const hit = document.elementFromPoint(box.left + x, box.top + y)
        if (hit?.closest('.wp-world-item') !== item) missed.push([x, y, hit?.className])
      }
      const valid = box.width >= 44 && box.height >= 44 && missed.length === 0
      return { name: actorNameOf(button), valid, x: box.left + 4, y: box.top + 8, missed }
    })
  }

  window.__wpSmoke = { init, fitPane, artwork, officeLayout, theme, touchRoster, touchZones, detailPoint, openDetail, closeDetail, roster, openHelp, closeHelp, finish, reduced }
}

function makeShimSource(timeoutMs) {
  return `(() => {
  'use strict';
  window.__WP_SMOKE_TIMEOUT__ = ${Math.max(1000, Math.floor(timeoutMs))};
  window.__wpErrors = [];
  window.addEventListener('error', event => window.__wpErrors.push(String((event.error && event.error.stack) || event.message || 'window error')));
  window.addEventListener('unhandledrejection', event => window.__wpErrors.push('unhandledrejection: ' + String((event.reason && event.reason.stack) || event.reason)));
  const originalError = console.error.bind(console);
  console.error = (...args) => {
    try { window.__wpErrors.push('console.error: ' + args.map(arg => (typeof arg === 'string' ? arg : (arg && arg.stack) || String(arg))).join(' ')); } catch {}
    originalError(...args);
  };
  const chunks = new Map();
  let entry = null;
  window.__ModuleLoader__ = {
    load(mod) {
      if (!mod) return;
      if (mod.chunk) chunks.set(mod.chunk, mod);
      else entry = mod;
    },
  };
  const cache = new Map();
  function requireChunk(name) {
    const key = String(name).replace(/^\\.\\//, '');
    if (cache.has(key)) return cache.get(key);
    const mod = chunks.get(key);
    if (!mod) throw new Error('local-browser-regression: missing host chunk ' + name + '; loaded: ' + [...chunks.keys()].join(', '));
    const exports = mod.factory(dep => requireChunk(dep));
    cache.set(key, exports);
    return exports;
  }
  window.__wpHarness = { requireChunk, getEntry: () => entry };
})();`
}

class SkipError extends Error {}

function writeResult(result, options) {
  if (options.json) {
    process.stdout.write(JSON.stringify(result) + '\n')
    return
  }
  if (result.status === 'skip') {
    process.stdout.write('SKIP local browser regression: ' + result.reason + '\n')
    return
  }
  if (result.status === 'pass') {
    const metrics = result.metrics ?? {}
    process.stdout.write(
      `PASS local browser regression (${result.checks.length} checks, ${result.durationMs} ms; React ${metrics.reactVersion}; `
      + `initial ${metrics.initialActors} actors/${metrics.initialDesks} desks/${metrics.initialRosterRows} roster rows; `
      + `after finish ${metrics.finishActors} actors/${metrics.finishRosterRows} rows; reduced ${metrics.reducedActors} actors/${metrics.reducedRosterRows} rows)\n`,
    )
    if (result.screenshotDir) process.stdout.write('screenshots: ' + result.screenshotDir + '\n')
    if (result.warnings?.length) for (const warning of result.warnings) process.stderr.write('WARN: ' + warning + '\n')
    return
  }
  process.stderr.write('FAIL local browser regression: ' + (result.error ?? 'assertions failed') + '\n')
  for (const check of result.checks ?? []) {
    if (!check.ok) process.stderr.write('  FAIL ' + check.name + (check.detail ? ' — ' + check.detail : '') + '\n')
  }
  if (result.screenshotDir) process.stderr.write('screenshots: ' + result.screenshotDir + '\n')
}

function log(options, message) {
  if (!options.json && !options.quiet) process.stdout.write(message + '\n')
}

/**
 * Launch the browser and run the whole scenario. Throws SkipError for an
 * unavailable/unusable environment, other errors for real smoke failures.
 */
async function runSmoke({ browser, asarPath, options, root = ROOT }) {
  const startedAt = Date.now()
  const logStep = (label, detail = '') => log(options, '  ' + label + (detail ? ' ' + detail : ''))
  let asar
  try {
    asar = readAsarIndex(asarPath)
  } catch (error) {
    throw new SkipError('cannot read DSH app.asar: ' + error.message)
  }
  const react = findReactChunks(asar.entries)
  if (!react) {
    const problem = bestEffortChunkProblem(asar.entries)
    asar.close()
    throw new SkipError(problem)
  }
  let chunks
  try {
    chunks = REACT_CHUNK_FILES.map(name => ({ name, source: asar.read(react.chunks[name]) }))
  } catch (error) {
    throw new SkipError('cannot read host React chunks: ' + error.message)
  } finally {
    asar.close()
  }
  const clientPath = join(root, 'client.js')
  if (!existsSync(clientPath)) throw new Error('client.js not found at ' + clientPath)
  const clientSource = readFileSync(clientPath, 'utf8')
  const artMatch = clientSource.match(/^\s*var ASSET_IMAGES = (\{[^\r\n]*\});$/m)
  if (!artMatch) throw new Error('cannot read the inlined art from client.js')
  const svgSource = (...path) => 'data:image/svg+xml;base64,' + readFileSync(join(root, ...path)).toString('base64')
  const display = JSON.stringify({ icon: svgSource('icon.svg'), preview: svgSource('docs', 'preview.svg') })
  if (typeof WebSocket !== 'function' || typeof fetch !== 'function') {
    throw new SkipError(`Node ${process.version} needs global WebSocket and fetch (Node >= 22)`)
  }

  const profile = mkdtempSync(join(tmpdir(), 'wp-browser-smoke-profile-'))
  const screenshotDir = options.screenshots ? mkdtempSync(join(tmpdir(), 'wp-browser-regression-')) : null
  const screenshots = []
  const warnings = []
  let child = null
  let ws = null
  let stderrTail = ''
  let spawnError = null
  const cdpErrors = []

  try {
    logStep('browser', `(${browser.source})`)
    logStep('asar', `(${asarPath}; React chunks: ${react.libDir})`)
    child = spawn(browser.path, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--mute-audio', '--hide-scrollbars',
      '--window-size=1380,1024', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let exitedEarly = false
    child.on('error', error => { spawnError = error })
    child.stderr?.on('data', chunk => { stderrTail = (stderrTail + String(chunk)).slice(-800) })
    child.on('exit', () => { exitedEarly = true })

    const portFile = join(profile, 'DevToolsActivePort')
    let port = 0
    const startupDeadline = Date.now() + Math.max(8000, Math.min(options.timeoutMs, 15000))
    while (Date.now() < startupDeadline) {
      if (spawnError) throw new SkipError('browser failed to start: ' + spawnError.message)
      if (exitedEarly) throw new SkipError('browser exited before opening DevTools' + (stderrTail.trim() ? ': ' + stderrTail.trim().replace(/\s+/g, ' ').slice(-300) : ''))
      if (existsSync(portFile)) {
        const parsed = Number(readFileSync(portFile, 'utf8').trim().split(/\r?\n/)[0])
        if (parsed > 0) { port = parsed; break }
      }
      await new Promise(resolveWait => setTimeout(resolveWait, 100))
    }
    if (!port) throw new SkipError('browser did not expose a DevTools port within the startup window')
    let targets
    try {
      targets = await (await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(options.timeoutMs) })).json()
    } catch (error) {
      throw new SkipError('cannot query browser DevTools targets: ' + error.message)
    }
    const page = targets.find(target => target.type === 'page')
    if (!page?.webSocketDebuggerUrl) throw new SkipError('browser exposed no page target for CDP')
    await new Promise((resolveOpen, rejectOpen) => {
      ws = new WebSocket(page.webSocketDebuggerUrl)
      const timer = setTimeout(() => rejectOpen(new Error('DevTools connection timed out')), options.timeoutMs)
      const settle = callback => {
        clearTimeout(timer)
        callback()
      }
      ws.onopen = () => settle(resolveOpen)
      ws.onerror = () => settle(() => rejectOpen(new Error('DevTools WebSocket connection failed')))
      ws.onclose = event => settle(() => rejectOpen(new Error('DevTools closed during connection (' + event.code + ')')))
    })
    let sequence = 0
    const pending = new Map()
    ws.onmessage = event => {
      const message = JSON.parse(event.data)
      if (message.id && pending.has(message.id)) {
        const { resolveSend, rejectSend, timer } = pending.get(message.id)
        clearTimeout(timer)
        pending.delete(message.id)
        if (message.error) rejectSend(new Error(message.error.message ?? JSON.stringify(message.error)))
        else resolveSend(message.result)
        return
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params?.exceptionDetails ?? {}
        cdpErrors.push(String(details.exception?.description || details.text || 'Runtime.exceptionThrown').slice(0, 600))
      } else if (message.method === 'Runtime.consoleAPICalled' && message.params?.type === 'error') {
        const text = (message.params.args ?? []).map(arg => arg.value ?? arg.description ?? arg.type ?? '').join(' ')
        cdpErrors.push(('console.error: ' + text).slice(0, 600))
      }
    }
    ws.onclose = event => {
      for (const { rejectSend, timer } of pending.values()) {
        clearTimeout(timer)
        rejectSend(new Error('DevTools closed before replying (' + event.code + ')'))
      }
      pending.clear()
    }
    const send = (method, params = {}) => new Promise((resolveSend, rejectSend) => {
      if (ws.readyState !== WebSocket.OPEN) {
        rejectSend(new Error('DevTools disconnected before ' + method))
        return
      }
      const id = ++sequence
      const timer = setTimeout(() => {
        pending.delete(id)
        rejectSend(new Error('DevTools timed out waiting for ' + method))
      }, options.timeoutMs * 3)
      pending.set(id, { resolveSend, rejectSend, timer })
      ws.send(JSON.stringify({ id, method, params }))
    })
    const evaluate = async expression => {
      const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (response.exceptionDetails) {
        const details = response.exceptionDetails
        throw new Error(details.exception?.description || details.text || 'page evaluation failed')
      }
      return response.result?.value
    }
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }).catch(() => {})
    const scripts = [
      makeShimSource(options.timeoutMs),
      ...chunks.map(chunk => chunk.source),
      clientSource,
      '(' + installPageHarness.toString() + ')();',
    ]
    for (const source of scripts) await send('Page.addScriptToEvaluateOnNewDocument', { source })
    const html = '<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>work-pets local smoke</title>'
      + '<style>' + THEME_CSS + '</style></head><body><div id="root" style="width:1000px"></div></body></html>'
    await send('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(html) })
    let ready = false
    for (let attempt = 0; attempt < 80; attempt++) {
      try {
        ready = await evaluate("document.readyState === 'complete' && typeof window.__wpSmoke === 'object' && Boolean(window.__wpSmoke.init)")
      } catch { /* navigation in flight */ }
      if (ready) break
      await new Promise(resolveWait => setTimeout(resolveWait, 100))
    }
    if (!ready) {
      if (cdpErrors.length > 0) throw new Error('page scripts failed before the harness was ready: ' + cdpErrors.slice(0, 2).join(' | '))
      let diagnostics = ''
      try {
        diagnostics = await evaluate("JSON.stringify({ ready: document.readyState, hasHarness: typeof window.__wpHarness, hasSmoke: typeof window.__wpSmoke, errors: window.__wpErrors || [] })")
      } catch { /* ignore */ }
      throw new SkipError('headless page did not become ready' + (diagnostics ? ': ' + diagnostics.slice(0, 400) : ''))
    }
    const observed = {}
    const clickActor = async (name, part) => {
      const point = await evaluate(`window.__wpSmoke.detailPoint(${JSON.stringify(name)},${JSON.stringify(part)})`)
      await send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 })
      await send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 })
    }
    const checkClicks = async () => {
      const totals = { actorClicks: 0, labelClicks: 0, badgeClicks: 0, nameplateClicks: 0 }
      for (const width of PANE_WIDTHS) {
        await evaluate(`window.__wpSmoke.fitPane(${width})`)
        for (const name of observed.initial.actorNames) {
          const parts = ['body', 'foot']
          if (name === 'bravo' || name === 'foxtrot') parts.push('label', 'badge')
          for (const part of parts) {
            await clickActor(name, part)
            const detail = await evaluate(`window.__wpSmoke.openDetail(${JSON.stringify(name)})`)
              .catch(error => { throw new Error(`${width}px: ${name} ${part}: ${error.message}`) })
            if (detail.name !== name) throw new Error(`${width}px: ${name} ${part} opened ${detail.name}`)
            await evaluate(`window.__wpSmoke.closeDetail(${JSON.stringify(name)})`)
            if (part === 'label') totals.labelClicks++
            else if (part === 'badge') totals.badgeClicks++
            else totals.actorClicks++
          }
        }
      }
      await evaluate(`window.__wpSmoke.fitPane(${PREVIEW_WIDTH})`)
      for (const name of observed.initial.actorNames) {
        await clickActor(name, 'label')
        const detail = await evaluate(`window.__wpSmoke.openDetail(${JSON.stringify(name)})`)
        if (detail.name !== name) throw new Error(`Wide nameplate for ${name} opened ${detail.name}`)
        await evaluate(`window.__wpSmoke.closeDetail(${JSON.stringify(name)})`)
        totals.nameplateClicks++
      }
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
      try {
        await evaluate('window.__wpSmoke.fitPane(300)')
        totals.touchRoster = await evaluate('window.__wpSmoke.touchRoster()')
        totals.touchZones = true
        totals.touchClicks = 0
        totals.blockedTouchPoints = []
        for (const width of [300, 360]) {
          await evaluate(`window.__wpSmoke.fitPane(${width})`)
          const zones = await evaluate('window.__wpSmoke.touchZones()')
          totals.touchZones &&= zones.length === 9 && zones.every(zone => zone.valid)
          for (const zone of zones) if (!zone.valid) totals.blockedTouchPoints.push({ width, ...zone })
          for (const { name, x, y, valid } of zones) {
            if (!valid) continue
            await evaluate('document.querySelector(".wp-office-scene").scrollTop = 0')
            await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
            await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
            const detail = await evaluate(`window.__wpSmoke.openDetail(${JSON.stringify(name)})`)
            if (detail.name !== name) throw new Error(`${width}px: touch on ${name} opened ${detail.name}`)
            await evaluate(`window.__wpSmoke.closeDetail(${JSON.stringify(name)})`)
            totals.touchClicks++
          }
        }
      } finally {
        await send('Emulation.setTouchEmulationEnabled', { enabled: false })
        await evaluate('window.__wpSmoke.fitPane(1000)')
      }
      return totals
    }
    const capture = async name => {
      if (!options.screenshots || !screenshotDir) return
      try {
        const clip = await evaluate(`(() => {
          const { x, y, width, height } = document.getElementById('root').getBoundingClientRect()
          return { x, y, width, height: Math.min(height, window.innerHeight), scale: 1 }
        })()`)
        const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, clip })
        const file = join(screenshotDir, name)
        writeFileSync(file, Buffer.from(shot.data, 'base64'))
        screenshots.push(file)
        logStep('screenshot', file)
      } catch (error) {
        warnings.push('screenshot ' + name + ' failed: ' + error.message)
      }
    }
    const resetPreviewInteraction = async () => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
      await evaluate("document.activeElement?.blur(); document.querySelector('.wp-office-scene').scrollTop = 0; true")
    }
    const steps = [
      { step: 'init', key: 'initial', screenshot: '01-initial.png' },
      { step: 'openDetail', key: 'detail', screenshot: '02-detail.png' },
      { step: 'closeDetail', key: 'closeDetail' },
      { step: 'roster', key: 'roster' },
      { step: 'openHelp', key: 'helpOpen', screenshot: '03-help.png' },
      { step: 'closeHelp', key: 'helpClose' },
      { step: 'finish', key: 'finish', screenshot: '04-after-finish.png' },
    ]
    let currentStep = 'startup'
    try {
      for (const item of steps) {
        currentStep = item.step
        logStep('step', item.step)
        if (item.step === 'openDetail') await clickActor('alpha', 'body')
        observed[item.key] = await evaluate(`window.__wpSmoke.${item.step}()`)
        if (item.step === 'init') {
          currentStep = 'artwork'
          logStep('step', currentStep)
          const argumentsList = [artMatch[1], display, ...[PANE_WIDTHS, POSE_TIMES, ACTOR_POINTS].map(value => JSON.stringify(value))]
          observed.art = await evaluate('window.__wpSmoke.artwork(' + argumentsList.join(',') + ')')
          currentStep = 'pointer'
          logStep('step', currentStep)
          Object.assign(observed.art, await checkClicks())
          currentStep = 'office-layout'
          logStep('step', currentStep)
          observed.layout = await evaluate('window.__wpSmoke.officeLayout(' + PREVIEW_WIDTH + ')')
          if (options.screenshots) {
            await resetPreviewInteraction()
            await evaluate('window.__wpSmoke.theme("dark", ' + PREVIEW_WIDTH + ')')
            await capture('office-wide-dark.png')
            await evaluate('window.__wpSmoke.theme("light", ' + PREVIEW_WIDTH + ')')
            await capture('office-wide-light.png')
            await evaluate('window.__wpSmoke.theme("dark", 360)')
            await capture('office-compact.png')
            await evaluate('window.__wpSmoke.theme("dark", 960)')
            await capture('office-medium.png')
            await evaluate('window.__wpSmoke.theme("light", ' + PREVIEW_WIDTH + ')')
          }
        }
        if (item.step === 'finish' && options.screenshots) {
          await resetPreviewInteraction()
          await evaluate('window.__wpSmoke.theme("dark", ' + PREVIEW_WIDTH + ')')
        }
        if (item.screenshot) await capture(item.screenshot)
      }
      currentStep = 'reduced'
      logStep('step', 'Emulation.setEmulatedMedia → prefers-reduced-motion: reduce')
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
      observed.reduced = await evaluate('window.__wpSmoke.reduced()')
      await capture('05-reduced.png')
    } catch (error) {
      await capture('failure-' + currentStep + '.png')
      throw new Error(currentStep + ': ' + error.message)
    }
    let pageErrors = []
    try {
      const raw = await evaluate("JSON.stringify({ errors: window.__wpErrors || [] })")
      pageErrors = JSON.parse(raw).errors ?? []
    } catch { /* page may already be closed */ }
    observed.errors = [...new Set([...pageErrors, ...cdpErrors])]
    if (observed.errors.length > 0) {
      logStep('errors', String(observed.errors.length))
    }
    logStep('done', 'elapsed ' + (Date.now() - startedAt) + ' ms')
    return { observed, meta: { browser: browser.path, reactVersion: observed.initial?.reactVersion ?? null, screenshots, screenshotDir, warnings } }
  } finally {
    if (ws && child && child.exitCode === null) {
      try { ws.send(JSON.stringify({ id: 999999, method: 'Browser.close', params: {} })) } catch { /* ignore */ }
    }
    await new Promise(resolveWait => setTimeout(resolveWait, 150))
    try { ws?.close() } catch { /* ignore */ }
    await new Promise(resolveWait => setTimeout(resolveWait, 400))
    if (child && child.exitCode === null) child.kill()
    await new Promise(resolveWait => setTimeout(resolveWait, 250))
    for (let attempt = 0; attempt < 5; attempt++) {
      try { rmSync(profile, { recursive: true, force: true }); break } catch { await new Promise(resolveWait => setTimeout(resolveWait, 250)) }
    }
  }
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const startedAt = Date.now()
  let options
  try {
    options = parseCliArgs(argv, env)
  } catch (error) {
    process.stderr.write('local-browser-regression: ' + error.message + '\nTry --help for usage.\n')
    return 2
  }
  if (options.help) {
    process.stdout.write(HELP_TEXT)
    return 0
  }
  const skipResult = reason => {
    const result = { status: 'skip', ok: true, reason, durationMs: Date.now() - startedAt }
    writeResult(result, options)
    return options.require ? 2 : 0
  }
  const browser = resolveBrowser(env)
  if (!browser) {
    const hint = env.WP_BROWSER ? `WP_BROWSER does not exist: ${env.WP_BROWSER}` : 'no Edge/Chrome executable found; set WP_BROWSER'
    return skipResult(hint)
  }
  const asar = resolveAsarPath(env)
  if (!asar) {
    const hint = env.WP_DSH_ASAR ? `WP_DSH_ASAR does not exist: ${env.WP_DSH_ASAR}` : 'DSH app.asar not found; set WP_DSH_ASAR'
    return skipResult(hint)
  }
  if (!options.json && !options.quiet) {
    process.stdout.write(`local browser regression: ${browser.path} + ${asar.path}\n`)
  }
  try {
    const { observed, meta } = await runSmoke({ browser, asarPath: asar.path, options })
    const summary = summarizeSmoke(observed)
    const result = {
      status: summary.ok ? 'pass' : 'fail',
      ok: summary.ok,
      durationMs: Date.now() - startedAt,
      reactVersion: observed.initial?.reactVersion ?? null,
      checks: summary.checks,
      metrics: summary.metrics,
      screenshots: meta.screenshots,
      screenshotDir: meta.screenshotDir,
      warnings: meta.warnings,
    }
    writeResult(result, options)
    return summary.ok ? 0 : 1
  } catch (error) {
    if (error instanceof SkipError) return skipResult(error.message)
    const result = { status: 'fail', ok: false, error: error.message, checks: [], durationMs: Date.now() - startedAt }
    writeResult(result, options)
    return 1
  }
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
if (isDirectRun) {
  main().then(code => { process.exitCode = code }).catch(error => {
    process.stderr.write('local-browser-regression: unexpected failure: ' + (error.stack || error) + '\n')
    process.exitCode = 1
  })
}
