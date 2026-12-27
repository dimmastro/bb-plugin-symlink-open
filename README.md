# Symlink Open for bb

[Читать по-русски](README.ru.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

A link in a thread can look like a regular project file and still fail with
`escapes read root`. This happens when a symlink points to a file or folder
outside the checkout. bb checks the resolved path against the workspace root.

Symlink Open follows the link on the machine that owns the project. It asks
bb to preview the destination in a separate tab. You can keep the original
links in your threads and the files where they are.

![A CSV file opened from a linked folder in bb](screenshots/preview.png)

## Install

In bb’s plugin catalog, search for **Symlink Open** by **dimmastro**.
You can also install directly from the public GitHub repository.

```sh
bb plugin install https://github.com/dimmastro/bb-plugin-symlink-open
bb plugin list
```

Choose one installation source. If you already have the GitHub version, run
`bb plugin update symlink-open` to check for an update. The plugin ID is
`symlink-open`. No additional viewer, paid account or external service is
required.

## Open a linked file

1. Open the thread in the checkout containing the link. Click the original
   file link in the conversation.
2. If the file resolves inside the checkout, bb keeps its normal viewer.
   For a file in an additional project folder or a trusted folder, the
   plugin requests a preview automatically.
3. For another destination reached through a symlink, check the full path
   shown below the thread header. **Open once** previews this file without
   saving the folder. **Trust folder and open** remembers the destination’s
   parent directory, including its subdirectories.

![Choices for a file outside the project](screenshots/confirm.png)

For example, a project may link to reports generated on a separate disk.
Trusting the reports directory allows future previews there. If a nested
link points outside that directory, the plugin checks its destination
separately. It follows chains of links, including links to individual files
and links to directories. The final destination must be a regular file.

## Manage trusted folders

Open **+ → Trusted folders** in the thread’s right panel. Enter an absolute
directory path on the project machine and select **Add folder**. Choose
**Forget** to remove a saved entry. The files remain in place. A folder
that bb already includes in the project remains available through bb.

Trust is stored in bb’s plugin storage per project and machine. It applies to
all threads of that project on that machine. Nothing is written to your
repository. A direct absolute link outside the known folders is left to bb.
To use such links, add their directory first.

**Project settings → Folders → Add folder** is a separate bb feature. It
grants project threads read and write access to that directory on the
machine. Symlink Open recognizes these folders automatically. Its own trust
list only controls preview decisions and does not grant agents extra
workspace permissions.

## Compatibility and limits

- Tested on Linux with bb 0.52.0 and plugin SDK 0.6.255. The release targets
  bb 0.52.x. Other operating systems and remote machines have not been
  verified. The plugin uses experimental bb APIs.
- Works with ordinary file tabs and file opener tabs that expose a path and
  source, including File Manager. The plugin leaves global file opener
  preferences unchanged. Thread attachments and arbitrary plugin panels
  are outside its scope.
- The original tab may show an error before the destination opens. It stays
  open. If the destination is already in a tab or bb declines navigation,
  a separate plugin tab uses bb’s preview component. In that fallback,
  HTML, Markdown and CSV preview bodies show source text.
- Files without extensions work too. bb determines available previews,
  file size limits and how unsupported formats are displayed.
- The plugin runs trusted code on the bb server and project machine. The
  resolver checks the real path and file metadata. bb loads the preview.
  The plugin does not copy files, edit symlinks or change OS permissions.
  Only trust directories whose contents you are comfortable opening.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Only the original error tab appears | Check `bb plugin list`, select another tab and click the link again. Verify that the thread uses the right checkout. |
| A direct absolute link is ignored | Add its containing directory under **Trusted folders**. |
| File Manager reports `path_escape` | Check the separate destination tab. File Manager can restrict paths to the home directory. |
| A file still cannot be opened | Verify that the link resolves to a readable regular file on the project machine. Check `bb plugin logs symlink-open`. |

## Build and test

Use Node.js 22+, npm and the bb CLI. Run from the repository root.

```sh
npm ci
npm run typecheck
npm test
bb plugin build
npm run test:built
bb plugin publish --check
```

The first suite checks filesystem behavior. The second checks the built
server, host and frontend with simulated bb APIs. For a manual check, open
a thread link to a file through an external directory symlink. Verify
**Open once**, trust the folder, then select a second file in the same
directory. After **Forget**, a new link to that folder should prompt again
unless the folder is part of the bb project.
