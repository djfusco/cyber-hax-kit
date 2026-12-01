# Sources for the lab 1 Linux image

The terminal in lab 1 boots a small Linux system inside the browser (v86). Its
image files are in `app/public/linux/v1/`. They are copied from
[ai-polylab](https://github.com/djfusco/ai-polylab) at the commit recorded in
`SYNCED.json`, and are served to students as part of the Cyber Kit.

## What the image contains and its licences

| File | What it is | Licence |
|---|---|---|
| `bzImage` | Linux kernel (latest LTS in Buildroot 2024.02.9, i386 defconfig) | GPL-2.0 |
| `rootfs.cpio.gz` | Root filesystem: BusyBox, xz, bash, the lab files | BusyBox GPL-2.0; xz 0BSD / public domain; bash GPL-3.0; lab files Apache-2.0 |
| `seabios.bin`, `vgabios.bin` | PC BIOS for the emulator | LGPL-3.0 |
| `libv86.js`, `v86.wasm` | The v86 emulator | BSD-2-Clause |

## Getting the corresponding source code

The GPL and LGPL require that whoever distributes these binaries also offers
their source code. This folder is that offer.

1. **The build recipe** is here, in `app/linux-build/`:
   - `configs/browser_ai_lab_defconfig`: the exact Buildroot configuration;
   - `Dockerfile` and `build.sh`: they download Buildroot 2024.02.9 and run it;
   - `board/browser-ai-lab/`: the overlay and the script that makes the lab files.
2. **Exact source archives.** Running the build downloads the exact source
   tarball of every package (kernel, BusyBox, bash, xz and the rest) into
   `output/dl/`:
   ```bash
   cd labs/linux/app && npm run build:linux
   ```
   Buildroot can also list or fetch them without building: `make source` or
   `make legal-info` in the Buildroot output directory. `legal-info` writes every
   package's licence text and source archive.
3. **Upstream sources:**
   - Buildroot: https://buildroot.org/downloads/buildroot-2024.02.9.tar.gz
   - Linux: https://www.kernel.org/
   - BusyBox: https://busybox.net/downloads/
   - SeaBIOS: https://www.seabios.org/
   - v86: https://github.com/copy/v86

If you need a copy of the corresponding source and can't build it, contact
the Kit's maintainer through the repository's issue tracker. A written request
will be answered with the source archives for the version in `SYNCED.json`.
