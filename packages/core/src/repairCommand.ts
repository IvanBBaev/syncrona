// SPDX-License-Identifier: GPL-3.0-or-later
import { SN, Sync } from "@syncrona/types";
import { assertProjectScope } from "./projectScope.js";
import * as cp from "child_process";
import { promises as fsp } from "fs";
import * as ConfigManager from "./config.js";
import inquirer from "inquirer";
import * as AppUtils from "./appUtils.js";
import path from "path";
import * as FileUtils from "./FileUtils.js";
import { isFlatEncoded, FLAT_FIELD_SEPARATOR } from "./flatLayout.js";
import {
  META_SIDECAR_FILE_NAME,
  isMetaSidecarPath,
  withoutSecretRuleColumns,
} from "./metaFields.js";
import { inspectCompositeLayout } from "./dataModelComposite.js";
import { logger } from "./Logger.js";
import { formatTable } from "./genericUtils.js";
import { canonicalFolderKey } from "./recordFolderNames.js";
import { setLogLevel, logErrorHint } from "./commandHelpers.js";

export type RepairCmdArgs = Sync.SharedCmdArgs & {
  apply?: boolean;
  prune?: boolean;
  ci?: boolean;
};

const countMissing = (missing: SN.MissingFileTableMap): number =>
  Object.values(missing).reduce(
    (sum, records) => sum + Object.keys(records).length,
    0
  );

// A path is only a candidate orphan when it has the manifest's own on-disk
// shape: `<table>/<record>/<field>.<ext>` (folder mode) or
// `<table>/<record>~<field>.<ext>` (DX17 flat mode), relative to the source
// directory. Anything else under `src` — helper modules, tests, READMEs,
// tsconfig, a stray node_modules — can never be produced by a download, so it
// can never be an orphan of one. Dot-prefixed segments (.git, .vscode,
// .eslintrc) are excluded outright.
function isManifestShapedPath(sourcePath: string, filePath: string): boolean {
  const rel = path.relative(sourcePath, filePath);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return false;
  }
  const segments = rel.split(/[/\\]/).filter((seg) => seg.length > 0);
  if (segments.some((seg) => seg.startsWith("."))) {
    return false;
  }
  const fileName = segments[segments.length - 1];
  if (!path.extname(fileName)) {
    return false;
  }
  if (segments.length === 3) {
    return true;
  }
  return segments.length === 2 && isFlatEncoded(fileName);
}

// REV-140: the manifest key and the name the filesystem hands back are not
// always the same byte sequence. getFileContextFromPath resolves a path with an
// exact-string lookup (`records[recordName]`), so a live, tracked file looked
// unclaimed whenever the two encodings differed: a record name written as NFC
// but stored/returned as NFD on a normalizing volume (HFS+, many SMB/NAS
// mounts), or a Windows record name whose trailing dot/space the OS strips at
// creation. `SNFileExists` is normalization-insensitive, so such a file is not
// reported missing and never re-downloaded either — `repair --apply --prune`
// simply deleted it, along with any local edits not yet pushed. Compare the two
// names in a canonical form before calling a shape-matching path an orphan.
// Case folds too, because the third way the two names diverge is case and it is
// the most common of the three: `SNFileExists` decides "already present" with
// `fsp.stat`, which is case-insensitive on APFS and NTFS — the default on both
// macOS and Windows. So a manifest record "Foo" whose folder is on disk as "foo"
// is not reported missing (stat finds it) while the orphan lookup, which is a
// byte-exact `records[recordName]`, does not claim it — and `repair --apply
// --prune` deleted a file the manifest does claim. The fold is the one the
// folder naming rules use to decide two record names collide
// (recordFolderNames.canonicalFolderKey), so the two modules agree on when two
// names are "the same name". Merging two records that differ only in case is
// the safe direction — it can only ever make this predicate refuse to delete.
const canonicalName = canonicalFolderKey;

// Own keys only. Table and record names come off a directory listing, and a
// plain `tables[name]` answers an inherited Object.prototype member for a
// directory named `constructor`, `toString` or `hasOwnProperty`: a truthy value
// with no records, so the files under it read as the orphans of a listed table
// (and were pruned) instead of as files of a table the manifest does not list.
const hasOwn = (map: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(map, key);

// The manifest table a directory name denotes, under any encoding of the name.
function findTable(
  manifest: SN.AppManifest,
  name: string
): SN.TableConfig | undefined {
  const tables = manifest.tables ?? {};
  if (hasOwn(tables, name)) {
    return tables[name];
  }
  const canonical = canonicalName(name);
  return Object.entries(tables).find(([key]) => canonicalName(key) === canonical)?.[1];
}

// True when `records` holds `name` under any encoding of it.
const hasRecordNamed = (records: object, name: string): boolean => {
  const canonical = canonicalName(name);
  return Object.keys(records).some((key) => canonicalName(key) === canonical);
};

// The <table>/<record> pair a manifest-shaped path encodes (folder mode keeps
// them as their own segments; flat mode packs the record into the file stem
// ahead of the LAST separator, exactly as getFileContextFromPath reads it).
function recordKeyFromPath(
  sourcePath: string,
  filePath: string
): { table: string; record: string } | undefined {
  const segments = path
    .relative(sourcePath, filePath)
    .split(/[/\\]/)
    .filter((seg) => seg.length > 0);
  if (segments.length === 3) {
    return { table: segments[0], record: segments[1] };
  }
  if (segments.length === 2) {
    const stem = path.basename(segments[1], path.extname(segments[1]));
    return {
      table: segments[0],
      record: stem.slice(0, stem.lastIndexOf(FLAT_FIELD_SEPARATOR)),
    };
  }
  return undefined;
}

// True when the manifest holds a record for this path under a different
// encoding of the same name. A byte-exact record hit deliberately returns false:
// there the strict lookup failed on the FIELD, not on the name, so the file is
// a genuine orphan and stays prunable.
function isClaimedUnderAnotherEncoding(
  manifest: SN.AppManifest,
  sourcePath: string,
  filePath: string
): boolean {
  const key = recordKeyFromPath(sourcePath, filePath);
  if (!key) {
    return false;
  }
  const records = findTable(manifest, key.table)?.records;
  if (!records || hasOwn(records, key.record)) {
    return false;
  }
  return hasRecordNamed(records, key.record);
}

// The field a manifest-shaped path names: the file stem in folder mode, the
// part of the stem after the LAST separator in flat mode.
function fieldStemFromPath(sourcePath: string, filePath: string): string | undefined {
  const segments = path
    .relative(sourcePath, filePath)
    .split(/[/\\]/)
    .filter((seg) => seg.length > 0);
  const name = segments[segments.length - 1];
  if (segments.length === 3) {
    return path.basename(name, path.extname(name));
  }
  if (segments.length === 2) {
    const stem = path.basename(name, path.extname(name));
    return stem.slice(stem.lastIndexOf(FLAT_FIELD_SEPARATOR) + FLAT_FIELD_SEPARATOR.length);
  }
  return undefined;
}

// True when a record of this path lists the file's field under another case
// (or encoding) of its name: `Script.js` for field `script`. findFieldRepresentation
// matches the field on a case-folded stem, so such a file is the field's local
// copy — refresh never writes a second one beside it — yet the byte-exact
// getFileContextFromPath lookup misses it, and `--prune` deleted the only copy.
function isFieldClaimedUnderAnotherCase(
  manifest: SN.AppManifest,
  sourcePath: string,
  filePath: string
): boolean {
  const key = recordKeyFromPath(sourcePath, filePath);
  const field = fieldStemFromPath(sourcePath, filePath);
  if (!key || field === undefined) {
    return false;
  }
  const records = findTable(manifest, key.table)?.records;
  if (!records) {
    return false;
  }
  const recordName = canonicalName(key.record);
  const fieldName = canonicalName(field);
  return Object.entries(records).some(
    ([name, record]) =>
      canonicalName(name) === recordName &&
      (record.files ?? []).some((file) => canonicalName(file.name) === fieldName)
  );
}

// Batch 4b R3: what a `.meta.json` sidecar is to repair. A sidecar is kept when
// the manifest holds its record (under any encoding of the name: the sidecar
// belongs to the record, even when the manifest lost its metadata layer). It is
// an orphan when the manifest lists its table but no record of that name, which
// is what a record deleted on the instance leaves behind after a refresh; left
// in place, a later `push --create` would POST it back. A sidecar of a table
// the manifest does not list at all is neither: it may be a new record for
// `push --create` on a table never pulled, or a table a refused read left out,
// so it is reported and never pruned.
type SidecarVerdict = "tracked" | "orphan" | "untracked-table";

function classifySidecar(
  manifest: SN.AppManifest,
  sourcePath: string,
  filePath: string
): SidecarVerdict {
  const rel = path.relative(sourcePath, filePath);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return "tracked";
  }
  const segments = rel.split(/[/\\]/).filter((seg) => seg.length > 0);
  // The two shapes a download writes: `<table>/<record>/.meta.json` and the
  // flat `<table>/<record>~.meta.json`. Anything else is not repair's to judge.
  const shaped =
    (segments.length === 3 && segments[2] === META_SIDECAR_FILE_NAME) ||
    (segments.length === 2 && isFlatEncoded(segments[1]));
  if (!shaped || segments.slice(0, 2).some((seg) => seg.startsWith("."))) {
    return "tracked";
  }
  const key = recordKeyFromPath(sourcePath, filePath);
  if (!key || key.record === "") {
    return "tracked";
  }
  const table = findTable(manifest, key.table);
  if (!table) {
    return "untracked-table";
  }
  const records = table.records ?? {};
  return hasOwn(records, key.record) || hasRecordNamed(records, key.record)
    ? "tracked"
    : "orphan";
}

// Files present on disk under the source directory that do not map back to a
// manifest record/field. Best-effort: getFileContextFromPath returns undefined
// for a path that no manifest record claims, which is exactly an orphan.
//
// The shape filter is the safety net for `--prune`: getFileContextFromPath
// returns undefined for ANY unmapped path (and swallows every lookup error),
// so without it every hand-written file under the source directory — sources,
// docs, config, node_modules — was reported as an orphan and deleted.
async function findOrphanFiles(manifest: SN.AppManifest): Promise<string[]> {
  const sourcePath = path.resolve(ConfigManager.getSourcePath());
  const allFiles = await FileUtils.getPathsInPath(sourcePath);
  const orphans: string[] = [];
  const encodingMismatches: string[] = [];
  const untrackedSidecars: string[] = [];
  const untrackedTableFiles: string[] = [];
  for (const file of allFiles) {
    // DX22: a `.meta.json` sidecar is never an orphan. Against a healthy
    // manifest getFileContextFromPath resolves it and the check below would let
    // it through anyway — but a manifest that lost its metadata layer is exactly
    // the case that matters here, and `repair --apply --prune` would then delete
    // every sidecar in the workspace on the strength of a failed dictionary
    // read. The sidecar belongs to its record, and the record is in the
    // manifest; that is enough to keep it. (In the nested layout the shape
    // filter also hides it — a dot-prefixed segment — but in the flat layout
    // `<record>~.meta.json` is an ordinary file name and this is the only guard.)
    //
    // R3: "belongs to its record" holds only while the manifest has that
    // record. See classifySidecar for the sidecar whose record is gone.
    if (isMetaSidecarPath(file)) {
      const verdict = classifySidecar(manifest, sourcePath, file);
      if (verdict === "orphan") {
        orphans.push(file);
      } else if (verdict === "untracked-table") {
        untrackedSidecars.push(file);
      }
      continue;
    }
    if (
      !isManifestShapedPath(sourcePath, file) ||
      FileUtils.getFileContextFromPath(file) !== undefined
    ) {
      continue;
    }
    if (
      isClaimedUnderAnotherEncoding(manifest, sourcePath, file) ||
      isFieldClaimedUnderAnotherCase(manifest, sourcePath, file)
    ) {
      encodingMismatches.push(file);
      continue;
    }
    // The same rule as for a sidecar (see classifySidecar): a field file is the
    // leftover of a record only when the manifest lists its table. A table the
    // manifest does not list was never pulled or could not be read, so its files
    // are new work for `push --create` or simply outside this manifest's view.
    const key = recordKeyFromPath(sourcePath, file);
    if (key && !findTable(manifest, key.table)) {
      untrackedTableFiles.push(file);
      continue;
    }
    orphans.push(file);
  }
  if (untrackedSidecars.length > 0) {
    logger.warn(
      `Kept ${untrackedSidecars.length} metadata sidecar(s) of table(s) the manifest does not list ` +
        "(new records for `push --create`, or a table the last refresh could not read). " +
        "They are never pruned:\n" +
        untrackedSidecars.map((f) => `  ${f}`).join("\n")
    );
  }
  if (untrackedTableFiles.length > 0) {
    logger.warn(
      `Kept ${untrackedTableFiles.length} file(s) of table(s) the manifest does not list ` +
        "(new records for `push --create`, or a table the last refresh could not read). " +
        "They are never pruned:\n" +
        untrackedTableFiles.map((f) => `  ${f}`).join("\n")
    );
  }
  if (encodingMismatches.length > 0) {
    logger.warn(
      `Kept ${encodingMismatches.length} tracked file(s) whose on-disk name differs from the manifest only in encoding (case, Unicode normalization or trailing dots/spaces):\n` +
        encodingMismatches.map((f) => `  ${f}`).join("\n")
    );
  }
  return orphans;
}

// Git is run straight from here rather than through gitUtils: those helpers
// answer "what changed against a ref" for push, while prune needs the opposite
// question — which files are byte-identical to a committed blob — and a cwd of
// the source directory rather than the process's.
//
// The variables an outer git process exports (a hook, `git rebase -x`, a
// worktree script) would override discovery: with GIT_DIR set, git takes the cwd
// as the top of the work tree, so every committed path gains a prefix the orphan
// paths lack and nothing lines up — or another repository entirely answers.
// The repository that holds the source directory is the only one whose evidence
// counts, so discovery always starts from it.
const DISCOVERY_OVERRIDES = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
];

// GIT_LITERAL_PATHSPECS: every path repair hands git names one file, never a
// pattern. A record name such as `Approval [old]` is a glob to git (`[old]`
// matches one of `o`, `l`, `d`), so a pathspec reading of it reaches another
// record's file.
const gitEnv = (): NodeJS.ProcessEnv => {
  const env = { ...process.env };
  for (const key of DISCOVERY_OVERRIDES) {
    delete env[key];
  }
  env.GIT_LITERAL_PATHSPECS = "1";
  return env;
};

/** A failed git call: `message` is git's own reason, `stdout` what it printed first. */
class GitError extends Error {
  constructor(
    message: string,
    readonly stdout: string
  ) {
    super(message);
    this.name = "GitError";
  }
}

// git's reason for a failure: its `fatal:` line, else its last non-empty stderr
// line. Never the command line — for hash-object that would be the path list.
const gitReason = (args: string[], err: { code?: unknown }, stderr: string): string => {
  if (err.code === "ENOENT") {
    return "git is not installed or not on PATH";
  }
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return (
    lines.find((line) => line.startsWith("fatal:")) ??
    lines[lines.length - 1] ??
    `git ${args[0]} exited with code ${String(err.code)}`
  );
};

const runGit = (cwd: string, args: string[], input?: string): Promise<string> =>
  new Promise<string>((resolve, reject) => {
    const child = cp.execFile(
      "git",
      args,
      { cwd, env: gitEnv(), maxBuffer: 256 * 1024 * 1024 },
      (err, stdout, stderr) =>
        err
          ? reject(new GitError(gitReason(args, err, String(stderr)), String(stdout)))
          : resolve(String(stdout))
    );
    if (input !== undefined) {
      // A git that exits before reading all of stdin (a fatal on one path)
      // closes the pipe: that EPIPE is the failure the callback already reports.
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(input);
    }
  });

// hash-object --stdin-paths reads one path per line and C-unquotes a line that
// starts with a double quote; quoting such a path keeps it literal.
const stdinPath = (full: string): string =>
  full.startsWith('"') ? `"${full.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : full;

/**
 * What git says about the orphans: the ones it can restore byte for byte, the
 * ones whose content matches HEAD only through a conversion (a clean filter or
 * line-ending normalization), and the ones it could not read.
 */
type GitEvidence = {
  restorable: Set<string>;
  converted: Set<string>;
  unreadable: Map<string, string>;
};

type HashEntry = { file: string; full: string };

/**
 * `git hash-object --stdin-paths [extra]` over `entries`, run from the top
 * level (--stdin-paths names are read from there). Paths go to git on stdin,
 * not as arguments, so no command-line length limit (32,767 characters on
 * Windows) applies however many orphans there are. One file git cannot read
 * (permissions, a file locked on Windows) lands in `unreadable` with git's
 * reason and the rest are still hashed; a failure that is not about one file
 * throws.
 */
async function hashPaths(
  toplevel: string,
  entries: HashEntry[],
  extra: string[],
  key: (name: string) => string,
  unreadable: Map<string, string>
): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  const take = (batch: HashEntry[], printed: string[]): void => {
    batch.forEach(({ file }, index) => hashes.set(file, printed[index]));
  };
  const hashesOf = (stdout: string): string[] => stdout.split(/\r?\n/).filter((h) => h !== "");
  let queue = entries;
  while (queue.length > 0) {
    const input = queue.map(({ full }) => stdinPath(full)).join("\n") + "\n";
    try {
      take(queue, hashesOf(await runGit(toplevel, ["hash-object", ...extra, "--stdin-paths"], input)));
      break;
    } catch (e) {
      // git hashes in order and stops at the first path it cannot read: the
      // hashes it printed belong to the paths before it.
      const done = e instanceof GitError ? hashesOf(e.stdout) : [];
      const culprit = queue[done.length];
      const reason = e instanceof Error ? e.message : String(e);
      // A failure that does not name the next path is not about one file: git
      // cannot answer, and nothing is vouched for.
      if (!culprit || !key(reason).includes(key(culprit.full))) {
        throw e;
      }
      take(queue.slice(0, done.length), done);
      unreadable.set(culprit.file, reason);
      queue = queue.slice(done.length + 1);
    }
  }
  return hashes;
}

/**
 * The orphans git can give back: files whose bytes are exactly a blob of the
 * HEAD commit at the same path. That is the whole rule `--prune` deletes by.
 *
 * "No manifest record claims it" describes two very different files: the
 * leftover of a record deleted on the instance, and local work not pushed yet —
 * a new script, a new column's `.meta.json` — that `push --create` would
 * create. The manifest cannot tell them apart; git can. A file committed and
 * unchanged since HEAD is recoverable with `git checkout HEAD -- <file>`, so
 * deleting it loses nothing. Everything else — untracked, ignored, staged but
 * never committed, or edited since HEAD (staged or not) — is kept.
 *
 * Content is compared by hash rather than read from `git status`, so neither an
 * index flag (assume-unchanged, skip-worktree) nor a stale stat cache can make
 * an edited file look clean.
 *
 * The hash is of the raw bytes (`hash-object --no-filters`), not of what a
 * commit would store. A clean filter can be lossy — one that redacts a secret
 * turns `SECRET` into the `REDACTED` the commit holds — and then the filtered
 * hash matches the blob while a checkout writes back `REDACTED`: the file is
 * not restorable, it only looks committed. Line-ending normalization is the
 * common case of the same thing: a CRLF copy of an LF blob (`text=auto`,
 * `core.autocrlf`) matches only after conversion. Such a file is kept and
 * reported as "matches HEAD only after conversion", never pruned: the safe
 * direction, at the cost of keeping a CRLF checkout git could arguably have
 * reproduced. A second, filtered hash of the raw mismatches tells that case
 * apart from a real edit, for the report only.
 *
 * Names: git with `core.precomposeunicode` (macOS's default) records a name in
 * NFC while the file system hands back the NFD a tool may have written, so with
 * that setting both sides are compared in NFC. Without it, NFC and NFD names are
 * distinct paths to git and are compared as they are.
 *
 * Throws when git cannot answer at all: git missing, the source directory
 * outside a repository, or a repository with no commit yet.
 */
async function restorableFromGit(sourcePath: string, files: string[]): Promise<GitEvidence> {
  // `--show-toplevel` and `--show-prefix` print one line each, the prefix with a
  // trailing slash (or an empty line at the top level).
  const [toplevel, prefix = ""] = (
    await runGit(sourcePath, ["rev-parse", "--show-toplevel", "--show-prefix"])
  )
    .replace(/\r?\n$/, "")
    .split(/\r?\n/);
  const precompose =
    (await runGit(sourcePath, ["config", "--bool", "core.precomposeunicode"]).catch(() => ""))
      .trim() === "true";
  const key = (name: string): string => (precompose ? name.normalize("NFC") : name);

  const committed = new Map<string, string>();
  // `--full-name` lists paths from the top of the repository whatever the cwd;
  // `-z` turns quoting off. Run from the source directory, it still lists only
  // that subtree.
  const listing = await runGit(sourcePath, ["ls-tree", "-r", "-z", "--full-name", "HEAD"]);
  for (const entry of listing.split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab < 0) {
      continue;
    }
    const [mode, type, blob] = entry.slice(0, tab).split(" ");
    // Regular files only: a symlink or a submodule is not something a download
    // writes, and its "content" is not what hash-object would read.
    if (type === "blob" && (mode === "100644" || mode === "100755")) {
      committed.set(key(entry.slice(tab + 1)), blob);
    }
  }
  // The orphan paths are made relative to the source directory as given (so one
  // reached through a symlink still lines up), then prefixed to a full name.
  // A name holding a line break cannot travel one-per-line on stdin; it is
  // simply not vouched for, so it is kept.
  const candidates = files
    .map((file) => ({
      file,
      full: prefix + path.relative(sourcePath, file).split(path.sep).join("/"),
    }))
    .filter(({ full }) => !/[\r\n]/.test(full) && committed.has(key(full)));
  const blobOf = ({ full }: HashEntry): string | undefined => committed.get(key(full));

  const unreadable = new Map<string, string>();
  const raw = await hashPaths(toplevel, candidates, ["--no-filters"], key, unreadable);
  const restorable = new Set<string>();
  const mismatched: HashEntry[] = [];
  for (const entry of candidates) {
    if (unreadable.has(entry.file)) {
      continue;
    }
    if (raw.get(entry.file) === blobOf(entry)) {
      restorable.add(entry.file);
    } else {
      mismatched.push(entry);
    }
  }
  const converted = new Set<string>();
  if (mismatched.length > 0) {
    const filtered = await hashPaths(toplevel, mismatched, [], key, unreadable);
    for (const entry of mismatched) {
      if (!unreadable.has(entry.file) && filtered.get(entry.file) === blobOf(entry)) {
        converted.add(entry.file);
      }
    }
  }
  return { restorable, converted, unreadable };
}

// POSIX single-quoting, only where a path needs it, so the common case stays
// readable and a name with spaces or `$` still pastes into a shell as written.
const shellQuote = (arg: string): string =>
  /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, "'\\''")}'`;

// Up to this many deleted files are named in the printed restore command;
// beyond that it would be a wall of text, so a template is printed instead.
const RESTORE_LIST_LIMIT = 10;

// The restore command as printed. `--literal-pathspecs` because checkout reads
// each path as a pathspec: `sys_script/Approval [old]/script.js` is a glob that
// also matches `Approval o/script.js`, and a plain checkout would reset that
// live file too, discarding its unpushed edit.
const RESTORE_COMMAND = "git --literal-pathspecs checkout HEAD --";

/** The command that brings pruned files back, from the commit that vouched for them. */
function restoreHint(sourcePath: string, deleted: string[]): string {
  const base = `git -C ${shellQuote(sourcePath)} --literal-pathspecs checkout HEAD --`;
  if (deleted.length <= RESTORE_LIST_LIMIT) {
    const rels = deleted.map((file) =>
      shellQuote(path.relative(sourcePath, file).split(path.sep).join("/"))
    );
    return `Restore them with: ${base} ${rels.join(" ")}`;
  }
  return `Restore any of them with: ${base} <file> (paths relative to the source directory, as listed above).`;
}

/**
 * The manifest as HEAD committed it, or undefined when git has no committed copy
 * (the manifest is ignored, never committed, outside any repository) or it does
 * not parse. `HEAD:./<name>` resolves against the manifest's own directory.
 */
async function committedManifest(): Promise<SN.AppManifest | undefined> {
  try {
    const manifestPath = ConfigManager.getManifestPath();
    const text = await runGit(path.dirname(manifestPath), [
      "show",
      `HEAD:./${path.basename(manifestPath)}`,
    ]);
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as SN.AppManifest) : undefined;
  } catch (_e) {
    return undefined;
  }
}

// True when `manifest` tracks this record of this table with a sys_id: the
// record existed on the instance when that manifest was written.
function tracksInstanceRecord(
  manifest: SN.AppManifest | undefined,
  table: string,
  record: string
): boolean {
  const records = manifest ? findTable(manifest, table)?.records : undefined;
  if (!records || typeof records !== "object") {
    return false;
  }
  const canonical = canonicalName(record);
  return Object.entries(records).some(
    ([key, entry]) =>
      (key === record || canonicalName(key) === canonical) &&
      typeof (entry as { sys_id?: unknown })?.sys_id === "string" &&
      (entry as { sys_id: string }).sys_id !== ""
  );
}

/**
 * Finding 9: the orphans that belong to a record awaiting `push --create`.
 *
 * "Awaiting creation" is exactly what `push --create` itself would act on:
 * parseUnmappedPath answers a record for every unmapped path whose record the
 * manifest does not hold. A leftover of a record deleted on the instance looks
 * the same from the current manifest, so the one thing that sets it apart is
 * that an earlier manifest tracked it with a sys_id — and the only earlier
 * manifest repair can trust is the one HEAD committed. A record that manifest
 * tracked is a leftover and stays subject to the git rule; every other record is
 * new local work and is never pruned, whether git holds it or not (committing a
 * record before pushing it is ordinary, and must not make it deletable).
 */
async function awaitingCreate(orphans: string[]): Promise<Set<string>> {
  const pending = orphans.flatMap((file) => {
    const record = FileUtils.parseUnmappedPath(file);
    return record ? [{ file, table: record.table, recordName: record.recordName }] : [];
  });
  if (pending.length === 0) {
    return new Set();
  }
  const committed = await committedManifest();
  return new Set(
    pending
      .filter(({ table, recordName }) => !tracksInstanceRecord(committed, table, recordName))
      .map(({ file }) => file)
  );
}

/** Which orphans `--prune` deletes, and why each of the others is kept. */
type PrunePlan = {
  sourcePath: string;
  prunable: string[];
  keptPending: string[];
  keptUnreadable: string[];
  keptConverted: string[];
  keptLocal: string[];
  unreadable: Map<string, string>;
};

/**
 * Sorts the orphans into the ones `--prune` deletes and the ones it keeps. The
 * same plan drives the real run and `--apply --prune --dry-run`, so the preview
 * names exactly the files a run would delete. Logs the refusal, sets the exit
 * code and answers undefined when nothing may be pruned at all.
 */
async function planPrune(orphans: string[]): Promise<PrunePlan | undefined> {
  // Refuse to prune when the source directory IS the project root (a
  // `sourceDirectory` of "." or ""): the shape filter alone would still put
  // every top-level `<dir>/<dir>/<file.ext>` in the repo — including the
  // manifest's sibling packages — within deletion range.
  if (path.resolve(ConfigManager.getSourcePath()) === path.resolve(ConfigManager.getRootDir())) {
    logger.error(
      "Refusing to prune: the source directory is the project root. Set a dedicated `sourceDirectory` in sync.config.js first."
    );
    process.exitCode = 1;
    return undefined;
  }
  const sourcePath = path.resolve(ConfigManager.getSourcePath());
  let evidence: GitEvidence;
  try {
    evidence = await restorableFromGit(sourcePath, orphans);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    logger.error(
      `Refusing to prune: git cannot show which orphans are committed and unchanged (${reason}). ` +
        "`--prune` deletes only files git can restore, so an orphan that is new local work " +
        "(a script or column not pushed yet) is never lost. Commit the source directory to a " +
        "git repository first, or delete the orphans listed above by hand."
    );
    process.exitCode = 1;
    return undefined;
  }
  const { restorable, converted, unreadable } = evidence;
  const pendingCreate = await awaitingCreate(orphans);
  const judged = orphans.filter((orphan) => !pendingCreate.has(orphan));
  return {
    sourcePath,
    prunable: judged.filter((orphan) => restorable.has(orphan)),
    keptPending: orphans.filter((orphan) => pendingCreate.has(orphan)),
    keptUnreadable: judged.filter((orphan) => unreadable.has(orphan)),
    keptConverted: judged.filter((orphan) => converted.has(orphan)),
    keptLocal: judged.filter(
      (orphan) => !restorable.has(orphan) && !unreadable.has(orphan) && !converted.has(orphan)
    ),
    unreadable,
  };
}

/** One warning per reason an orphan is kept. */
function reportKept(plan: PrunePlan): void {
  const list = (files: string[]): string => files.map((f) => `  ${f}`).join("\n");
  if (plan.keptPending.length > 0) {
    // Not "run push --create": a record deleted on the instance after the
    // committed manifest was refreshed lands here too, and creating it would
    // bring back what someone deleted.
    logger.warn(
      `Kept ${plan.keptPending.length} orphan file(s) of record(s) with no sys_id mapping ` +
        "(awaiting `push --create`): neither the manifest nor the one HEAD committed maps them " +
        "to an instance record, and `--prune` never deletes them, committed or not. " +
        "`syncrona push --create` would create these records on the instance; if a record was " +
        "deleted on the instance, delete its files by hand instead:\n" +
        list(plan.keptPending)
    );
  }
  if (plan.keptUnreadable.length > 0) {
    logger.warn(
      `Kept ${plan.keptUnreadable.length} orphan file(s) git could not read, so it cannot vouch ` +
        "for their content:\n" +
        plan.keptUnreadable.map((f) => `  ${f}: ${plan.unreadable.get(f)}`).join("\n")
    );
  }
  if (plan.keptConverted.length > 0) {
    logger.warn(
      `Kept ${plan.keptConverted.length} orphan file(s) whose content matches HEAD only after ` +
        "git's clean filter or line-ending conversion: a checkout would not write these exact " +
        "bytes back, so git cannot restore them. Delete these by hand if they are not needed:\n" +
        list(plan.keptConverted)
    );
  }
  if (plan.keptLocal.length > 0) {
    logger.warn(
      `Kept ${plan.keptLocal.length} orphan file(s) git cannot restore ` +
        "(untracked, ignored, staged but never committed, or edited since HEAD). " +
        "`--prune` deletes only files git holds committed and unchanged; delete these by hand " +
        "if they are not needed:\n" +
        list(plan.keptLocal)
    );
  }
}

const NOTHING_TO_PRUNE =
  "Nothing to prune: no orphan is committed unchanged in git outside a record awaiting `push --create`.";

/**
 * `--apply --prune --dry-run`: names the files a real run would delete and,
 * through the same warnings, the ones it would keep and why. Deletes nothing,
 * re-downloads nothing, never prompts.
 */
async function previewPrune(orphans: string[], missingCount: number): Promise<void> {
  const plan = await planPrune(orphans);
  if (!plan) {
    return;
  }
  reportKept(plan);
  if (missingCount > 0) {
    logger.info(`Dry run: would re-download ${missingCount} missing file(s).`);
  }
  if (plan.prunable.length === 0) {
    logger.info(`Dry run: ${NOTHING_TO_PRUNE}`);
    return;
  }
  logger.info(
    `Dry run: would delete ${plan.prunable.length} orphan file(s) git holds committed and unchanged ` +
      "(nothing was deleted):\n" +
      plan.prunable.map((f) => `  ${f}`).join("\n")
  );
}

/**
 * DX18: reconcile the manifest against the files on disk and (optionally) repair.
 * Reports files the manifest expects but are missing locally, and local files
 * no manifest record claims (orphans). Dry-run by default — only `--apply`
 * re-downloads missing files, and only `--prune` deletes orphans, and of those
 * only the ones git holds committed and unchanged (see restorableFromGit) and
 * never the files of a record awaiting `push --create` (see awaitingCreate).
 */
export async function repairCommand(args: RepairCmdArgs): Promise<void> {
  setLogLevel(args);

  // An unreadable manifest is reported the same way as a missing one.
  const manifest = ((): SN.AppManifest | undefined => {
    try {
      return ConfigManager.getManifest();
    } catch {
      return undefined;
    }
  })();
  if (!manifest) {
    process.exitCode = 1;
    logger.error("No manifest found. Run `syncrona refresh` or `syncrona download <scope>` first.");
    return;
  }

  try {
    // Repair can fetch by record ID and prune files without rebuilding the manifest.
    const apply = args.apply === true && args.dryRun !== true;
    if (apply) assertProjectScope(manifest.scope);

    // SDK-F2: a workspace holding both data-model layouts (or the one its
    // config does not use) has no single answer to "what is missing", and a
    // re-download would only add to the mix — so it is reported and nothing
    // else runs. The documents themselves are never deleted here.
    let config: Sync.Config;
    try {
      config = ConfigManager.getConfig() as Sync.Config;
    } catch (_e) {
      // No loaded config means the defaults, and the default layout is "records".
      config = {} as Sync.Config;
    }
    const layout = await inspectCompositeLayout(manifest, config, ConfigManager.getSourcePath());
    if (layout.conflicts.length > 0) {
      logger.error(
        `Data-model layout conflict (dataModelLayout "${layout.layout}"):\n` +
          layout.conflicts.map((c) => `  ${c}`).join("\n") +
          "\nResolve it before repairing: keep one layout per record."
      );
      process.exitCode = 1;
      return;
    }
    if (layout.untracked.length > 0) {
      logger.warn(
        `${layout.untracked.length} data-model document entr${layout.untracked.length === 1 ? "y" : "ies"} ` +
          "no manifest record claims (new records for `push --create`, or leftovers):\n" +
          layout.untracked.map((u) => `  ${u}`).join("\n")
      );
    }

    // A column a record-level secret rule governs (`sys_properties.value`) is
    // absent on disk by design for a password property, so it is not counted —
    // otherwise the report never reaches zero, whatever `--apply` does. Nothing
    // local says which absent values are secret, so `--apply` still re-fetches
    // them all: the Table API path writes a non-secret record's value and keeps
    // withholding a password one.
    const { missing, exempt } = withoutSecretRuleColumns(
      await AppUtils.findMissingFiles(manifest)
    );
    const missingCount = countMissing(missing);
    const orphans = await findOrphanFiles(manifest);
    if (exempt > 0) {
      logger.info(
        `Not counted: ${exempt} field file(s) a record secret rule governs (e.g. sys_properties.value) ` +
          "are absent — a password-typed record's value is withheld by design. `--apply` (and " +
          "`syncrona refresh`) re-fetches them, restoring the value of every non-secret record."
      );
    }

    logger.info(
      `Repair report for scope "${manifest.scope}": ${missingCount} missing file(s), ${orphans.length} orphan file(s).`
    );

    if (missingCount > 0) {
      const rows: string[][] = [];
      for (const [table, records] of Object.entries(missing)) {
        for (const [sysId, files] of Object.entries(records)) {
          rows.push([table, sysId, String((files as unknown[]).length)]);
        }
      }
      logger.info(
        "Missing (in manifest, not on disk):\n" +
          formatTable(["Table", "sys_id", "Files"], rows)
      );
    }

    if (orphans.length > 0) {
      logger.info(
        "Orphans (on disk, not in manifest):\n" + orphans.map((o) => `  ${o}`).join("\n")
      );
    }

    const consistent = missingCount === 0 && orphans.length === 0;
    // An uncounted governed value may be a non-secret one the user deleted:
    // `--apply` must still fetch it, or "Nothing to repair" would hide the gap.
    if (consistent && !(apply && exempt > 0)) {
      logger.success("Workspace is consistent with the manifest. Nothing to repair. ✅");
      return;
    }

    if (!apply) {
      if (args.apply === true && args.prune === true && orphans.length > 0) {
        // `--apply --prune --dry-run`: the same plan a real run acts on, with
        // nothing deleted and nothing re-downloaded.
        await previewPrune(orphans, missingCount);
        return;
      }
      const hints: string[] = [];
      if (missingCount > 0) hints.push("`--apply` re-downloads missing files");
      if (orphans.length > 0) hints.push("`--apply --prune` also deletes orphans");
      logger.info(`Report only (default). ${hints.join("; ")}.`);
      return;
    }

    let incompleteTables: string[] = [];
    if (missingCount > 0 || exempt > 0) {
      logger.info(
        missingCount > 0
          ? "Re-downloading missing files..."
          : `Re-fetching ${exempt} field file(s) a record secret rule governs (a password-typed record's value stays withheld)...`
      );
      // `?? []` because processMissingFiles is module-mocked in tests; a mock
      // that resolves to undefined must not crash the command. It recomputes the
      // full missing map, so the governed columns are fetched on either branch.
      incompleteTables = (await AppUtils.processMissingFiles(manifest)) ?? [];
    }

    let pruned = 0;
    if (orphans.length > 0 && args.prune === true) {
      const plan = await planPrune(orphans);
      if (!plan) {
        return;
      }
      reportKept(plan);
      const { prunable, sourcePath } = plan;
      const confirmed =
        prunable.length > 0 &&
        (args.ci === true ||
          (
            await inquirer.prompt<{ confirmed: boolean }>([
              {
                type: "confirm",
                name: "confirmed",
                message:
                  `Delete ${prunable.length} orphan file(s)? Git holds each one committed and ` +
                  `unchanged, so \`${RESTORE_COMMAND} <file>\` restores it.`,
                default: false,
              },
            ])
          ).confirmed);
      if (prunable.length === 0) {
        logger.info(NOTHING_TO_PRUNE);
      } else if (confirmed) {
        // The prompt can sit open for as long as the user likes, and the git
        // evidence was taken before it: a file edited (or HEAD moved) while it
        // waited was deleted on the strength of a check that no longer held.
        // Ask git again right before deleting, and keep whatever it no longer
        // vouches for.
        let stillRestorable: Set<string>;
        try {
          stillRestorable =
            args.ci === true
              ? new Set(prunable)
              : (await restorableFromGit(sourcePath, prunable)).restorable;
        } catch (e) {
          logger.error(
            `Refusing to prune: git can no longer show which orphans are committed and unchanged (${
              e instanceof Error ? e.message : String(e)
            }).`
          );
          process.exitCode = 1;
          return;
        }
        const changed = prunable.filter((orphan) => !stillRestorable.has(orphan));
        if (changed.length > 0) {
          logger.warn(
            `Kept ${changed.length} orphan file(s) that changed while the prompt was open, so git ` +
              `no longer holds them unchanged:\n${changed.map((f) => `  ${f}`).join("\n")}`
          );
        }
        // Deletions are irreversible, so failures must be reported, not
        // swallowed: `.catch(() => undefined)` reported "Pruned N file(s)" even
        // when every unlink failed (permissions, read-only mount, EBUSY), so a
        // repair that changed nothing looked like a success.
        const deleted: string[] = [];
        const failures: string[] = [];
        for (const orphan of prunable.filter((file) => stillRestorable.has(file))) {
          try {
            await fsp.unlink(orphan);
            deleted.push(orphan);
          } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            failures.push(`  ${orphan}: ${message}`);
          }
        }
        pruned = deleted.length;
        logger.info(`Pruned ${pruned} orphan file(s).`);
        if (deleted.length > 0) {
          logger.info(restoreHint(sourcePath, deleted));
        }
        if (failures.length > 0) {
          logger.error(
            `Failed to delete ${failures.length} orphan file(s):\n${failures.join("\n")}`
          );
          process.exitCode = 1;
        }
      } else {
        logger.info("Skipped pruning orphans.");
        // ER-54 (R-04): a declined prompt is a cancellation (130), as in push;
        // a failure found below still wins with 1.
        process.exitCode = 130;
      }
    } else if (orphans.length > 0) {
      logger.info("Left orphans in place (re-run with `--prune` to delete them).");
    }

    // A re-download that could not fetch every field left those files exactly as
    // they were, so the next `repair` reports the same records missing. Reporting
    // "complete ✅" over that made the loop invisible.
    if (incompleteTables.length > 0) {
      logger.error(
        `Repair incomplete: ${incompleteTables.length} table(s) could not be fully fetched: ${incompleteTables.join(
          ", "
        )}. Check read access for the named field(s) and re-run.`
      );
      process.exitCode = 1;
      return;
    }

    // Every table answered and the files were still not all written (a record
    // the instance no longer returns, a manifest name the writer refused): the
    // report would list them again, so this run did not repair the workspace.
    let restoredExempt = 0;
    if (missingCount > 0 || exempt > 0) {
      const after = withoutSecretRuleColumns(await AppUtils.findMissingFiles(manifest));
      const remaining = countMissing(after.missing);
      restoredExempt = Math.max(0, exempt - after.exempt);
      if (restoredExempt > 0) {
        logger.info(
          `Restored ${restoredExempt} of ${exempt} field file(s) a record secret rule governs (non-secret values).`
        );
      }
      if (missingCount > 0 && remaining > 0) {
        logger.error(
          `Repair incomplete: ${remaining} of ${missingCount} missing file(s) are still missing after the re-download. ` +
            "Run `syncrona repair` to list them."
        );
        process.exitCode = 1;
        return;
      }
    }

    if (consistent && restoredExempt === 0) {
      // Every absent governed value was a withheld secret: nothing changed.
      logger.success("Workspace is consistent with the manifest. Nothing to repair. ✅");
      return;
    }
    // The last line answers "is the workspace repaired?": orphans left on disk
    // (kept by the git rule, a declined prompt, no `--prune`, a failed delete)
    // mean it is not, whatever else this run fixed.
    const leftOrphans = orphans.length - pruned;
    if (leftOrphans > 0) {
      const fixed = missingCount > 0 || restoredExempt > 0 || pruned > 0;
      logger.warn(
        `${fixed ? "Repair partly complete" : "Nothing repaired"}: ` +
          `${leftOrphans} orphan file(s) left in place (listed above).`
      );
      return;
    }
    logger.success("Repair complete. ✅");
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error(message || "Repair failed with an unknown error.");
    logErrorHint(e); // DX19: actionable next step based on error category
    process.exitCode = 1;
  }
}
