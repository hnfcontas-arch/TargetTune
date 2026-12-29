# TargetTune: acoustic measurement, sound system alignment, automatic EQ and crossover

🇧🇷 [Leia em português](README.md)

**Measure, align and correct your sound system in a single free program.** TargetTune measures the response of loudspeakers and rooms, calculates the **alignment between ways** (delay, phase, polarity and gain), suggests **crossover points** and generates **EQ filters** ready for your processor.

Made for PA and live sound, churches, studios, home theater, hi-fi and car audio. Runs on Windows and macOS, in English and Portuguese.

![Aligning a 3-way system in TargetTune: response and phase of each way, delay, gain, polarity and EQ](docs/crossover-alignment.jpg)

## Why use TargetTune
REW is a reference for sweep measurement and room EQ. Smaart and Open Sound Meter are references for real-time transfer function measurement. **TargetTune brings the essential features of both worlds into one workflow** and adds automatic calculation of the crossover, the alignment and the processor settings sheet.

| What you need to do | In TargetTune |
|---|---|
| Measure with a sweep, as in REW | Response, phase, impulse, distortion, RT60, EDT, C50 and estimated STI |
| Measure in real time, as in Smaart and Open Sound Meter | Dual-channel transfer function, coherence, delay finder, RTA and spectrogram |
| Correct the room | Auto-EQ to the target curve, averaging several microphone positions |
| Align the ways of a loudspeaker, or a sub with a satellite | Delay, polarity, gain and phase at the crossover, calculated from the measurement |
| Define the crossover | Tests frequencies and slopes (LR24, LR48, BW24, LR12) and picks the best predicted sum |
| Transfer to the processor | Settings sheet with values already within the limits of your model |
| Confirm the result | Measures the complete system and compares it with the prediction |

**Already use another program?** TargetTune works alongside it: it imports measurements from REW, Smaart and Open Sound Meter, compares your measurement with Smaart's and exports text curves for it.

## Features

### Sound system alignment and active crossover
- **1 to 4-way** loudspeakers: full range, bi-amped, tri-amped and with a subwoofer.
- **Time and phase alignment** between sub, low, mid and high, with delay in ms and cm.
- **Level difference between ways**, showing which one to attenuate or boost.
- Optimization for **several microphone positions**, not just one point.
- Parametric EQ per way, and warnings when a crossover point is outside the driver's safe range.
- Every value comes with **the reason**, in plain language.

### Automatic room EQ
- Parametric Auto-EQ with boost limits, without trying to fill cancellations.
- Target curve: flat, with HPF, for subwoofer, house curve or loaded from a file.
- Predicted result before programming, and the effect at each measured position.

### Measurement and analysis
- Logarithmic sweep, pink noise, music or external signal.
- Magnitude, phase, group delay, impulse, coherence, RTA, spectrogram and SPL meter.
- **Quality score for each measurement**, with the likely cause of a problem and what to do.
- Microphone calibration files, plus a sine tone and band noise generator.

![Room EQ in TargetTune: measurement, target curve, calculated filters and predicted response](docs/room-eq.jpg)

### Processors with their own profile
dbx DriveRack PA2, VENU360 and 260 · Behringer DCX2496 and DEQ2496 · Xilica XP-3060 · Yamaha SP2060 · XTA DP448 · miniDSP 2x4 HD · Ashly Protea ne24.24M · Taramps Pro 2.6S

Using another model? Export as text and enter the values. The app also exports to **Equalizer APO, CamillaDSP, biquads (miniDSP) and FIR filters** (WAV, text and binary).

## Try it without equipment
Open the app and click **View demo**: it simulates a room or a multi-way system and goes through the whole calculation.

To measure for real, you need a measurement microphone and an audio interface. A reference cable (loopback) improves timing and phase.

## Limits
- SPL and STI are estimates: they do not replace certified instruments in reports.
- EQ does not fix bad placement, cancellations or missing acoustic treatment.
- Always check the driver limits in the manufacturer's manual before programming.

## Install
Download the package for your system from **[Releases](https://github.com/hnfcontas-arch/TargetTune/releases/latest)**. You don't need Python or a GitHub account.

- **Windows 10/11** (`TargetTune-Windows-English-….zip`): right-click the .zip > *Properties* > *Unblock* (if shown), extract everything and run **Install.bat**. It creates shortcuts on the Desktop and in the Start Menu.
- **macOS 13 or later** (`TargetTune-Mac-English-….dmg`): open the .dmg, drag TargetTune to **Applications** and open it from there. The first time, macOS blocks it, because the app has no paid Apple signature: go to *System Settings > Privacy & Security > Open Anyway*.

The files without `English` in the name are the Portuguese version. Both versions open the same project files, and installing one replaces the other.

*Code > Download ZIP* gives you the source code, not the installer.

## Run from source
In the [`en`](en) folder, run `python3 -m http.server 8765` and open http://localhost:8765.

The `en` folder is generated from the Portuguese source and the dictionaries in [`ingles`](ingles): run `node ferramentas/ingles.js` after changing either. To suggest a better translation, edit `ingles/textos.json`.

## Documentation
- User manual: [ingles/MANUAL.md](ingles/MANUAL.md)
- Technical audit (in Portuguese): [AUDITORIA.md](AUDITORIA.md)
- Calculation tests (Node.js): `node testes/verificar.js` and the other files in `testes/`

## Author and license
Created by **Helthon Neves Farias**. Copyright © 2026 Helthon Neves Farias.

Licensed under [MIT + Commons Clause](LICENSE). You may use, modify and distribute it free of charge, including as a tool in paid work, as long as you keep the copyright notice and the license text. **You may not sell the program**, copies or modified versions of it, or access to it: that requires a paid [commercial license](https://github.com/hnfcontas-arch) from the author. The source code is public, but this is not an open source license.

Version 1.42.0 was released under the MIT License; the condition above applies from 1.42.1 on.

---
REW, Smaart, Open Sound Meter and the processor names belong to their owners. TargetTune is independent and has no affiliation with them.
