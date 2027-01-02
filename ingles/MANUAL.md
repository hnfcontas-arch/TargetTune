# TargetTune

A simple acoustic measurement app (in the style of Open Sound Meter) that **also gives you the parametric EQ filters** needed to bring the response to the target curve (like the EQ function in REW).

## Contents
- [How to open](#how-to-open)
- [Projects: save, open and start over](#projects-save-open-and-start-over)
- [The screen](#the-screen)
- [Workflow](#workflow)
- [Audio interface setup](#audio-interface-setup)
- [Processors and microphone](#processors-and-microphone)
- [Walkthrough: UMC22 + dbx DriveRack PA2 + measurement microphone](#walkthrough-umc22--dbx-driverack-pa2--measurement-microphone-ecm999-or-rta-m)
- [Measurement quality control](#measurement-quality-control)
- [Ways / Crossover mode](#ways--crossover-mode-setting-up-1-2-3-or-4-ways)
- [How Auto-EQ decides](#how-auto-eq-decides)
- [Feature reference](#feature-reference)
- [Files](#files)

## How to open
- **Installed** (packages at https://github.com/hnfcontas-arch/TargetTune/releases): open it from the shortcut or the TargetTune icon.
- **From the source code**: run `python3 -m http.server 8765` inside the `en/` folder and open `http://localhost:8765`. A local server is needed because the browser only allows the microphone on localhost or https. No internet connection is required.
- The first time, the browser asks for permission to use the microphone.
- Measurements are stored **in the browser of each computer**. To take an analysis from one computer to another, use **Save** and **Open**.

### On the Mac (application)
The file is `TargetTune-Mac-English-<version>.dmg`. Open it and drag TargetTune to Applications. The app has the server built in (port 8765, this computer only), does not need Python, and stays in the Dock while you use the page in the browser. Details, including how to allow it the first time you open it, are in *READ ME MAC.txt* inside the package.

To build the package yourself, run `./mac/empacotar.sh en` (requires Apple's Command Line Tools). The result goes to `dist/`.

### On Windows 10/11
The file is `TargetTune-Windows-English-<version>.zip`. Unblock the .zip (Properties), extract it and run **Install.bat**. It installs for your user, without administrator rights, and creates shortcuts that start a local server (PowerShell, port 8765, this computer only) and open the app in an Edge window. To use it without installing, run **Open without installing.bat**. Details are in *READ ME WINDOWS.txt* inside the package.

To build the package yourself, run `python3 windows/empacotar.py en`. The result goes to `dist/`.

## Projects: save, open and start over
The buttons are at the top of the screen:
- **Save** writes everything to an `.aeqm.json` file with the name you choose. Chrome and Edge open the "Save as" window; other browsers ask for the name and download the file. The file contains:
  - the measurements, with impulse, phase, quality and calibration;
  - the target curve, the measurement settings and the EQ filters;
  - the crossover questionnaire and the **calculated result** (crossover points, gains, delays, polarities, EQ per way and predicted sum).

  When you open it, the analysis comes back exactly as it was, without recalculating.
- **Open** loads a saved project and replaces what is on screen (it asks first).
- **New** clears everything for a new measurement: measurements, filters, crossover and calculations. It first asks whether you want to save the current project. The audio interface and measurement settings are kept.

The name of the open project appears at the top and in the browser tab. The project file stays on your computer, not on GitHub.

**Unsaved work** is shown at the top, with a dot on the **Save** button. If the browser cannot store the automatic draft (for lack of space, for example), the app warns you, offers **Save project** and asks before closing.

If you choose to save and then cancel in the save window, nothing is deleted. In the app's questions, **Cancel** or Esc always backs out.

## The screen
- **Top**: logo and project name on the left; the work mode in the center (**Room / EQ** or **Ways / Crossover**); on the right, the input level meters, the **New**, **Open** and **Save** buttons, **How to read** and the theme button (sun = switch to light, moon = back to dark). The theme choice is stored in this browser.
- **Right panel, in numbered steps.** The title of each step always shows its number and tells whether the step is pending, done (green check mark) or needs attention (amber warning), with a one-line summary. Click the title to open or close it. Only one step is open at a time: opening one collapses the others. When you activate the audio in step 1, or measure the last way, the app moves on to the next step. After you measure a position it stays in the measuring step, so you can measure the next ones.
  - *Room / EQ*: 1 Equipment (interface, microphone, processor) · 2 Measure · 3 Analyze (measurements, quality, criteria) · 4 Correct (target curve, Auto-EQ) · 5 Export and check.
  - *Ways / Crossover*: 1 Equipment and system (includes the questionnaire) · 2 Measure each way · 3 Calculate, verify and export · Support (measurements, quality and target).
- **Basic** and **Advanced**, at the top of the panel, show only the essential settings or all of them. In Basic, the advanced settings remain in effect, and the app tells you if any of them differs from the default.
- **Bar above the charts**: chooses what the bottom chart shows.
- **Status messages**: they appear in a bar at the bottom of the window. Notices stay for 6 seconds, and error notices stay until you close them (with the close button or Esc).
- **Keyboard**: Tab moves through everything with a visible highlight; the first Tab offers **Skip to settings**.

There are two charts, one above the other, on the same frequency axis:
- **Top: magnitude** (measurement, target, EQ and predicted curve).
- **Bottom: phase** (**Phase** tab, the default). It shows the phase of the active measurement (stronger) and of the other visible ones (fainter), smoothed with the same smoothing option used on screen. The time reference is the arrival of the impulse, so that the distance to the microphone does not turn into a phase "spiral". It disappears where the magnitude is 40 dB below the maximum, because there is no signal there to measure phase. With EQ filters, the dashed line is the predicted phase, that is, the measured phase plus the phase of the filters themselves.
  - With pink noise on, the phase appears in **real time** (H = Sxy/Sxx, using the Delay finder delay) and is dimmer where coherence is low.
  - These have phase: sweep measurements, pink noise captures and imported files with a phase column. Magnitude-only files and averages of positions have no phase, and the chart says so instead of inventing one.
- Bottom chart tabs: **Phase**, **Impulse**, **RTA**, **Spectrogram**, **Coherence**, **Compare**, **Filters** and **Quality**. The **How to read** button, at the top of the window, explains the open tab and lists the shortcuts. It also works in Ways mode, where it explains the sum, the phase at the crossover and the impulse.
- In windows narrower than 900 px, the charts, settings and results are stacked one below the other. There the mouse wheel scrolls the page; use Shift + wheel or the buttons for the scale.

See also [Charts](#charts) and [Enlarged view](#enlarged-view) in the feature reference.

## Workflow
1. **Audio interface**: set up the interface (see below) and click **Turn audio on**. Adjust the **Output level (dB)** so that the input peak is between -20 and -6 dBFS.
   - **Level meters at the top of the screen**: two small LED bars, **M** (microphone) and **R** (reference). Green up to −6 dBFS, yellow above that, and the last LED turns red on clipping. The red LED stays lit until you click **Reset peaks** or start another measurement.
   - **Click the meters** to open the level panel: the value in dBFS and a check of each input (good, low, high, clipped, no signal). Turn on the pink noise and adjust the gain while watching the panel. In Room mode, the **Check levels** button is also there. Esc or the close button closes it.
   - With the **internal** reference, the R bar shows the digital signal of the app itself, which only appears when the app plays something. With a **cable (loopback)**, it shows what arrives at the reference input.
2. **Measurement**:
   - **Sweep** (**Sweep** tab, **Measure (sweep)** button): logarithmic sweep from 15 Hz to 22 kHz, averaged over N repetitions. It produces the impulse response, applies the window (125/500 ms) and calculates the frequency response. This is the REW method.
   - **Pink noise (real time)**: choose the **Pink noise** tab and use the **Turn on pink noise** button. While it is on, the top chart shows the real-time response (red *REAL TIME* badge, with delay and average coherence; the curve is dimmer where coherence is low) and the bottom one shows coherence or RTA, as in Open Sound Meter. The **Capture** button stores the current curve as a measurement. The **−** and **+** buttons under **Signal level** change the level by 1 dB (with Shift, 5 dB), whether or not the noise is playing. See [Real time](#real-time).
   - **Check levels** (like *Check levels* in REW): records 1 s of silence and plays a short sweep at the same level and on the same channel as the measurement. It shows the peak (ideally between -20 and -6 dBFS), the background noise and the signal-to-noise ratio, warns about clipping, a microphone without signal or sound that does not arrive, and suggests how many dB to raise or lower. In Ways mode, the level check button of each way does the check with the sweep range of that way.
   - **Impulse** chart: overlays the visible measurements on the same time axis. Each one has a line at its delay (first arrival of the sound), with the value and the difference in ms and cm from the active measurement. In Room mode, click the chart to switch between the zoom on the peak and the full window.
   - **Delay finder**: plays pink noise for about 2 s and finds the delay between the reference and the microphone. In real time, it aligns the curve right away. The **Delay (ms)** field accepts a typed value (empty = automatic). With the internal reference, the value includes the latency of the interface: compare loudspeakers by the difference between their delays.
3. **Measurements**: before measuring, state in **Room EQ in the processor during the measurement** whether the EQ was **Flat (no room EQ programmed)**, **With this app's EQ already programmed** or **With another EQ / not sure**. This avoids correcting twice (see Export, below). Measure several positions, check the ones you want and use **Average of checked**. You can also import a `.txt` exported from REW, Open Sound Meter or Smaart and load the microphone calibration file.
4. **Target curve**: **Full range**, **Limited in the lows (HPF)** or **Subwoofer**. It has a house curve with bass boost and high-frequency drop, or your own file. You can start from an [environment](#environments). The level is automatic (the target passes through the middle of the measurement) or [calculated from the measurement](#target-level-calculated-from-the-measurement).
5. **Auto-EQ**: set the range, the maximum number of filters, the boost and cut limits and the flatness goal. Then click **Match response to target**.
   The filters appear in the table and can be edited by hand. Uncheck **Auto** to lock a filter, and Auto-EQ works around it.
   - **Predicted effect by position**: after calculating the EQ on an average, the **Effect by position** summary below the filters opens a table that shows, for each position, the error relative to the target before and after the EQ, with the level of each position removed. It warns if any position gets worse overall or by more than 3 dB at an isolated frequency. Visible positions that were not part of the average appear as *validation*. It is a prediction: confirm it by measuring again.
6. **Export**: Equalizer APO/Peace, text, CamillaDSP (YAML), biquads (miniDSP), the settings sheet for the chosen processor, FIR filters and the measured/predicted curves. Each file tells how to program it:
   - **Full replacement**: the measurement was made with the EQ flat. Program it in place of the previous EQ.
   - **Incremental**: the measurement already included this app's EQ. The new filters add to those already in the processor.
   - **Unknown state**: the app asks for confirmation before calculating, and the file recommends clearing the EQ, measuring again and recalculating.
   - With the **dbx DriveRack PA2** profile, the table already shows the filters **rounded** to what the PA2 accepts: frequency with 3 digits, gain in 0.1 dB steps, Q in 0.01 steps, gain up to ±12 dB and Q from 0.1 to 15.9. The predicted curve uses these values, so what you see on screen is exactly what goes on the sheet.
7. **Check the result (before and after)**: program the filters, measure again at the same place and compare. See [Check the result](#check-the-result-step-5).
8. **Check the EQ in the processor (electrical)**: checks that the processor applies the filters as the app predicts.
   - Turn the amplifiers down and connect an output of the processor to the interface input, at a low level.
   - Measure with the room EQ off and then on. Choose the two measurements and click **Compare with the prediction**.
   - Tolerance: 0.25 dB RMS and no point beyond 0.5 dB, because without room and microphone the difference should be minimal.
   - This is the only way to confirm that the PA2 implements the filters with the same formulas as the app.

Imported files with invalid lines (`-inf`, `nan`) or repeated frequencies produce a warning with the count.

## Audio interface setup
1. Connect the interface and click **Detect devices** (the browser asks for access to the microphone).
2. Choose the **Input device (microphone)** and the **Output device (loudspeakers / DSP)**. Prefer the same interface for both: with different interfaces, the clocks drift and affect delay and phase.
3. **Sample rate**: use the same one as in *Audio MIDI Setup* on the Mac.
4. **Microphone channel** and **Output channel**. The number of channels listed is what the browser sees, which may be lower than what the interface has.
5. **Reference**: **Internal (digital)** is for normal use. *Cable to input N* (loopback) uses a cable from an output of the interface to that input and removes the latency of the interface. The cable must carry the same signal as the measurement: with a single output channel selected, it must come from that channel.
6. Click **Turn audio on** and then **Test output (3 beeps)**: three 1 kHz beeps, 20 dB below the chosen level, only on the selected channel. Do this before measuring ways connected directly to the amplifier.

Your choices are stored. Choosing the output device depends on the browser (it works in Chrome); without support, set the output in System Settings > Sound. Microphone gain and phantom power (48 V) are set on the interface itself.

## Processors and microphone
**Processor (DSP)** (step 1, Equipment): choose the **Model** so that the app limits the calculation to what the device accepts and generates the settings sheet with the values already rounded. Profiles included: dbx DriveRack PA2, VENU360 and 260; Behringer DCX2496 and DEQ2496 (the latter does room EQ only); Xilica XP-3060; Yamaha SP2060; XTA DP448; miniDSP 2x4 HD; Ashly Protea ne24.24M; Taramps Pro 2.6S (Brazilian, 12 V line).

- The limits (ways, PEQ bands per output and at the input, gain, Q or bandwidth in octaves, delay, sample rate) come from the manuals. The link to the manual appears below the choice.
- When the manual does not state the step of a setting (e.g. the increments in which Q moves), the profile uses a conservative value and writes **ASSUMED** in the note.
- Devices that specify bandwidth in octaves (DEQ2496, Xilica, Ashly) get the bandwidth on the sheet, with the Q in parentheses.
- Device without input PEQ (Taramps): the room EQ sheet tells you to program the same bands in the PEQ of the outputs that play that range.
- The Lake LM 26 was left out: the manual found does not state the number of PEQ bands or the gain range. Use **Other / generic**.
- No profile has been checked on a real device. After programming, measure again (step 5, **Check the EQ in the processor (electrical)**, checks the EQ electrically).

**Q definition** (step 1, Processor, under Advanced): the same Q number can give different bandwidths in each device. Leave it at **App default**. If the result check points to wider filters, switch to **Wider filters**, go back to the measurement without EQ and calculate again. The table shows the Q to enter in the processor; the files for Equalizer APO, CamillaDSP and biquads are already converted.

**Values outside the limits**: when you type a value the processor does not accept (e.g. 40 dB on the PA2), the field is marked, the app states the limit and the filter keeps its previous value.

**Measurement microphone** (step 1, Equipment): choose the model. For the **Superlux ECM999** and other XLR microphones: input 1 of the UMC22, **+48V on**, Direct Monitor off. The app does not include a calibration curve for any model; load the file for your own unit, if you have one, with **Load microphone calibration…**.

## Walkthrough: UMC22 + dbx DriveRack PA2 + measurement microphone (ECM999 or RTA-M)
**Connections:** microphone → input 1 of the UMC22 (XLR, +48V on, Direct Monitor off) → USB → Mac. UMC22 outputs → PA2 inputs → amplifiers. The microphone goes into the UMC22, not into the RTA input of the PA2.

**In the app:** processor = **dbx DriveRack PA2**, 48 kHz, microphone on input 1, output L + R, internal reference.

**Preparing the PA2 to measure the ways** (first save the current preset and work on a copy):
1. Set the output to 2 or 3 ways, according to the system.
2. Turn off AutoEQ PEQ, output PEQs, AFS, compressor, subharmonic synth and delays; leave the GEQ flat. Keep the limiters that protect the loudspeakers and measure at low volume, so that they do not act.
3. In XOVER: gains at 0 dB, polarity NORMAL, LP of all ways at OUT. HP of LOW and MID at OUT, unless the driver needs protection.
4. **HIGH: never leave the HP at OUT.** Use BW 12 at 1500 Hz, or higher if the driver manufacturer asks for it. Enter in the app the same type and frequency of every HP left on (**DSP protection while measuring** field).
5. Use the MUTE buttons on the front panel to play only the way and the side you are measuring.

**After calculating:** with the amplifier turned down or the outputs muted, enter the values from the PA2 settings sheet. It uses the names of the PA2 menus. Release the mutes and click **Verify: measure complete system**. Do one side at a time. Finally, go back to Room / EQ mode, measure several positions and enter the result in AUTOEQ PEQ (input).

**Limits of the PA2 profile:** 3 ways, 8 PEQ bands per way, ±12 dB, Q up to 15.9, delay of up to 10 ms per way in 0.02 ms steps.

## Measurement quality control
Each measurement gets a **quality index (0–100, heuristic)**, a list of alerts with the probable cause and what to do, and a **weight by frequency** that Auto-EQ uses. Unreliable ranges count less or not at all. On the chart they appear in red; cancellations appear in purple.

The index **is not a probability or a percentage of accuracy**. It is a screening score: 100 × (0.4 + 0.6 × coverage) − 25 per error − 7 per alert, limited to 0–100. If coherence is low in more than 10% of the 40 Hz to 16 kHz range, outside the Auto-EQ range, up to 40 more points are deducted, in proportion to the bad part (this does not apply to a subwoofer target or to the ways of the crossover). The **Quality** tab shows this calculation and a table of **verifiable criteria**, each with the measured value and the limit: SNR, repeatability between sweeps, delay variation, coherence, strongest reflection, input peak and deviation between positions. What was not measured appears as "not measured".

| Check | How it is measured | What it indicates |
|---|---|---|
| Clipping / low signal | input peak | wrong volume |
| Background noise (SNR by frequency) | noise left in the IR after the reverberation tail | air conditioning, street, fans |
| Harmonic distortion (THD 2nd–5th) | harmonics separated in time by the exponential sweep, with the noise removed | loudspeaker/sub at its limit |
| Repeatability | difference between the repeated sweeps | intermittent noise, movement |
| High / varying delay | IR peak in each repetition | Bluetooth/AirPlay, different clocks |
| Strong reflections (0.5–25 ms) | envelope of the filtered IR | microphone over a table/near a seat back/wall (comb filter) |
| Reverberation (RT60, EDT, C50 per octave) | Schroeder integral with noise compensation | room too live: EQ only helps in the lows |
| Direct × reflected sound | energy within ±2.5 ms vs. the rest | microphone too close or too far |
| Coherence (real time) | dual-channel coherence function | unreliable ranges |
| Variation between positions | standard deviation between the measurements in the average | do not correct what changes from place to place |
| Cancellations (nulls) | narrow, deep dips; also wide dips caused by walls | they are never boosted |
| Microphone / processing | device name and audio track settings | built-in microphone, active AGC/echo/noise processing |
| Room (optional) | dimensions → axial modes and Schroeder frequency | how far EQ makes sense |

- **Repetitions that differ in part of the range also fail the measurement.** If the repetitions differ over half an octave in a row or more (outside what is already noise), an error appears, the score drops and the criterion **Widest range with differing repetitions** fails.
- **Distortion** is assessed up to about 9.8 kHz. Harmonics can only be measured up to near the end of the sweep (22 kHz), so above that it is not measured.
- **Very reverberant rooms**: long reverberation is not mistaken for background noise. In these rooms, the recording of each sweep lasts up to 5 s longer.

**How to improve the measurement** lists the causes in order, how many points each one costs, what to do and the estimated score. It opens from the name dialog, from the score in the measurement list and from the Quality panel.
- The points of each cause come from the score calculation itself, redone without that cause, so they may add up to more than the total difference. The estimate assumes that everything that does not belong to the room was solved; it is not a guarantee.
- **Noise**: shows how many dB are missing, how much the volume can still rise and how much the noise drops with a longer sweep and more repetitions.
- **Loudspeaker that does not go low enough**: if the signal disappears in the lowest range because the loudspeaker does not play there, the app suggests starting the Auto-EQ range where it responds. The score then applies only to that range.
- If the recording is almost only noise, there is no estimate: solve the signal first.
- **No sound, or no reference**: if the microphone recorded only silence or leakage inside the interface, or the sweep was missing from the reference in some repetition, the score is 0 and the diagnosis says which one failed. While measuring, the app checks the reference in every repetition and stops with a warning instead of saving a wrong curve.
- **Low coherence**: the phase tells whether the delay is right. If it is wrong, the app says by about how much; if it is right, it points to distance from the loudspeaker or to noise.
- **Same spot**: when a sweep looks like it was made in the same place as another one, the app warns you in the name dialog and in the average. Pink-noise captures are not compared.

The limits are in **Quality criteria and environment** (step 3, Analyze). If the score is below 50, the app asks for confirmation before calculating the EQ.

**Distance to the rear wall and minimum C50** are also among these criteria. With **From loudspeaker to rear wall (m)** filled in, the app tells whether a dip matches the cancellation from the wall (343 ÷ 4 × distance, that is, 343 divided by four times the distance in meters). **Minimum clarity C50 (dB, 0 = do not assess)** sets the clarity limit.

The **Demo room** simulates 3 microphone positions (sweep, modes, reverberation and noise; one of them over the table) and goes through the same analysis path.

## Ways / Crossover mode (setting up 1, 2, 3 or 4 ways)

**Goal of this mode**: to integrate the ways of one loudspeaker (or sub + loudspeaker on the same signal) at the microphone point.

- **The target for the sum of the ways** is **flat** by default; the tonal curve of the room is left to the room EQ (you can choose **Use the target curve from the Room tab**). The dashed line on the chart shows the target used in the calculation.
- **The EQ per way** only makes broad corrections in the lows (Q ≤ 2 below 300 Hz): room modes are a matter for the room EQ.
- **Allow different crossover points for each way** (on by default): the low-pass of one way and the high-pass of the next can have their own frequency (up to ±1/3 octave) and slope. The app calculates the solution with equal crossover points and the one with independent points, and only uses the second if the final predicted sum is better. This usually happens when the drivers have different natural roll-offs and there is little EQ per way.
- **Safe limits**: in the automatic search, the high-pass does not go below the safe limit (1.4 × that limit with 12 dB/octave; 0.85 × with 48 dB/octave). There are two exceptions, always with a warning: a crossover point locked by you, and ways whose ranges do not meet. The app also warns when a low-pass is above the recommended limit. The warning appears in **To resolve**, next to the crossover point and at the beginning of the exported sheet. The app does not change the value you locked.

**Cost function** (box in the app): shows the weights and the value of each term per pair (error relative to the target, coherence loss, group delay difference, penalties) and the global cost of the sum of all the ways, before and after the joint delay refinement. The weights were tuned on synthetic cases, not on real measurements.

**Control sweep**: after all the ways have been measured in the app, the **Measure control sweep** button measures the first way again without touching anything and compares the arrival time. A buffer glitch in the interface can shift the latency without warning. If the difference exceeds 0.05 ms (≈ 1.7 cm), the app **refuses** to calculate and asks you to measure all the ways again. Without the control sweep, the calculation warns that it was not done.

**Reflections**: if a strong reflection (within 10 dB of the direct sound) arrives inside the analysis window used at the crossover frequency, the app warns you. Near the crossover, the measurement mixes direct sound and room, and the delay and polarity may come out wrong. The solution is to move the microphone or measure closer, at the same position for all the ways.

The calculation **does not assess** places outside the measured positions, coverage and directivity, power and distortion, a sub elsewhere in the room or support loudspeakers. This is also stated in the app, under **Where these numbers come from**.

### Steps
Click **Ways / Crossover** at the top. The app does everything: it measures each way, calculates and exports.

1. **System questionnaire** (step 1): environment (home, car, stage, studio), number of ways (1 to 4; 1 = full-range loudspeaker), whether the lowest way is a subwoofer (with 2 or 3 ways; the crossover then stays between 60 and 120 Hz), side, slopes to test, delay search, EQ filters per way. For each way: type (sub, low, mid, high), safe range of the driver, Fs and diameter (optional, they narrow the usable range), sweep start, **protection filter that is on in the DSP during the measurement** (the app removes the effect of this filter) and audio output (L+R if the DSP splits the ways, or one channel of the interface).
   - **Low-frequency protection**: enter the port tuning, or the manufacturer's high-pass, and it is included in the predicted phase and sum. With the tuning, the app uses a high-pass 10% below it. The EQ does not boost below what the loudspeaker can reproduce.
2. **Measure each way** (step 2), one at a time, with the microphone **fixed at the same place** (this is what makes it possible to find the delay and the phase):
   - DSP without crossover, EQ or delay; only the protection you entered.
   - **Protect the tweeter**: high-pass in the DSP (e.g. 1.5 kHz, 12 dB/oct) and a sweep starting at ~1 kHz.
   - Play only the way being measured (mute the others); do not touch the volume or the amplifier gains between ways.
   - Measure all the ways in sequence, without turning the audio off (the app warns you if the session changed, because the latency may change).
   - You can also use an existing measurement (**use…** list), as long as it was made with a sweep in this app.
   - **Impulse peaks of the ways (informative, not the delay to apply)**: as soon as two ways are measured, the app shows when the peak of each one occurs. **This is not the delay to apply**: ways covering different ranges have their peaks at different times even when aligned (the filters delay the lows more). The delay comes from the calculation.
   - **Level between the ways**: once all the ways are measured, a box shows the difference in dB and how much to attenuate or boost each one. You can compare with the weakest way, with the average or with a way of your choice. The gains on the sheet are calculated separately and use the weakest way as the reference. A difference above 15 dB is shown as a measurement to check, not as a gain to apply.
   - **Invalid timing**: if the repetitions disagree by more than 0.3 ms, or the impulse peak falls at an impossible time, the app names the way to measure again and does not calculate.
   - **Way already filtered**: the app warns when a measured way seems to have the processor crossover on. Turn it off and measure again.
3. **Calculate** (step 3, **Calculate crossover points, gains, delays and phase**): the app tests crossover frequencies, slopes (LR24, LR48, BW24, LR12), delay and polarity for each pair of ways, looking for the most coherent sum (overlapping phases at the crossover), and then sets the gain and a parametric EQ per way. See [Reading the result](#reading-the-result).
   - **More than one position** (recommended: 3; maximum: 5): in step 2, click **+** after measuring all the ways, move the microphone 30 to 60 cm or to another place in the audience, and measure all of them again. Do not touch the volumes or the DSP. The control sweep applies to each position. The app chooses the crossover point, delay and polarity that best serve all the positions and shows how much the sum loses at each one. In very reverberant simulated rooms, the average loss at places that were not measured dropped from about 1.2–1.4 dB (one position) to 0.6–0.7 dB (three). With a single position, the app warns that the adjustment is valid only for that point.
4. **Verify**: place the microphone at position 1, enter the values in the DSP, turn all the ways on and click **Verify: measure complete system**. The app compares the measured sum with the predicted one, using the same time window for both, and tells whether the alignment was applied (test tip: inverting the polarity of one way should open a deep dip at the crossover).
5. **Export**: the settings sheet of the chosen processor or, with **Other / generic**, **Report .txt** (to enter in any DSP) and a **CamillaDSP** configuration; or one FIR per way (see [FIR export](#fir-export)). The button names change with the processor: with a profile selected, the sheet button shows the name of the device and the CamillaDSP button is hidden.

The charts show: at the top, the raw response of each way, the response after adjustment and the predicted sum; at the bottom, with the **Phase** / **Impulse** bar, the phase of each way after adjustment or the impulse of the ways. The impulse shows the arrival of each way (solid line) and where it ends up after the delay (dashed).

### Reading the result
- The box in step 3 shows, in this order: the summary, the warnings (click to read each one), the crossover points (**Where the ways meet**) and **What to program for each way**. Each value has **the reason for the suggestion** right below it, calculated for your case: for example, how much the sum would lose without that delay. The reasons are also included in the exported sheet.
- The badge only says **Ready to program and verify** when nothing is pending. The warnings are divided into **To resolve** and **Good to know**.
- For each way you get: high-pass, low-pass, gain, **delay (ms and cm)**, **polarity** and EQ. The **Way settings** table below the charts shows the same values; **See all ways** hides the bottom chart to show the whole table, and Esc goes back.
- On the PA2 sheet, the delay appears with the name of the PA2 menu (e.g. *MID DELAY: ON · LENGTH 0.10 ms*).
- The delay is what makes the phases of the ways equal over the whole overlap range (1/3 to 3× the crossover frequency). When there are two almost equal solutions (for example, half a cycle apart), the app chooses the one that matches the group delay of the ways at the crossover, not the one given by the impulse peak.
- You can **lock** a crossover point and slope and recalculate: open **I want another crossover point** and check **lock at**.
- If the model of a mid or high driver was not provided, its high-pass appears as **provisional**, and the exported sheet begins with a warning: do not program a crossover point below the existing protection until you confirm the manufacturer's limit.
- If a project was calculated with an old version, calculate again to update the results and warnings.

### Full-range loudspeaker (1 way)
With the number of ways set to 1, the app measures the loudspeaker and calculates the EQ (**Calculate the loudspeaker EQ**) and, if you want, the high-pass that protects the lows. There is no crossover point, delay or polarity to set.

### Importing the response of each way (REW, Open Sound Meter)
In Ways mode, the import button (folder icon) of each way imports a text file with **frequency, magnitude and phase**. It accepts REW (*File → Export → Measurement as text*), the Open Sound Meter CSV and .frd files. A file without phase is refused, because without phase the delay and polarity cannot be calculated.
- Measure all the ways with the microphone at the same place and with the **same time reference**. In REW, use a loopback or acoustic timing reference. In Open Sound Meter, use the same delay for all the ways. Export without smoothing.
- For each file, enter the **delay compensation** the analyzer had applied (Open Sound Meter/Smaart: the value of the delay field of the measurement; REW with a time reference and no adjustment: 0) and a **level adjustment** if any file was exported with a different offset.
- Check the confirmation that all the files have the same time reference and the same level scale. **Without it, the app does not calculate** delay or polarity. Each new file requires confirming again. Step 2 stays open until you tick it.
- Imported ways mixed with ways measured in the app, or ways measured in different audio sessions: the calculation is refused.
- The app warns you when the magnitude looks linear (and not in dB), when the file looks normalized (maximum exactly 0 dB) and when lines were ignored.
- When importing, the app asks whether the file was measured **with the protection filter** of the way on. The answer must be true, because the app removes the effect of that filter from the response.
- An imported way has no quality score: without the raw data, noise, distortion and coherence cannot be measured. If the Open Sound Meter file includes coherence, the app warns you when it is low.

### How to check that the numbers are calculated
- After calculating, open **Where these numbers come from**. It shows what came from the measurement, which protection filter was removed and what is an assumption: safe range of each driver, target curve and processor limits.
- The script `testes/verificar.js` checks the app against an independent calculation. It builds drivers with a known response, lets the app calculate, and applies the recommended values to the "true" drivers with separately written filters. It then measures the deviation of the sum from the target and compares it with the app's prediction. It also tests importing in the REW and Open Sound Meter formats. Run it from the project's main folder with `node testes/verificar.js`; with `--exportar`, it writes the example files `testes/exemplo-rew-*.txt`, which can be used to test importing.
- The final proof is to measure again with everything on (**Verify: measure complete system** button).

## How Auto-EQ decides
- It smooths the measurement. By default (**variable, 1/6 in the mids and highs**), the lows keep the detail of variable smoothing and, from 400 Hz up, the width is 1/6 octave. The **variable** option goes from 1/48 octave below 100 Hz to 1/3 octave above 10 kHz.
- It only equalizes between the first and the last point where the measurement crosses the target (deep dips outside that are not boosted).
- It does not create filters below the low-frequency cutoff of the target: it starts where the cutoff has already lowered the target by 6 dB, even if the **Adjustment range (Hz)** begins lower.
- It places filters one by one at the deviation with the largest area. Peaks are cut and dips are boosted, within limits (high-Q boost is restrained so that the decay stays below ~0.5 s). Boosts use a Q of at most 2.
- It does not boost cancellations. The protection applies to the sum of the filters, not only to the point where each filter is placed: boost inside the dip stays around 1 dB above what the surrounding region asks for.
- It optimizes the gain, Q and frequency of all the filters together (Levenberg–Marquardt). It respects the maximum total boost and discards filters with irrelevant gain, so they do not take up processor bands for nothing. It also discards any boost that ends up less than 1/4 octave from a cut.
- A notice below the two boost fields tells you when the maximum total boost limits the boost per filter.
- It warns when the EQ was calculated from a single position, on screen and in the exported files (text, Equalizer APO, CamillaDSP and processor sheet).
- Tip: use EQ mainly below ~300 Hz (room modes). Above that, prefer positioning and acoustic treatment.

## Feature reference

### Signal generator
In step 1, below the audio interface, in Room and Ways modes. Under **Sound**, choose:
- **Pure tone (sine)**, the default: a clean sine tone at the chosen frequency. Changing the frequency while it is playing glides from one to the other, without clicks.
- **Band noise**: noise only in the chosen range, with a bandwidth of 1, 1/3 or 1/6 octave.

The frequency goes from 20 Hz to 20 kHz (typed or with the slider, in third-octave steps) and the level from −60 to 0 dB.
- The level belongs to the generator only and does not change that of the measurements. With band noise, the electrical level (RMS) is the same at any frequency: −18 dBFS with the level at 0 dB.
- It plays on the **Output channel** of step 1 and fades in. Measuring, testing the output, checking levels or turning on pink noise turns it off.
- To see it in the RTA (Room mode): in step 2, open **Pink noise (real time)**, choose *Signal: None (external signal)* and click **Listen to external signal**.
- Start with a low level. Strong lows in a high-frequency driver can damage it.

### Real time
Step 2, **Pink noise** tab.
- **Signal**: **Pink noise from the app**, **Music file…** or **None (external signal)**. With an external signal and no reference cable, only the RTA and the spectrogram work.
- **Signal level**: the **−** and **+** buttons (or the + and − keys) change the level by 1 dB, with Shift + click 5 dB. This also applies to a music file. It is the same value as the **Output level (dB)** of the interface, so it also changes the level of the next sweep and of the loopback cable.
- **Resolution (FFT)**: **Multi-window** is the default. It uses a long window in the lows, to separate nearby frequencies, and a short one in the highs, to reject reflections.
- **Average**: fast, average, slow or infinite. The infinite average accumulates until you click **Restart average**.
- **Averaging type**: *complex* reinforces the sound that arrives in phase with the reference and rejects noise and reverberation. *Energy* sums everything that reaches the microphone, even out of phase, and is closer to what you hear. A large difference between the two indicates that the room or noise dominates.
- **Ignore frequencies without signal in the reference**: with music, not every frequency plays all the time. Each frequency only enters the average when the reference has sound in it; the others keep the last good reading. Where there was never any sound, coherence stays at 0. It is on by default and does not change the result with pink noise. The RTA still shows everything.
- **Hide coherence below**: hides the ranges that cannot be trusted (0 = shows everything).
- **Delay (ms)**: the − and + buttons move 1 sample. **Track the delay (moving microphone or wind)** redoes the alignment by itself if the microphone moves.
- The microphone calibration is applied to the real-time curve.
- Audio is captured in its own thread (AudioWorklet), so that drawing the charts does not disturb the recording. Browsers without this feature use the older method.

### Low coherence warning
It appears on the chart, live and for the active measurement, with the bad ranges, an amber strip at the bottom of the chart and the most likely cause (delay, noise in the lows or reference). Curves with low coherence get a warning sign in the list. The limit is the **Minimum coherence (0–1)** of the quality criteria (0.7). To turn it off, uncheck **Warn about low coherence** in step 2.

### SPL meter
The level is always visible at the top of the screen, next to the input meters, in both modes. **Click it** to open the display: a large number in dB(A) or dB(C), Slow, Fast or Leq, with average, maximum and time. The expand button shows it full screen, to read from a distance (Esc goes back). In the expanded charts, use the **SPL** button in the bottom bar.

Without calibration, the value appears in dBFS: it is useful for comparing, but it is not the real volume.

To calibrate, turn the audio on, click the level at the top, then **Calibration**, and choose under **Calibrate with**:
- **94 dB calibrator** or **114 dB calibrator** (recommended): fit the microphone, turn the calibrator on and click **Calibrate**. The tone must be 1 kHz.
- **Sound level meter in dB(A)** or **Sound level meter in dB(C)**: turn on pink noise, place the meter next to the microphone, type its reading and click **Calibrate**. The error of the sound level meter is passed on to the app.

The calibration is stored in this browser, one per interface and channel. **It is only valid for the gain in use at that moment**: if you touch the interface gain or change the microphone, calibrate again. The app has no way of noticing that change. If the input clips, it warns you.

The A and C curves follow the formulas of IEC 61672-1, and the microphone calibration file is taken into account. Even so, it is for guidance only: it does not replace a certified sound level meter for reports or inspections.

### Measurement list
- **List over the charts**: the **Measurements** button above the charts (or the **M** key) opens a floating list to check and uncheck curves at normal size. Drag it by the title; double-click the title to put it back. It shows the color, the value at the cursor and the score of each measurement.
- **Unchecking the active measurement also hides it.** Clicking a name makes it active and checks it again.
- **Name after each measurement**: when a sweep or capture ends, the app asks for the name and suggests one. Enter saves; Esc keeps the suggestion. A name ending in a number continues the series. You can turn this off in the dialog or in step 2.
- **Overlaying curves**: check the curves in the list, or use **Overlay all** and **Active only**. The chart shows the names and the value of each one at the cursor frequency. Every measurement is a solid line with its own color; the active one is thicker. Dashes are only for what was not measured: target, predicted curve and limits.
- **Match levels on screen** puts all of them at the height of the active curve, to compare only the tonal balance. The data do not change.
- Click the color square to change the color of a curve, and the name of a measurement to make it active.
- **Import .txt** accepts several files at once. Smaart files include phase and coherence.
- **Drag a measurement to compare (Room mode)**: click a curve in the magnitude chart to select it, then drag it up or down. A tag next to the pointer and the reading bar show how many dB it moved. **Reset**, in the bar, puts it back at the measured height. With the focus on the chart, **Alt + ↑ ↓** moves it 0.5 dB at a time. To find a curve, hover over the measurement's name in any list: the curve gets an outline, in the magnitude and phase charts, until you move away.
- **Notes and dB offset**: click the info button next to the measurement to write down the position and conditions, and to raise or lower the curve. **The offset changes only the drawing**: Auto-EQ, averages, deviation from target and export use the measured value. The panel also shows the date, the interface, the input peak and, for captures with calibrated SPL, the level in dB(A). Everything goes into the project, and the notes are also written to the response .txt.
- **Undoing a deletion**: deleting a measurement or a filter shows **Undo** for 8 seconds (or Ctrl/⌘ + Z).
- **Room and Ways keep separate active measurements.** The ways are not included in the Room chart or average. They stay in the list, with the box unchecked. To see a way in Room mode, click its name.
- **Warning when the EQ belongs to another measurement**: if you choose a measurement other than the one the EQ was calculated for, the **Deviation from target (RMS)** box says so.

### Averages of positions
**Average of checked** has four types: **Energy**; **Energy, levels matched**; **dB, by confidence**; **Simple dB**. It ignores the ways and previous averages, so that no position counts twice, and tells you when it leaves one out.

With an average of several positions, the highlighted EQ result is the average deviation **at the positions**. The deviation of the average curve, which looks better than reality, appears below it.

### Speech intelligibility (STI)
**STI** (0 to 1) is an estimate made from the impulse response of the sweep. It is not a measurement according to IEC 60268-16, because it does not consider the actual speech level or the noise at the venue.

### Environments
In step 4, Target curve, choose under **Environment** and the app fills in the bass boost, the high-frequency drop, the tolerance and the RT60 and C50 limits. It is a starting point, not a standard. Changing the curve by hand goes back to **Custom**.

| Environment | Lows | Highs | Max. RT60 |
|---|---|---|---|
| Home / home theater | +6 dB | −0.9 dB/oct from 1 kHz | 0.6 s |
| Home, average preference (Olive) | +6.5 dB | −0.7 dB/oct from 1 kHz | 0.6 s |
| Cinema (X-curve) | 0 | −3 dB/oct from 2 kHz | 0.8 s |
| PA / live show | +6 dB | −1.4 dB/oct from 1.5 kHz | 1.5 s |
| PA / live show, more bass | +8 dB | −1.2 dB/oct from 1.5 kHz | 1.5 s |
| Church with music | +3 dB | −1 dB/oct from 2 kHz | 1.5 s |
| Church, speech only | 0 | −1 dB/oct from 2 kHz | 1.0 s |
| Open field | +6 dB | −0.3 dB/oct from 2 kHz | 1.5 s |

The curves for cinema, speech-only church and open field are app approximations or suggestions. The RT60 and C50 limits are app suggestions: they only produce warnings and do not change the filters.

### Target level calculated from the measurement
Step 4, Correct. The **Calculate target level from the measurement** button raises or lowers the target curve until it fits the active measurement. That way Auto-EQ does not waste filters on a difference in volume. **The shape does not change**: type, cutoffs, room curve and house curve stay as you set them.

- The calculation uses the body of the response within the target range and gives little weight to modal peaks and cancellations. The **auto** option, next to the level, is simpler: it averages the Auto-EQ range. It is turned off when you use the button.
- Check **Calculate before the filters** to have the level recalculated every time you use **Match response to target**.
- **Undo target calculation** goes back to the previous values.

First choose the right **Type** (full range or subwoofer). The app refuses measurements of a single way or with little reliable range. Preferably, use the average of several positions.

**Optional: Also calculate cutoffs and highs** (off by default). It also changes the fields for the natural cutoff of the loudspeaker, in the lows and in the highs, and the high-frequency drop, from 0 to 1.5 dB per octave. The bass boost is never calculated: in a measurement it cannot be told apart from the room modes, and it is a matter of taste. With a house curve loaded or the room curve off, the drop is not calculated either.

### Check the result (step 5)
**Check the result (before and after)** compares the measurement made before the EQ with the one made after it, at the same place. It tells whether the EQ is on, whether the gain is right, whether the microphone was moved and whether the processor makes wider filters than the app predicted (see **Q definition** in [Processors and microphone](#processors-and-microphone)).

In a measurement marked as made with the EQ in the table, the app shows the measured deviation and does not draw the prediction, so the EQ is not added twice.

### FIR export
Open **FIR filters** in the Export section of Room mode or in step 3 of Ways mode. It exports the filters as FIR in 32-bit float WAV, text (one coefficient per line) or 32-bit float binary. The number of taps can be automatic or chosen (512 to 65536), and the app shows how much the FIR differs from the predicted curve.
- *Room*: one file with all the enabled filters and the volume already reduced to avoid clipping. The phase can be the same as that of the filters (no delay) or linear (delays the sound).
- *Ways*: one file per way, with high-pass, low-pass and EQ. **Gain, polarity and delay are not included**: program those from the sheet.
- Do not use the FIR together with the same filters in the processor, or the correction is doubled. The sample rate of the file must match that of the device.

### Exporting measurements to Smaart
In the measurement list, use **Active to Smaart** or **Checked to Smaart**. It writes text with frequency, magnitude, phase and coherence (for sweep measurements, coherence is estimated from the signal-to-noise ratio). In Smaart: *File > Import > ASCII* (Smaart LE does not import ASCII). Ways measured in sequence are exported with the same time reference.

### Check against Smaart
Step 3, Analyze. It measures the same loudspeaker in both programs, shows the difference and, if appropriate, corrects the measurements of this app.
1. Leave the microphone still and do not touch the volume, EQ or interface gain until the end. Use the same channel and, preferably, the same reference in both (cable to input 2).
2. Check that the microphone calibration file is loaded in both programs, or in neither.
3. In this app, make a sweep or capture the pink noise curve.
4. In Smaart, set the delay and measure the transfer function without smoothing, with the coherence limit (blanking) at 0. Store the curve.
5. Select the stored curve, press **Ctrl + C** and click **Paste from Smaart**. You can also use *Export to ASCII* in Smaart and **Import file…**.
6. Click **Compare**.

The app only compares where coherence is above the limit in both measurements, removes the level difference and gives one of these results:
- **Both apps agree**: up to 1 dB RMS and up to 1.5 dB in the trend. There is nothing to correct.
- **There is a systematic difference that can be corrected**: a broad, smooth difference of up to 6 dB. The **Apply correction** button starts removing it from sweeps and captures, in both modes. The RTA does not change.
- **Measure again**: too little coherence, a difference greater than 6 dB or an irregular one. The app does not let you correct it, because that is not calibration.

These limits are heuristic. The correction uses the difference smoothed to 1/3 octave. **Confirm at another microphone position**: if the two do not agree there, remove the correction. It is valid for this combination of microphone, interface and reference, is stored in the project and can be turned off. Averages calculated before turning the correction on or off do not change: redo them.

**Coherence**: by default Smaart shows the square root of coherence and this app uses the squared form (0.80 there = 0.64 here). The import converts it. If you turned on *Squared Coh* in Smaart, check the option **In Smaart, "Squared Coh" is on**.

### Charts
- **Phase**: ±180°, unwrapped or group delay (ms).
- **Impulse**: linear, in dB or envelope (ETC), by octave band, with the Schroeder curve.
- **RTA**: bars per fraction of an octave and peak hold.
- **Spectrogram**: frequency × time. A vertical line that persists is a resonance or feedback starting.
- **Compare**: each curve minus the reference measurement, with an option to match the level.
- **Magnitude**: tolerance band around the target (step 4) and the percentage of the range that is within it, before and after the EQ. Coherence appears at the top of the chart as a thin line. The predicted curve has long dashes. The colored bands have names: **Cancellation: do not boost**, **Low confidence** and **Auto-EQ range**; only the ones on screen are shown.
- **Smoothing (display)** sets the smoothing used on screen.
- **Cursor**: the bar above the charts shows frequency, musical note, wavelength, level (in the color of the active measurement), deviation from target, phase and coherence. **Ctrl + click** locks a point and shows the difference from it. Esc releases it. With the focus on a chart (Room mode), the arrow keys move the cursor (Shift: 1 octave), Home and End go to the ends and Enter locks a point.
- **Scale buttons**, in the corner of the top chart: zoom in, zoom out, see higher levels, see lower levels and automatic.
- **See all filters**, in the filter table, hides the bottom chart and shows the whole table, with the response curve still in view. Esc goes back to normal.

### Enlarged view
Works in Room and Ways modes. It does not change measurements or calculations.
- **Enlarge** (chart bar or the **F** key): magnitude and bottom chart together, without the settings panel, the indicators and the table.
- **Arrows in the corner of each chart**: only that chart, in the whole window.
- **Esc**, **F** or the same button go back to normal size. Real time, the cursor and the shortcuts keep working.
- **Large reading at the top (Room mode).** The same bar as at normal size: frequency, level, deviation from target, phase and coherence at the cursor, in a fixed place. The deviation turns amber when it exceeds the target tolerance. When the mouse is not over the chart, it shows the locked cursor.
- **Measurements on the left (Room mode).** Color, name and value of each curve at the cursor. Click the name to make the measurement active; the checkbox shows or hides it and, as in the panel, includes it in the average. The list can be collapsed.
- **Up to three charts.** An extra chart (it starts with the impulse) above the magnitude and the bottom chart. The menu in the corner changes what it shows and the × closes it. In Ways mode, the extra chart shows the other view: phase or impulse.
- **Action bar at the bottom.** Capture, reset average, lock cursor, smoothing, scale and which charts appear. **dB +** and **dB −** only move the curves up or down on screen.
- The header is hidden in the enlarged view. To save, open or see the input levels, go back with **Esc** or **F**.
- The app remembers which charts were open and whether the list was open.

### Shortcuts (Room / EQ mode)
| Key | What it does | Key | What it does |
|---|---|---|---|
| G | turns real time on or off | Space | captures the curve |
| V | restarts the average | L | finds the delay |
| D | turns delay tracking on or off | , and . | delay −1 / +1 sample |
| C | shows coherence | Q | compares with the active measurement |
| P | holds the RTA peaks | X | shows the target |
| Z | next measurement | 1 to 8 | switches the bottom chart |
| ? | opens the help | Esc | closes panels, releases the cursor and exits the enlarged view |
| + and − | pink noise or music level, ±1 dB | Ctrl/⌘ + Z | undoes a deletion, while the notice is on screen |
| M | opens or closes the measurement list over the charts | | |
| F | enlarges both charts or goes back | Ctrl + click | locks the cursor and shows the difference |
| ← and → | with the focus on the chart, moves the cursor (Shift: 1 octave) | Enter | with the focus on the chart, locks the cursor |

In Ways mode, F, ?, Esc and Ctrl/⌘ + Z work. The shortcuts can be turned off in the **How to read** panel.

## Files
- `dsp.js`: processing core (FFT, sweep, deconvolution, smoothing, target, RBJ biquads, optimizer, quality assessment, crossover calculation, exports).
- `app.js`: interface, audio capture and charts of Room / EQ mode.
- `xover.js`: questionnaire, measurement per way and results of Ways / Crossover mode.
- `index.html`: layout.

Version history: see LEIAME.md (in Portuguese)

Version, author, contact for partnerships and the full license: click the TargetTune icon or name at the top left.

Author: Helthon Neves Farias · MIT + Commons Clause license: free to use, including in paid work; selling the program requires a paid license (see LICENSE)
