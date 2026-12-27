# Changelog

## 0.5.0

- First release prepared for the bb community catalog.
- Keep link handling and folder management together. Remove the separate
  manual file path form now that ordinary clicks work through File Manager.
- Explain the scope of folder trust at the point of confirmation. Show the
  main controls in English or Russian based on browser language.
- Cover chained file symlinks, changed destinations and project folder
  replacements in tests.

## 0.4.1

- Recognize workspace and host file links carried by File Manager and other
  bb file opener tabs.

## 0.4.0

- Remember trusted folders per project and machine and handle direct links
  inside them. Add a fallback tab for an already open destination.

## 0.3.x

- Resolve paths on the project machine using the current bb environment.
  Use the built-in preview for resolved files.
