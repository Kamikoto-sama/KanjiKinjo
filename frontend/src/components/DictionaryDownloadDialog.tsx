import type { CachedDictionary, DictionaryDownload } from "../cache";
import { dictionaryFeatures, pendingDictionaryKinds } from "../dictionaries";
import { Button } from "./ui/button";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogTitle,
} from "./ui/alert-dialog";
import { useDialogFocus } from "./useDialogFocus";

export function DictionaryDownloadDialog({
                                             download,
                                             installed,
                                             onSkip,
                                             onOpenDictionaries,
                                         }: {
    download: DictionaryDownload;
    installed: CachedDictionary["installed"];
    onSkip: () => void;
    onOpenDictionaries: () => void;
}) {
    const focus = useDialogFocus();
    return (
        <AlertDialog open onOpenChange={(open) => {
            if (!open) onSkip();
        }}>
            <AlertDialogContent {...focus}>
                <AlertDialogTitle>Dictionary downloads available</AlertDialogTitle>
                <AlertDialogDescription>
                    You can keep using your deck. Here’s what happens if you skip the download.
                </AlertDialogDescription>
                <dl className="m-0 grid gap-3 text-sm">
                    {pendingDictionaryKinds(download).map((kind) => {
                        const { name, ifMissing } = dictionaryFeatures[kind];
                        const hasDictionary = installed.includes(kind);
                        return (
                            <div key={kind}>
                                <dt className="font-medium">
                                    {name}
                                    <span className="ml-2 font-normal text-muted-foreground">
                    {hasDictionary ? "Update available" : "Missing"}
                  </span>
                                </dt>
                                <dd className="m-0 text-muted-foreground">
                                    {hasDictionary ? "Your saved version stays in use." : ifMissing}
                                </dd>
                            </div>
                        );
                    })}
                </dl>
                <AlertDialogFooter>
                    <AlertDialogCancel>Skip for now</AlertDialogCancel>
                    <Button type="button" onClick={onOpenDictionaries}>Open Dictionaries</Button>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
