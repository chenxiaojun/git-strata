# Changelog

## v0.1.0

### Added

- Trace surviving lines across first-parent snapshots sampled by UTC committer time. Each layer groups lines by the UTC author year reported by Git blame. Only files untouched throughout a sampling interval reuse previous counts.
- Explore the interactive SVG chart in the light Geological Survey Atlas or dark Darkroom Seismograph theme. Switch between English and Simplified Chinese and hover for snapshot readings.
- Open the core sample drawer to inspect top directories, files and related commits. Faults show net changes above 25% of the previous nonzero total. Rework hotspots show the top 5% cutoff and the five-edit minimum.
- Preview reports over a local HTTP server bound to `127.0.0.1`, or use `--out` to save a self-contained HTML file. Reopen it offline to explore the chart, save another HTML copy or export a 2× PNG.
- Analyze committed history locally without changing branches, the index or working files. Existing output files require `--force` to overwrite.
- Cache reports in the system temporary directory by repository, resolved commit and slice count. Invalid or corrupt entries trigger recomputation. Use `--no-cache` to skip cache reads and writes.
