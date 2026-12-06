import Dexie, { type Table } from "dexie";
import type { DictionaryFile, DictionaryKind, DictionaryManifest } from "./api";
import { buildSnapshot } from "./snapshot";
import type { AnkiAuth, CollectionData, Config, Correction, Snapshot, Status, SynonymIndex } from "./types";

type StoredValue = { key: string; value: unknown };
export type DictionaryWord = {
  datasetVersion: string;
  wordId: string;
  spelling: string;
  reading: string;
  ruby: { text: string; reading?: string }[] | null;
};

class Cache extends Dexie {
  values!: Table<StoredValue, string>;
  dictionaryWords!: Table<DictionaryWord, string>;

  constructor() {
    super("KanjiKinjo");
    this.version(1).stores({
      values: "key",
      dictionaryWords: "[datasetVersion+wordId],datasetVersion,spelling",
    });
  }
}

export const cache = new Cache();

type CollectionVersion = {
  id: string | null;
  // Content changes on sync. Inputs also change when mappings or corrections are saved.
  content: number;
  inputs: number;
};

export type SourceVersion = CollectionVersion & { dictionary: string | null };

const legacyVersion: CollectionVersion = { id: null, content: 0, inputs: 0 };

function value<T>(row: StoredValue | undefined): T | null {
  return (row?.value as T | undefined) ?? null;
}

function statusFor(
  hasCollection: boolean,
  auth: AnkiAuth | null,
  config: Config | null,
  snapshot: Snapshot | null,
): Status {
  return {
    hasCollection,
    hasAnkiSession: Boolean(auth),
    ankiAccount: auth?.email ?? null,
    hasSnapshot: Boolean(snapshot),
    config,
  };
}

export function readStartup() {
  return cache.transaction("r", cache.values, async () => {
    const [rows, hasCollection, dictionary] = await Promise.all([
        cache.values.bulkGet([
            "auth",
            "config",
            "snapshot",
            "collectionVersion",
            "showUnstudiedWords",
            "hasUnstudiedData",
        ]),
      cache.values.where(":id").equals("collection").count(),
      readDictionary(),
    ]);
      const [auth, config, storedSnapshot, version, showUnstudied, hasUnstudiedData] =
          rows;
    const snapshot = value<Snapshot>(storedSnapshot);
    return {
      status: statusFor(
        Boolean(hasCollection),
        value<AnkiAuth>(auth),
        value<Config>(config),
        snapshot,
      ),
      snapshot,
        showUnstudied: value<boolean>(showUnstudied) === true,
        hasUnstudiedData:
            value<boolean>(hasUnstudiedData) ?? Boolean(snapshot?.includingUnstudied),
      collectionId: (value<CollectionVersion>(version) ?? legacyVersion).id,
      dictionary,
    };
  });
}

export async function readShowUnstudiedWords() {
    return value<boolean>(await cache.values.get("showUnstudiedWords")) === true;
}

export async function saveShowUnstudiedWords(show: boolean) {
    await cache.values.put({ key: "showUnstudiedWords", value: show });
}

export async function cachedSnapshot(): Promise<Snapshot | null> {
  return value<Snapshot>(await cache.values.get("snapshot"));
}

export async function readCollection() {
  return value<CollectionData>(await cache.values.get("collection"));
}

export async function readSyncSource() {
    const [auth, version, config] = await cache.values.bulkGet([
    "auth",
    "collectionVersion",
        "config",
  ]);
  return {
    auth: value<AnkiAuth>(auth),
      config: value<Config>(config),
    version: value<CollectionVersion>(version) ?? legacyVersion,
  };
}

export function readDeckSource() {
    return cache.transaction("r", cache.values, async () => {
        const [source, collection] = await Promise.all([readSyncSource(), readCollection()]);
        return { ...source, collection };
    });
}

export async function readSnapshotInputs() {
  const [collection, config, corrections, version, dictionary] =
    await cache.values.bulkGet([
      "collection",
      "config",
      "corrections",
      "collectionVersion",
      "dictionaryVersion",
    ]);
  return {
    collection: value<CollectionData>(collection),
    config: value<Config>(config),
    corrections: value<Record<string, Correction>>(corrections) ?? {},
    version: {
      ...(value<CollectionVersion>(version) ?? legacyVersion),
      dictionary: value<string>(dictionary),
    },
  };
}

export async function readSourceVersion(): Promise<SourceVersion> {
  const [version, dictionary] = await cache.values.bulkGet([
    "collectionVersion",
    "dictionaryVersion",
  ]);
  return {
    ...(value<CollectionVersion>(version) ?? legacyVersion),
    dictionary: value<string>(dictionary),
  };
}

export function sameCollectionContent(
  a: CollectionVersion,
  b: CollectionVersion,
) {
  return a.id === b.id && a.content === b.content;
}

export function sameSnapshotInputs(a: SourceVersion, b: SourceVersion) {
  return (
    sameCollectionContent(a, b) &&
    a.inputs === b.inputs &&
    a.dictionary === b.dictionary
  );
}

export async function lookupDictionary(
  spelling: string,
  dictionary: string,
): Promise<DictionaryWord[]> {
  const entries = await cache.dictionaryWords
    .where("spelling")
    .equals(spelling)
    .toArray();
  return entries.filter((word) => word.datasetVersion === dictionary);
}

export async function replaceCollection(
  collection: CollectionData,
  auth: AnkiAuth | null,
) {
  const version: CollectionVersion = {
    id: crypto.randomUUID(),
    content: 0,
    inputs: 0,
  };
  await cache.transaction("rw", cache.values, async () => {
    await cache.values.bulkDelete([
      "auth",
      "config",
      "snapshot",
      "corrections",
    ]);
    await cache.values.bulkPut([
      { key: "collection", value: collection },
        { key: "hasUnstudiedData", value: Boolean(collection.unstudiedNotes) },
      { key: "collectionVersion", value: version },
      ...(auth ? [{ key: "auth", value: auth }] : []),
    ]);
  });
  return {
    status: statusFor(true, auth, null, null),
    collectionId: version.id,
  };
}

export function saveSyncedCollection(
  collection: CollectionData,
  auth: AnkiAuth,
  snapshot: Snapshot | null,
  source: SourceVersion,
) {
  return cache.transaction("rw", cache.values, async () => {
    if (!sameSnapshotInputs(await readSourceVersion(), source)) return null;
      const [previousSnapshot, showUnstudied] = await Promise.all([
          cachedSnapshot(),
          readShowUnstudiedWords(),
      ]);
    const version: CollectionVersion = {
      id: source.id,
      content: source.content + 1,
      inputs: source.inputs + 1,
    };
    await cache.values.bulkPut([
      { key: "collection", value: collection },
        { key: "hasUnstudiedData", value: Boolean(collection.unstudiedNotes) },
      { key: "auth", value: auth },
      { key: "collectionVersion", value: version },
      ...(snapshot ? [{ key: "snapshot", value: snapshot }] : []),
    ]);
      return { previousSnapshot, showUnstudied };
  });
}

export function saveSelectedDeck(
    downloaded: CollectionData,
    auth: AnkiAuth,
    source: CollectionVersion,
) {
    return cache.transaction("rw", cache.values, async () => {
        const { version } = await readSyncSource();
        if (!sameCollectionContent(version, source)) return null;
        const collection = await readCollection();
        if (!collection) return null;

        // Keep the data behind the active snapshot during deck setup.
        const updated: CollectionData = {
            ...collection,
            noteTypes: { ...downloaded.noteTypes, ...collection.noteTypes },
            studiedNotes: { ...downloaded.studiedNotes, ...collection.studiedNotes },
            unstudiedNotes: { ...downloaded.unstudiedNotes, ...collection.unstudiedNotes },
        };
        await cache.values.bulkPut([
            { key: "collection", value: updated },
            { key: "auth", value: auth },
            { key: "collectionVersion", value: { ...version, inputs: version.inputs + 1 } },
        ]);
        return updated;
    });
}

export function saveConfigAndSnapshot(
  config: Config,
  snapshot: Snapshot,
  source: SourceVersion,
) {
  return cache.transaction("rw", cache.values, async () => {
    if (!sameSnapshotInputs(await readSourceVersion(), source)) return false;
    const version: CollectionVersion = {
      id: source.id,
      content: source.content,
      inputs: source.inputs + 1,
    };
    await cache.values.bulkPut([
      { key: "config", value: config },
      { key: "snapshot", value: snapshot },
      { key: "collectionVersion", value: version },
    ]);
    return true;
  });
}

export function saveCorrection(
  noteId: string,
  correction: Correction,
  source: SourceVersion,
) {
  return cache.transaction("rw", cache.values, async () => {
    const [version, corrections] = await cache.values.bulkGet([
      "collectionVersion",
      "corrections",
    ]);
    const current = value<CollectionVersion>(version) ?? legacyVersion;
    if (!sameCollectionContent(current, source)) return false;
    await cache.values.bulkPut([
      {
        key: "corrections",
        value: {
          ...value<Record<string, Correction>>(corrections),
          [noteId]: correction,
        },
      },
      {
        key: "collectionVersion",
        value: { ...current, inputs: current.inputs + 1 },
      },
    ]);
    return true;
  });
}

export function publishCorrectedSnapshot(
  snapshot: Snapshot,
  source: SourceVersion,
) {
  return cache.transaction("rw", cache.values, async () => {
    if (!sameSnapshotInputs(await readSourceVersion(), source)) return false;
    await cache.values.put({ key: "snapshot", value: snapshot });
    return true;
  });
}

const dictionaryDownloadConcurrency = 4;
const dictionaryKeys = {
    similar: "similar",
    "kanji-meanings": "kanjiMeanings",
    synonyms: "synonyms",
} as const;
type DictionarySignatures = Partial<Record<DictionaryKind, string>>;
type SynonymData = { entries: SynonymIndex; license: string };

export type CachedDictionary = {
    version: string | null;
    similar: Record<string, string[]>;
    kanjiMeanings: Record<string, string[]>;
    synonyms: SynonymIndex | null;
    signatures: DictionarySignatures;
    installed: DictionaryKind[];
    skipped: string | null;
};

export const emptyDictionary: CachedDictionary = {
    version: null,
    similar: {},
    kanjiMeanings: {},
    synonyms: null,
    signatures: {},
    installed: [],
    skipped: null,
};

export async function readDictionary(): Promise<CachedDictionary> {
    const [version, similar, kanjiMeanings, synonyms, signatures, skipped] =
        await cache.values.bulkGet([
            "dictionaryVersion",
            dictionaryKeys.similar,
            dictionaryKeys["kanji-meanings"],
            dictionaryKeys.synonyms,
            "dictionarySignatures",
            "skippedDictionaries",
        ]);
    const installed: DictionaryKind[] = [];
    if (version) installed.push("words");
    if (similar) installed.push("similar");
    if (kanjiMeanings) installed.push("kanji-meanings");
    if (synonyms) installed.push("synonyms");
    return {
        version: value<string>(version),
        similar: value<Record<string, string[]>>(similar) ?? {},
        kanjiMeanings: value<Record<string, string[]>>(kanjiMeanings) ?? {},
        synonyms: value<SynonymData>(synonyms)?.entries ?? null,
        signatures: value<DictionarySignatures>(signatures) ?? {},
        installed,
        skipped: value<string>(skipped),
    };
}

export type DictionaryDownload = {
    files: DictionaryFile[];
    signatures: DictionarySignatures;
    key: string;
};

export function dictionaryDownload(
    manifest: DictionaryManifest,
    cached: CachedDictionary,
): DictionaryDownload {
    const groups = new Map<DictionaryKind, string[]>();
    for (const { kind, path, sha256 } of manifest.files) {
        if (kind !== "words" && !Object.hasOwn(dictionaryKeys, kind)) continue;
        const files = groups.get(kind) ?? [];
        files.push(`${path}:${sha256}`);
        groups.set(kind, files);
    }
    const signatures: DictionarySignatures = {};
    for (const [kind, files] of groups) {
        const signature = files.sort().join("\n");
        const saved = cached.signatures[kind];
        if (cached.installed.includes(kind)) {
            if (saved === signature) continue;
            // Old caches have a dated words version and no file signatures.
            if (!saved && cached.version === manifest.datasetVersion) continue;
        }
        signatures[kind] = signature;
    }
    return {
        files: manifest.files.filter(({ kind }) => Boolean(signatures[kind])),
        signatures,
        key: JSON.stringify(Object.entries(signatures).sort(([left], [right]) =>
            left.localeCompare(right),
        )),
    };
}

export async function skipDictionaryDownload(key: string) {
    await cache.values.put({ key: "skippedDictionaries", value: key });
}

async function sha256(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function unpack(file: DictionaryFile, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(`/api/dictionary/${file.path}`, { signal, cache: "no-cache" });
    if (!response.ok) throw new Error(`Dictionary download failed: ${file.path}`);
    const data = await response.arrayBuffer();
    const hash = await sha256(data);
    signal.throwIfAborted();
    if (hash !== file.sha256)
        throw new Error(`Dictionary checksum mismatch: ${file.path}`);
  const decompressed = new Response(
    new Blob([data])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"), { signal }),
  );
  return decompressed.json();
}

export async function loadDictionary(
    { files, signatures }: DictionaryDownload,
  signal: AbortSignal,
    onProgress: (done: number) => void,
): Promise<Snapshot | null> {
  signal.throwIfAborted();
    const original = await cache.values.get("dictionarySignatures");
    const wordSignature = signatures.words;
    const wordVersion = wordSignature
        ? await sha256(new TextEncoder().encode(wordSignature))
        : null;
    const dataByKind = new Map<Exclude<DictionaryKind, "words">, object>();
  let done = 0;
    for (let start = 0; start < files.length; start += dictionaryDownloadConcurrency) {
    signal.throwIfAborted();
    const controller = new AbortController();
    const batchSignal = AbortSignal.any([signal, controller.signal]);
        const downloads = files.slice(start, start + dictionaryDownloadConcurrency)
            .map((file) => ({ file, data: unpack(file, batchSignal) }));
    // Observe every rejection while consuming the downloads in manifest order.
    const settled = Promise.allSettled(downloads.map(({ data }) => data));
    try {
      for (const { file, data: download } of downloads) {
        const data = await download;
        signal.throwIfAborted();
          if (file.kind === "words" && wordVersion) {
          await cache.dictionaryWords.bulkPut(
              (data as DictionaryWord[]).map((word) => ({ ...word, datasetVersion: wordVersion })),
          );
          } else if (file.kind !== "words") {
              dataByKind.set(file.kind, Object.assign(dataByKind.get(file.kind) ?? {}, data));
          }
        signal.throwIfAborted();
          onProgress(++done);
      }
    } catch (error) {
      controller.abort();
      await settled;
      throw error;
    }
  }

    for (; ;) {
        signal.throwIfAborted();
        const previous = wordVersion
            ? await cache.transaction("r", cache.values, async () => ({
                inputs: await readSnapshotInputs(),
                snapshot: await cachedSnapshot(),
            }))
            : null;
        let snapshot: Snapshot | null = null;
        if (wordVersion && previous?.snapshot && previous.inputs.config && previous.inputs.collection) {
            const { collection, config, corrections } = previous.inputs;
            snapshot = await buildSnapshot(collection, config, corrections, wordVersion, lookupDictionary);
            snapshot.syncedAt = previous.snapshot.syncedAt;
        }

        const committed = await cache.transaction("rw", cache.values, cache.dictionaryWords, async () => {
      signal.throwIfAborted();
            const [previousVersion, previousSignatures] = await cache.values.bulkGet([
                "dictionaryVersion", "dictionarySignatures",
            ]);
            const installed = value<DictionarySignatures>(previousSignatures) ?? {};
            const before = value<DictionarySignatures>(original) ?? {};
            for (const [kind, target] of Object.entries(signatures) as [DictionaryKind, string][]) {
                if (installed[kind] !== before[kind] && installed[kind] !== target)
                    throw new Error("Dictionaries changed in another tab. Reopen this page to retry.");
            }
            if (previous && !sameSnapshotInputs(await readSourceVersion(), previous.inputs.version))
                return false;
            const rows: StoredValue[] = [...dataByKind].map(([kind, data]) => ({
                key: dictionaryKeys[kind], value: data,
            }));
            rows.push({ key: "dictionarySignatures", value: { ...installed, ...signatures } });
            if (wordVersion) rows.push({ key: "dictionaryVersion", value: wordVersion });
            if (snapshot) rows.push({ key: "snapshot", value: snapshot });
            await cache.values.bulkPut(rows);
            const oldVersion = value<string>(previousVersion);
            if (wordVersion && oldVersion && oldVersion !== wordVersion)
                await cache.dictionaryWords.where("datasetVersion").equals(oldVersion).delete();
      signal.throwIfAborted();
            return true;
        });
        if (committed) return snapshot;
    }
}
