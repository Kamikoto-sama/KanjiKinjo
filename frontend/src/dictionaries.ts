import type { DictionaryKind } from "./api";
import type { DictionaryDownload } from "./cache";

export const dictionaryFeatures: Record<DictionaryKind, { name: string; ifMissing: string }> = {
    words: {
        name: "Words and furigana",
        ifMissing: "Words that need dictionary readings or furigana stay unresolved.",
    },
    similar: {
        name: "Lookalike kanji",
        ifMissing: "The Lookalikes tab stays hidden.",
    },
    "kanji-meanings": {
        name: "Kanji meanings",
        ifMissing: "English kanji meanings stay hidden.",
    },
    synonyms: {
        name: "Synonyms",
        ifMissing: "The Synonyms tab stays hidden.",
    },
};

export function pendingDictionaryKinds(download: DictionaryDownload) {
    return [...new Set(download.files.map(({ kind }) => kind))];
}
