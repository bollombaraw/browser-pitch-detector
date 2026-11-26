# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-11-26

Initial release.

### Added

- `PitchDetector`: finds the fundamental frequency of a window of audio samples with the McLeod Pitch Method.
- `Tuner`: connects the detector to the microphone and reports the nearest note and string.
- `GUITAR_STANDARD` and `UKULELE_STANDARD` tunings, and `defineTuning` for other instruments.
- Helpers for notes and frequencies: `noteToMidi`, `midiToNote`, `midiToFrequency`, `frequencyToMidi`, `centsBetween`, `closestNote`, `closestString`, `stringFrequencies`.

[Unreleased]: https://github.com/bollombaraw/browser-pitch-detector/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/bollombaraw/browser-pitch-detector/releases/tag/v0.1.0
