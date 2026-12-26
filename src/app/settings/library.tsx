import { Card, field } from "@/components/page";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { msg } from "@/lib/i18n";
import { T } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { listLibrary } from "@/lib/library";
import { MAX_CONTENT, MAX_ITEMS, MAX_TITLE } from "@/lib/library/rules";

const RESULTS: Record<string, string> = {
  saved: msg("Library saved."),
  removed: msg("Removed from the library."),
  title: msg("Give it a title."),
  full: msg("The library is full."),
  address: msg("That address could not be read. It must be a public page with text."),
  empty: msg("Add some text, a text file or an address."),
  long: msg("The text is too long."),
  size: msg("The file is too large."),
  binary: msg("Only text can be kept in the library."),
  secret: msg("That looks like it holds a secret. Remove it first."),
};

export async function Library({ userId, result }: { userId: string; result?: string }) {
  const tr = await getT();
  const items = await listLibrary(getDb(), userId);
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold"><T k="Knowledge library" /></h2>
      <p className="text-muted-foreground text-sm">
        <T k="Documents, links and notes that agents can read in all your projects. A project shared with others gets only the items you allow there, because its members see what agents read." />
      </p>
      {result && RESULTS[result] && <p role="status" className="rounded-md border p-2 text-sm">{tr(RESULTS[result])}</p>}
      {items.length > 0 && (
        <p className="text-muted-foreground text-sm">
          <T k="{count} of {max} items" v={{ count: items.length, max: MAX_ITEMS }} />
        </p>
      )}
      {items.map((item) => (
        <form key={item.id} method="post" action="/api/settings/library" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 grow break-words">
            {item.url ? <a href={item.url} target="_blank" rel="noreferrer" className="underline">{item.title}</a> : item.title}
            {item.forShared && <span className="text-muted-foreground"> · <T k="also in shared projects" /></span>}
          </span>
          <Button type="submit" variant="outline" size="sm" name={item.forShared ? "unshare" : "share"} value={item.id}>
            {item.forShared ? <T k="Keep out of shared projects" /> : <T k="Allow in shared projects" />}
          </Button>
          {item.url && <Button type="submit" variant="outline" size="sm" name="refresh" value={item.id}><T k="Read again" /></Button>}
          <Button type="submit" variant="outline" size="sm" name="remove" value={item.id}><T k="Remove" /></Button>
        </form>
      ))}
      <form method="post" action="/api/settings/library" encType="multipart/form-data" className="space-y-2 text-sm">
        <label className="block">
          <T k="Title (an existing title replaces that item)" />
          <input name="title" maxLength={MAX_TITLE} className={field} />
        </label>
        <label className="block">
          <T k="Link (the page’s text is kept)" />
          <input type="url" name="url" className={field} />
        </label>
        <label className="block">
          <T k="Or a note" />
          <textarea name="content" rows={4} maxLength={MAX_CONTENT} className={field} />
        </label>
        <label className="block">
          <T k="Or a text file" />
          <input type="file" name="file" className={field} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="forShared" />
          <T k="Also use in projects shared with others" />
        </label>
        <Button type="submit"><T k="Add to library" /></Button>
      </form>
    </Card>
  );
}
