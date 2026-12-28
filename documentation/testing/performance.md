# Performance testing

Covers the app only. Backend load testing is out of scope while the project is on the Supabase free tier.

| Layer | Tool | Where | Run |
|---|---|---|---|
| Crypto timing (Node) | Jest + shared timing runner | `utility/securedMessage/bench/cryptoBench.ts`, `utility/securedMessage/__bench__/crypto.bench.ts` | `npm run bench:crypto` |
| Crypto timing (phone) | Dev-only screen | `app/tabs/managekeys/CryptoBench.tsx` | Manage Keys → "Crypto benchmark (dev)" |
| Render regressions | [Reassure](https://callstack.github.io/reassure/) | `perf/render/*.perf-test.tsx` | `npm run perf:render:baseline`, then `npm run perf:render` |
| Runtime: FPS, CPU, RAM (Android) | [Flashlight](https://docs.flashlight.dev/) + Maestro | `perf/flashlight/` | `perf/flashlight/run.sh [scenario] [iterations]` |
| Bundle size | [expo-atlas](https://github.com/expo/atlas) | — | `EXPO_ATLAS=true npx expo export --platform android`, then `npx expo-atlas` |
| Deep dives | Android Studio Profiler / Perfetto, Xcode Instruments, React Native DevTools profiler | — | Manual, see below |

None of these run as part of `npx jest`. The bench and perf files use their own file patterns (`*.bench.ts`, `*.perf-test.tsx`).

## CI
`.github/workflows/maestro-e2e.yml` runs the perf checks after the build and before the Maestro suite:

```
build ──┬── unit-test ──┐
        └── perf ───────┴── e2e: install APK → set up account → Flashlight → Maestro suite → tear down
```

| Where | What it reports | Output |
|---|---|---|
| `perf` job | Crypto bench table; Reassure compared against the previous commit; APK and JS bundle size from the APK that e2e installs | Job summary, `perf-results` artifact |
| `e2e` job, in `.github/scripts/run-maestro.sh` | Flashlight `cold-start` and `search-typing`, 3 iterations each, on the emulator with the freshly signed-in CI account | `maestro-results` artifact, `flashlight/*.json`; open them with `flashlight report` |

**Report only.** A worse number never blocks e2e. Only a crash in the `perf` job does, the same way a failing unit test does. A failed Flashlight scenario prints a warning, and the suite runs anyway. `scroll-chat` and `send-image` don't run in CI: the "Android Simulator" DM doesn't exist yet at that point, and the image picker needs gallery files.

Emulator numbers (swiftshader GPU, shared runner) only show trends. Compare runs with each other, not with a real phone. On PRs, `perf-render.yml` runs Reassure alone, because PRs don't run the E2E workflow.

## Crypto timing

`buildCryptoCases()` in `cryptoBench.ts` defines the cases, and `runBenchCase()` times them: one warm-up call, then N timed calls, reporting mean, p95 and ops/s. Jest and the phone screen run the same cases with the same runner, so their tables line up row for row. tinybench was considered and dropped: it is ESM-only and would need another Jest transform exception.

The wrap/unwrap cases store a throwaway identity key under the user id `crypto-bench-user` and delete it afterwards. The account's real key is never read or changed. Nothing touches the network.

**The phone screen** appears in dev builds, and in release builds made with `EXPO_PUBLIC_PERF_BENCH=1`. Use the release build for numbers you want to keep: dev builds run unminified JS and are much slower. In normal release builds the route redirects to Manage Keys.

### Baseline (Node 26, M-series Mac, 2026-11-02)

| Case | mean ms | p95 ms |
|---|---|---|
| encryptMessage (short / 4 KB) | 0.08 / 0.33 | 0.12 / 0.40 |
| decryptMessage (short) | 0.03 | 0.04 |
| encrypt / decryptAttachment 1 MB | 18.7 / 19.2 | 19.0 / 19.2 |
| encrypt / decryptAttachment 10 MB | 206 / 214 | 234 / 245 |
| wrapConversationKey | 23.7 | 30.4 |
| unwrapConversationKey (HKDF / legacy fallback) | 21.1 / 23.1 | 25.8 / 29.0 |
| ecdhSeal / ecdhOpen (2.9 KB) | 20.0 / 19.6 | 22.3 / 21.1 |
| Vault scrypt (N=2^15, r=8) | 149 | 160 |
| signMessage / verifyMessageSignature (Ed25519, added 2026-11-24) | 36.0 / 71.7 | 39.8 / 76.5 |

### Post-quantum hybrid (Node 24, Windows, Jest, 2026-12-04)

Same machine for every row, so compare within this table only.

| Case | mean ms | p95 ms |
|---|---|---|
| wrapConversationKey (v1) / wrapConversationKeyV2 | 13.7 / 15.2 | 19.6 / 19.3 |
| unwrapConversationKey (v1) / unwrapConversationKeyV2 | 12.6 / 15.4 | 17.8 / 20.4 |
| ecdhSeal / hybridSeal (2.9 KB) | 14.1 / 15.2 | 21.6 / 21.0 |
| ecdhOpen / hybridOpen (2.9 KB) | 14.4 / 15.2 | 22.8 / 20.3 |
| ML-KEM-1024 keygen (derive) | 1.5 | 2.9 |
| ML-DSA-87 keygen (derive) | 3.8 | 4.8 |
| signMessage (Ed25519 + ML-DSA-87) | 46.7 | 73.4 |
| verifyMessageSignature: Ed25519 / Ed25519 + ML-DSA-87 | 50.2 / 53.9 | 66.3 / 63.1 |

- ML-KEM adds about 1.5-3 ms to a wrap, unwrap, seal or open. X25519 (tweetnacl) is still most of the cost.
- ML-DSA-87 verify adds about 4 ms to the Ed25519 check; signing adds about 10 ms and varies (it retries internally).
- Both PQ key pairs are derived once per identity key and cached.
- **On a phone (not measured, Hermes is often 5-10x slower than Node):** signing a message may take 50-100+ ms and the hybrid check 30-60 ms more than Ed25519 alone. Both were already over 50 ms with Ed25519 alone on these numbers. Run CryptoBench on a mid-range phone before shipping. If it's too slow, switch Ed25519 to `@noble/curves` (about 2x faster) first.

Phone numbers: not recorded yet. Expect Hermes to be several times slower than Node.

What stands out:
- **X25519 costs about 20 ms per call even in Node** (tweetnacl `box.before`). Each wrap or unwrap pays it once. Creating a group pays it once per member, and backfill pays it once per row, all on the JS thread.
- **A 10 MB attachment takes about 200 ms each way** in Node, also on the JS thread. On a phone the UI will likely freeze for that long.
- The legacy HKDF fallback adds only about 2 ms, so keeping "read both" costs almost nothing.
- **Checking a message signature costs about 70 ms under Jest** (tweetnacl `sign.detached.verify`; about 11 ms in plain Node outside Jest). The chat screen checks one message at a time with a yield in between, and caches results for as long as the app runs. If the phone numbers are too slow, `@noble/curves` ed25519 was about 2× faster in Node.

## Render regressions (Reassure)

`perf/render/*.perf-test.tsx` render the real screens with Supabase, the session, the router and native pickers mocked. Messages are real ciphertext, so decryption cost is part of what's measured. The test files live outside `app/` because expo-router treats every file under `app/` as a route.

```bash
npm run perf:render:baseline   # on the commit to compare against
npm run perf:render            # on your change; writes .reassure/output.md
```

`@testing-library/react-native` 14 makes `fireEvent` async. Always `await` it, or later runs fail with "overlapping act() calls".

**CI:** `.github/workflows/perf-render.yml` runs on PRs that touch `app/`, `components/`, `utility/`, `perf/render/` or the package files. It measures the base branch, then the PR, and posts `output.md` to the job summary. It only reports and never blocks a PR: two runs of the same commit already differ by up to ~15% in duration. **Changes in render count are exact, so act on those first.**

### Baseline (2026-11-02)

| Scenario | Mean render time | Renders | Redundant |
|---|---|---|---|
| Room: first render, 30 messages | 44 ms | 4 | 0 |
| Room: first render, 200 messages | 204 ms | 4 | 0 |
| Room: typing 10 characters, 30 messages | 337 ms | 24 | 10 |
| Chat list: first render, 50 conversations | 158 ms | 4 | 0 |
| Chat list: typing a 6-character search, 50 conversations | 1482 ms | 16 | 5 |

What stands out:
- **Chat list search costs about 250 ms per keystroke** with 50 conversations. The filter runs in an effect that copies results into `filteredUsers`/`filteredChatRooms` state, so each keystroke renders twice, and each render rebuilds every row.
- **Each keystroke in the room re-renders the whole screen twice** and decrypts every message again: `safeDecrypt` runs inside render, and the composer text is screen-level state.
- Room render time grows roughly linearly with message count, because `messages.map` inside a `ScrollView` has no virtualization. Realtime inserts keep growing a long session past the 30-message page.

### Changes since the baseline

`main` measured as the baseline and the branch measured right after it, on the same machine (`npx reassure --baseline`, then `npx reassure`).

**#152 (2026-12-04):** the room's messages are in an inverted `FlatList`, each message is decrypted once (a cache keyed by message id and nonce), and the composer owns its draft text in its own `Composer` component, so typing re-renders only the input bar.

| Scenario | Before | After |
|---|---|---|
| Room: first render, 30 messages | 31.9 ms, 4 renders | 15.4 ms, 4 renders |
| Room: first render, 200 messages | 161.0 ms, 4 renders | 14.8 ms, 4 renders |
| Room: typing 10 characters, 30 messages | 275.5 ms, 24 renders | 33.8 ms, 14 renders |

The 200-message number now stays flat because `FlatList` renders only the newest ~10 messages at first; older ones render as the user scrolls up.

**#153 (2026-12-04):** the chat list's search box is its own `SearchBar` component that owns the typed text and passes it on after 150 ms without typing; the filtered users and conversations are a `useMemo` instead of an effect that copied them into state. The typing scenario now waits until the filter has applied (`Peer 3` gone), so the deferred render is counted; the baseline was measured with that same scenario.

**Chat list previews (2026-12-28), not measured yet:** the list now decrypts each chat's last message and checks its signature after the first render, one at a time with a yield in between, then renders once more. The scenarios still pass, but their messages have no nonce, so they don't include that work.

| Scenario | Before | After |
|---|---|---|
| Chat list: first render, 50 conversations | 117.5 ms, 4 renders | 121.6 ms, 2.2 renders |
| Chat list: typing a 6-character search, 50 conversations | 1332.5 ms, 16 renders | 207.9 ms, 9.3 renders |

**Chat screen redesign (2026-12-27):** render counts didn't change (room 4 and 14). Measured on a different machine from the baseline, so compare within this table only.

| Scenario | Mean render time |
|---|---|
| Room: first render, 30 messages | 19.9 ms |
| Room: first render, 200 messages | 20.2 ms |
| Room: typing 10 characters, 30 messages | 37.9 ms |

**Folding media buttons and screen reader order (2026-12-29):** render counts didn't change (room 4, 4 and 14).
| Chat list: first render, 50 conversations | 91.9 ms |
| Chat list: typing a 6-character search, 50 conversations | 114.5 ms |

**Saved chats (2026-12-28):** the chat list now renders about once more at first (about 3 renders instead of 2.2), because it shows the saved list and then the server's. The time difference was too small to separate from noise.

## Opening a chat
Time from opening a chat to its messages, on an Android emulator with a dev build (2026-12-28). A release build hasn't been measured.

| | Time |
|---|---|
| Before: waits for Supabase | 0.41-0.67 s |
| After: shows the messages saved on the phone | about 0.1 s |

The read from SQLite must stay synchronous (`readCache` in the `useState` initializer). An async read waited 90-270 ms behind the work of opening the screen and lost most of the gain.

## Runtime (Flashlight)

Flashlight reads FPS, CPU per thread and RAM from the device over adb while a Maestro flow drives the app. It reports a 0–100 score per run.

**Setup (once):**
1. Install the CLI: `curl https://get.flashlight.dev | bash` (macOS/Linux).
2. Build and install a **release** APK (`npx expo run:android --variant release`, or the `maestro-e2e.yml` build). Debug builds load JS from Metro, so their numbers mean nothing.
3. Sign in once (`maestro test maestro/login.yaml` with `MAESTRO_EMAIL`/`MAESTRO_PASSWORD`). The account needs the "Android Simulator" conversation that the other flows use, ideally with a long history.

**Scenarios** (`perf/flashlight/flows/`):

| Scenario | What it does |
|---|---|
| `cold-start` | Launches the app cold and waits for a usable chat list |
| `scroll-chat` | Opens the "Android Simulator" room and swipes through the message list |
| `search-typing` | Types into the chat list search box, then clears it |
| `send-image` | Runs `maestro/send-images.yaml`: pick, encrypt, upload |

```bash
perf/flashlight/run.sh                      # all scenarios, 5 iterations each
perf/flashlight/run.sh scroll-chat 3        # one scenario
flashlight report perf/reports/A.json perf/reports/B.json   # compare runs side by side
```

Reports are written to `perf/reports/<date>-<scenario>.json`. They are gitignored because they are large. Copy the score, average FPS, JS-thread CPU and peak RAM into the table below instead.

There are no local baseline numbers yet. CI runs `cold-start` and `search-typing` on every E2E run (see [CI](#ci)). Set `REPORTS_DIR` to write reports somewhere other than `perf/reports/`.

| Date | Scenario | Score | Avg FPS | JS thread CPU | Peak RAM | Build |
|---|---|---|---|---|---|---|
| | | | | | | |

### Manual deep dives
- **Android jank:** Android Studio → Profiler → CPU, or record a Perfetto trace (`adb shell perfetto …`, open it at ui.perfetto.dev). Look for long `mqt_js` (JS thread) slices.
- **iOS:** Xcode → Product → Profile → Time Profiler for CPU, Allocations for memory. Use a release build on a real device.
- **React renders on a device:** React Native DevTools (press `j` in Metro) → Profiler tab → record while typing or scrolling.

## Bundle size (expo-atlas)

```bash
EXPO_ATLAS=true npx expo export --platform android --output-dir /tmp/sd-export
npx expo-atlas      # opens .expo/atlas.jsonl in the browser
```

`expo-atlas` is pinned to `~0.4` because Expo SDK 56's CLI asks for `^0.4.0`. With 0.5 installed, `expo export` tries to reinstall it and fails.

### Baseline (2026-11-02)
Android Hermes bundle: **11.7 MB** (4,280 modules, 16 MB of source).

| Package | Source size | Why it is there |
|---|---|---|
| lucide-react-native | 3.1 MB (1,598 modules) | Imported through the barrel (`from 'lucide-react-native'`), so every icon is bundled, though the app uses a handful |
| react-native-css-interop | 1.8 MB | NativeWind runtime |
| react-native-reanimated | 1.5 MB | |
| emoji-mart-native | 0.9 MB | Emoji picker. It is listed under devDependencies but still ends up in the bundle |
| css-tree + mdn-data | 0.6 MB | Pulled in by `react-native-svg/src/css/css.tsx` (SVG CSS support) |
| tailwindcss | 0.1 MB | Pulled in at runtime by `@gluestack-ui/utils` (tailwind-plugin, use-break-point-value) |

### Changes since the baseline
Sizes are the exported `.hbc` file in bytes, `main` and the branch exported back to back on the same machine.

| Date | Change | Before | After | Saved |
|---|---|---|---|---|
| 2026-12-04 | lucide icons imported per icon (`lucide-react-native/dist/esm/icons/<name>`), #150 | 11,985,334 | 10,040,288 | 1,945,046 (16%) |
| 2026-12-04 | emoji-mart-native removed with the composer's 😀 button (the phone keyboard has emoji), #151 | 10,040,288 | 9,492,531 | 547,757 (5.5%) |
| 2026-12-27 | Chat screen redesign | 9,492,531 | 9,497,748 | -5,217 |
| 2026-12-28 | Emoji button back, with a small built-in panel and no library; 12 unused packages removed | 9,497,748 | 9,505,910 | -8,162 |

New icons must be imported the same way: `import Trash2Icon from 'lucide-react-native/dist/esm/icons/trash-2'`. The file name is the kebab-case icon name on lucide.dev, and `types/lucide-icons.d.ts` types it. One import from the package root brings all icons back.

Bundle size mostly affects cold start (bytecode loading). Compare against Flashlight's `cold-start` scenario before and after any change.
