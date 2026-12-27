In bb, a file link inside a project can fail to open in the built-in viewer when a symbolic link points outside the project root. You may see an `escapes read root` error even though the file exists and you can read it on disk.

Symlink Open follows the link on the project’s machine and opens the destination in bb’s built-in viewer. Click the original link in your thread. The plugin handles symlinks to files and directories, including chains of links, without a list of file extensions.

## Control which folders open automatically

Files in additional bb project folders open automatically. For other destinations reached through a symlink, choose **Open once** or trust the containing folder. Manage trusted folders under **+ → Trusted folders**. Your choices apply to the current project and machine without changing project permissions.

## Compatibility

The original tab can briefly show a path error before the destination opens in a separate tab. Available previews depend on bb. Tested on Linux with bb 0.52.0, including links handled by File Manager. No separate viewer, external service or paid account is required.
