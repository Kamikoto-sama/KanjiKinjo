<p align="center">
  <img src="frontend/public/icon.svg" alt="KanjiKinjo app icon" width="96" height="96">
</p>

<h1 align="center">KanjiKinjo</h1>

A web app that helps you remember Japanese vocabulary by finding connections between words you’ve already reviewed in Anki. When a kanji or reading looks familiar, you can see which other words in your deck use it.

- Automatically sync from AnkiWeb or import an Anki export manually.
- Search words by their Japanese spelling and see their readings with furigana. You can include words you haven't
  reviewed yet.
- Explore words in your deck that share kanji, contain visually similar kanji, have the same or similar readings, or are
  synonyms.
- Open a word’s page directly from an Anki card.
- Offline use. Install as a web app in a supported browser and browse your last synced or imported deck offline after initial setup.

## Mobile screenshots

<p align="center">
  <a href="docs/screenshots/mobile-import.png"><img src="docs/screenshots/mobile-import.png" alt="Import a deck from AnkiWeb or a local file" width="31%"></a>
  <a href="docs/screenshots/mobile-search.png"><img src="docs/screenshots/mobile-search.png" alt="Search results with furigana and translations" width="31%"></a>
  <a href="docs/screenshots/mobile-word.png"><img src="docs/screenshots/mobile-word.png" alt="Word page with tabs for kanji and reading relationships" width="31%"></a>
</p>

## Quick start

1. Open [KanjiKinjo](https://kanji.danteiru.space/).
2. Select **Sign in to AnkiWeb** to import and sync your collection, or **Choose file** to upload an `.apkg` or `.colpkg` with review history.
3. Under **Deck & fields**, choose a deck and decide whether to include its subdecks. For each note type you want to use, select **Word / spelling** and, if available, **Reading / furigana** and **Translation**. Select **Continue**.
4. Enter a Japanese spelling such as `転勤` in **Search by spelling**. Open a result to browse related words from your deck.

To jump to a word from Anki, open the KanjiKinjo menu and choose **Show card link template**. Copy the link for your note type and replace `PASTE_COPIED_LINK_HERE` in the example below. Add the resulting HTML to the card template for that note type.

```html
<a href="PASTE_COPIED_LINK_HERE">Explore related words</a>
```

Anki fills in the word fields when it renders the card.

## Which words appear?

KanjiKinjo uses words from your selected deck that contain at least one kanji. Mixed kanji and kana spellings such as
`食べる` are included. By default, lists show words with at least one card you’ve answered in Anki. Turn on **Show
unstudied words** in **Deck & fields** or in the **⋯** menu on the search or word page to include the rest. A direct
link can open an unstudied word regardless of the setting. If you imported or synced before this option was available,
sync or re-import your deck to download the unstudied words.

Notes with the same spelling and reading appear as one word, with translations from the visible notes combined and
duplicates removed.

On a word’s page, **All** shows each related word once. Use the other tabs to narrow the list.

- **Same kanji** shows words that share a kanji. Select a kanji in the current word to see its English meanings and
  filter by that character, then choose a reading if multiple readings are available.
- **Lookalikes** shows words with visually similar kanji and displays the matching character pairs.
- **Same reading** shows words with identical readings and different spellings and translations.
- **Similar reading** shows words whose readings match after removing `う` and small `っ`, such as `交渉（こうしょう）` and `故障（こしょう）`.
- **Synonyms** lists words in your deck that share a meaning in Japanese WordNet.

## Run locally

Use Python 3.13 and Node.js 22.x (22.12 or later) with npm. Run the following commands from the repository root.

```sh
python3.13 -m venv server/.venv
server/.venv/bin/python -m pip install -r server/requirements.txt
npm ci --prefix frontend
```

### Dictionary

Download the source data and generate the dictionary in `data/dictionary/`.

```sh
python3.13 scripts/fetch_sources.py
python3.13 -m scripts.build_dictionary
```

To refresh the kanji meanings, remove `data/sources/kanjidic2.xml.gz` and rerun both commands.

Rerun both commands before publishing an update with new or changed dictionaries. When KanjiKinjo finds dictionaries to
download, it shows which features you can use if you skip them. Select **Open Dictionaries** to review the download, or
**Skip for now** to keep using your deck. You can open **Dictionaries** from the deck menu later.

### Development server

Start the frontend and API together.

```sh
./scripts/dev.sh
```

Open [http://localhost:5173](http://localhost:5173).

## Build and run

### Without Docker

After installing the dependencies and generating the dictionary, build the frontend and start the server. FastAPI serves both the built frontend and the API.

```sh
npm --prefix frontend run build
server/.venv/bin/uvicorn server.main:app --host 127.0.0.1 --port 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000).

### With Docker

Install Docker with Buildx and generate the dictionary before building the image.

```sh
./scripts/build-container.sh kanjikinjo:local
docker run --rm --platform linux/amd64 -p 127.0.0.1:8000:8000 kanjikinjo:local
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000).

## Data and privacy

KanjiKinjo stores your deck data, settings, and AnkiWeb session key in your browser using IndexedDB. When you import a file, the server processes the uploaded package in a temporary directory and returns the extracted data to your browser. When you sign in to AnkiWeb, the KanjiKinjo server forwards your credentials to AnkiWeb. Sync only downloads data from AnkiWeb.

## Data sources and license

KanjiKinjo uses JMdict for spellings and readings, JmdictFurigana for furigana annotations, KANJIDIC2 for English kanji
meanings, and Kanji Database for visually similar kanji. These generated dictionary files are licensed under CC BY-SA
4.0.
The synonym file includes the Japanese WordNet license. See [NOTICE](NOTICE) for attribution.

The KanjiKinjo software is licensed under the PolyForm Noncommercial License 1.0.0. See [LICENSE](LICENSE).
