import { ArrowLeftIcon, ArrowRightIcon, BookOpenIcon, DownloadIcon, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type CachedDictionary, type DictionaryDownload, loadDictionary, readDictionary } from "../cache";
import { FormError } from "../components/FormError";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "../components/ui/card";
import { Spinner } from "../components/ui/spinner";
import { dictionaryFeatures, pendingDictionaryKinds } from "../dictionaries";
import type { Snapshot } from "../types";

function formatDownloadSize(download: DictionaryDownload) {
    const bytes = download.files.reduce((total, file) => total + file.bytes, 0);
  if (bytes >= 1_000_000) return `${Math.round(bytes / 100_000) / 10} MB`;
  return `${Math.ceil(bytes / 1_000)} KB`;
}

export function DictionariesPage({
                                     installed,
                                     download,
                                     checkError,
                                     onRetryCheck,
  onReady,
                                     onContinue,
                                     onSkip,
                                     onBack,
                                     returnsToDeck,
}: {
    installed: boolean;
    download: DictionaryDownload | null;
    checkError: string;
    onRetryCheck: () => void;
    onReady: (dictionary: CachedDictionary, snapshot: Snapshot | null) => void;
    onContinue: () => void;
    onSkip: () => Promise<void>;
    onBack: () => void;
    returnsToDeck: boolean;
}) {
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState<number | null>(null);
  const downloadRequest = useRef<AbortController | null>(null);
  const downloading = completed !== null;
    const hasDownloads = Boolean(download?.files.length);
    const ready = installed && Boolean(download) && !hasDownloads;
    const checkingSize = !download && !checkError;

  useEffect(() => () => downloadRequest.current?.abort(), []);

    async function startDownload(details: DictionaryDownload) {
    if (downloadRequest.current) return;
    const controller = new AbortController();
    downloadRequest.current = controller;
    setError("");
    setCompleted(0);
    try {
        const snapshot = await loadDictionary(details, controller.signal, setCompleted);
      const dictionary = await readDictionary();
      controller.signal.throwIfAborted();
        onReady(dictionary, snapshot);
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(reason instanceof Error ? reason.message : "Try again.");
    } finally {
      downloadRequest.current = null;
      if (!controller.signal.aborted) setCompleted(null);
    }
  }

    async function skip() {
        downloadRequest.current?.abort();
        setCompleted(null);
        try {
            await onSkip();
        } catch {
            setError("Could not save your choice. Try again.");
        }
    }

  function handleAction() {
    if (downloading || checkingSize) return;
      if (ready) onContinue();
      else if (hasDownloads && download) void startDownload(download);
      else onRetryCheck();
  }

  let action = "Download";
    if (ready) action = returnsToDeck ? "Continue to deck" : "Continue to deck setup";
  else if (downloading) action = "Downloading…";
    else if (error) action = "Retry download";
    else if (checkError) action = "Retry";

  let downloadSize = "Unavailable";
    if (hasDownloads && download) downloadSize = `About ${formatDownloadSize(download)}`;
  else if (ready) downloadSize = "Already downloaded";
  else if (checkingSize) downloadSize = "Checking…";

  return (
    <main className="screen active">
      <Card className="setup-window gap-0 py-0">
        <CardHeader className="setup-header">
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="Back"
            onClick={() => {
              downloadRequest.current?.abort();
                if (installed && !ready) void skip();
                else onBack();
            }}
          >
            <ArrowLeftIcon className="size-5" aria-hidden="true" />
          </Button>
          <h1>Dictionaries</h1>
        </CardHeader>

        <CardContent className="setup-content">
          <section
            className="mx-auto grid w-full max-w-xl gap-5 py-4 sm:py-10"
            aria-labelledby="dictionary-data"
          >
            <div className="flex items-start gap-4">
              <div className="grid size-12 shrink-0 place-items-center rounded-lg bg-accent text-primary">
                <BookOpenIcon className="size-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="m-0 text-xl font-semibold" id="dictionary-data">
                  Japanese dictionary data
                </h2>
                <p className="mt-2 mb-0 text-sm leading-relaxed text-muted-foreground">
                  KanjiKinjo uses dictionary data for readings, furigana,
                    kanji meanings, visually similar kanji, and synonyms. The data
                  is stored on this device for offline use.
                </p>
              </div>
            </div>

              {installed && hasDownloads && download && (
                  <Alert variant="warning">
                      <TriangleAlert aria-hidden="true"/>
                      <AlertTitle>Dictionary downloads available</AlertTitle>
                      <AlertDescription>
                          {pendingDictionaryKinds(download).map((kind) => dictionaryFeatures[kind].name).join(", ")}
                      </AlertDescription>
                  </Alert>
              )}

            <Card className="gap-3 p-4 sm:p-5">
              <dl className="m-0 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Download size</dt>
                <dd className="m-0 font-medium tabular-nums">{downloadSize}</dd>
              </dl>
                {downloading && download && (
                <div className="grid gap-2 border-t border-border pt-3 [border-top-style:solid]">
                  <progress
                    className="h-2 w-full accent-primary"
                    aria-label="Dictionary download"
                    value={completed}
                    max={download.files.length || 1}
                  />
                  <p
                    className="m-0 text-xs text-muted-foreground"
                    role="status"
                  >
                      {completed} of {download.files.length} files downloaded
                  </p>
                </div>
              )}
                {ready && (
                <p className="m-0 text-sm text-muted-foreground" role="status">
                  Dictionaries are ready to use.
                </p>
              )}
                {checkError && <FormError message={`Could not check dictionaries. ${checkError}`}/>}
                {error && <FormError message={`Could not load dictionaries. ${error}`}/>}
            </Card>
          </section>
        </CardContent>

          <CardFooter className="setup-footer">
              {installed && !ready && (
                  <Button
                      variant="outline"
                      size="lg"
                      className="grow max-sm:px-3 sm:grow-0"
                      onClick={() => void skip()}
                  >
                      Skip for now
                  </Button>
              )}
          <Button
              className="ml-auto grow aria-busy:bg-accent aria-busy:text-foreground aria-disabled:cursor-not-allowed max-sm:has-[>svg]:px-3 sm:grow-0"
            size="lg"
            onClick={handleAction}
            disabled={checkingSize}
              aria-busy={downloading}
            aria-disabled={downloading}
          >
              {downloading ? (
                  <Spinner aria-hidden="true"/>
              ) : ready ? (
              <ArrowRightIcon aria-hidden="true" />
            ) : (
              <DownloadIcon aria-hidden="true" />
            )}
            {action}
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
